// Explica, em português simples, por que um lance foi bom ou ruim.
// Usa a análise salva (melhor lance e a resposta do adversário) e olha o tabuleiro
// pra achar o motivo: mate, peça sem defesa, garfo, troca ruim, material...
// Também devolve o "tipo" do erro, que alimenta as estatísticas de padrões.
import { Chess } from "./lib/chess.js";
import { chanceBrancas } from "./analise.js";

export const VALOR = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
export const NOME = { p: "peão", n: "cavalo", b: "bispo", r: "torre", q: "dama", k: "rei" };
export const ART = { p: "o", n: "o", b: "o", r: "a", q: "a", k: "o" };

export const TIPOS = {
  mate_permitido: "Permitiu xeque-mate",
  mate_perdido: "Não viu o xeque-mate",
  peca_sem_defesa: "Peça deixada sem defesa",
  peca_atacada: "Peça atacada por peça menor",
  garfo_sofrido: "Caiu num garfo",
  garfo_perdido: "Não viu um garfo",
  captura_perdida: "Não capturou peça solta",
  troca_ruim: "Troca ruim",
  material_perdido: "Perdeu material na sequência",
  ganho_perdido: "Perdeu chance de ganhar material",
  ameaca_ignorada: "Não viu a ameaça do adversário",
  cravada: "Caiu numa cravada",
  descoberto: "Caiu num ataque descoberto",
  posicional: "Piorou a posição",
};

const peca = (p, sq) => `${ART[p.type]} ${NOME[p.type]}${sq ? " em " + sq : ""}`;

function quanto(n) {
  n = Math.round(n);
  if (n >= 9) return "o equivalente a uma dama";
  if (n >= 5) return "o equivalente a uma torre";
  if (n >= 3) return "uma peça";
  if (n === 2) return "dois peões";
  return "um peão";
}

export function saldo(c, cor) {
  let s = 0;
  for (const linha of c.board()) for (const p of linha) {
    if (p) s += (p.color === cor ? 1 : -1) * VALOR[p.type];
  }
  return s;
}

export function jogar(fen, sans, max = 8) {
  const c = new Chess(fen);
  const feitos = [];
  for (const san of (sans || []).slice(0, max)) {
    try { feitos.push(c.move(san)); } catch (e) { break; }
  }
  return { c, feitos };
}

// Material ganho (ou perdido, se negativo) por `cor` ao jogar a sequência.
// Para numa posição "calma" (último lance sem captura) pra não contar troca pela metade.
export function linhaCalma(fen, sans, cor) {
  const ini = saldo(new Chess(fen), cor);
  const { c, feitos } = jogar(fen, sans, 8);
  let n = feitos.length;
  let fim = saldo(c, cor);
  if (n > 1 && feitos[n - 1].captured) {
    // a última captura pode ter retomada fora da linha: usa o saldo antes dela, se for menor
    const antes = saldo(jogar(fen, sans.slice(0, n - 1), 8).c, cor);
    if (antes < fim) { fim = antes; n--; }
  }
  return { delta: fim - ini, n };
}

export function ganhoNaLinha(fen, sans, cor) { return linhaCalma(fen, sans, cor).delta; }

// Diz o que cada lado capturou na sequência, cortando o que se anula (ex: dama por dama)
export function balanco(fen, sans, cor) {
  const { n } = linhaCalma(fen, sans, cor);
  const { feitos } = jogar(fen, sans.slice(0, n), 8);
  const ganhou = [], perdeu = [];
  for (const m of feitos) {
    if (!m.captured) continue;
    (m.color === cor ? ganhou : perdeu).push(m.captured);
  }
  for (let i = ganhou.length - 1; i >= 0; i--) {
    const j = perdeu.indexOf(ganhou[i]);
    if (j >= 0) { perdeu.splice(j, 1); ganhou.splice(i, 1); }
  }
  return { ganhou, perdeu };
}

