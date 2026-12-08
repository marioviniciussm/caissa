// Ilustrações do treino: um emblema por habilidade e os ícones das medalhas.
// Desenhos próprios, em traço, que herdam a cor do texto (currentColor).

const T = (d) => `<g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</g>`;

export const ICONES = {
  // habilidades
  espada: T(`<path d="M14.5 3.5h6v6L10 20l-3-3z"/><path d="M5 15l4 4M3 21l3-3M17 7l-6 6"/>`),
  escudo: T(`<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M8.5 12l2.5 2.5L16 9.5"/>`),
  coroa: T(`<path d="M3 8l4 4 5-7 5 7 4-4-2 11H5z"/><path d="M5 19h14"/><circle cx="12" cy="5" r=".6"/>`),
  livro: T(`<path d="M4 5c3-1.5 5.5-1.5 8 0v15c-2.5-1.5-5-1.5-8 0z"/><path d="M20 5c-3-1.5-5.5-1.5-8 0v15c2.5-1.5 5-1.5 8 0z"/>`),
  balanca: T(`<path d="M12 4v16M7 20h10M5 7h14"/><path d="M5 7l-3 6c1.5 1.3 4.5 1.3 6 0zM19 7l-3 6c1.5 1.3 4.5 1.3 6 0z"/>`),
  torre: T(`<path d="M7 20h10M8 20l1-9h6l1 9M7 11h10M7 5v3h10V5M10 5v2M14 5v2"/>`),
  // medalhas
  peao: T(`<circle cx="12" cy="7" r="3"/><path d="M9.5 10.5h5L16 18H8zM6 20h12"/>`),
  olho: T(`<path d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>`),
  estrela: T(`<path d="M12 3l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8 6.6 19.7l1.1-6.1L3.2 9.4l6.1-.8z"/>`),
  chama: T(`<path d="M12 21c-4 0-6.5-2.6-6.5-6 0-3.8 3.3-5.6 3.8-9.5 2.6 1.6 4.2 4 4.4 6.3.8-.7 1.3-1.8 1.4-3 2 1.6 3.4 3.8 3.4 6.2 0 3.4-2.5 6-6.5 6z"/>`),
  raio: T(`<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>`),
  trofeu: T(`<path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H4.5c0 3 1.5 4.5 4 4.5M16 6h3.5c0 3-1.5 4.5-4 4.5M12 13v4M8.5 20h7M10 17h4"/>`),
  alvo: T(`<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r=".8"/>`),
  cadeado: T(`<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>`),
};

export const ICONE_GRUPO = { ataque: "espada", defesa: "escudo", mate: "coroa", abertura: "livro", trocas: "balanca", posicional: "torre" };

export function icone(nome, tamanho = 24) {
  return `<svg viewBox="0 0 24 24" width="${tamanho}" height="${tamanho}" aria-hidden="true">${ICONES[nome] || ICONES.alvo}</svg>`;
}

/** Emblema de habilidade: o ícone num brasão com anel de progresso do nível */
export function emblema(nome, pct = 0, tamanho = 64) {
  const r = 28, c = 2 * Math.PI * r;
  return `<svg class="emblema" viewBox="0 0 64 64" width="${tamanho}" height="${tamanho}" aria-hidden="true">
    <circle cx="32" cy="32" r="${r}" class="em-trilho"/>
    <circle cx="32" cy="32" r="${r}" class="em-anel" stroke-dasharray="${(c * Math.max(0, Math.min(100, pct))) / 100} ${c}" transform="rotate(-90 32 32)"/>
    <circle cx="32" cy="32" r="22" class="em-fundo"/>
    <g transform="translate(20 20)" class="em-icone">${ICONES[nome] || ICONES.alvo}</g>
  </svg>`;
}

/** Medalha: medalhão com fita; apagada enquanto não ganhou */
export function medalha(nome, ganhou) {
  return `<svg class="medalha ${ganhou ? "ganhou" : ""}" viewBox="0 0 64 72" width="56" height="63" aria-hidden="true">
    <path d="M22 4h8l4 18h-8zM34 4h8l-4 18h-8z" class="md-fita"/>
    <circle cx="32" cy="44" r="22" class="md-disco"/>
    <circle cx="32" cy="44" r="17" class="md-borda"/>
    <g transform="translate(20 32)" class="md-icone">${ICONES[ganhou ? nome : "cadeado"]}</g>
  </svg>`;
}
