// Treino com posições das suas próprias partidas.
// Três fontes de exercício:
//   erro   - um lance ruim seu: a posição antes do erro, e você acha o lance certo
//   mate   - um xeque-mate que estava no tabuleiro (você perdeu, achou, ou ele tinha contra você)
//   teoria - o momento em que você saiu da teoria da abertura: ache o lance do livro
// A revisão segue o sistema de caixas (Leitner): acertou de primeira, a posição volta
// mais tarde; errou, volta amanhã.
import { Chess } from "./lib/chess.js";
import { chanceBrancas } from "./analise.js";
import { tipoDoLance } from "./relatorio-dados.js";
import { TIPOS } from "./explicacoes.js";
import { traduzir } from "./aberturas.js";

// Em quantos dias a posição volta, por caixa (1 a 5)
export const INTERVALOS = [1, 3, 7, 14, 30];
export const POR_SESSAO = 10;
export const META_DIA = 10;

// Habilidades (também são os temas de treino)
export const GRUPOS = {
  ataque: {
    nome: "Achar o golpe", curto: "Golpes",
    desc: "Garfos e peças soltas que você podia ganhar e não viu.",
    tipos: ["garfo_perdido", "captura_perdida", "ganho_perdido"],
  },
  defesa: {
    nome: "Ver o perigo", curto: "Defesa",
    desc: "Lances que deixaram o adversário ganhar algo.",
    tipos: ["mate_permitido", "ameaca_ignorada", "garfo_sofrido", "cravada", "descoberto", "peca_sem_defesa", "peca_atacada", "material_perdido"],
  },
  trocas: {
    nome: "Contar as trocas", curto: "Trocas",
    desc: "Trocas que pareciam boas, mas faziam você perder material.",
    tipos: ["troca_ruim"],
  },
  posicional: {
    nome: "Melhorar a posição", curto: "Posição",
    desc: "Sem golpe tático: o lance certo arruma as peças ou o plano.",
    tipos: ["posicional"],
  },
  mate: {
    nome: "Achar o mate", curto: "Mates",
    desc: "Xeques-mates que apareceram nas suas partidas, a favor e contra você.",
    tipos: ["mate_perdido", "mate"],
  },
  abertura: {
    nome: "Aberturas", curto: "Aberturas",
    desc: "O momento em que você saiu da teoria. Ache o lance que os livros jogam.",
    tipos: ["teoria"],
  },
};
export const ORDEM_GRUPOS = ["ataque", "defesa", "mate", "abertura", "trocas", "posicional"];

export function grupoDoTipo(tipo) {
  for (const [g, info] of Object.entries(GRUPOS)) if (info.tipos.includes(tipo)) return g;
  return "posicional";
}

export function rotulo(x) {
  if (x.categoria === "mate") return `Mate em ${x.mateEm}`;
  if (x.categoria === "teoria" || x.livro) return "Lance de teoria";
  return TIPOS[x.tipo] || "Piorou a posição";
}

// Primeira dica: o tema, sem entregar o lance
export const DICAS = {
  mate: "Comece pelos xeques: eles não deixam o rei respirar.",
  mate_perdido: "Tem xeque-mate aqui. Olhe primeiro os xeques.",
  teoria: "Pense nos princípios: centro, desenvolver cavalos e bispos, rocar.",
  garfo_perdido: "Uma peça sua pode atacar duas dele ao mesmo tempo.",
  captura_perdida: "Tem peça dele sem defesa. Procure as capturas.",
  ganho_perdido: "Dá pra ganhar material. Olhe as capturas e os xeques.",
  mate_permitido: "Ele ameaça xeque-mate. Defenda isso antes de tudo.",
  ameaca_ignorada: "Ele tem uma ameaça. Pergunte: o que ele quer jogar agora?",
  garfo_sofrido: "Ele tem um garfo preparado. Tire suas peças do caminho.",
  cravada: "Cuidado com uma cravada: uma peça sua está na mesma linha de outra mais valiosa.",
  descoberto: "Cuidado com um ataque descoberto: uma peça dele sai e abre a linha de outra.",
  peca_sem_defesa: "Confira se alguma peça sua fica sem defesa.",
  peca_atacada: "Uma peça sua pode ser atacada por uma peça menor dele.",
  material_perdido: "Antes de jogar, olhe o que fica pendurado depois do seu lance.",
  troca_ruim: "Nem toda troca é boa. Conte o material até o fim da sequência.",
  posicional: "Não tem golpe. Procure o lance que melhora suas peças ou cuida do rei.",
};

