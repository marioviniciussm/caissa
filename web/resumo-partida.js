// Resumo de uma partida analisada: como foi, o que decidiu e o que levar dela.
// É o "vamos rever" do treinador, antes de ir lance a lance.
import { CLASSES, RUINS, chanceBrancas, precisaoLance } from "./classificar.js";
import { TIPOS } from "./explicacoes.js";

const FASES = { abertura: "Abertura", meio: "Meio-jogo", final: "Final" };
const pct = (v) => Math.round(v);
const num = (i) => `${Math.ceil((i + 1) / 2)}${i % 2 ? "..." : "."}`;

function situacao(ch) {
  if (ch >= 85) return "ganhando";
  if (ch >= 60) return "melhor";
  if (ch >= 40) return "equilibrado";
  if (ch >= 15) return "pior";
  return "perdendo";
}
const FRASE_SIT = {
  ganhando: "você estava ganhando", melhor: "você estava melhor", equilibrado: "a posição estava equilibrada",
  pior: "você estava pior", perdendo: "você estava perdendo",
};

function textoTempo(seg) {
  if (seg == null) return "";
  if (seg < 60) return `${Math.round(seg)}s`;
  return `${Math.floor(seg / 60)}:${String(Math.round(seg % 60)).padStart(2, "0")}`;
}

/**
 * partida: dados da partida (resultado, motivo, adversario, controle...)
 * a: análise; aberturas: identificar(fens) da partida
 * Devolve { titulo, humor, paragrafos: [], momentos: [{ply, cor, classe, texto}], fases: {eu, adv} }
 */
