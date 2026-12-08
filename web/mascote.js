// O treinador da Caíssa: um cavalo de latão com expressões.
// humor: feliz | animado | pensando | preocupado | assustado | chocado | neutro

const OLHO = { x: 70, y: 40 };

function olho(humor) {
  const { x, y } = OLHO;
  switch (humor) {
    case "feliz": // olho fechado de alegria
      return `<path d="M${x - 8} ${y + 2} q8 -9 16 0" class="m-traco" />`;
    case "animado": // estrela no olho
      return `<circle cx="${x}" cy="${y}" r="9" class="m-olho"/>
        <path d="M${x} ${y - 6} l1.8 4 4.2 .4 -3.2 2.8 1 4.2 -3.8 -2.2 -3.8 2.2 1 -4.2 -3.2 -2.8 4.2 -.4z" class="m-estrela"/>`;
    case "pensando":
      return `<circle cx="${x}" cy="${y}" r="8.5" class="m-olho"/><circle cx="${x + 2}" cy="${y - 4}" r="3.6" class="m-pupila"/>`;
    case "preocupado":
      return `<circle cx="${x}" cy="${y}" r="8.5" class="m-olho"/><circle cx="${x - 1}" cy="${y + 1.5}" r="3.8" class="m-pupila"/>`;
    case "assustado":
      return `<circle cx="${x}" cy="${y}" r="10" class="m-olho"/><circle cx="${x}" cy="${y}" r="2.6" class="m-pupila"/>`;
    case "chocado":
      return `<circle cx="${x}" cy="${y}" r="11" class="m-olho"/><circle cx="${x}" cy="${y}" r="2" class="m-pupila"/>`;
    default:
      return `<circle cx="${x}" cy="${y}" r="8.5" class="m-olho"/><circle cx="${x + 2.5}" cy="${y}" r="3.8" class="m-pupila"/>`;
  }
}

function sobrancelha(humor) {
  const { x, y } = OLHO;
  const formas = {
    feliz: `M${x - 9} ${y - 12} q9 -6 18 0`,
    animado: `M${x - 9} ${y - 15} q9 -7 18 0`,
    pensando: `M${x - 8} ${y - 15} l17 -4`,
    preocupado: `M${x - 9} ${y - 16} l17 5`,
    assustado: `M${x - 9} ${y - 17} q9 -8 18 0`,
    chocado: `M${x - 10} ${y - 19} q10 -9 20 0`,
    neutro: `M${x - 8} ${y - 13} l16 -1`,
  };
  return `<path d="${formas[humor] || formas.neutro}" class="m-traco m-sobrancelha"/>`;
}

function boca(humor) {
  const formas = {
    feliz: `<path d="M86 70 q6 6 13 1" class="m-traco"/>`,
    animado: `<path d="M84 68 q8 9 16 1 z" class="m-boca-aberta"/>`,
    pensando: `<path d="M88 71 l9 -1" class="m-traco"/>`,
    preocupado: `<path d="M87 73 q6 -5 12 0" class="m-traco"/>`,
    assustado: `<ellipse cx="93" cy="71" rx="4" ry="5" class="m-boca-aberta"/>`,
    chocado: `<ellipse cx="93" cy="72" rx="5" ry="7" class="m-boca-aberta"/>`,
    neutro: `<path d="M87 71 q6 2 11 0" class="m-traco"/>`,
  };
  return formas[humor] || formas.neutro;
}

function extras(humor) {
  if (humor === "chocado") return `<path d="M48 22 q-4 7 0 10 q4 -3 0 -10z" class="m-gota"/>`;
  if (humor === "preocupado") return `<path d="M50 30 q-3 5 0 7 q3 -2 0 -7z" class="m-gota"/>`;
  if (humor === "pensando") return `<circle cx="108" cy="18" r="3" class="m-bolha"/><circle cx="116" cy="8" r="4.5" class="m-bolha"/>`;
  if (humor === "animado") return `<path d="M104 26 l4 -8 M110 34 l8 -4 M98 20 l1 -9" class="m-brilho"/>`;
  return "";
}

/** SVG do treinador. tamanho em px. */
export function mascote(humor = "neutro", tamanho = 88) {
  return `<svg class="mascote humor-${humor}" width="${tamanho}" height="${tamanho}" viewBox="0 0 124 124" aria-hidden="true">
    <path class="m-corpo" d="M30 116 H96 L92 100 C86 92 82 82 84 70 L98 76 C107 79 113 73 110 64 L100 42 C94 27 82 17 64 15 L60 5 L51 16 C38 23 30 36 28 52 C26 66 34 78 41 86 C35 94 30 104 30 116 Z"/>
    <path class="m-crina" d="M51 16 C40 24 33 36 31 50 M47 28 l-8 -2 M42 40 l-8 -1 M39 53 l-8 1 M40 66 l-7 3"/>
    <path class="m-base" d="M24 116 H102 V121 H24 Z"/>
    <circle cx="103" cy="63" r="2.6" class="m-narina"/>
    ${olho(humor)}${sobrancelha(humor)}${boca(humor)}${extras(humor)}
  </svg>`;
}

/** Humor do treinador conforme a classificação do lance */
export function humorDaClasse(classe, ehVoce = true, mate = false) {
  if (mate) return ehVoce ? "animado" : "chocado";
  if (!ehVoce) {
    // lance do adversário: o treinador torce por você
    return { erro_grave: "animado", chance_perdida: "feliz", erro: "feliz", imprecisao: "feliz", bom: "pensando", otimo: "preocupado", melhor: "preocupado", brilhante: "assustado" }[classe] || "neutro";
  }
  return { brilhante: "animado", melhor: "feliz", otimo: "feliz", bom: "feliz", imprecisao: "preocupado", erro: "assustado", chance_perdida: "preocupado", erro_grave: "chocado" }[classe] || "neutro";
}