const PESO_CLASSE = { imprecisao: 1, erro: 2, chance_perdida: 2.5, erro_grave: 3 };
const LANCES_GOLPE = { garfo_perdido: 2, captura_perdida: 2, ganho_perdido: 2 };

// ---------- datas (por dia, no fuso do PC) ----------
export function hoje() { return diaDe(new Date()); }
export function diaDe(d) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
export function somarDias(dia, n) {
  const [a, m, d] = dia.split("-").map(Number);
  return diaDe(new Date(a, m - 1, d + n));
}

// ---------- teoria ----------
const epd = (fen) => fen.split(" ").slice(0, 4).join(" ");

/** Lances de livro na posição: os que levam a uma posição com nome na base de aberturas */
export function lancesDeLivro(fen, tabela) {
  if (!tabela) return [];
  const saida = [];
  let c;
  try { c = new Chess(fen); } catch (e) { return saida; }
  for (const m of c.moves({ verbose: true })) {
    const achado = tabela[epd(m.after)];
    if (achado) saida.push({ san: m.san, eco: achado[0], nome: achado[1], nomePt: traduzir(achado[1]) });
  }
  return saida;
}

function naTeoria(fen, i, tabela) {
  return i === 0 || !!tabela[epd(fen)];
}

// ---------- montar os exercícios ----------

