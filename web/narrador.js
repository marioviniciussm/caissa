// O narrador: explica o lance olhando a posição de verdade.
// Conta a história em 3 partes: como estava, o que o lance fez (e por que falhou),
// e o que o melhor lance resolvia. Também devolve setas e círculos pro tabuleiro.
import { Chess } from "./lib/chess.js";
import { chanceBrancas } from "./analise.js";
import {
  ART, NOME, VALOR, alvos, balanco, defendida, explicar, ganhoNaLinha, listaPecas, matePara, nomesPecas, numerar, textoPerda,
} from "./explicacoes.js";

const FEM = { q: true, r: true };
const outro = (c) => (c === "w" ? "b" : "w");

// ---------- palavras ----------

// "sua dama em g8" / "o bispo dele em c4" (sempre do ponto de vista de quem usa o app)
export function nomePeca(tipo, cor, meuLado, casa) {
  const fem = FEM[tipo];
  const base = cor === meuLado ? `${fem ? "sua" : "seu"} ${NOME[tipo]}` : `${fem ? "a" : "o"} ${NOME[tipo]} dele`;
  return casa ? `${base} em ${casa}` : base;
}

export const maiuscula = (t) => t.charAt(0).toUpperCase() + t.slice(1);

// Descreve um lance em palavras: "o bispo dele sai de c4 e captura sua dama em g8"
export function emPalavras(m, meuLado) {
  if (!m) return "";
  const quem = nomePeca(m.piece, m.color, meuLado);
  let t;
  if (m.flags.includes("k")) t = m.color === meuLado ? "você faz o roque pequeno" : "ele faz o roque pequeno";
  else if (m.flags.includes("q")) t = m.color === meuLado ? "você faz o roque grande" : "ele faz o roque grande";
  else if (m.captured) t = `${quem} sai de ${m.from} e captura ${nomePeca(m.captured, outro(m.color), meuLado, m.to)}`;
  else t = `${quem} vai de ${m.from} para ${m.to}`;
  if (m.promotion) t += ` e vira ${NOME[m.promotion]}`;
  if (m.san.includes("#")) t += ", com xeque-mate";
  else if (m.san.includes("+")) t += ", dando xeque";
  return t;
}

// Ameaça em poucas palavras: "capturar sua dama em g8", "dar mate", "um garfo com Nc7+"
export function ameacaEmPalavras(a, meuLado) {
  if (!a) return "";
  if (a.tipo === "mate") return `dar mate com ${a.m.san}`;
  if (a.tipo === "garfo") return `um garfo com ${a.m.san}`;
  if (a.m.captured) return `capturar ${nomePeca(a.m.captured, outro(a.m.color), meuLado, a.m.to)}`;
  return a.m.san;
}

// "a, b e c"
export function juntar(itens) {
  return itens.length <= 1 ? (itens[0] || "") : itens.slice(0, -1).join(", ") + " e " + itens[itens.length - 1];
}

// O que um lance faz, em uma frase curta (pra lances bons sem nada especial)
function intencao(m, fase, meuLado) {
  if (m.flags.includes("k") || m.flags.includes("q")) return m.color === meuLado ? "Você roca e deixa o rei protegido." : "Ele roca e deixa o rei protegido.";
  if (m.captured) return maiuscula(emPalavras(m, meuLado)) + ".";
  if (fase === "abertura" && "nb".includes(m.piece) && ["1", "8"].includes(m.from[1])) return `${maiuscula(nomePeca(m.piece, m.color, meuLado))} sai de ${m.from} pra ${m.to}, desenvolvendo mais uma peça.`;
  if (fase === "abertura" && m.piece === "p" && "de".includes(m.to[0])) return `O peão vai pra ${m.to} e ocupa o centro.`;
  if (m.san.includes("+")) return maiuscula(emPalavras(m, meuLado)) + ".";
  return maiuscula(emPalavras(m, meuLado)) + ".";
}

