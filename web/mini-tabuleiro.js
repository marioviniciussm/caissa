// Tabuleiro pequeno, só pra mostrar (sem arrastar peças): usado na galeria de brilhantes.
// Usa o mesmo tema de tabuleiro e o mesmo jogo de peças escolhidos em Aparência.
import { Chess } from "./lib/chess.js";
import { imagemPeca, imagemTema, prefs } from "./prefs.js";

const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/**
 * fen: posição ANTES do lance; uci: o lance (mostra a posição depois dele, com as casas destacadas)
 * opcoes: { lado: "w" | "b" (quem fica embaixo), selo: { simbolo, cor } }
 */
export function miniTabuleiro(fen, uci, opcoes = {}) {
  let pos = fen;
  try {
    const c = new Chess(fen);
    // análises antigas não guardavam o lance em UCI: acha pelo SAN
    const m = uci ? c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }) : opcoes.san ? c.move(opcoes.san) : null;
    if (m && !uci) uci = m.from + m.to;
    pos = c.fen();
  } catch (e) {}
  const p = prefs();
  const conjunto = p.pecas || "cburnett";
  const linhas = pos.split(" ")[0].split("/");
  const brancasEmbaixo = (opcoes.lado || "w") === "w";
  const de = uci ? uci.slice(0, 2) : "", para = uci ? uci.slice(2, 4) : "";

  let casas = "";
  for (let lin = 0; lin < 8; lin++) {
    const r = brancasEmbaixo ? lin : 7 - lin; // linha do FEN (0 = 8ª fileira)
    const cols = [];
    for (const ch of linhas[r]) {
      if (/\d/.test(ch)) for (let k = 0; k < +ch; k++) cols.push(null);
      else cols.push(ch);
    }
    for (let col = 0; col < 8; col++) {
      const f = brancasEmbaixo ? col : 7 - col;
      const nome = "abcdefgh"[f] + (8 - r);
      const peca = cols[f];
      const marca = nome === de || nome === para ? " marcada" : "";
      const img = peca ? `<img src="${imagemPeca(conjunto, (peca === peca.toUpperCase() ? "w" : "b") + peca.toUpperCase())}" alt="">` : "";
      const selo = nome === para && opcoes.selo ? `<span class="mini-selo" style="--c:${opcoes.selo.cor}">${esc(opcoes.selo.simbolo)}</span>` : "";
      casas += `<span class="mini-casa${marca}">${img}${selo}</span>`;
    }
  }
  return `<div class="mini-tab" style="background-image:${imagemTema(p.tema)}">${casas}</div>`;
}
