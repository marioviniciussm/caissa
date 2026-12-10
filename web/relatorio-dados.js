// Calcula o relatório de desempenho a partir das partidas e análises.
// Tudo aqui é conta; o desenho fica em relatorio.js.
import { chanceBrancas, precisaoLance } from "./analise.js";
import { TIPOS } from "./explicacoes.js";
import { narrar } from "./narrador.js";

export const FASES = { abertura: "Abertura", meio: "Meio-jogo", final: "Final" };
export const RITMOS = { bullet: "Bullet", blitz: "Blitz", rapid: "Rápida", daily: "Diária" };
export const FAIXAS_RELOGIO = [
  { id: "folga", nome: "Mais da metade do tempo", min: 0.5 },
  { id: "meio", nome: "Entre metade e um quarto", min: 0.25 },
  { id: "pouco", nome: "Entre um quarto e 10%", min: 0.10 },
  { id: "aperto", nome: "Menos de 10% do tempo", min: 0 },
];
const MOTIVOS = {
  checkmated: "Xeque-mate", resigned: "Abandono", timeout: "Tempo", abandoned: "Saiu da partida",
  agreed: "Acordo", repetition: "Repetição", stalemate: "Afogamento", insufficient: "Material insuficiente",
  timevsinsufficient: "Tempo x material", "50move": "50 lances", lose: "Derrota",
};

const pct = (a, b) => (b ? (a / b) * 100 : 0);
const pontos = (p) => (p.resultado === "vitoria" ? 1 : p.resultado === "empate" ? 0.5 : 0);
const aproveitamento = (lista) => (lista.length ? pct(lista.reduce((s, p) => s + pontos(p), 0), lista.length) : null);
const media = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

// "Sicilian Defense Najdorf Variation" -> "Sicilian Defense"
export function familiaAbertura(nome) {
  if (!nome || nome === "Desconhecida") return "Desconhecida";
  const palavras = nome.split(" ");
  const fim = palavras.findIndex((p) => /^(Defense|Defence|Opening|Game|Gambit|Attack|System)$/.test(p));
  return fim >= 0 ? palavras.slice(0, fim + 1).join(" ") : palavras.slice(0, 3).join(" ");
}

function tempoBase(controle) {
  if (!controle || controle.includes("/")) return null; // partidas diárias
  const base = parseInt(controle.split("+")[0], 10);
  return base > 0 ? base : null;
}

export function tipoDoLance(a, i) {
  const l = a.lances[i];
  if (l.tipo !== undefined && a.versao >= 3) return l.tipo; // análises antigas: recalcula com o diagnóstico novo
  if (!a._tipos) a._tipos = {};
  if (!(i in a._tipos)) {
    try { a._tipos[i] = narrar(a, i).tipo; } catch (e) { a._tipos[i] = null; }
  }
  return a._tipos[i];
}