/** Quantos lances seus um erro tático pede: golpes pedem a sequência até o ganho aparecer */
function lancesPedidos(tipo, linha) {
  if (!linha.length) return 0;
  if (LANCES_GOLPE[tipo] === 2 && linha.length >= 3 && /x|\+|#/.test(linha[2])) return 2;
  return 1;
}

/** Confere que a linha é jogável a partir da posição (análises antigas podem ter linhas cortadas) */
function linhaValida(fen, sans) {
  const c = new Chess(fen);
  for (const s of sans) { try { c.move(s); } catch (e) { return false; } }
  return true;
}

function mateDe(av, cor) {
  if (!av || av.mate == null || av.mate === 0) return 0;
  const n = cor === "w" ? av.mate : -av.mate;
  return n > 0 ? n : 0;
}

/**
 * Todos os exercícios do perfil. partidas: lista do servidor; analises: {id: análise};
 * tabela: base de aberturas (EPD -> [eco, nome]).
 * Cada um: { id, categoria, origem, gid, i, ply, fen, cor, solucao[sans], pedidos, ultimo(uci),
 *            jogado, classe, perda, tipo, grupo, fase, chance, peso, mateEm?, livro?, abertura?,
 *            adversario, fim, ritmo }
 */
export function montarExercicios(partidas, analises, tabela = null) {
  const saida = [];
  for (const p of partidas) {
    const a = analises[p.id];
    if (!a || !a.lances) continue;
    const meu = a.meu_lado;
    const base = (l, i) => ({
      gid: p.id, i, ply: i + 1, fen: l.fen, cor: l.cor,
      ultimo: i > 0 ? a.lances[i - 1].uci : null,
      jogado: l.san, classe: l.classe, perda: l.perda, fase: l.fase,
      adversario: p.adversario, fim: p.fim, ritmo: p.ritmo,
    });
    // Onde a partida sai da teoria (pode ser num lance dele)
    let foraDoLivro = -1;
    if (tabela) {
      for (let k = 0; k < Math.min(a.lances.length - 1, 30); k++) {
        if (!naTeoria(a.lances[k].fen, k, tabela)) break;
        if (!tabela[epd(a.lances[k + 1].fen)]) { foraDoLivro = k; break; }
      }
    }

    a.lances.forEach((l, i) => {
      if (!l.fen) return;
      const chW = chanceBrancas(a.avals[i]);
      const chance = l.cor === "w" ? chW : 100 - chW;
      const linha = l.melhor_san && l.linha?.length ? (l.linha[0] === l.melhor_san ? l.linha : [l.melhor_san]) : [];

      // --- Mate na posição ---
      const n = mateDe(a.avals[i], l.cor);
      if (n && n <= (l.cor === meu ? 4 : 3) && linha.length) {
        const fim = linha.findIndex((s) => s.includes("#"));
        const achou = l.uci === l.melhor || l.san.includes("#");
        const origem = l.cor !== meu ? "contra" : achou ? "achou" : "perdeu";
        if (fim >= 0 && fim <= 2 * n && !(origem === "achou" && n < 2)) {
          const solucao = linha.slice(0, fim + 1);
          if (linhaValida(l.fen, solucao)) {
            saida.push({
              ...base(l, i), id: `m-${p.id}-${i + 1}`, categoria: "mate", origem, mateEm: Math.floor(fim / 2) + 1,
              solucao, pedidos: Math.floor(fim / 2) + 1, tipo: "mate", grupo: "mate", chance,
              peso: origem === "perdeu" ? 40 : origem === "contra" ? 31 : 16,
            });
            return;
          }
        }
      }
      if (l.cor !== meu) return;

      // --- Teoria: a posição está no livro e você saiu dele ---
      let livro = null;
      if (i === foraDoLivro && l.perda >= 2 && l.uci !== l.melhor) {
        const opcoes = lancesDeLivro(l.fen, tabela);
        if (opcoes.length) livro = opcoes;
      }

      // --- Erro seu ---
      const erro = PESO_CLASSE[l.classe] && l.melhor_san && linha.length && l.melhor !== l.uci && chance >= 15 && chance <= 98;
      if (erro) {
        let tipo = null;
        try { tipo = tipoDoLance(a, i); } catch (e) {}
        tipo = tipo || "posicional";
        if (tipo === "mate_perdido") return; // já entrou como mate (ou não tinha linha)
        const pedidos = livro ? 1 : lancesPedidos(tipo, linha);
        const solucao = linha.slice(0, pedidos * 2 - 1);
        if (!pedidos || !linhaValida(l.fen, solucao)) return;
        const x = {
          ...base(l, i), id: `${p.id}-${i + 1}`, categoria: "erro", solucao, pedidos,
          tipo, grupo: grupoDoTipo(tipo), chance, peso: PESO_CLASSE[l.classe] * 10 + Math.min(l.perda, 50) / 10,
        };
        if (livro) Object.assign(x, comLivro(x, livro, l));
        saida.push(x);
        return;
      }
      if (livro) {
        const x = { ...base(l, i), id: `t-${p.id}-${i + 1}`, categoria: "teoria", tipo: "teoria", grupo: "abertura", chance, pedidos: 1, peso: 28 };
        Object.assign(x, comLivro(x, livro, l));
        saida.push(x);
      }
    });
  }
  return saida;
}

// Exercício de abertura: solução de livro (de preferência a que o motor também escolhe)
function comLivro(x, livro, l) {
  const doMotor = livro.find((o) => o.san === l.melhor_san);
  const principal = doMotor || [...livro].sort((p, q) => p.nome.length - q.nome.length)[0];
  return {
    livro,
    solucao: [principal.san],
    grupo: "abertura",
    abertura: { nome: principal.nome, nomePt: principal.nomePt, familia: principal.nomePt.split(":")[0] },
  };
}

// ---------- revisão (caixas) ----------

export function pendente(estado, dia = hoje()) {
  return !!estado && estado.proxima <= dia;
}

/**
 * Atualiza o progresso depois de um exercício.
 * resultado: { certo: bool (achou), deCara: bool (sem dica e sem errar antes) }
 * Guarda: caixa, acertos (de primeira), ajudas (achou com ajuda), erros (não achou),
 *         ultima, proxima e um histórico curto [[dia, 2|1|0], ...]
 */
export function atualizarEstado(estado, resultado, dia = hoje()) {
  const e = { caixa: 0, acertos: 0, ajudas: 0, erros: 0, hist: [], ...(estado || {}) };
  let r;
  if (resultado.certo && resultado.deCara) {
    r = 2; e.acertos++;
    // Posição nova resolvida de primeira já pula a revisão de amanhã
    e.caixa = Math.min(5, e.caixa + (estado ? 1 : 2));
  } else {
    r = resultado.certo ? 1 : 0;
    if (r) e.ajudas++; else e.erros++;
    e.caixa = 1;
  }
  e.ultima = dia;
  e.proxima = somarDias(dia, INTERVALOS[e.caixa - 1]);
  e.hist = [...(e.hist || []), [dia, r]].slice(-30);
  return e;
}

// ---------- escolher a sessão ----------

/** Quais tipos de erro mais aparecem (os 3 primeiros ganham prioridade) */
function tiposFrequentes(exercicios) {
  const n = {};
  exercicios.filter((x) => x.categoria === "erro").forEach((x) => { n[x.tipo] = (n[x.tipo] || 0) + 1; });
  return Object.entries(n).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([t]) => t);
}

function prioridadeNova(x, frequentes) {
  let p = x.peso;
  if (frequentes.includes(x.tipo)) p += 8;
  p += (x.fim / 1e9) * 0.5; // empate: as mais recentes primeiro
  return p;
}

/**
 * Escolhe as posições da sessão.
 * filtro: { grupo?, tipo?, fase?, familia? }  estados: {id: estado}
 * Ordem: revisões vencidas, depois novas (pelo peso), depois as já vistas que ainda não venceram.
 */
