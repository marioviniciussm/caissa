// Motor de análise: Stockfish 19 (versão lite) rodando dentro do navegador.
import { Chess } from "./lib/chess.js";
import { narrar } from "./narrador.js";

import { REGRAS, chanceBrancas, classificarPartida, ruim } from "./classificar.js";
import { carregarAberturas } from "./aberturas.js";
export { CLASSES, ORDEM_CLASSES, PLURAIS, RUINS, ruim, bom, chanceBrancas, precisaoLance, classificarPartida, REGRAS } from "./classificar.js";

export const PROFUNDIDADES = { rapida: 12, normal: 15, profunda: 18 };
// Lances de teoria (que estão na base de aberturas) não precisam de análise funda: são classificados como "Livro" de qualquer jeito
const PROF_LIVRO = 10;

// No computador, duas análises de posição rodam ao mesmo tempo (cada uma com metade dos núcleos).
// Com profundidade fixa isso rende mais do que dar todos os núcleos pra uma só.
// No celular fica uma só: esquenta, gasta bateria e o navegador corta a velocidade.
const NUCLEOS = navigator.hardwareConcurrency || 2;
const CELULAR = /android|iphone|ipad|ipod|mobile/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && matchMedia("(pointer: coarse)").matches);
const PARALELO = CELULAR || NUCLEOS < 4 ? 1 : 2;

// ---------- conversa com o Stockfish ----------
class Motor {
  constructor(maxThreads = 4, divisor = 1) { this.worker = null; this.ouvintes = []; this.pronto = null; this.fila = Promise.resolve(); this.maxThreads = maxThreads; this.divisor = divisor; this.geracao = 0; this.buscando = null; }

  threads() {
    if (self.crossOriginIsolated !== true) return 1;
    return Math.max(1, Math.min(Math.floor((NUCLEOS - 1) / this.divisor), this.maxThreads));
  }

  iniciar() {
    if (this.pronto) return this.pronto;
    // Com várias "threads" fica mais rápido. Precisa do isolamento que o servidor liga.
    const multi = self.crossOriginIsolated === true;
    this.versao = "Stockfish 19 lite";
    this.worker = new Worker(multi ? "lib/stockfish-19-lite.js" : "lib/stockfish-19-lite-single.js");
    this.worker.onmessage = (e) => {
      const linha = typeof e.data === "string" ? e.data : "";
      this.ouvintes.slice().forEach((f) => f(linha));
    };
    this.pronto = (async () => {
      await this._ate("uci", (l) => l === "uciok");
      if (multi) this._enviar(`setoption name Threads value ${this.threads()}`);
      this._enviar(`setoption name Hash value ${Math.round(64 / this.divisor)}`);
      await this._ate("isready", (l) => l === "readyok");
    })();
    return this.pronto;
  }

  _enviar(cmd) { this.worker.postMessage(cmd); }

  _ate(cmd, fim, cadaLinha) {
    return new Promise((ok) => {
      const f = (l) => {
        if (cadaLinha) cadaLinha(l);
        if (fim(l)) { this.ouvintes = this.ouvintes.filter((x) => x !== f); ok(l); }
      };
      this.ouvintes.push(f);
      this._enviar(cmd);
    });
  }

  async novaPartida() {
    await this.iniciar();
    this._enviar("ucinewgame");
    await this._ate("isready", (l) => l === "readyok");
  }

  async avaliar(fen, profundidade) {
    await this.iniciar();
    this._enviar("position fen " + fen);
    let info = null;
    const fim = await this._ate(`go depth ${profundidade}`, (l) => l.startsWith("bestmove"), (l) => {
      if (l.startsWith("info") && l.includes(" score ") && l.includes(" pv ") && !l.includes("bound")) info = l;
    });
    const melhor = fim.split(" ")[1];
    const r = { cp: null, mate: null, melhor: melhor && melhor !== "(none)" ? melhor : null, pv: [] };
    if (info) {
      const s = info.match(/score (cp|mate) (-?\d+)/);
      if (s) r[s[1] === "cp" ? "cp" : "mate"] = parseInt(s[2], 10);
      r.pv = info.split(" pv ")[1].trim().split(/\s+/);
    }
    return r;
  }

