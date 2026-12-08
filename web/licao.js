// Monta a lição que aparece depois de cada exercício do treino:
// a solução lance a lance em palavras, por que ela funciona, o que deu errado na partida
// e uma regra pra levar pro próximo jogo.
import { Chess } from "./lib/chess.js";
import { chanceBrancas } from "./analise.js";
import { NOME, ganhoNaLinha, textoGanho } from "./explicacoes.js";
import { emPalavras, juntar, maiuscula, narrar } from "./narrador.js";

export const REGRAS = {
  garfo_perdido: "Garfo aparece quando duas peças dele ficam na mira de uma casa só. Antes de cada lance, procure casas de onde seu cavalo ou sua dama atacariam duas peças ao mesmo tempo.",
  captura_perdida: "Toda vez que ele mexe, pergunte: alguma peça dele ficou sem defesa? Peça solta é material de graça.",
  ganho_perdido: "Olhe sempre os lances forçantes primeiro: xeques, capturas e ameaças. É neles que o material aparece.",
  mate_permitido: "Antes de jogar, veja os xeques que ele terá depois do seu lance. Se o seu rei tem poucas casas livres, um xeque pode ser mate.",
  ameaca_ignorada: "O lance dele sempre quer alguma coisa. Antes do seu, pergunte: o que ele ameaça agora?",
  garfo_sofrido: "Cuidado com peças suas que podem ser atacadas da mesma casa, principalmente rei e dama na mira de um cavalo.",
  cravada: "Peça na frente do seu rei ou da sua dama, na mesma linha de uma torre, bispo ou dama dele, fica presa. Saia da linha antes que ele crave.",
  descoberto: "Quando uma peça dele está na frente de outra que mira as suas, ela pode sair com ameaça e abrir o caminho da de trás.",
  peca_sem_defesa: "Depois de escolher o lance, confira uma última vez: alguma peça minha fica sem defesa? É o erro mais comum do xadrez.",
  peca_atacada: "Peça valiosa atacada por uma mais barata precisa sair, mesmo que esteja defendida.",
  material_perdido: "Calcule a sequência até o fim: depois do seu lance, quais capturas ele tem, e o que sobra no final?",
  troca_ruim: "Antes de trocar, conte o que você dá e o que você recebe, até a última captura.",
  posicional: "Sem golpe no tabuleiro, melhore sua pior peça, proteja o rei e ocupe as casas do centro.",
  mate: "Em posição de ataque, olhe todos os xeques, depois todas as capturas, depois as ameaças. Nessa ordem.",
  teoria: "Na abertura: ocupe o centro, tire cavalos e bispos, roque cedo e evite mexer a mesma peça duas vezes sem motivo.",
};

const chancePara = (cor, av) => (cor === "w" ? chanceBrancas(av) : 100 - chanceBrancas(av));

// ---------- padrões de mate ----------
function vizinhas(casa) {
  const f = casa.charCodeAt(0), r = +casa[1];
  const lista = [];
  for (let df = -1; df <= 1; df++) for (let dr = -1; dr <= 1; dr++) {
    if (!df && !dr) continue;
    const ff = f + df, rr = r + dr;
    if (ff >= 97 && ff <= 104 && rr >= 1 && rr <= 8) lista.push(String.fromCharCode(ff) + rr);
  }
  return lista;
}