export function calcular(lista, analises) {
  const R = { n: lista.length };
  const ordem = [...lista].sort((a, b) => a.fim - b.fim);
  R.vitorias = lista.filter((p) => p.resultado === "vitoria").length;
  R.derrotas = lista.filter((p) => p.resultado === "derrota").length;
  R.empates = lista.filter((p) => p.resultado === "empate").length;
  R.aproveitamento = aproveitamento(lista);
  R.inicio = ordem[0]?.fim; R.fim = ordem[ordem.length - 1]?.fim;

  // Rating ao longo do tempo, por ritmo
  R.ratings = {};
  for (const p of ordem) {
    if (!p.valendo_rating || p.meu_rating == null) continue;
    (R.ratings[p.ritmo] ||= []).push({ t: p.fim, v: p.meu_rating, id: p.id });
  }
  R.variacaoRating = Object.fromEntries(Object.entries(R.ratings).map(([k, s]) => [k, { atual: s[s.length - 1].v, dif: s[s.length - 1].v - s[0].v, n: s.length }]));

  // Por cor e ritmo
  R.cor = {};
  for (const cor of ["brancas", "pretas"]) {
    const l = lista.filter((p) => p.cor === cor);
    R.cor[cor] = { n: l.length, aproveitamento: aproveitamento(l) };
  }
  R.ritmo = {};
  for (const p of lista) (R.ritmo[p.ritmo] ||= []).push(p);
  R.ritmo = Object.fromEntries(Object.entries(R.ritmo).map(([k, l]) => [k, { n: l.length, aproveitamento: aproveitamento(l) }]));

  // Como as partidas terminam
  R.comoGanha = {}; R.comoPerde = {};
  for (const p of lista) {
    const nome = MOTIVOS[p.motivo] || p.motivo;
    if (p.resultado === "vitoria") R.comoGanha[nome] = (R.comoGanha[nome] || 0) + 1;
    if (p.resultado === "derrota") R.comoPerde[nome] = (R.comoPerde[nome] || 0) + 1;
  }

  // ---------- daqui pra baixo, só partidas analisadas ----------
  const an = ordem.filter((p) => analises[p.id]);
  R.nAnalisadas = an.length;
  R.precisaoMedia = media(an.map((p) => analises[p.id].precisao.eu).filter((v) => v != null));
  R.precisaoSerie = an.map((p) => ({ t: p.fim, v: analises[p.id].precisao.eu, id: p.id })).filter((x) => x.v != null);
  R.precisaoMovel = R.precisaoSerie.map((x, i, arr) => {
    const janela = arr.slice(Math.max(0, i - 9), i + 1);
    return { t: x.t, v: media(janela.map((y) => y.v)) };
  });

  R.fases = {};
  for (const f of Object.keys(FASES)) R.fases[f] = { lances: 0, erros: 0, imprecisoes: 0, somaPrec: 0 };
  R.relogio = {};
  for (const f of FAIXAS_RELOGIO) R.relogio[f.id] = { lances: 0, erros: 0, somaPrec: 0 };
  R.tipos = {};
  R.cor.brancas.prec = []; R.cor.pretas.prec = [];
  R.vantagemPerdida = []; R.viradas = []; R.brilhantes = [];
  let totalErros = 0, totalMeusLances = 0;

  for (const p of an) {
    const a = analises[p.id];
    R.cor[p.cor].prec.push(a.precisao.eu);
    const base = tempoBase(p.controle);
    let maxChance = 0, minChance = 100;

    a.lances.forEach((l, i) => {
      // chance de vitória do seu ponto de vista depois de cada lance
      const ch = chanceBrancas(a.avals[i + 1]);
      const minha = a.meu_lado === "w" ? ch : 100 - ch;
      if (i >= 6) { maxChance = Math.max(maxChance, minha); minChance = Math.min(minChance, minha); }

      if (l.cor !== a.meu_lado) return;
      totalMeusLances++;
      if (l.classe === "brilhante") R.brilhantes.push({ id: p.id, ply: i + 1, san: l.san, fen: l.fen, uci: l.uci, lado: a.meu_lado, fim: p.fim, adversario: p.adversario, resultado: p.resultado });
      const erro = ["erro", "chance_perdida", "erro_grave"].includes(l.classe);
      const prec = precisaoLance(l.perda);
      const f = R.fases[l.fase] || R.fases.meio;
      f.lances++; f.somaPrec += prec;
      if (erro) { f.erros++; totalErros++; }
      if (l.classe === "imprecisao") f.imprecisoes++;

      if (base && l.relogio != null) {
        const frac = l.relogio / base;
        const faixa = FAIXAS_RELOGIO.find((x) => frac >= x.min) || FAIXAS_RELOGIO[3];
        const r = R.relogio[faixa.id];
        r.lances++; r.somaPrec += prec;
        if (erro) r.erros++;
      }

      if (["imprecisao", "erro", "chance_perdida", "erro_grave"].includes(l.classe)) {
        const tipo = tipoDoLance(a, i);
        if (tipo) {
          const t = (R.tipos[tipo] ||= { n: 0, graves: 0, exemplos: [] });
          t.n++;
          if (erro) t.graves++;
          t.exemplos.push({ id: p.id, ply: i + 1, san: l.san, fim: p.fim, adversario: p.adversario, peso: l.perda });
        }
      }
    });

    if (maxChance >= 85 && p.resultado !== "vitoria") R.vantagemPerdida.push(p);
    if (minChance <= 15 && p.resultado !== "derrota") R.viradas.push(p);
  }
  R.totalErros = totalErros;
  R.totalMeusLances = totalMeusLances;
  for (const cor of ["brancas", "pretas"]) R.cor[cor].precMedia = media(R.cor[cor].prec);
  for (const t of Object.values(R.tipos)) {
    t.exemplos.sort((a, b) => b.peso - a.peso);
    t.exemplos = t.exemplos.slice(0, 4);
  }
  R.vantagemOportunidades = an.length;

  // Aberturas (por família e cor)
  const grupos = {};
  for (const p of lista) {
    const k = familiaAbertura(p.abertura) + "|" + p.cor;
    (grupos[k] ||= []).push(p);
  }
  R.aberturas = Object.entries(grupos).map(([k, l]) => {
    const [nome, cor] = k.split("|");
    const precs = l.filter((p) => analises[p.id]).map((p) => analises[p.id].precisao.eu);
    return { nome, cor, n: l.length, aproveitamento: aproveitamento(l), precisao: media(precs),
      v: l.filter((p) => p.resultado === "vitoria").length, e: l.filter((p) => p.resultado === "empate").length,
      d: l.filter((p) => p.resultado === "derrota").length };
  }).sort((a, b) => b.n - a.n);

  // Tendência de precisão: últimas 10 x 10 anteriores
  const s = R.precisaoSerie.map((x) => x.v);
  if (s.length >= 16) R.tendencia = media(s.slice(-10)) - media(s.slice(-20, -10));

  R.pontos = pontosFortesEFracos(R);
  return R;
}