export function nomesPecas(tipos) {
  const contagem = {};
  tipos.forEach((t) => { contagem[t] = (contagem[t] || 0) + 1; });
  const plural = { p: "peões", n: "cavalos", b: "bispos", r: "torres", q: "damas" };
  const um = { p: "um peão", n: "um cavalo", b: "um bispo", r: "uma torre", q: "a dama" };
  const partes = Object.keys(contagem).sort((a, b) => VALOR[b] - VALOR[a])
    .map((t) => contagem[t] === 1 ? um[t] : `${contagem[t] === 2 ? "dois" : contagem[t]} ${plural[t]}`);
  return partes.length > 1 ? partes.slice(0, -1).join(", ") + " e " + partes[partes.length - 1] : partes[0];
}

// "perde um cavalo e ganha só um peão" / "perde a dama"
export function textoPerda(fen, sans, cor, perda) {
  const { ganhou, perdeu } = balanco(fen, sans, cor);
  const v = (ts) => ts.reduce((a, t) => a + VALOR[t], 0);
  if (!perdeu.length || v(ganhou) >= v(perdeu)) return `perde ${quanto(-perda)}`;
  return `perde ${nomesPecas(perdeu)}` + (ganhou.length ? ` e ganha só ${nomesPecas(ganhou)}` : "");
}

export function textoGanho(fen, sans, cor, ganho) {
  const { ganhou, perdeu } = balanco(fen, sans, cor);
  const v = (ts) => ts.reduce((a, t) => a + VALOR[t], 0);
  if (!ganhou.length || v(perdeu) >= v(ganhou)) return `ganharia ${quanto(ganho)}`;
  return `ganharia ${nomesPecas(ganhou)}` + (perdeu.length ? ` (entregando ${nomesPecas(perdeu)})` : "");
}

export function defendida(c, sq, cor) {
  try { return c.attackers(sq, cor).length > 0; } catch (e) { return false; }
}

// Peças inimigas que a peça em `sq` ataca e que valem a pena (rei, maiores, ou soltas)
export function alvos(c, sq) {
  const atacante = c.get(sq);
  if (!atacante) return [];
  const inimigo = atacante.color === "w" ? "b" : "w";
  const lista = [];
  for (const linha of c.board()) for (const p of linha) {
    if (!p || p.color !== inimigo) continue;
    let ataca = false;
    try { ataca = c.attackers(p.square, atacante.color).includes(sq); } catch (e) {}
    if (!ataca) continue;
    const vale = p.type === "k" || VALOR[p.type] > VALOR[atacante.type] ||
      (VALOR[p.type] >= 3 && !defendida(c, p.square, inimigo));
    if (vale) lista.push(p);
  }
  // rei primeiro, depois as mais valiosas
  return lista.sort((a, b) => (b.type === "k") - (a.type === "k") || VALOR[b.type] - VALOR[a.type]);
}

export function listaPecas(ps) {
  const nomes = ps.slice(0, 3).map((p) => peca(p, p.square));
  return nomes.length > 1 ? nomes.slice(0, -1).join(", ") + " e " + nomes[nomes.length - 1] : nomes[0];
}

// "15. Cf3 Cc6 16. Bc4" a partir da posição
export function numerar(fen, sans) {
  const partes = fen.split(" ");
  let n = parseInt(partes[5], 10) || 1;
  let vez = partes[1];
  let txt = "";
  sans.forEach((san, i) => {
    if (vez === "w") txt += `${n}. ${san} `;
    else txt += (i === 0 ? `${n}... ` : "") + `${san} `, n++;
    vez = vez === "w" ? "b" : "w";
  });
  return txt.trim();
}

export function chancePara(cor, av) {
  const ch = chanceBrancas(av);
  return cor === "w" ? ch : 100 - ch;
}

export function matePara(cor, av) {
  if (!av || av.mate == null || av.mate === 0) return 0;
  const n = cor === "w" ? av.mate : -av.mate;
  return n > 0 ? n : 0;
}