/** Reconhece alguns mates clássicos na posição final */
export function padraoMate(fen, sans) {
  const c = new Chess(fen);
  let m = null;
  for (const s of sans) { try { m = c.move(s); } catch (e) { return null; } }
  if (!m || !c.isCheckmate()) return null;
  const vitima = c.turn();
  const rei = c.board().flat().find((p) => p && p.type === "k" && p.color === vitima);
  if (!rei) return null;
  const casasRei = vizinhas(rei.square);
  const fileiraBase = vitima === "w" ? "1" : "8";
  const dist = Math.max(Math.abs(m.to.charCodeAt(0) - rei.square.charCodeAt(0)), Math.abs(+m.to[1] - +rei.square[1]));
  if (m.piece === "n" && casasRei.every((s) => c.get(s)?.color === vitima)) {
    return { nome: "Mate sufocado", texto: "O rei fica cercado pelas próprias peças e o cavalo dá o xeque. Não tem casa pra fugir nem como bloquear um cavalo." };
  }
  if ("rq".includes(m.piece) && rei.square[1] === fileiraBase && m.to[1] === fileiraBase && dist > 1) {
    return { nome: "Mate do corredor", texto: "O rei está na última fileira, preso pelos próprios peões, e a torre ou a dama dá xeque pela fileira inteira." };
  }
  if (m.piece === "q" && dist === 1) {
    return { nome: "Dama colada no rei", texto: "A dama dá xeque encostada no rei, protegida por outra peça. O rei não pode capturá-la e não tem pra onde ir." };
  }
  if (m.piece === "b") {
    return { nome: "Mate na diagonal", texto: "A diagonal aberta até o rei decide. As casas de fuga estão ocupadas ou vigiadas." };
  }
  return null;
}

// "ganhava a dama" -> "ganha a dama" (o narrador fala no passado, a lição no presente)
function presente(f) {
  return f.replace(/^começava/, "começa").replace(/^ganhava/, "ganha").replace(/^ainda ameaçava/, "ainda ameaça")
    .replace(/^fazia/, "faz").replace(/^dava/, "dá").replace(/^capturava/, "captura").replace(/^tirava/, "tira").replace(/^protegia/, "protege")
    .replace(/^rocava e deixava/, "roca e deixa").replace(/^desenvolvia/, "desenvolve").replace(/^colocava/, "coloca").replace(/^aproveitava/, "aproveita")
    .replace(/^deixava/, "deixa").replace(/^mantinha/, "mantém");
}

// ---------- o que um lance de abertura faz ----------
function principio(m) {
  if (m.flags.includes("k") || m.flags.includes("q")) return "roca e deixa o rei seguro";
  if (m.piece === "p" && "de".includes(m.to[0])) return "ocupa o centro com um peão";
  if (m.piece === "p" && "cf".includes(m.to[0])) return "disputa o centro pelo lado";
  if ("nb".includes(m.piece) && ["1", "8"].includes(m.from[1])) return `desenvolve ${m.piece === "n" ? "um cavalo" : "um bispo"}`;
  if (m.captured) return `captura ${m.captured === "p" ? "um peão" : NOME[m.captured]}`;
  return "segue o plano conhecido dessa abertura";
}

// ---------- passos da solução em palavras ----------
function passos(x, meuLado) {
  const c = new Chess(x.fen);
  const saida = [];
  let n = Math.ceil(x.ply / 2), vez = x.cor;
  for (const san of x.solucao) {
    let m;
    try { m = c.move(san); } catch (e) { break; }
    const num = vez === "w" ? `${n}.` : `${n}...`;
    saida.push({ num, san, quem: m.color === x.cor ? "joga" : "responde", texto: maiuscula(emPalavras(m, meuLado)) + "." });
    if (vez === "b") n++;
    vez = vez === "w" ? "b" : "w";
  }
  return saida;
}

/**
 * Lição de um exercício.
 * Devolve { passos: [{num, san, quem, texto}], porque: [p], partida: [p], regra, padrao, replayErro: [sans] }
 */