// ---------- Pontos fortes e fracos ----------
function pontosFortesEFracos(R) {
  const fortes = [], fracos = [];
  const fmt = (v) => Math.round(v);

  // Fases
  const fases = Object.entries(R.fases).filter(([, f]) => f.lances >= 25)
    .map(([k, f]) => ({ k, taxa: pct(f.erros, f.lances), prec: f.somaPrec / f.lances }));
  if (fases.length >= 2) {
    fases.sort((a, b) => a.taxa - b.taxa);
    const melhor = fases[0], pior = fases[fases.length - 1];
    if (pior.taxa >= melhor.taxa * 1.4 && pior.taxa - melhor.taxa >= 1.5) {
      fracos.push({ peso: pior.taxa - melhor.taxa + 5, titulo: `Você erra mais ${pior.k === "meio" ? "no meio-jogo" : pior.k === "final" ? "nos finais" : "na abertura"}`,
        det: `${fmt(pior.taxa)}% dos seus lances nessa fase são erros, contra ${fmt(melhor.taxa)}% ${melhor.k === "meio" ? "no meio-jogo" : melhor.k === "final" ? "nos finais" : "na abertura"}.`, link: "#relatorio/fases" });
      fortes.push({ peso: 4, titulo: { meio: "O meio-jogo é sua fase mais sólida", final: "Os finais são sua fase mais sólida", abertura: "A abertura é sua fase mais sólida" }[melhor.k],
        det: `Só ${fmt(melhor.taxa)}% de erros, com precisão de ${fmt(melhor.prec)}%.`, link: "#relatorio/fases" });
    }
  }

  // Relógio
  const folga = R.relogio.folga, aperto = R.relogio.aperto;
  if (folga.lances >= 30 && aperto.lances >= 12) {
    const tf = pct(folga.erros, folga.lances), ta = pct(aperto.erros, aperto.lances);
    if (ta >= tf * 1.5 && ta - tf >= 3) {
      fracos.push({ peso: ta - tf + 6, titulo: "O relógio pesa no fim",
        det: `Com menos de 10% do tempo, ${fmt(ta)}% dos seus lances são erros. Com folga, ${fmt(tf)}%. São ${(ta / Math.max(tf, .5)).toFixed(1).replace(".", ",")} vezes mais erros.`, link: "#relatorio/relogio" });
    } else if (ta <= tf * 1.15) {
      fortes.push({ peso: 3, titulo: "Joga bem com pouco tempo", det: `Sua taxa de erro quase não sobe no aperto (${fmt(tf)}% com folga, ${fmt(ta)}% no fim).`, link: "#relatorio/relogio" });
    }
  }
  const porTempo = R.comoPerde["Tempo"] || 0;
  if (R.derrotas >= 5 && porTempo / R.derrotas >= 0.2) {
    fracos.push({ peso: pct(porTempo, R.derrotas) / 3, titulo: "Muitas derrotas no tempo", det: `${porTempo} das ${R.derrotas} derrotas (${fmt(pct(porTempo, R.derrotas))}%) foram por tempo.`, link: "#relatorio/fim" });
  }

  // Tipo de erro mais comum
  const tipos = Object.entries(R.tipos).sort((a, b) => b[1].n - a[1].n);
  const totalTipos = tipos.reduce((s, [, t]) => s + t.n, 0);
  if (tipos.length && totalTipos >= 8) {
    const [k, t] = tipos[0];
    fracos.push({ peso: pct(t.n, totalTipos) / 2 + 4, titulo: `Erro que mais se repete: ${TIPOS[k].toLowerCase()}`,
      det: `${t.n} vezes, ${fmt(pct(t.n, totalTipos))}% dos seus lances ruins.`, link: "#relatorio/padroes" });
    const taticos = ["garfo_sofrido", "garfo_perdido", "peca_sem_defesa", "captura_perdida"].reduce((s, x) => s + (R.tipos[x]?.n || 0), 0);
    if (pct(taticos, totalTipos) < 15) fortes.push({ peso: 2, titulo: "Atenção às táticas", det: "Peças soltas e garfos aparecem pouco nos seus erros.", link: "#relatorio/padroes" });
  }

  // Vantagem desperdiçada e viradas
  const vp = R.vantagemPerdida.length;
  if (vp >= 2) {
    fracos.push({ peso: vp * 2, titulo: "Vantagem que escapa", det: `Em ${vp} partidas você chegou a ter mais de 85% de chance de vencer e não ganhou.`, link: "#relatorio/fim" });
  }
  if (R.viradas.length >= 2) {
    fortes.push({ peso: R.viradas.length * 2, titulo: "Não desiste fácil", det: `Salvou ${R.viradas.length} partidas que estavam quase perdidas (menos de 15% de chance).`, link: "#relatorio/fim" });
  }

  // Cor
  const b = R.cor.brancas, p = R.cor.pretas;
  if (b.n >= 5 && p.n >= 5 && Math.abs(b.aproveitamento - p.aproveitamento) >= 8) {
    const [m, pi] = b.aproveitamento > p.aproveitamento ? ["brancas", "pretas"] : ["pretas", "brancas"];
    fortes.push({ peso: Math.abs(b.aproveitamento - p.aproveitamento) / 2, titulo: `Mais forte de ${m}`, det: `${fmt(R.cor[m].aproveitamento)}% dos pontos de ${m}, contra ${fmt(R.cor[pi].aproveitamento)}% de ${pi}.`, link: "#relatorio/aberturas" });
    fracos.push({ peso: Math.abs(b.aproveitamento - p.aproveitamento) / 3, titulo: `Rende menos de ${pi}`, det: `Só ${fmt(R.cor[pi].aproveitamento)}% dos pontos quando joga de ${pi}.`, link: "#relatorio/aberturas" });
  }

  // Aberturas
  const abs = R.aberturas.filter((a) => a.n >= 3 && a.nome !== "Desconhecida");
  const boa = [...abs].sort((a, b) => b.aproveitamento - a.aproveitamento)[0];
  const ruim = [...abs].sort((a, b) => a.aproveitamento - b.aproveitamento)[0];
  if (boa && boa.aproveitamento >= 60) fortes.push({ peso: boa.aproveitamento / 10, titulo: `Vai bem na ${boa.nome}`, det: `${fmt(boa.aproveitamento)}% dos pontos em ${boa.n} partidas de ${boa.cor}.`, link: "#relatorio/aberturas" });
  if (ruim && ruim.aproveitamento <= 40 && ruim !== boa) fracos.push({ peso: (100 - ruim.aproveitamento) / 12, titulo: `Sofre na ${ruim.nome}`, det: `${fmt(ruim.aproveitamento)}% dos pontos em ${ruim.n} partidas de ${ruim.cor}.`, link: "#relatorio/aberturas" });

  // Tendência
  if (R.tendencia != null) {
    if (R.tendencia >= 3) fortes.push({ peso: R.tendencia, titulo: "Precisão subindo", det: `Suas últimas 10 partidas têm ${R.tendencia.toFixed(1).replace(".", ",")} pontos de precisão a mais que as 10 anteriores.`, link: "#relatorio/evolucao" });
    if (R.tendencia <= -3) fracos.push({ peso: -R.tendencia, titulo: "Precisão caindo", det: `As últimas 10 partidas estão ${(-R.tendencia).toFixed(1).replace(".", ",")} pontos abaixo das 10 anteriores.`, link: "#relatorio/evolucao" });
  }

  fortes.sort((a, b) => b.peso - a.peso);
  fracos.sort((a, b) => b.peso - a.peso);
  return { fortes: fortes.slice(0, 5), fracos: fracos.slice(0, 5) };
}

// Texto curto que o treinador fala no topo do relatório
export function leitura(R) {
  const fmt = (v) => Math.round(v);
  const frases = [];
  frases.push(`Nesse período foram ${R.n} partidas: ${R.vitorias} vitórias, ${R.derrotas} derrotas e ${R.empates} empates. Você fez ${fmt(R.aproveitamento)}% dos pontos${R.precisaoMedia != null ? `, com precisão média de ${fmt(R.precisaoMedia)}%` : ""}.`);
  const f = R.pontos.fortes[0], r = R.pontos.fracos[0];
  if (f) frases.push(`O que está funcionando: ${f.titulo.charAt(0).toLowerCase() + f.titulo.slice(1)}.`);
  if (r) frases.push(`O que mais custa pontos: ${r.titulo.charAt(0).toLowerCase() + r.titulo.slice(1)}.`);
  if (R.nAnalisadas < R.n) frases.push(`${R.n - R.nAnalisadas} partidas ainda não foram analisadas e ficam de fora das contas de erros.`);
  return frases;
}