export function escolherSessao(exercicios, estados, filtro = {}, quantos = POR_SESSAO, dia = hoje()) {
  const lista = filtrar(exercicios, filtro);
  const frequentes = tiposFrequentes(exercicios);
  const temFiltro = filtro.grupo || filtro.tipo || filtro.familia;
  const vencidas = lista.filter((x) => pendente(estados[x.id], dia))
    .sort((a, b) => estados[a.id].proxima.localeCompare(estados[b.id].proxima) || estados[a.id].caixa - estados[b.id].caixa);
  const novas = lista.filter((x) => !estados[x.id])
    .sort((a, b) => prioridadeNova(b, frequentes) - prioridadeNova(a, frequentes));
  // No treino do dia: no máximo 2 por partida e 4 novas por habilidade, pra variar
  const escolhidas = [];
  const porPartida = {}, porGrupo = {};
  for (const x of [...vencidas, ...novas]) {
    if (escolhidas.length >= quantos) break;
    const nova = !estados[x.id];
    if (nova && (porPartida[x.gid] || 0) >= 2) continue;
    if (nova && !temFiltro && (porGrupo[x.grupo] || 0) >= 4) continue;
    porPartida[x.gid] = (porPartida[x.gid] || 0) + 1;
    porGrupo[x.grupo] = (porGrupo[x.grupo] || 0) + 1;
    escolhidas.push(x);
  }
  // Ainda sobrou espaço: completa sem os limites
  for (const x of novas) { if (escolhidas.length >= quantos) break; if (!escolhidas.includes(x)) escolhidas.push(x); }
  // Treino de um tema: se acabaram as novas, completa com as que voltam mais cedo
  if (temFiltro) {
    const resto = lista.filter((x) => estados[x.id] && !pendente(estados[x.id], dia) && !escolhidas.includes(x))
      .sort((a, b) => estados[a.id].proxima.localeCompare(estados[b.id].proxima));
    for (const x of resto) { if (escolhidas.length >= quantos) break; escolhidas.push(x); }
  }
  return escolhidas;
}

export function filtrar(exercicios, filtro = {}) {
  return exercicios.filter((x) =>
    (!filtro.grupo || x.grupo === filtro.grupo) &&
    (!filtro.tipo || x.tipo === filtro.tipo) &&
    (!filtro.familia || x.abertura?.familia === filtro.familia) &&
    (!filtro.fase || x.fase === filtro.fase));
}

// ---------- progresso ----------

const XP = { acerto: 10, ajuda: 4, erro: 1, dominada: 20 };
export const TITULOS = [
  [1, "Iniciante"], [3, "Aprendiz"], [5, "Jogador de clube"], [8, "Competidor"],
  [12, "Experiente"], [16, "Mestre da casa"], [20, "Lenda do tabuleiro"],
];

function xpDe(e) {
  return e.acertos * XP.acerto + (e.ajudas || 0) * XP.ajuda + e.erros * XP.erro + (e.caixa >= 4 ? XP.dominada : 0);
}

/** Nível a partir do XP. passo: quanto o primeiro nível custa (cresce a cada nível) */
export function nivel(xp, passo = 40) {
  let n = 1;
  const custo = (k) => (passo * k * (k - 1)) / 2; // XP total pra chegar no nível k
  while (xp >= custo(n + 1)) n++;
  const base = custo(n), prox = custo(n + 1);
  return { nivel: n, xp, base, prox, pct: Math.round(((xp - base) / (prox - base)) * 100) };
}

export function titulo(n) {
  let t = TITULOS[0][1];
  for (const [min, nome] of TITULOS) if (n >= min) t = nome;
  return t;
}

