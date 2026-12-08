// Identifica a abertura e a variante em cada lance da partida.
// Base: github.com/lichess-org/chess-openings (domínio público, CC0), em lib/aberturas.json.

let tabela = null;
let carregando = null;

export function carregarAberturas() {
  if (tabela) return Promise.resolve(tabela);
  if (!carregando) carregando = fetch("lib/aberturas.json").then((r) => r.json()).then((t) => (tabela = t)).catch(() => (tabela = {}));
  return carregando;
}

// Famílias mais comuns em português
const FAMILIAS = {
  "Sicilian Defense": "Defesa Siciliana", "French Defense": "Defesa Francesa", "Caro-Kann Defense": "Defesa Caro-Kann",
  "Italian Game": "Abertura Italiana", "Ruy Lopez": "Abertura Espanhola (Ruy López)", "Queen's Gambit Declined": "Gambito da Dama Recusado",
  "Queen's Gambit Accepted": "Gambito da Dama Aceito", "Queen's Gambit": "Gambito da Dama", "King's Gambit Accepted": "Gambito do Rei Aceito",
  "King's Gambit Declined": "Gambito do Rei Recusado", "King's Gambit": "Gambito do Rei", "Scandinavian Defense": "Defesa Escandinava",
  "Pirc Defense": "Defesa Pirc", "Modern Defense": "Defesa Moderna", "Alekhine Defense": "Defesa Alekhine",
  "King's Indian Defense": "Defesa Índia do Rei", "King's Indian Attack": "Ataque Índio do Rei", "Nimzo-Indian Defense": "Defesa Nimzo-Índia",
  "Queen's Indian Defense": "Defesa Índia da Dama", "Bogo-Indian Defense": "Defesa Bogo-Índia", "Old Indian Defense": "Defesa Índia Antiga",
  "Indian Defense": "Defesa Índia", "Grünfeld Defense": "Defesa Grünfeld", "Dutch Defense": "Defesa Holandesa", "English Opening": "Abertura Inglesa",
  "Réti Opening": "Abertura Réti", "Zukertort Opening": "Abertura Zukertort", "Scotch Game": "Abertura Escocesa", "Petrov's Defense": "Defesa Petrov",
  "Russian Game": "Defesa Petrov", "Philidor Defense": "Defesa Philidor", "Vienna Game": "Abertura Vienense", "Four Knights Game": "Abertura dos Quatro Cavalos",
  "Three Knights Opening": "Abertura dos Três Cavalos", "Bishop's Opening": "Abertura do Bispo", "King's Pawn Game": "Jogo do Peão do Rei",
  "Queen's Pawn Game": "Jogo do Peão da Dama", "Slav Defense": "Defesa Eslava", "Semi-Slav Defense": "Defesa Semi-Eslava",
  "Benoni Defense": "Defesa Benoni", "Benko Gambit": "Gambito Benko", "Catalan Opening": "Abertura Catalã", "Bird Opening": "Abertura Bird",
  "Owen Defense": "Defesa Owen", "Nimzowitsch Defense": "Defesa Nimzowitsch", "Englund Gambit": "Gambito Englund", "Ponziani Opening": "Abertura Ponziani",
  "Center Game": "Jogo do Centro", "Danish Gambit": "Gambito Dinamarquês", "Elephant Gambit": "Gambito Elefante", "Latvian Gambit": "Gambito Letão",
  "Polish Opening": "Abertura Polonesa", "Trompowsky Attack": "Ataque Trompowsky", "Torre Attack": "Ataque Torre", "London System": "Sistema Londres",
  "Colle System": "Sistema Colle", "Hungarian Opening": "Abertura Húngara", "Budapest Defense": "Defesa Budapeste", "Rat Defense": "Defesa do Rato",
  "St. George Defense": "Defesa São Jorge", "Van't Kruijs Opening": "Abertura Van't Kruijs", "Mieses Opening": "Abertura Mieses",
  "Giuoco Piano": "Giuoco Piano", "Two Knights Defense": "Defesa dos Dois Cavalos", "Center Counter Defense": "Defesa Escandinava",
  "Kádas Opening": "Abertura Kádas", "Amar Opening": "Abertura Amar", "Grob Opening": "Abertura Grob", "Clemenz Opening": "Abertura Clemenz",
};

// Partes que vêm depois dos dois pontos: "Najdorf Variation" -> "Variante Najdorf"
const FIXOS = {
  "Main Line": "Linha principal", "Exchange Variation": "Variante das Trocas", "Advance Variation": "Variante do Avanço",
  "Classical Variation": "Variante Clássica", "Closed Variation": "Variante Fechada", "Open Variation": "Variante Aberta",
  "Modern Variation": "Variante Moderna", "Accepted": "Aceito", "Declined": "Recusado", "Normal Variation": "Variante Normal",
};
const SUFIXOS = [["Variation", "Variante"], ["Attack", "Ataque"], ["Gambit", "Gambito"], ["Defense", "Defesa"], ["System", "Sistema"], ["Line", "Linha"], ["Opening", "Abertura"], ["Countergambit", "Contragambito"]];

function traduzirParte(p) {
  p = p.trim();
  if (FIXOS[p]) return FIXOS[p];
  for (const [en, pt] of SUFIXOS) {
    if (p.endsWith(" " + en)) return `${pt} ${p.slice(0, -en.length - 1)}`;
  }
  return p;
}

export function traduzir(nome) {
  if (!nome) return "";
  const [familia, ...resto] = nome.split(":");
  const fam = FAMILIAS[familia.trim()] || familia.trim();
  if (!resto.length) return fam;
  const partes = resto.join(":").split(",").map(traduzirParte);
  return `${fam}: ${partes.join(", ")}`;
}

/**
 * Para cada posição da partida (fens[0..n]), diz a abertura conhecida até ali.
 * Devolve [{ eco, nome, nomePt, teoria }] onde teoria = a posição está na base.
 */
export function identificar(fens) {
  const t = tabela || {};
  let atual = null;
  return fens.map((fen) => {
    const epd = fen.split(" ").slice(0, 4).join(" ");
    const achado = t[epd];
    if (achado) atual = { eco: achado[0], nome: achado[1], nomePt: traduzir(achado[1]) };
    return { ...(atual || { eco: "", nome: "", nomePt: "" }), teoria: !!achado };
  });
}
