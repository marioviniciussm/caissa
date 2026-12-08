// Preferências de aparência e som, guardadas por perfil (neste navegador).

// Tabuleiros com textura (imagens em lib/texturas) e de cor lisa.
// clara/escura das texturas servem pra destacar casas e pras coordenadas.
export const TEXTURAS = {
  madeira:  { nome: "Madeira",  clara: "#e6c896", escura: "#94602f" },
  nogueira: { nome: "Nogueira", clara: "#d2b183", escura: "#5c3a22" },
  bordo:    { nome: "Bordo",    clara: "#efdcba", escura: "#b07b48" },
  marmore:  { nome: "Mármore",  clara: "#ebe9e4", escura: "#4a5d50" },
  granito:  { nome: "Granito",  clara: "#cfc6bc", escura: "#4d4249" },
  ardosia:  { nome: "Ardósia",  clara: "#aeb3b9", escura: "#3f454c" },
  couro:    { nome: "Couro",    clara: "#dcc6a2", escura: "#6a3227" },
  torneio:  { nome: "Torneio",  clara: "#e8eadc", escura: "#567f53" },
  ebano:    { nome: "Ébano",    clara: "#7a5640", escura: "#33241b", escuro: true },
  "marmore-negro": { nome: "Mármore negro", clara: "#8d8d94", escura: "#3c3c42", escuro: true },
  rubi:     { nome: "Rubi",     clara: "#a03c43", escura: "#3a2428", escuro: true },
  carbono:  { nome: "Carbono",  clara: "#68686f", escura: "#36363c", escuro: true },
};

export const TEMAS = {
  verde:    { nome: "Verde",    clara: "#eeeed2", escura: "#769656" },
  marrom:   { nome: "Marrom",   clara: "#f0d9b5", escura: "#b58863" },
  caramelo: { nome: "Caramelo", clara: "#e9c99d", escura: "#a6713f" },
  azul:     { nome: "Azul",     clara: "#dee3e6", escura: "#8ca2ad" },
  oceano:   { nome: "Oceano",   clara: "#d6e4ee", escura: "#4f7ca0" },
  cinza:    { nome: "Cinza",    clara: "#dcdcdc", escura: "#8f8f8f" },
  noturno:  { nome: "Noturno",  clara: "#8e98a4", escura: "#4f5966", escuro: true },
  roxo:     { nome: "Roxo",     clara: "#e6def0", escura: "#8a70a8" },
  coral:    { nome: "Coral",    clara: "#f4e2d5", escura: "#cf7c6a" },
  areia:    { nome: "Areia",    clara: "#f3e7c8", escura: "#c8a466" },
  menta:    { nome: "Menta",    clara: "#e3efe2", escura: "#6fa38d" },
  vermelho: { nome: "Vermelho", clara: "#f1dcd6", escura: "#b8524a" },
  // escuros, pra usar de noite
  meianoite:  { nome: "Meia-noite",      clara: "#7d7d86", escura: "#3d3d45", escuro: true },
  carvao:     { nome: "Carvão",          clara: "#8a8a8a", escura: "#4a4a4a", escuro: true },
  rubro:      { nome: "Vermelho e preto", clara: "#b0393f", escura: "#3a3a3d", escuro: true },
  vinho:      { nome: "Vinho",           clara: "#a5787c", escura: "#5c2a33", escuro: true },
  sangue:     { nome: "Sangue",          clara: "#8e3a3e", escura: "#45232a", escuro: true },
  grafite:    { nome: "Grafite azul",    clara: "#6b7887", escura: "#323b46", escuro: true },
  ametista:   { nome: "Ametista",        clara: "#7f6f99", escura: "#3c3150", escuro: true },
  floresta:   { nome: "Floresta noturna", clara: "#6f8a73", escura: "#2f4234", escuro: true },
};

// Tema do app inteiro (cores da interface)
export const TEMAS_APP = {
  lance:   { nome: "Caíssa", desc: "Violeta e latão" },
  rubro:   { nome: "Noite vermelha", desc: "Preto e vermelho" },
  grafite: { nome: "Grafite", desc: "Cinza escuro e latão" },
};

export const PECAS = {
  cburnett: "Clássico",
  merida: "Merida",
  chessnut: "Chessnut",
  mpchess: "MPChess",
  fantasy: "Fantasia",
  celtic: "Celta",
  spatial: "Espacial",
  papercut: "Papel",
  totoy: "Totoy",
  rhosgfx: "Rhos",
  shapes: "Formas",
};