/** Tudo que a página de treino mostra */
export function resumoTreino(exercicios, estados, dia = hoje()) {
  const vazio = () => ({ total: 0, vistas: 0, acertos: 0, ajudas: 0, erros: 0, dominadas: 0, vencidas: 0, novas: 0, xp: 0 });
  const r = { ...vazio(), grupos: {}, tipos: {}, familias: {}, dias: {} };
  for (const g of Object.keys(GRUPOS)) r.grupos[g] = vazio();
  const somar = (alvo, e) => {
    alvo.vistas++;
    alvo.acertos += e.acertos; alvo.ajudas += e.ajudas || 0; alvo.erros += e.erros;
    alvo.xp += xpDe(e);
    if (e.caixa >= 4) alvo.dominadas++;
  };
  for (const x of exercicios) {
    const e = estados[x.id];
    const g = r.grupos[x.grupo];
    const chaveTipo = x.categoria === "mate" ? `mate${x.mateEm}` : x.livro ? "teoria" : x.tipo;
    const t = (r.tipos[chaveTipo] ||= { ...vazio(), grupo: x.grupo, nome: rotulo(x) });
    const f = x.abertura ? (r.familias[x.abertura.familia] ||= vazio()) : null;
    for (const alvo of [r, g, t, f]) if (alvo) alvo.total++;
    if (!e) { for (const alvo of [r, g, t, f]) if (alvo) alvo.novas++; continue; }
    for (const alvo of [r, g, t, f]) if (alvo) somar(alvo, e);
    if (pendente(e, dia)) { r.vencidas++; g.vencidas++; }
  }
  // Histórico por dia (de todas as posições, até as que não estão mais na lista)
  for (const e of Object.values(estados)) {
    for (const [d, res] of e.hist || []) {
      const D = (r.dias[d] ||= { n: 0, deCara: 0 });
      D.n++; if (res === 2) D.deCara++;
    }
  }
  r.feitosHoje = r.dias[dia]?.n || 0;
  r.sequencia = sequencia(r.dias, dia);
  r.melhorSequencia = melhorSequencia(r.dias);
  r.nivel = nivel(r.xp, 120);
  for (const g of Object.values(r.grupos)) g.nivel = nivel(g.xp);
  r.tentativas = r.acertos + r.ajudas + r.erros;
  r.medalhas = medalhas(r);
  return r;
}

// Dias seguidos treinando, terminando hoje (ou ontem, se ainda não treinou hoje)
function sequencia(dias, dia) {
  let d = dias[dia] ? dia : somarDias(dia, -1);
  let n = 0;
  while (dias[d]) { n++; d = somarDias(d, -1); }
  return { dias: n, hoje: !!dias[dia] };
}

function melhorSequencia(dias) {
  const lista = Object.keys(dias).sort();
  let melhor = 0, atual = 0, anterior = null;
  for (const d of lista) {
    atual = anterior && somarDias(anterior, 1) === d ? atual + 1 : 1;
    melhor = Math.max(melhor, atual);
    anterior = d;
  }
  return melhor;
}

// ---------- medalhas ----------
export const MEDALHAS = [
  { id: "primeiro", nome: "Primeiro lance", desc: "Faça o seu primeiro exercício.", meta: 1, valor: (r) => r.tentativas, icone: "peao" },
  { id: "olho", nome: "Olho rápido", desc: "Resolva 10 posições de primeira.", meta: 10, valor: (r) => r.acertos, icone: "olho" },
  { id: "aguia", nome: "Visão de águia", desc: "Resolva 50 posições de primeira.", meta: 50, valor: (r) => r.acertos, icone: "olho" },
  { id: "tatico", nome: "Tático", desc: "10 golpes de primeira.", meta: 10, valor: (r) => r.grupos.ataque.acertos, icone: "espada" },
  { id: "muralha", nome: "Muralha", desc: "10 perigos vistos de primeira.", meta: 10, valor: (r) => r.grupos.defesa.acertos, icone: "escudo" },
  { id: "cacador", nome: "Caçador de reis", desc: "5 mates de primeira.", meta: 5, valor: (r) => r.grupos.mate.acertos, icone: "coroa" },
  { id: "biblioteca", nome: "Rato de biblioteca", desc: "10 lances de teoria de primeira.", meta: 10, valor: (r) => r.grupos.abertura.acertos, icone: "livro" },
  { id: "fixou", nome: "Fixou", desc: "Domine 10 posições.", meta: 10, valor: (r) => r.dominadas, icone: "estrela" },
  { id: "elefante", nome: "Memória de elefante", desc: "Domine 50 posições.", meta: 50, valor: (r) => r.dominadas, icone: "estrela" },
  { id: "constancia", nome: "Constância", desc: "Treine 3 dias seguidos.", meta: 3, valor: (r) => r.melhorSequencia, icone: "chama" },
  { id: "semana", nome: "Semana inteira", desc: "Treine 7 dias seguidos.", meta: 7, valor: (r) => r.melhorSequencia, icone: "chama" },
  { id: "perfeito", nome: "Dia perfeito", desc: "Faça 10 posições num dia, todas de primeira.", meta: 1,
    valor: (r) => Object.values(r.dias).filter((d) => d.n >= 10 && d.deCara === d.n).length, icone: "raio" },
  { id: "cem", nome: "Cem posições", desc: "Faça 100 exercícios.", meta: 100, valor: (r) => r.tentativas, icone: "trofeu" },
];

function medalhas(r) {
  return MEDALHAS.map((m) => {
    const v = m.valor(r);
    return { ...m, atual: Math.min(v, m.meta), ganhou: v >= m.meta };
  });
}