export function montarLicao(x, analise) {
  const meu = analise ? analise.meu_lado : x.cor;
  const L = { passos: passos(x, meu), porque: [], partida: [], regra: REGRAS[x.categoria === "erro" ? x.tipo : x.categoria] || REGRAS.posicional, padrao: null, replayErro: [] };
  let n = null;
  try { n = analise ? narrar(analise, x.i) : null; } catch (e) {}
  const P = n?.partes;
  const av = analise?.avals || [];
  const ch = (k) => (av[k] ? Math.round(chancePara(x.cor, av[k])) : null);

  // ---------- por que funciona ----------
  if (x.categoria === "mate") {
    L.padrao = padraoMate(x.fen, x.solucao);
    L.porque.push(x.mateEm === 1
      ? "É mate em um: o rei não tem casa livre e nenhuma peça consegue bloquear ou capturar quem dá o xeque."
      : `É mate em ${x.mateEm}. Cada lance é um xeque ou uma ameaça que não deixa escolha: as respostas dele são forçadas até o mate.`);
    if (L.padrao) L.porque.push(`${L.padrao.nome}. ${L.padrao.texto}`);
  } else if (x.categoria === "teoria" || x.livro) {
    const sol = new Chess(x.fen).move(x.solucao[0]);
    const op = x.livro.find((o) => o.san === x.solucao[0]);
    L.porque.push(`${x.solucao[0]} é lance de livro: ${principio(sol)} e leva à ${op ? op.nomePt : x.abertura.nomePt}.`);
    const outros = x.livro.filter((o) => o.san !== x.solucao[0]).slice(0, 4);
    if (outros.length) L.porque.push(`Também são teoria aqui: ${juntar(outros.map((o) => `${o.san} (${o.nomePt.split(": ").slice(1).join(", ") || o.nomePt})`))}.`);
    if (x.categoria === "erro" && P?.melhor?.fazia?.length && P.melhor.san === x.solucao[0]) L.porque.push(`O motor também gosta: ele ${juntar(P.melhor.fazia.map(presente))}.`);
  } else if (P?.melhor) {
    const fazia = P.melhor.fazia.map(presente);
    if (fazia.length) L.porque.push(`${maiuscula(juntar(fazia))}.`);
    const ganho = ganhoNaLinha(x.fen, x.solucao, x.cor);
    if (x.solucao.length > 1 && ganho >= 2) L.porque.push(`No fim da sequência, você ${textoGanho(x.fen, x.solucao, x.cor, ganho).replace("ganharia", "ganha")}.`);
  }
  const chAntes = ch(x.i), chDepois = ch(x.i + 1);
  if (x.categoria === "erro" && chAntes != null && chDepois != null) {
    L.porque.push(`Em números: com ${x.solucao[0]}, sua chance de vencer ficava em ${chAntes}%. Com ${x.jogado}, caiu pra ${chDepois}%.`);
  }

  // ---------- o que aconteceu na partida ----------
  const resposta = analise?.lances[x.i + 1]?.linha || [];
  if (x.categoria === "erro") {
    L.partida.push(`Você jogou ${x.jogado}: ${P?.jogado?.palavras || ""}.`.replace(": .", "."));
    if (P?.problema) L.partida.push(P.problema);
    else if (P?.situacao) L.partida.push(P.situacao);
    L.replayErro = [x.jogado, ...resposta.slice(0, 5)];
  } else if (x.categoria === "teoria") {
    L.partida.push(`Você jogou ${x.jogado}: ${P?.jogado?.palavras || ""}. A partir daí a partida saiu dos caminhos conhecidos.`.replace(": .", "."));
    if (P?.problema && x.classe !== "bom") L.partida.push(P.problema);
    else L.partida.push("Não foi um erro grave, mas fora da teoria você joga sem o mapa que os livros dão.");
    L.replayErro = [x.jogado, ...resposta.slice(0, 3)];
  } else if (x.origem === "perdeu") {
    L.partida.push(`Você jogou ${x.jogado}${chDepois != null ? ` e o mate escapou. Sua chance de vencer foi de ${chAntes}% pra ${chDepois}%` : " e o mate escapou"}.`);
    L.replayErro = [x.jogado, ...resposta.slice(0, 4)];
  } else if (x.origem === "achou") {
    L.partida.push("Na partida você achou esse mate. Ele está aqui pra fixar o padrão.");
  } else if (x.origem === "contra") {
    const achou = x.jogado === x.solucao[0];
    const anterior = x.i > 0 ? analise?.lances[x.i - 1] : null;
    L.partida.push(achou ? `Na partida ele achou: ${x.jogado}.` : `Na partida ele jogou ${x.jogado} e deixou o mate passar. Sorte sua.`);
    const mateAntes = av[x.i - 1] && av[x.i - 1].mate != null && chancePara(x.cor, av[x.i - 1]) > 90;
    if (anterior && !mateAntes) L.partida.push(`Quem abriu a porta foi o seu lance anterior, ${anterior.san}. Olhe a posição pelo lado dele: era isso que ele podia fazer.`);
    L.replayErro = [x.jogado];
  }
  return L;
}