  /**
   * Análise ao vivo: chama aoAtualizar(linhas, profundidade) a cada melhora.
   * Cada linha: { cp, mate (do ponto de vista das brancas), pv: [uci...] }.
   * Chamar de novo (ou parar()) cancela a anterior. Devolve as linhas finais.
   */
  async vivo(fen, multipv, profundidade, aoAtualizar) {
    await this.iniciar();
    const minha = ++this.geracao;
    if (this.buscando) { this._enviar("stop"); await this.buscando; }
    if (minha !== this.geracao) return null;
    const sinal = fen.split(" ")[1] === "w" ? 1 : -1;
    const linhas = [];
    this._enviar(`setoption name MultiPV value ${multipv}`);
    this._enviar("position fen " + fen);
    this.buscando = this._ate(`go depth ${profundidade}`, (l) => l.startsWith("bestmove"), (l) => {
      if (!l.startsWith("info") || !l.includes(" pv ") || l.includes("bound")) return;
      const s = l.match(/score (cp|mate) (-?\d+)/);
      if (!s) return;
      const k = parseInt((l.match(/multipv (\d+)/) || [0, 1])[1], 10);
      const prof = parseInt((l.match(/ depth (\d+)/) || [0, 0])[1], 10);
      const v = parseInt(s[2], 10) * sinal;
      linhas[k - 1] = { cp: s[1] === "cp" ? v : null, mate: s[1] === "mate" ? v : null, pv: l.split(" pv ")[1].trim().split(/\s+/), prof };
      if (minha === this.geracao && aoAtualizar) aoAtualizar(linhas.filter(Boolean), prof);
    });
    await this.buscando;
    this.buscando = null;
    return minha === this.geracao ? linhas.filter(Boolean) : null;
  }

  parar() {
    this.geracao++;
    if (this.buscando) this._enviar("stop");
  }
}

export const motor = new Motor(4, PARALELO); // análise das partidas (fila)
const motores = [motor];
for (let k = 1; k < PARALELO; k++) motores.push(new Motor(4, PARALELO));
export const motorVivo = new Motor(2);        // exploração no tabuleiro

/** Como a análise roda neste aparelho (pra mostrar na tela de Conta) */
export function infoMotor() {
  return { isolado: self.crossOriginIsolated === true, paralelo: PARALELO, threads: motor.threads(), nucleos: NUCLEOS, celular: CELULAR };
}

// ---------- contas ----------

function fase(fen, ply) {
  const pecas = fen.split(" ")[0];
  const valor = { q: 9, r: 5, b: 3, n: 3 };
  let material = 0;
  for (const c of pecas.toLowerCase()) material += valor[c] || 0;
  if (material <= 26) return "final";
  return ply < 24 ? "abertura" : "meio";
}

export function relogios(pgn) {
  const lista = [];
  for (const m of pgn.matchAll(/\[%clk (\d+):(\d+):(\d+(?:\.\d+)?)\]/g)) {
    lista.push(+m[1] * 3600 + +m[2] * 60 + parseFloat(m[3]));
  }
  return lista;
}

function lanceSan(fen, uci) {
  try {
    const c = new Chess(fen);
    return c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san;
  } catch (e) { return uci; }
}

function linhaSan(fen, pv, limite = 6) {
  const c = new Chess(fen);
  const sans = [];
  for (const uci of pv.slice(0, limite)) {
    try { sans.push(c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san); }
    catch (e) { break; }
  }
  return sans;
}

function avaliacaoFinal(c) {
  if (c.isCheckmate()) return { cp: c.turn() === "w" ? -10000 : 10000, mate: 0 };
  return { cp: 0, mate: null };
}