/**
 * Explica o lance i da análise.
 * Devolve { textos: [...], tipo, linhaMelhor: [sans], linhaResposta: [sans] }
 */
export function explicar(analise, i) {
  const l = analise.lances[i];
  const prox = analise.lances[i + 1] || null;
  const avAntes = analise.avals[i], avDepois = analise.avals[i + 1];
  const C = l.cor, O = C === "w" ? "b" : "w";
  const eu = C === analise.meu_lado;
  const Voce = eu ? "Você" : "O adversário";
  const voce = eu ? "você" : "o adversário";
  const adv = eu ? "o adversário" : "você";
  const Adv = eu ? "O adversário" : "Você";
  const textos = [];
  let tipo = null;

  const fenDepois = prox ? prox.fen : jogar(l.fen, [l.san]).c.fen();
  const linhaResposta = prox ? prox.linha || [] : [];
  const linhaMelhor = l.linha || [];
  const ruim = ["imprecisao", "erro", "chance_perdida", "erro_grave"].includes(l.classe);

  const cAntes = new Chess(l.fen);
  let jogado = null;
  try { jogado = new Chess(l.fen).move(l.san); } catch (e) {}

  // ---------- lances bons ----------
  if (!ruim) {
    if (l.san.includes("#")) textos.push("Xeque-mate!");
    else if (jogado) {
      const depois = new Chess(fenDepois);
      const a = alvos(depois, jogado.to);
      if (a.length >= 2 && ["otimo", "melhor", "brilhante"].includes(l.classe)) textos.push(`Garfo! ${ART[jogado.piece] === "a" ? "A" : "O"} ${NOME[jogado.piece]} ataca ${listaPecas(a)} ao mesmo tempo.`);
      else if (jogado.captured && !defendida(cAntes, jogado.to, O)) textos.push(`Captura ${ART[jogado.captured]} ${NOME[jogado.captured]} que estava sem defesa.`);
      const mm = matePara(C, avDepois);
      if (mm && !l.san.includes("#")) textos.push(`Agora tem xeque-mate em ${mm}.`);
    }
    if (!textos.length) {
      if (l.uci === l.melhor) textos.push("Melhor lance da posição.");
      else if (l.classe === "otimo") textos.push("Tão bom quanto o melhor lance.");
      else textos.push(`Lance razoável. ${l.melhor_san ? `O mais preciso era ${l.melhor_san}.` : ""}`.trim());
    }
    return { textos, tipo: null, linhaMelhor, linhaResposta };
  }

  // ---------- lances ruins ----------
  const mateDepois = matePara(O, avDepois);
  const mateAntes = matePara(C, avAntes);

  if (mateDepois && !matePara(O, avAntes)) {
    tipo = "mate_permitido";
    textos.push(`Esse lance permite xeque-mate em ${mateDepois}: ${numerar(fenDepois, linhaResposta)}.`);
  } else if (mateAntes && !matePara(C, avDepois)) {
    tipo = "mate_perdido";
    textos.push(`Havia xeque-mate em ${mateAntes} começando com ${l.melhor_san}: ${numerar(l.fen, linhaMelhor)}.`);
  } else {
    // O que o adversário faz depois do lance?
    const perda = ganhoNaLinha(l.fen, [l.san, ...linhaResposta], C);
    const resposta = linhaResposta[0];
    let r = null;
    const cDepois = new Chess(fenDepois);
    try { r = resposta ? new Chess(fenDepois).move(resposta) : null; } catch (e) {}

    // Garfo do adversário logo em seguida?
    let garfo = null;
    if (r && perda <= -2) {
      const depoisResp = new Chess(fenDepois);
      depoisResp.move(resposta);
      const a = alvos(depoisResp, r.to);
      if (a.length >= 2) garfo = a;
    }

    if (garfo) {
      tipo = "garfo_sofrido";
      textos.push(`${Adv} tem um garfo com ${resposta}: ${ART[r.piece]} ${NOME[r.piece]} ataca ${listaPecas(garfo)} ao mesmo tempo. Na sequência, ${voce} ${textoPerda(l.fen, [l.san, ...linhaResposta], C, perda)}.`);
    } else if (jogado && jogado.captured && perda <= -2) {
      tipo = "troca_ruim";
      textos.push(`A troca não compensa: na sequência, ${voce} ${textoPerda(l.fen, [l.san, ...linhaResposta], C, perda)}. ${numerar(l.fen, [l.san, ...linhaResposta])}.`);
    } else if (r && r.captured && perda <= -2) {
      const protegida = defendida(cDepois, r.to, C);
      const alvo = { type: r.captured };
      if (!protegida) {
        tipo = "peca_sem_defesa";
        textos.push(r.to === jogado?.to
          ? `${Voce} colocou ${peca(alvo, r.to)}, onde fica sem defesa: ${adv} captura com ${resposta}.`
          : `Esse lance deixa ${peca(alvo, r.to)} sem defesa: ${adv} captura com ${resposta}.`);
      } else if (VALOR[r.piece] < VALOR[r.captured]) {
        tipo = "peca_atacada";
        textos.push(`${peca(alvo, r.to).replace(/^./, (x) => x.toUpperCase())} pode ser capturad${ART[r.captured]} por ${ART[r.piece]} ${NOME[r.piece]} (${resposta}), que vale menos.`);
      } else {
        tipo = "material_perdido";
        textos.push(`Na sequência, ${voce} ${textoPerda(l.fen, [l.san, ...linhaResposta], C, perda)}: ${numerar(fenDepois, linhaResposta)}.`);
      }
    } else if (perda <= -2) {
      tipo = "material_perdido";
      textos.push(`Na sequência, ${voce} ${textoPerda(l.fen, [l.san, ...linhaResposta], C, perda)}: ${numerar(fenDepois, linhaResposta)}.`);
    }

    // O que o melhor lance fazia?
    if (l.melhor_san) {
      let mb = null;
      try { mb = new Chess(l.fen).move(l.melhor_san); } catch (e) {}
      const ganho = ganhoNaLinha(l.fen, linhaMelhor, C);
      if (mb) {
        const depoisMelhor = new Chess(l.fen); depoisMelhor.move(l.melhor_san);
        const a = alvos(depoisMelhor, mb.to);
        if (a.length >= 2 && ganho >= 2) {
          tipo = tipo || "garfo_perdido";
          textos.push(`${l.melhor_san} fazia um garfo: ${ART[mb.piece]} ${NOME[mb.piece]} atacaria ${listaPecas(a)}.`);
        } else if (mb.captured && !defendida(cAntes, mb.to, O) && VALOR[mb.captured] >= 1) {
          tipo = tipo || "captura_perdida";
          textos.push(`${l.melhor_san} capturava ${ART[mb.captured]} ${NOME[mb.captured]} em ${mb.to}, que estava sem defesa.`);
        } else if (ganho - perda >= 2 && ganho >= 1) {
          tipo = tipo || "ganho_perdido";
          textos.push(`Com ${l.melhor_san}, ${voce} ${textoGanho(l.fen, linhaMelhor, C, ganho)}: ${numerar(l.fen, linhaMelhor)}.`);
        }
      }
    }

    if (!textos.length) {
      tipo = "posicional";
      const a = Math.round(chancePara(C, avAntes)), b = Math.round(chancePara(C, avDepois));
      textos.push(`Não perde material na hora, mas a posição piora: ${eu ? "sua chance" : "a chance dele"} de vitória cai de ${a}% para ${b}%.`);
      if (l.melhor_san) textos.push(`${l.melhor_san} era mais forte: ${numerar(l.fen, linhaMelhor)}.`);
    }
  }
  return { textos, tipo, linhaMelhor, linhaResposta };
}