export function avalPara(av, cor) {
  if (!av) return "";
  if (av.mate === 0) return "mate";
  if (av.mate != null) {
    const n = cor === "w" ? av.mate : -av.mate;
    return n > 0 ? `mate em ${n} a favor` : `mate em ${-n} contra`;
  }
  const v = (cor === "w" ? av.cp : -av.cp) / 100;
  return (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toFixed(1).replace(".", ",");
}

function categoria(ch) {
  if (ch >= 85) return "ganhando";
  if (ch >= 60) return "melhor";
  if (ch >= 40) return "igual";
  if (ch >= 15) return "pior";
  return "perdendo";
}
const SITUACAO = {
  eu: { ganhando: "você estava ganhando", melhor: "você estava melhor", igual: "a posição estava equilibrada", pior: "você estava um pouco pior", perdendo: "você já estava perdendo" },
  euDepois: { ganhando: "você seguia ganhando", melhor: "você ficou só um pouco melhor", igual: "a posição ficou equilibrada", pior: "você passou a estar pior", perdendo: "a partida ficou perdida" },
  ele: { ganhando: "ele estava ganhando", melhor: "ele estava melhor", igual: "a posição estava equilibrada", pior: "ele estava um pouco pior", perdendo: "ele já estava perdendo" },
  eleDepois: { ganhando: "ele seguia ganhando", melhor: "ele ficou só um pouco melhor", igual: "a posição ficou equilibrada", pior: "ele passou a estar pior", perdendo: "a partida ficou perdida pra ele" },
};

// ---------- leitura do tabuleiro ----------

// Mesma posição, mas com outro lado pra jogar (pra descobrir ameaças)
export function comAVez(fen, cor) {
  const p = fen.split(" ");
  p[1] = cor; p[3] = "-";
  try { return new Chess(p.join(" ")); } catch (e) { return null; }
}

// A melhor ameaça simples de `cor` na posição: mate, peça solta, peça maior, garfo
export function melhorAmeaca(c, cor) {
  if (!c || c.turn() !== cor) return null;
  let melhor = null;
  let lances;
  try { lances = c.moves({ verbose: true }); } catch (e) { return null; }
  for (const m of lances) {
    let valor = 0, tipo = null;
    const d = new Chess(c.fen());
    try { d.move(m); } catch (e) { continue; }
    if (d.isCheckmate()) { valor = 100; tipo = "mate"; }
    else if (m.captured) {
      const protegida = defendida(c, m.to, outro(cor));
      const ganho = protegida ? VALOR[m.captured] - VALOR[m.piece] : VALOR[m.captured];
      if (ganho >= 2) { valor = ganho; tipo = protegida ? "troca" : "solta"; }
    }
    if (valor < 3 && !m.captured) {
      const a = alvos(d, m.to);
      const atacado = defendida(d, m.to, outro(cor)); // a peça que deu o garfo pode ser capturada?
      if (a.length >= 2 && (!atacado || a[0].type === "k")) { valor = Math.max(valor, VALOR[a[1].type] || 3); tipo = "garfo"; m._alvos = a; }
    }
    if (valor >= 2 && (!melhor || valor > melhor.valor)) melhor = { m, valor, tipo };
  }
  return melhor;
}

// Peças de `cor` cravadas: se saírem, um rei ou dama fica exposto
export function cravadas(c, cor) {
  const lista = [];
  const inimigo = outro(cor);
  const alvosValiosos = [];
  for (const linha of c.board()) for (const p of linha) if (p && p.color === cor && (p.type === "k" || p.type === "q")) alvosValiosos.push(p);
  for (const linha of c.board()) for (const p of linha) {
    if (!p || p.color !== cor || p.type === "k") continue;
    const sem = new Chess(c.fen());
    sem.remove(p.square);
    for (const v of alvosValiosos) {
      if (v.square === p.square) continue;
      let antes = [], depois = [];
      try { antes = c.attackers(v.square, inimigo); depois = sem.attackers(v.square, inimigo); } catch (e) { continue; }
      const novos = depois.filter((s) => !antes.includes(s));
      for (const s of novos) {
        const atacante = c.get(s);
        if (atacante && "brq".includes(atacante.type) && VALOR[v.type === "k" ? "q" : v.type] > VALOR[p.type]) {
          lista.push({ peca: p, por: s, contra: v });
        }
      }
    }
  }
  return lista;
}

// Ataques que aparecem depois do lance m, feitos por outra peça (ataque descoberto)
function descobertos(antes, depois, m) {
  const cor = m.color, vitima = outro(cor);
  const novos = [];
  for (const linha of depois.board()) for (const p of linha) {
    if (!p || p.color !== vitima) continue;
    if (!(p.type === "k" || VALOR[p.type] >= 3)) continue;
    let a0 = [], a1 = [];
    try { a0 = antes.attackers(p.square, cor); a1 = depois.attackers(p.square, cor); } catch (e) { continue; }
    for (const s of a1) if (!a0.includes(s) && s !== m.to) novos.push({ alvo: p, por: s });
  }
  return novos;
}

function peaoDoRoque(m, c) {
  // Avanço de peão na frente do próprio rei rocado
  if (m.piece !== "p") return false;
  const rei = c.board().flat().find((p) => p && p.type === "k" && p.color === m.color);
  if (!rei) return false;
  const colRei = rei.square[0], linhaRei = rei.square[1];
  const naBase = (m.color === "w" && linhaRei === "1") || (m.color === "b" && linhaRei === "8");
  if (!naBase) return false;
  const lado = "fgh".includes(colRei) ? "fgh" : "abc".includes(colRei) ? "abc" : null;
  return lado && lado.includes(m.from[0]);
}

function desenvolvidas(lances, ate, cor) {
  // quantas peças menores já saíram da casa inicial até o lance `ate`
  const casas = cor === "w" ? ["b1", "c1", "f1", "g1"] : ["b8", "c8", "f8", "g8"];
  const sairam = new Set();
  for (let i = 0; i < ate; i++) {
    const l = lances[i];
    if (l.cor === cor && casas.includes(l.uci.slice(0, 2))) sairam.add(l.uci.slice(0, 2));
  }
  return sairam.size;
}

// Quantos lances uma peça tem (com a vez do dono dela)
function mobilidade(fen, casa) {
  const c = new Chess(fen);
  const p = c.get(casa);
  if (!p) return 0;
  const v = comAVez(fen, p.color);
  if (!v) return 0;
  try { return v.moves({ square: casa }).length; } catch (e) { return 0; }
}

// Peão que fecha a diagonal de um bispo próprio que ainda está em casa
function bispoFechado(fenAntes, fenDepois, m) {
  if (m.piece !== "p") return null;
  const casas = m.color === "w" ? ["c1", "f1"] : ["c8", "f8"];
  const c = new Chess(fenAntes);
  for (const casa of casas) {
    const p = c.get(casa);
    if (!p || p.type !== "b" || p.color !== m.color) continue;
    const antes = mobilidade(fenAntes, casa), depois = mobilidade(fenDepois, casa);
    if (antes - depois >= 2) return { casa, antes, depois };
  }
  return null;
}

// Casas em volta do rei de `cor`
export function zonaDoRei(c, cor) {
  const rei = c.board().flat().find((p) => p && p.type === "k" && p.color === cor);
  if (!rei) return { rei: null, casas: [] };
  const f = rei.square.charCodeAt(0), r = +rei.square[1];
  const casas = [];
  for (let df = -1; df <= 1; df++) for (let dr = -1; dr <= 2; dr++) {
    const ff = f + df, rr = r + (cor === "w" ? dr : -dr);
    if (ff >= 97 && ff <= 104 && rr >= 1 && rr <= 8 && !(df === 0 && dr === 0)) casas.push(String.fromCharCode(ff) + rr);
  }
  return { rei, casas };
}

// A peça em `casa` mira a região do rei inimigo? (ataca casas em volta dele)
function miraORei(c, casa) {
  const p = c.get(casa);
  if (!p) return 0;
  const { casas } = zonaDoRei(c, outro(p.color));
  let n = 0;
  for (const z of casas) { try { if (c.attackers(z, p.color).includes(casa)) n++; } catch (e) {} }
  return n;
}

// Lances legais do lado `cor` (medida simples de atividade)
function atividade(fen, cor) {
  const c = comAVez(fen, cor);
  try { return c ? c.moves().length : 0; } catch (e) { return 0; }
}

// Escolha estável entre frases parecidas, pra não repetir sempre o mesmo texto
function escolha(i, opcoes) { return opcoes[(i * 7 + 3) % opcoes.length]; }

// ---------- o narrador ----------

/**
 * Explica o lance i. Devolve:
 * { textos: [parágrafos], tipo, linhaMelhor, linhaResposta, setas: [formas do chessground] }
 */
export function narrar(analise, i, extra = {}) {
  const base = explicar(analise, i);
  const l = analise.lances[i];
  const prox = analise.lances[i + 1] || null;
  const meu = analise.meu_lado;
  const C = l.cor, O = outro(C);
  const eu = C === meu;
  const avAntes = analise.avals[i], avDepois = analise.avals[i + 1];
  const chA = C === "w" ? chanceBrancas(avAntes) : 100 - chanceBrancas(avAntes);
  const chD = C === "w" ? chanceBrancas(avDepois) : 100 - chanceBrancas(avDepois);
  const ruim = ["imprecisao", "erro", "chance_perdida", "erro_grave"].includes(l.classe);
  const setas = [];
  const textos = [];
  let tipo = base.tipo;

  const antes = new Chess(l.fen);
  let jogado = null;
  try { jogado = new Chess(l.fen).move(l.san); } catch (e) { return { ...base, setas }; }
  const fenDepois = prox ? prox.fen : jogado.after;
  const depois = new Chess(fenDepois);
  const linhaResposta = base.linhaResposta;
  let r = null;
  try { r = linhaResposta[0] ? new Chess(fenDepois).move(linhaResposta[0]) : null; } catch (e) {}
  let mb = null;
  try { mb = l.melhor_san ? new Chess(l.fen).move(l.melhor_san) : null; } catch (e) {}

  const Voce = eu ? "Você" : "Ele";
  const voce = eu ? "você" : "ele";

  // Abertura: lance de teoria ou o momento em que a partida sai dela
  const ab = extra.aberturas || null;
  const abAntes = ab ? ab[i] : null, abDepois = ab ? ab[i + 1] : null;
  const deTeoria = !!(abDepois && abDepois.teoria);
  const saiuDaTeoria = !!(ab && !deTeoria && abAntes && abAntes.nomePt && (i === 0 || abAntes.teoria));
  const fraseAbertura = deTeoria
    ? `Lance de teoria: ${abDepois.nomePt}.`
    : saiuDaTeoria ? `Aqui ${eu ? "você sai" : "ele sai"} da teoria da ${abAntes.nomePt}.` : "";

  // ---------- lances bons ----------
  if (!ruim) {
    const partes = [];
    if (l.san.includes("#")) partes.push("Xeque-mate. Partida encerrada.");
    else {
      // resolveu uma ameaça?
      const ameaca = melhorAmeaca(comAVez(l.fen, O), O);
      const continua = ameaca && melhorAmeaca(depois, O);
      const resolveu = ameaca && ameaca.valor >= 3 && !(continua && continua.m.to === ameaca.m.to && continua.valor >= ameaca.valor);
      const a = alvos(depois, jogado.to);
      if (a.length >= 2 && ["otimo", "melhor", "brilhante"].includes(l.classe)) partes.push(`Garfo: ${nomePeca(jogado.piece, C, meu)} ataca ${listaPecas(a.map((p) => ({ ...p })))} ao mesmo tempo.`);
      else if (jogado.captured && !defendida(antes, jogado.to, O)) partes.push(`${maiuscula(emPalavras(jogado, meu))}, que estava sem defesa.`);
      else if (resolveu) {
        partes.push(`${eu ? "Você viu a ameaça dele de" : "Ele viu sua ameaça de"} ${ameacaEmPalavras(ameaca, meu)} (${ameaca.m.san}). ${escolha(i, ["Esse lance resolve isso.", "E se defendeu na hora certa.", "Bem lembrado."])}`);
        setas.push({ orig: ameaca.m.from, dest: ameaca.m.to, brush: "yellow" });
      } else if (jogado.flags.includes("k") || jogado.flags.includes("q")) partes.push(`${eu ? "Você roca" : "Ele roca"} e deixa o rei mais seguro.`);
      const mm = matePara(C, avDepois);
      if (mm) partes.push(`Agora há xeque-mate forçado em ${mm}.`);
      // ameaça criada
      const nova = melhorAmeaca(comAVez(fenDepois, C), C);
      if (!partes.length && nova && nova.valor >= 3) {
        partes.push(`${maiuscula(emPalavras(jogado, meu))} e ameaça ${ameacaEmPalavras(nova, meu)}.`);
        setas.push({ orig: nova.m.from, dest: nova.m.to, brush: "paleBlue" });
      }
    }
    if (fraseAbertura) partes.unshift(fraseAbertura);
    if (deTeoria && partes.length === 1) {
      partes.push(intencao(jogado, l.fase, meu));
    } else if (partes.length <= (fraseAbertura ? 1 : 0)) {
      partes.push(intencao(jogado, l.fase, meu));
      if (l.uci === l.melhor) partes.push(escolha(i, ["É o melhor lance da posição.", "Exatamente o que o motor jogaria.", "Lance preciso."]));
      else if (l.classe === "otimo") partes.push(escolha(i, ["Tão bom quanto o melhor lance.", "O motor gosta tanto quanto do melhor.", "Praticamente o melhor da posição."]));
      else partes.push(`Funciona, mas ${l.melhor_san} era um pouco mais preciso (${emPalavras(mb, meu)}).`);
    }
    textos.push(partes.join(" "));
    return { ...base, textos, tipo: null, setas };
  }

  // ---------- lances ruins ----------
  // 1) Como estava a partida
  const cA = categoria(chA), cD = categoria(chD);
  const sit = eu ? SITUACAO.eu : SITUACAO.ele, sitD = eu ? SITUACAO.euDepois : SITUACAO.eleDepois;
  const p1 = cA !== cD
    ? `${maiuscula(sit[cA])} (${avalPara(avAntes, C)}). Depois desse lance, ${sitD[cD]} (${avalPara(avDepois, C)}).`
    : `${maiuscula(sit[cA])} (${avalPara(avAntes, C)}), mas esse lance desperdiça parte disso (${avalPara(avDepois, C)}).`;

  // 2) O que deu errado
  const perda = ganhoNaLinha(l.fen, [l.san, ...linhaResposta], C);
  const ameacaAntes = melhorAmeaca(comAVez(l.fen, O), O);
  const ameacaDepois = melhorAmeaca(depois, O);
  const ignorou = ameacaAntes && ameacaAntes.valor >= 2 && ameacaDepois && r &&
    ameacaDepois.m.to === ameacaAntes.m.to && r.to === ameacaAntes.m.to && perda <= -2;
  let p2 = "";

  const mateD = matePara(O, avDepois);
  if (mateD && !matePara(O, avAntes)) {
    p2 = `O problema: isso permite xeque-mate em ${mateD}. ${r ? maiuscula(emPalavras(r, meu)) + "." : ""} A sequência é ${numerar(fenDepois, linhaResposta)}.`;
    if (r) setas.push({ orig: r.from, dest: r.to, brush: "red" });
  } else if (matePara(C, avAntes) && !matePara(C, avDepois)) {
    p2 = `${Voce} tinha xeque-mate em ${matePara(C, avAntes)} e deixou passar.`;
  } else if (ignorou) {
    tipo = "ameaca_ignorada";
    const am = ameacaAntes.m;
    p2 = `Já havia uma ameaça na posição: ${emPalavras(am, meu)}. ${eu ? "Seu lance" : "O lance dele"} não cuidou disso, e ${emPalavras(r, meu)}. No fim, ${voce} ${textoPerda(l.fen, [l.san, ...linhaResposta], C, perda)}.`;
    setas.push({ orig: am.from, dest: am.to, brush: "red" });
    setas.push({ orig: am.to, brush: "red" });
  } else if (r) {
    const depR = new Chess(fenDepois);
    depR.move(linhaResposta[0]);
    const garfo = alvos(depR, r.to);
    const crav = cravadas(depR, C).filter((x) => x.por === r.to);
    const desc = descobertos(depois, depR, r);
    if (garfo.length >= 2 && perda <= -2) {
      tipo = "garfo_sofrido";
      p2 = `${eu ? "Ele responde" : "Você responde"} com um garfo: ${emPalavras(r, meu)} e ataca ${listaPecas(garfo)} ao mesmo tempo. Não dá pra salvar tudo, e ${voce} ${textoPerda(l.fen, [l.san, ...linhaResposta], C, perda)}.`;
      setas.push({ orig: r.from, dest: r.to, brush: "red" });
      garfo.slice(0, 3).forEach((p) => setas.push({ orig: p.square, brush: "red" }));
    } else if (crav.length && perda <= -2) {
      tipo = "cravada";
      const x = crav[0];
      p2 = `Vem uma cravada: ${emPalavras(r, meu)} e prende ${nomePeca(x.peca.type, C, meu, x.peca.square)}. Se ela sair, ${nomePeca(x.contra.type, C, meu, x.contra.square)} fica exposto${FEM[x.contra.type] ? "a" : ""}. Na sequência, ${voce} ${textoPerda(l.fen, [l.san, ...linhaResposta], C, perda)}.`;
      setas.push({ orig: r.from, dest: r.to, brush: "red" }, { orig: x.peca.square, brush: "red" });
    } else if (desc.length && perda <= -2) {
      tipo = "descoberto";
      const d = desc[0];
      p2 = `Ataque descoberto: quando ${emPalavras(r, meu).replace(/, dando xeque$/, "")}, abre o caminho pr${ART[depR.get(d.por)?.type || "b"] === "a" ? "a" : "o"} ${NOME[depR.get(d.por)?.type || "b"]} de ${d.por}, que passa a atacar ${nomePeca(d.alvo.type, C, meu, d.alvo.square)}. Na sequência, ${voce} ${textoPerda(l.fen, [l.san, ...linhaResposta], C, perda)}.`;
      setas.push({ orig: r.from, dest: r.to, brush: "red" }, { orig: d.por, dest: d.alvo.square, brush: "red" });
    } else if (jogado.captured && perda <= -2) {
      p2 = `${maiuscula(emPalavras(jogado, meu))}, mas a troca não compensa: ${emPalavras(r, meu)}. No fim, ${voce} ${textoPerda(l.fen, [l.san, ...linhaResposta], C, perda)}.`;
      setas.push({ orig: r.from, dest: r.to, brush: "red" });
    } else if (r.captured && perda <= -2) {
      const protegida = defendida(depois, r.to, C);
      const colocou = r.to === jogado.to;
      p2 = colocou
        ? `${eu ? "Você levou" : "Ele levou"} ${nomePeca(jogado.piece, C, meu)} pra ${jogado.to}, ${protegida ? "onde ela pode ser trocada por uma peça mais barata" : "onde ninguém protege"}. Aí ${emPalavras(r, meu)}.`
        : `Esse lance deixa ${nomePeca(r.captured, C, meu, r.to)} ${protegida ? "mal protegid" + (FEM[r.captured] ? "a" : "o") : "sem defesa"}, e ${emPalavras(r, meu)}.`;
      if (balanco(l.fen, [l.san, ...linhaResposta], C).perdeu.length > 1) p2 += ` No fim da sequência, ${voce} ${textoPerda(l.fen, [l.san, ...linhaResposta], C, perda)}.`;
      setas.push({ orig: r.from, dest: r.to, brush: "red" });
    } else if (perda <= -2) {
      p2 = `${eu ? "Ele" : "Você"} responde com ${r.san} (${emPalavras(r, meu)}), e na sequência ${voce} ${textoPerda(l.fen, [l.san, ...linhaResposta], C, perda)}: ${numerar(fenDepois, linhaResposta)}.`;
      setas.push({ orig: r.from, dest: r.to, brush: "red" });
    }
  }

  // Sem perda de material: explica pela posição
  if (!p2) {
    const dicas = [];
    const fechado = bispoFechado(l.fen, fenDepois, jogado);
    if (fechado) dicas.push(`O peão em ${jogado.to} fecha a diagonal d${eu ? "o seu" : "o próprio"} bispo de ${fechado.casa}, que ainda nem saiu de casa: ele tinha ${fechado.antes} casas pra ir e agora tem ${fechado.depois}.`);
    if (l.fase === "abertura" && jogado.piece === "p" && mb && "nbq".includes(mb.piece) && ["1", "8"].includes(mb.from[1]) && !fechado) {
      dicas.push(escolha(i, ["Na abertura cada lance conta: em vez de mexer um peão, era hora de colocar mais uma peça em jogo.",
        "Esse lance de peão não ajuda a desenvolver. Cavalos e bispos ainda estão em casa.",
        "É um lance de peão a mais numa fase em que o importante é tirar as peças de casa."]));
    }
    if (peaoDoRoque(jogado, antes) && l.fase !== "final") dicas.push(`Esse avanço de peão abre a proteção do ${eu ? "seu" : "próprio"} rei.`);
    if (l.fase === "abertura") {
      if (jogado.piece === "q" && desenvolvidas(analise.lances, i, C) < 2) dicas.push("Tirar a dama cedo, antes de desenvolver cavalos e bispos, costuma dar tempo pro adversário atacá-la.");
      else if (jogado.piece === "k" && !jogado.flags.includes("k") && !jogado.flags.includes("q")) dicas.push("Mexer o rei na abertura tira o direito de rocar.");
      else if ("nb".includes(jogado.piece) && !jogado.captured && analise.lances.slice(0, i).some((x) => x.cor === C && x.uci.slice(2, 4) === jogado.from)) dicas.push("Mexer de novo a mesma peça na abertura atrasa o desenvolvimento das outras.");
    }
    if (r && !dicas.length) {
      const ameacaNova = melhorAmeaca(comAVez(new Chess(fenDepois).fen(), O), O);
      if (ameacaNova && ameacaNova.valor >= 3 && r.to === ameacaNova.m.to) {
        dicas.push(`Agora ${eu ? "ele ameaça" : "você ameaça"}: ${emPalavras(ameacaNova.m, meu)}.`);
        setas.push({ orig: ameacaNova.m.from, dest: ameacaNova.m.to, brush: "red" });
      } else {
        dicas.push(`${eu ? "Ele" : "Você"} responde com ${r.san} (${emPalavras(r, meu)}). A continuação que o motor calcula é ${numerar(fenDepois, linhaResposta)}.`);
        setas.push({ orig: r.from, dest: r.to, brush: "red" });
      }
    }
    p2 = dicas.join(" ");
  }

  // 3) O que o melhor lance fazia
  let p3 = "";
  let fazia = [];
  if (mb) {
    const depMelhor = new Chess(l.fen); depMelhor.move(l.melhor_san);
    if (matePara(C, avAntes) && l.melhor_san) fazia.push(`começava o mate: ${numerar(l.fen, base.linhaMelhor)}`);
    else {
      // resolvia a ameaça?
      if (ameacaAntes && ameacaAntes.valor >= 2) {
        const am = ameacaAntes.m;
        if (mb.from === am.to) fazia.push(`tirava ${nomePeca(mb.piece, C, meu)} do ataque`);
        else if (mb.to === am.from && mb.captured) fazia.push(`capturava a peça que ameaçava`);
        else if (defendida(depMelhor, am.to, C) && !defendida(antes, am.to, C)) fazia.push(`protegia ${nomePeca(antes.get(am.to)?.type || "p", C, meu, am.to)}`);
      }
      const a = alvos(depMelhor, mb.to);
      if (mb.san.includes("+") && !fazia.length) fazia.push("dava xeque");
      if (a.length >= 2) fazia.push(`fazia um garfo em ${listaPecas(a)}`);
      else if (mb.captured && !defendida(antes, mb.to, O)) {
        const i0 = fazia.indexOf("capturava a peça que ameaçava");
        if (i0 >= 0) fazia.splice(i0, 1);
        fazia.push(`ganhava ${nomePeca(mb.captured, O, meu, mb.to)} de graça`);
      } else if (mb.captured && !fazia.length) fazia.push(`capturava ${nomePeca(mb.captured, O, meu, mb.to)}`);
      if (mb.flags.includes("k") || mb.flags.includes("q")) fazia.push("rocava e deixava o rei seguro");
      else if (l.fase === "abertura" && "nb".includes(mb.piece) && ["1", "8"].includes(mb.from[1]) && !mb.captured) fazia.push(`desenvolvia ${nomePeca(mb.piece, C, meu)}`);
      const ameacaMelhor = melhorAmeaca(comAVez(depMelhor.fen(), C), C);
      if (ameacaMelhor && ameacaMelhor.valor >= 3 && !fazia.some((f) => f.startsWith("fazia um garfo"))) {
        fazia.push(`ainda ameaçava ${ameacaEmPalavras(ameacaMelhor, meu)}`);
      }
      // aproveitava uma fraqueza criada pelo último lance do adversário?
      const anterior = i > 0 ? analise.lances[i - 1] : null;
      const mira = miraORei(depMelhor, mb.to);
      if (mira > 0 && "bqr".includes(mb.piece)) {
        const enfraqueceu = anterior && anterior.cor === O && /^[fgh]/.test(anterior.san) && !anterior.san.includes("x") && anterior.san.length <= 3;
        fazia.push(enfraqueceu
          ? `aproveitava a fraqueza que ${anterior.san} criou: ${nomePeca(mb.piece, C, meu)} em ${mb.to} mira a região do rei dele`
          : `colocava ${nomePeca(mb.piece, C, meu)} mirando a região do rei dele`);
      }
      const ganho = ganhoNaLinha(l.fen, base.linhaMelhor, C);
      if (!fazia.length && ganho >= 2) fazia.push(`ganhava material: ${numerar(l.fen, base.linhaMelhor)}`);
      if (!fazia.length) {
        const ativ = atividade(depMelhor.fen(), C) - atividade(fenDepois, C);
        if (ativ >= 4) fazia.push(`deixava suas peças mais soltas (${ativ} lances a mais disponíveis)`);
      }
    }
    const oque = fazia.length ? juntar(fazia) : `mantinha ${avalPara(avAntes, C)}`;
    p3 = `Melhor era ${l.melhor_san} (${emPalavras(mb, meu)}), que ${oque}.`;
  }

  textos.push(fraseAbertura ? `${fraseAbertura} ${p1}` : p1);
  if (p2) textos.push(p2);
  if (p3) textos.push(p3);
  // As mesmas ideias em partes separadas (o treino monta a lição com elas)
  const partes = {
    abertura: fraseAbertura, situacao: p1, problema: p2,
    jogado: { san: l.san, palavras: emPalavras(jogado, meu) },
    resposta: r ? { san: r.san, palavras: emPalavras(r, meu) } : null,
    melhor: mb ? { san: mb.san, palavras: emPalavras(mb, meu), fazia: [...fazia] } : null,
  };
  return { ...base, textos, tipo, setas, partes };
}