// Lê o PGN e devolve os lances (com a posição antes de cada um)
export function lerPartida(pgn) {
  const c = new Chess();
  c.loadPgn(pgn);
  const lances = c.history({ verbose: true });
  const fens = [lances.length ? lances[0].before : c.fen(), ...lances.map((m) => m.after)];
  return { lances, fens };
}

// ---------- análise completa de uma partida ----------
// Só uma análise por vez: as próximas esperam na fila.
// ---------- Análise pela metade ----------
// O que já foi calculado fica guardado neste aparelho a cada poucas posições. Se a página fechar,
// o celular matar a aba ou a pessoa cancelar, a próxima análise da mesma partida continua dali.
const PARCIAL = "caissa-parcial|";
function chaveParcial(partida, prof) { return `${PARCIAL}${partida.id || partida.pgn.length}|${prof}`; }
function lerParcial(partida, prof, n) {
  try {
    const d = JSON.parse(localStorage.getItem(chaveParcial(partida, prof)));
    if (d && d.n === n && Array.isArray(d.avals)) return d;
  } catch (e) {}
  return null;
}
function guardarParcial(partida, prof, n, avals, melhores) {
  try {
    localStorage.setItem(chaveParcial(partida, prof), JSON.stringify({ n, t: Date.now(), avals, melhores }));
    // guarda no máximo 6 partidas pela metade (as mais recentes)
    const chaves = Object.keys(localStorage).filter((k) => k.startsWith(PARCIAL));
    if (chaves.length > 6) {
      const velhas = chaves.map((k) => { try { return [k, JSON.parse(localStorage.getItem(k)).t || 0]; } catch (e) { return [k, 0]; } })
        .sort((a, b) => a[1] - b[1]).slice(0, chaves.length - 6);
      velhas.forEach(([k]) => localStorage.removeItem(k));
    }
  } catch (e) {}
}
function apagarParcial(partida, prof) { try { localStorage.removeItem(chaveParcial(partida, prof)); } catch (e) {} }

export function analisarPartida(partida, profundidade, aoProgresso, cancelado = () => false) {
  const tarefa = motor.fila.then(() => _analisar(partida, profundidade, aoProgresso, cancelado));
  motor.fila = tarefa.catch(() => {});
  return tarefa;
}