export function resumirPartida(partida, a, aberturas = []) {
  const C = a.meu_lado, O = C === "w" ? "b" : "w";
  const n = a.lances.length;
  const ch = (k) => { const w = chanceBrancas(a.avals[k]); return C === "w" ? w : 100 - w; }; // sua chance depois do ply k
  const adv = partida.adversario || "o adversário";
  const meus = a.lances.map((l, i) => ({ l, i })).filter(({ l }) => l.cor === C);
  const deles = a.lances.map((l, i) => ({ l, i })).filter(({ l }) => l.cor === O);
  const conta = (lista, cls) => lista.filter(({ l }) => cls.includes(l.classe)).length;
  const P = [];

  // ---------- precisão por fase ----------
  const fases = { eu: {}, adv: {} };
  for (const [lado, lista] of [["eu", meus], ["adv", deles]]) {
    for (const f of Object.keys(FASES)) {
      const xs = lista.filter(({ l }) => l.fase === f);
      if (xs.length < 2) continue;
      fases[lado][f] = {
        prec: Math.round(xs.reduce((s, { l }) => s + precisaoLance(l.perda), 0) / xs.length),
        ruins: xs.filter(({ l }) => RUINS.includes(l.classe)).length,
        n: xs.length,
      };
    }
  }

  // ---------- abertura ----------
  const livro = a.lances.filter((l) => l.classe === "livro").length;
  const nomeAb = [...aberturas].reverse().find((x) => x?.nomePt)?.nomePt;
  const fimAbertura = Math.max(0, a.lances.findIndex((l) => l.fase !== "abertura"));
  const kAb = fimAbertura > 0 ? fimAbertura : Math.min(n, 20);
  const sitAb = situacao(ch(kAb));
  if (nomeAb) {
    const teoria = livro >= 4 ? `Vocês seguiram a teoria por ${Math.ceil(livro / 2)} lances` : livro ? "A partida saiu cedo da teoria" : "A partida saiu da teoria logo no começo";
    P.push(`${nomeAb}. ${teoria}. Saindo da abertura, ${FRASE_SIT[sitAb]} (${pct(ch(kAb))}% de chance de vencer).`);
  }

  // ---------- momentos-chave: as maiores viradas ----------
  const viradas = [];
  for (let i = 0; i < n; i++) {
    const d = ch(i + 1) - ch(i);
    if (Math.abs(d) >= 15) viradas.push({ i, d });
  }
  viradas.sort((x, y) => Math.abs(y.d) - Math.abs(x.d));
  const chave = viradas.slice(0, 4).sort((x, y) => x.i - y.i);
  const momentos = chave.map(({ i, d }) => {
    const l = a.lances[i];
    const meu = l.cor === C;
    const cls = CLASSES[l.classe];
    const tipo = l.tipo && TIPOS[l.tipo] ? TIPOS[l.tipo].toLowerCase() : null;
    let texto;
    if (meu) {
      texto = `Você jogou ${l.san}${cls ? ` (${cls.nome.toLowerCase()})` : ""}${tipo ? `: ${tipo}` : ""}. Sua chance foi de ${pct(ch(i))}% pra ${pct(ch(i + 1))}%.`;
      if (l.melhor_san) texto += ` O certo era ${l.melhor_san}.`;
    } else {
      const resp = a.lances[i + 1];
      const aproveitou = resp && !RUINS.includes(resp.classe);
      texto = `Ele jogou ${l.san}${cls ? ` (${cls.nome.toLowerCase()})` : ""}${tipo ? `: ${tipo.replace(/^não viu/, "não viu").replace(/^caiu/, "caiu")}` : ""}. Sua chance subiu pra ${pct(ch(i + 1))}%.`;
      if (resp) texto += aproveitou ? ` Você aproveitou com ${resp.san}.` : ` Mas você respondeu ${resp.san} e deixou a chance passar.`;
    }
    return { ply: i + 1, cor: l.cor, classe: l.classe, meu, d, texto, titulo: `${num(i)} ${l.san}` };
  });
  for (const b of meus.filter(({ l }) => l.classe === "brilhante")) {
    if (!momentos.some((m) => m.ply === b.i + 1)) momentos.push({ ply: b.i + 1, cor: C, classe: "brilhante", meu: true, d: 0, titulo: `${num(b.i)} ${b.l.san}`, texto: `Lance brilhante: ${b.l.san} entrega material e é o melhor da posição.` });
  }
  momentos.sort((x, y) => x.ply - y.ply);

  // ---------- o que decidiu ----------
  const piorMeu = meus.reduce((m, x) => (!m || x.l.perda > m.l.perda ? x : m), null);
  const piorDele = deles.reduce((m, x) => (!m || x.l.perda > m.l.perda ? x : m), null);
  const chFim = ch(n);
  const motivo = partida.motivo;
  const errosMeus = conta(meus, ["erro", "erro_grave"]), chances = conta(meus, ["chance_perdida"]);
  const errosDele = conta(deles, ["erro", "erro_grave", "chance_perdida"]);
  const pe = a.precisao?.eu, pa = a.precisao?.adv;
  let titulo, humor;

  if (partida.resultado === "vitoria") {
    const como = { checkmated: "com xeque-mate", resigned: "e ele abandonou", timeout: "no tempo", abandoned: "porque ele saiu da partida" }[motivo] || "";
    if (motivo === "timeout" && chFim < 40) {
      titulo = "Vitória no relógio"; humor = "pensando";
      P.push(`Você venceu no tempo, mas a posição era melhor pra ele (${pct(chFim)}% de chance pra você no fim). O relógio salvou essa.`);
    } else if (piorDele && piorDele.l.perda >= 20) {
      const k = piorDele.i;
      const resp = a.lances[k + 1];
      titulo = pe != null && pa != null && pe >= pa + 5 ? "Vitória merecida" : "Vitória no erro dele"; humor = "animado";
      P.push(`Você venceu ${como}. O lance que virou a partida foi ${num(k)} ${piorDele.l.san} dele${piorDele.l.tipo && TIPOS[piorDele.l.tipo] ? ` (${TIPOS[piorDele.l.tipo].toLowerCase()})` : ""}${resp && !RUINS.includes(resp.classe) ? `, e você castigou na hora com ${resp.san}` : ""}.`.replace(/ \./, "."));
    } else {
      titulo = "Vitória construída aos poucos"; humor = "feliz";
      P.push(`Você venceu ${como} sem precisar de um erro grande dele: foi juntando pequenas vantagens${pe != null && pa != null ? ` e jogou com mais precisão (${pe}% contra ${pa}%)` : ""}.`.replace("  ", " "));
    }
    if (chances) P.push(`Dava pra ter vencido antes: você deixou passar ${chances === 1 ? "uma chance" : `${chances} chances`} depois de erros dele.`);
  } else if (partida.resultado === "derrota") {
    const como = { checkmated: "por xeque-mate", resigned: "por abandono", timeout: "no tempo", abandoned: "por abandono" }[motivo] || "";
    if (motivo === "timeout" && chFim >= 50) {
      titulo = "Derrota no relógio"; humor = "preocupado";
      P.push(`Você perdeu no tempo com a posição boa (${pct(chFim)}% de chance de vencer no fim). Aqui o problema foi o relógio, não o tabuleiro.`);
    } else if (piorMeu && piorMeu.l.perda >= 15) {
      const k = piorMeu.i;
      titulo = "Um lance decidiu"; humor = "pensando";
      P.push(`Você perdeu ${como}. O momento que mais pesou foi ${num(k)} ${piorMeu.l.san}${piorMeu.l.tipo && TIPOS[piorMeu.l.tipo] ? ` (${TIPOS[piorMeu.l.tipo].toLowerCase()})` : ""}: sua chance caiu de ${pct(ch(k))}% pra ${pct(ch(k + 1))}%. ${piorMeu.l.melhor_san ? `O certo era ${piorMeu.l.melhor_san}.` : ""}`.trim());
    } else {
      titulo = "Derrota aos poucos"; humor = "pensando";
      P.push(`Você perdeu ${como} sem um erro grande: ele foi ganhando terreno lance a lance${pe != null && pa != null ? ` e jogou com mais precisão (${pa}% contra ${pe}%)` : ""}.`.replace("  ", " "));
    }
    const melhorMomento = Math.max(...Array.from({ length: n + 1 }, (_, k) => ch(k)));
    if (melhorMomento >= 75) P.push(`Você chegou a estar bem (${pct(melhorMomento)}% de chance de vencer) em algum momento. Vale rever onde a vantagem escapou.`);
  } else {
    titulo = "Empate"; humor = "neutro";
    const como = { agreed: "por acordo", repetition: "por repetição", stalemate: "por afogamento", insufficient: "por material insuficiente", "50move": "pela regra dos 50 lances", timevsinsufficient: "no tempo, sem material pra ganhar" }[motivo] || "";
    const melhorMomento = Math.max(...Array.from({ length: n + 1 }, (_, k) => ch(k)));
    P.push(`Empate ${como}.${melhorMomento >= 80 ? ` Você chegou a ter ${pct(melhorMomento)}% de chance de vencer: dava pra mais.` : chFim < 30 ? " Pela posição, foi um bom resultado pra você." : ""}`.replace(" .", "."));
  }

  // ---------- fases ----------
  const fe = Object.entries(fases.eu);
  if (fe.length >= 2) {
    const melhor = fe.reduce((m, x) => (x[1].prec > m[1].prec ? x : m));
    const pior = fe.reduce((m, x) => (x[1].prec < m[1].prec ? x : m));
    if (melhor[0] !== pior[0] && melhor[1].prec - pior[1].prec >= 8) {
      P.push(`Sua melhor fase foi ${{ abertura: "a abertura", meio: "o meio-jogo", final: "o final" }[melhor[0]]} (${melhor[1].prec}% de precisão). ${pior[0] === "final" ? "No final" : pior[0] === "meio" ? "No meio-jogo" : "Na abertura"} caiu pra ${pior[1].prec}%${pior[1].ruins ? `, com ${pior[1].ruins} ${pior[1].ruins === 1 ? "lance ruim" : "lances ruins"}` : ""}.`);
    }
  }

  // ---------- rei e material ----------
  const rocou = (cor) => {
    const k = a.lances.findIndex((l) => l.cor === cor && l.san.startsWith("O-O"));
    return k >= 0 ? k : null;
  };
  const rEu = rocou(C), rEle = rocou(O);
  if (rEu == null && rEle != null && n > 30) P.push(`Ele rocou no lance ${Math.ceil((rEle + 1) / 2)} e você não rocou. Rei no centro fica mais exposto a ataques.`);
  else if (rEu != null && rEle == null && n > 30) P.push(`Você rocou no lance ${Math.ceil((rEu + 1) / 2)} e ele deixou o rei no centro: um alvo pra explorar.`);

  // ---------- relógio ----------
  const clks = a.lances.map((l) => l.relogio);
  if (clks.some((x) => x != null) && partida.controle && !partida.controle.includes("/")) {
    const base = parseInt(partida.controle.split("+")[0], 10);
    const apertoErros = meus.filter(({ l }) => l.relogio != null && base && l.relogio < base * 0.1 && RUINS.includes(l.classe)).length;
    const pensou = meus.map(({ l, i }) => {
      const antes = i >= 2 ? a.lances[i - 2].relogio : base;
      return antes != null && l.relogio != null ? { i, s: antes - l.relogio } : null;
    }).filter(Boolean).sort((x, y) => y.s - x.s)[0];
    if (apertoErros >= 2) P.push(`O relógio pesou: ${apertoErros} lances ruins seus vieram com menos de 10% do tempo.`);
    else if (pensou && base && pensou.s >= base * 0.2) P.push(`Você gastou ${textoTempo(pensou.s)} num lance só (${num(pensou.i)} ${a.lances[pensou.i].san}). Tempo assim faz falta no fim.`);
  }

  // ---------- recado final ----------
  if (!titulo) titulo = "Resumo";
  const dica = errosMeus + chances === 0 && pe >= 85
    ? "Partida limpa da sua parte: nenhum erro ou chance perdida."
    : piorMeu && piorMeu.l.perda >= 10
      ? `Pra revisar primeiro: ${num(piorMeu.i)} ${piorMeu.l.san}. Clique nele em Momentos-chave.`
      : "";
  if (dica) P.push(dica);

  return { titulo, humor, paragrafos: P, momentos, fases, errosDele };
}
