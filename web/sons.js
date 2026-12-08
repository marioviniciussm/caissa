// Sons das peças. O conjunto "Madeira" é da própria Caíssa (gerado por síntese);
// os outros vêm do Lichess (licença AGPL, ver sons/LICENCAS.txt).
import { prefs } from "./prefs.js";

export const CONJUNTOS = {
  madeira: "Madeira",
  sfx: "Clássico",
  piano: "Piano",
  nes: "8 bits",
  futuristic: "Futurista",
};

// Qual arquivo toca em cada evento
const ARQUIVOS = {
  madeira: {
    lance: ["sons/lance1.mp3", "sons/lance2.mp3", "sons/lance3.mp3"],
    captura: ["sons/captura.mp3"], xeque: ["sons/xeque.mp3"], roque: ["sons/roque.mp3"],
    promocao: ["sons/promocao.mp3"], fim: ["sons/fim.mp3"], certo: ["sons/certo.mp3"], errado: ["sons/errado.mp3"],
  },
};
for (const k of ["sfx", "piano", "nes", "futuristic"]) {
  const p = (n) => [`sons/${k}/${n}.mp3`];
  ARQUIVOS[k] = {
    lance: p("Move"), captura: p("Capture"), xeque: p("Check"), roque: p("Move"),
    promocao: p("Move"), fim: p("Victory"), certo: p("Confirmation"), errado: p("Error"),
  };
}

let ctx = null;
const buffers = new Map(); // caminho -> Promise<AudioBuffer>

function audio() {
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === "suspended") ctx.resume();
  return ctx;
}

function carregar(caminho) {
  if (!buffers.has(caminho)) {
    buffers.set(caminho, fetch(caminho)
      .then((r) => r.arrayBuffer())
      .then((b) => audio().decodeAudioData(b))
      .catch(() => null));
  }
  return buffers.get(caminho);
}

/** Carrega o conjunto escolhido antes de precisar (evita atraso no primeiro som) */
export function preCarregar() {
  const lista = ARQUIVOS[prefs().estiloSom] || ARQUIVOS.madeira;
  Object.values(lista).flat().forEach(carregar);
}

/** tipo: lance | captura | xeque | roque | promocao | fim | certo | errado */
export async function tocar(tipo) {
  if (!prefs().sons) return;
  let a;
  try { a = audio(); } catch (e) { return; }
  const lista = (ARQUIVOS[prefs().estiloSom] || ARQUIVOS.madeira)[tipo] || ARQUIVOS.madeira.lance;
  const caminho = lista[Math.floor(Math.random() * lista.length)];
  const buf = await carregar(caminho);
  if (!buf) return;
  const fonte = a.createBufferSource();
  fonte.buffer = buf;
  const ganho = a.createGain();
  ganho.gain.value = prefs().volume;
  fonte.connect(ganho).connect(a.destination);
  fonte.start();
}

/** Escolhe o som certo a partir do lance (formato do chess.js) */
export function somDoLance(lance, fimDeJogo = false) {
  if (!lance) return;
  if (fimDeJogo || lance.san.includes("#")) return tocar("fim");
  if (lance.san.includes("+")) return tocar("xeque");
  if (lance.san.includes("=")) return tocar("promocao");
  if (lance.san.startsWith("O-O")) return tocar("roque");
  if (lance.captured || lance.san.includes("x")) return tocar("captura");
  tocar("lance");
}
