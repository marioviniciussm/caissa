// Classificação dos lances e precisão da partida.
// Tudo sai das avaliações já guardadas na análise, então dá pra reclassificar
// análises antigas sem rodar o Stockfish de novo.
//
// Faixas (chance de vitória perdida, 0 a 100), as mesmas que o Chess.com divulga:
//   Melhor (o lance do motor), Ótimo < 2, Bom < 5, Imprecisão < 10, Erro < 20, Erro grave >= 20
// Mais: Livro (lance de teoria), Brilhante (sacrifício que é o melhor lance) e
// Chance perdida (o adversário errou e você não aproveitou, ou deixou passar um mate).
// Precisão da partida: o método do Lichess (média ponderada pela volatilidade + média harmônica).
import { Chess } from "./lib/chess.js";

export const REGRAS = 4; // sobe quando a regra de classificação muda

export const CLASSES = {
  brilhante:      { nome: "Brilhante",      simbolo: "!!", cor: "#26C2CF" },
  melhor:         { nome: "Melhor",         simbolo: "★",  cor: "#78B843" },
  livro:          { nome: "Livro",          simbolo: "≡",  cor: "#B08A63" },
  otimo:          { nome: "Ótimo",          simbolo: "!",  cor: "#4FB3A9" },
  bom:            { nome: "Bom",            simbolo: "✓",  cor: "#8FB35A" },
  imprecisao:     { nome: "Imprecisão",     simbolo: "?!", cor: "#E0B44C" },
  erro:           { nome: "Erro",           simbolo: "?",  cor: "#E5823A" },
  chance_perdida: { nome: "Chance perdida", simbolo: "✕",  cor: "#E0675E" },
  erro_grave:     { nome: "Erro grave",     simbolo: "??", cor: "#D9534F" },
};
export const ORDEM_CLASSES = ["brilhante", "melhor", "livro", "otimo", "bom", "imprecisao", "erro", "chance_perdida", "erro_grave"];
export const PLURAIS = {
  brilhante: "brilhantes", melhor: "melhores lances", livro: "lances de livro", otimo: "ótimos", bom: "bons",
  imprecisao: "imprecisões", erro: "erros", chance_perdida: "chances perdidas", erro_grave: "erros graves",
};
/** Lances que contam como erro (aparecem em "Seus erros", no treino e no relatório) */
export const RUINS = ["imprecisao", "erro", "chance_perdida", "erro_grave"];
export const ruim = (classe) => RUINS.includes(classe);
/** Lances bons, sem nada a corrigir */
export const bom = (classe) => !RUINS.includes(classe);

// Chance de vitória (0 a 100) do ponto de vista das brancas. Mesma fórmula do Lichess.
export function chanceBrancas(a) {
  if (!a) return 50;
  if (a.mate != null && a.mate !== 0) return a.mate > 0 ? 100 : 0;
  if (a.mate === 0) return a.cp > 0 ? 100 : a.cp < 0 ? 0 : 50;
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * a.cp)) - 1);
}

/** Precisão de um lance a partir da chance perdida (fórmula do Lichess) */
export function precisaoLance(perda) {
  return Math.max(0, Math.min(100, 103.1668100711649 * Math.exp(-0.04354415386753951 * perda) - 3.166924740191411 + 1));
}

const VALOR = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const epd = (fen) => fen.split(" ").slice(0, 4).join(" ");

function mateDe(av, cor) {
  if (!av || av.mate == null || av.mate === 0) return 0;
  const n = cor === "w" ? av.mate : -av.mate;
  return n > 0 ? n : 0;
}

// Sacrifício: a peça que mexeu fica onde pode ser capturada com perda de material
function sacrificio(fenAntes, l) {
  let c, m;
  try { c = new Chess(fenAntes); m = c.move(l.san); } catch (e) { return false; }
  if (m.piece === "p" || m.piece === "k" || m.promotion) return false;
  const valor = VALOR[m.piece];
  if (m.captured && VALOR[m.captured] >= valor - 1) return false; // troca, não sacrifício
  const inimigo = m.color === "w" ? "b" : "w";
  let atacantes = [], defensores = [];
  try { atacantes = c.attackers(m.to, inimigo); defensores = c.attackers(m.to, m.color); } catch (e) { return false; }
  if (!atacantes.length) return false;
  const menor = Math.min(...atacantes.map((s) => VALOR[c.get(s)?.type] ?? 9).map((v) => v || 100));
  const ganho = defensores.length ? valor - menor : valor;
  return ganho - (m.captured ? VALOR[m.captured] : 0) >= 2;
}