async function _analisar(partida, profundidade, aoProgresso, cancelado) {
  const { lances, fens } = lerPartida(partida.pgn);
  const clk = relogios(partida.pgn);
  const tabela = await carregarAberturas();

  // Quantos lances do começo são teoria (posição depois do lance está na base, sem interrupção)
  const epd = (f) => f.split(" ").slice(0, 4).join(" ");
  let livro = 0;
  while (livro < lances.length && tabela[epd(fens[livro + 1])]) livro++;
  const profDe = (i) => (i < livro ? Math.min(PROF_LIVRO, profundidade) : profundidade);

  // Divide as posições em blocos seguidos, um por motor (posições vizinhas aproveitam o que o motor já calculou)
  const peso = (i) => (i < livro ? 0.2 : 1);
  const total = fens.reduce((s, _, i) => s + peso(i), 0);
  const blocos = [];
  let inicio = 0, acumulado = 0;
  for (let m = 0; m < motores.length; m++) {
    const alvo = (total * (m + 1)) / motores.length;
    let fim = inicio;
    while (fim < fens.length && (m === motores.length - 1 || acumulado + peso(fim) / 2 <= alvo)) { acumulado += peso(fim); fim++; }
    blocos.push([inicio, fim]);
    inicio = fim;
  }

  const avals = new Array(fens.length).fill(null);
  const melhores = new Array(fens.length).fill(null);
  const pronta = new Array(fens.length).fill(false);
  const antes = lerParcial(partida, profundidade, fens.length);
  if (antes) antes.avals.forEach((a, i) => { if (a) { avals[i] = a; melhores[i] = antes.melhores[i] ?? null; pronta[i] = true; } });
  let feitas = pronta.filter(Boolean).length;
  let desdeGuardar = 0;
  const guardar = () => { desdeGuardar = 0; guardarParcial(partida, profundidade, fens.length, avals, melhores); };
  if (feitas && aoProgresso) aoProgresso(feitas, fens.length);
  // allSettled: se cancelar, espera os dois motores pararem antes de liberar a próxima partida
  const fins = await Promise.allSettled(blocos.map(async ([de, ate], m) => {
    if (de >= ate) return;
    const mt = motores[m];
    await mt.novaPartida();
    for (let i = de; i < ate; i++) {
      if (pronta[i]) continue;
      if (cancelado()) throw new Error("cancelado");
      const pos = new Chess(fens[i]);
      if (pos.isGameOver()) {
        avals[i] = avaliacaoFinal(pos);
        melhores[i] = null;
      } else {
        const r = await mt.avaliar(fens[i], profDe(i));
        const sinal = fens[i].split(" ")[1] === "w" ? 1 : -1; // Stockfish fala do ponto de vista de quem joga
        avals[i] = { cp: r.cp == null ? null : r.cp * sinal, mate: r.mate == null ? null : r.mate * sinal };
        if (avals[i].cp == null && avals[i].mate == null) avals[i].cp = 0;
        melhores[i] = r.melhor ? { uci: r.melhor, pv: r.pv } : null;
      }
      pronta[i] = true;
      feitas++;
      if (++desdeGuardar >= 4) guardar();
      if (aoProgresso) aoProgresso(feitas, fens.length);
    }
  }));
  const falhou = fins.find((f) => f.status === "rejected");
  if (falhou) { guardar(); throw falhou.reason; }
  apagarParcial(partida, profundidade);

  const meuLado = partida.cor === "brancas" ? "w" : "b";
  const saida = lances.map((m, i) => {
    const melhor = melhores[i];
    return {
      san: m.san,
      uci: m.from + m.to + (m.promotion || ""),
      cor: m.color,
      fen: fens[i],
      melhor: melhor ? melhor.uci : null,
      melhor_san: melhor ? lanceSan(fens[i], melhor.uci) : null,
      linha: melhor ? linhaSan(fens[i], melhor.pv) : [],
      fase: fase(fens[i], i),
      relogio: clk[i] ?? null,
    };
  });
  const resultado = { versao: 3, motor: motor.versao, profundidade, meu_lado: meuLado, avals, lances: saida };
  // Classe de cada lance, contagem e precisão (classificar.js)
  classificarPartida(resultado, await carregarAberturas());
  // Tipo de cada erro (peça sem defesa, garfo...): base das estatísticas de padrões
  resultado.lances.forEach((l, i) => {
    try { l.tipo = ruim(l.classe) ? narrar(resultado, i).tipo : null; } catch (e) { l.tipo = null; }
  });
  return resultado;
}

/**
 * Análise feita com regras antigas de classificação: reclassifica a partir das
 * avaliações guardadas (sem rodar o motor). Devolve true se mudou (aí vale salvar).
 */
export async function atualizarAnalise(a) {
  if (!a || !a.lances || !a.avals || a.regras === REGRAS) return false;
  const antes = a.lances.map((l) => l.classe);
  classificarPartida(a, await carregarAberturas());
  // O tipo do erro (garfo, peça solta...) é caro de calcular: mantém o que já tinha,
  // e os lances que viraram erro agora ficam pra calcular quando alguém precisar
  a.lances.forEach((l, i) => {
    if (!ruim(l.classe)) l.tipo = null;
    else if (!ruim(antes[i])) delete l.tipo;
  });
  return true;
}

// Texto da avaliação, do ponto de vista das brancas (ex: +1.3, -0.4, M3, #)
export function textoAval(a) {
  if (!a) return "";
  if (a.mate === 0) return "#";
  if (a.mate != null) return (a.mate > 0 ? "M" : "-M") + Math.abs(a.mate);
  const v = a.cp / 100;
  return (v > 0 ? "+" : "") + v.toFixed(1);
}