export const PADRAO = {
  tema: "nogueira",
  pecas: "cburnett",
  coordenadas: true,
  animacao: "normal",   // rapida | normal | lenta | nenhuma
  ultimoLance: true,    // destacar o último lance
  setas: true,          // seta do melhor lance
  selos: true,          // selos (?!, ?, ??) no tabuleiro
  barra: true,          // barra de avaliação
  grafico: true,        // gráfico da partida
  sons: true,
  volume: 0.6,
  estiloSom: "madeira", // madeira | sfx | piano | nes | futuristic
  motor: true,          // motor ao vivo ao explorar
  linhasMotor: 3,
  autoplay: 900,        // velocidade (ms) dos lances animados no "Melhor"
  brilho: 1,            // brilho do tabuleiro (pra usar de noite)
  tamanho: 620,         // largura máxima do tabuleiro, em px
  temaApp: "lance",
};

export const DURACAO_ANIMACAO = { rapida: 90, normal: 180, lenta: 320, nenhuma: 0 };

let atuais = { ...PADRAO };
let perfilAtual = null;
const ouvintes = new Set();

export function prefs() { return atuais; }
export function ouvir(fn) { ouvintes.add(fn); return () => ouvintes.delete(fn); }

export function carregar(perfilId) {
  perfilAtual = perfilId;
  let salvas = {};
  try { salvas = JSON.parse(localStorage.getItem("prefs:" + perfilId) || "{}"); } catch (e) {}
  atuais = { ...PADRAO, ...salvas };
  if (!TEMAS[atuais.tema] && !TEXTURAS[atuais.tema]) atuais.tema = PADRAO.tema;
  if (!TEMAS_APP[atuais.temaApp]) atuais.temaApp = "lance";
  if (!["madeira", "sfx", "piano", "nes", "futuristic"].includes(atuais.estiloSom)) atuais.estiloSom = "madeira";
  if (!PECAS[atuais.pecas]) atuais.pecas = PADRAO.pecas;
  aplicar();
  return atuais;
}

export function mudar(chave, valor) {
  atuais = { ...atuais, [chave]: valor };
  try { localStorage.setItem("prefs:" + perfilAtual, JSON.stringify(atuais)); } catch (e) {}
  aplicar();
  ouvintes.forEach((f) => f(atuais, chave));
}

export function restaurarPadrao() {
  atuais = { ...PADRAO };
  try { localStorage.removeItem("prefs:" + perfilAtual); } catch (e) {}
  aplicar();
  ouvintes.forEach((f) => f(atuais, "*"));
}

// Desenho das casas como SVG (igual o chessground faz)
function svgTabuleiro(clara, escura) {
  let casas = "";
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    if ((x + y) % 2) casas += `<rect x="${x}" y="${y}" width="1" height="1"/>`;
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8" shape-rendering="crispEdges"><rect width="8" height="8" fill="${clara}"/><g fill="${escura}">${casas}</g></svg>`;
  return `url('data:image/svg+xml;base64,${btoa(svg)}')`;
}

export function aplicar() {
  const textura = TEXTURAS[atuais.tema];
  const t = textura || TEMAS[atuais.tema];
  const fundo = textura ? `url('lib/texturas/${atuais.tema}.jpg')` : svgTabuleiro(t.clara, t.escura);
  let estilo = document.getElementById("estilo-tabuleiro");
  if (!estilo) {
    estilo = document.createElement("style");
    estilo.id = "estilo-tabuleiro";
    document.head.appendChild(estilo);
  }
  estilo.textContent = `
    .cg-wrap cg-board { background-color: ${t.clara}; background-image: ${fundo}; background-size: cover; }
    .cg-wrap coords coord { color: rgba(255,255,255,.92) !important; text-shadow: 0 0 2px rgba(0,0,0,.85), 0 0 1px rgba(0,0,0,.9); font-weight: 700; opacity: .9; }
    ${atuais.ultimoLance ? "" : ".cg-wrap cg-board square.last-move { background: none; }"}
    .cg-wrap cg-board::before { content: ""; position: absolute; inset: 0; background: #000; opacity: ${(1 - (atuais.brilho ?? 1)).toFixed(2)}; pointer-events: none; }
    :root { --tab-max: ${atuais.tamanho || 620}px; }
  `;
  document.body.dataset.temaApp = atuais.temaApp;
  document.body.className = document.body.className.replace(/\bpecas-\S+/g, "").trim();
  if (atuais.pecas !== "cburnett") document.body.classList.add("pecas-" + atuais.pecas);
}

export function imagemTema(nome) {
  if (TEXTURAS[nome]) return `url('lib/texturas/${nome}-mini.jpg')`;
  const t = TEMAS[nome];
  return svgTabuleiro(t.clara, t.escura);
}

export function imagemPeca(conjunto, peca) {
  return `lib/pecas/${conjunto}/${peca}.svg`; // peca: "wN", "bQ"...
}