/**
 * Reclassifica a análise inteira (muda ela mesma e devolve).
 * tabela: base de aberturas (EPD -> [eco, nome]); sem ela não marca Livro.
 */
export function classificarPartida(a, tabela = null) {
  const n = a.lances.length;
  const wp = a.avals.map(chanceBrancas);
  let noLivro = !!tabela;
  const contagem = { w: {}, b: {} };
  ORDEM_CLASSES.forEach((k) => { contagem.w[k] = 0; contagem.b[k] = 0; });

  a.lances.forEach((l, i) => {
    const C = l.cor;
    const antes = C === "w" ? wp[i] : 100 - wp[i];
    const depois = C === "w" ? wp[i + 1] : 100 - wp[i + 1];
    const perda = Math.max(0, antes - depois);
    l.perda = Math.round(perda * 10) / 10;

    // Livro: enquanto todas as posições até aqui estão na base de aberturas
    let fenDepois = a.lances[i + 1]?.fen;
    if (!fenDepois && noLivro) { try { const c = new Chess(l.fen); c.move(l.san); fenDepois = c.fen(); } catch (e) {} }
    if (noLivro && !(fenDepois && tabela[epd(fenDepois)])) noLivro = false;

    let unico = false;
    try { unico = new Chess(l.fen).moves().length === 1; } catch (e) {}
    let classe;
    if (noLivro) classe = "livro";
    else if (l.uci === l.melhor || unico) classe = "melhor";
    else if (perda < 2) classe = "otimo";
    else if (perda < 5) classe = "bom";
    else if (perda < 10) classe = "imprecisao";
    else if (perda < 20) classe = "erro";
    else classe = "erro_grave";

    // Brilhante: o melhor lance (ou quase) é um sacrifício, sem a partida já estar decidida
    if ((classe === "melhor" || classe === "otimo") && antes > 20 && antes < 95 && depois >= 45 && sacrificio(l.fen, l)) classe = "brilhante";

    // Chance perdida: ele tinha acabado de errar (ou havia mate) e você deixou passar
    if (["imprecisao", "erro", "erro_grave"].includes(classe)) {
      const anterior = i > 0 ? a.lances[i - 1] : null;
      const eleErrou = anterior && anterior.perda >= 10;
      const tinhaMate = mateDe(a.avals[i], C) && !mateDe(a.avals[i + 1], C);
      if ((eleErrou && perda >= 8) || (tinhaMate && perda >= 5)) classe = "chance_perdida";
    }
    l.classe = classe;
    contagem[C][classe]++;
  });

  a.precisao = precisaoPartida(a, wp);
  const outro = a.meu_lado === "w" ? "b" : "w";
  a.contagem = { eu: contagem[a.meu_lado], adv: contagem[outro] };
  a.regras = REGRAS;
  return a;
}

// ---------- precisão da partida (método do Lichess) ----------
const desvio = (xs) => {
  const m = xs.reduce((s, x) => s + x, 0) / xs.length;
  return Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / xs.length);
};

function precisaoPartida(a, wp) {
  const n = a.lances.length;
  if (!n) return { eu: null, adv: null };
  const janela = Math.max(2, Math.min(8, Math.floor(n / 10)));
  const janelas = [];
  for (let k = 0; k < Math.min(janela, wp.length) - 2; k++) janelas.push(wp.slice(0, janela));
  for (let k = 0; k + janela <= wp.length; k++) janelas.push(wp.slice(k, k + janela));
  const pesos = janelas.map((j) => Math.max(0.5, Math.min(12, desvio(j))));
  const por = { w: [], b: [] };
  a.lances.forEach((l, i) => {
    const prec = precisaoLance(l.perda);
    por[l.cor].push({ prec, peso: pesos[i] ?? 1 });
  });
  const calc = (xs) => {
    if (!xs.length) return null;
    const pond = xs.reduce((s, x) => s + x.prec * x.peso, 0) / xs.reduce((s, x) => s + x.peso, 0);
    const harm = xs.length / xs.reduce((s, x) => s + 1 / Math.max(x.prec, 10), 0); // piso: um lance só não zera a partida
    return Math.round(((pond + harm) / 2) * 10) / 10;
  };
  const outro = a.meu_lado === "w" ? "b" : "w";
  return { eu: calc(por[a.meu_lado]), adv: calc(por[outro]) };
}
