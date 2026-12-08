// Gráficos simples em SVG/HTML, sem biblioteca externa (roda sem internet).
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const dataCurta = (t) => new Date(t * 1000).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" }).replace(".", "");
const mesAno = (t) => new Date(t * 1000).toLocaleDateString("pt-BR", { month: "short", year: "2-digit" }).replace(".", "");

function passoBonito(faixa, alvo = 4) {
  const bruto = faixa / alvo;
  const mag = Math.pow(10, Math.floor(Math.log10(bruto)));
  const n = bruto / mag;
  return (n < 1.5 ? 1 : n < 3 ? 2 : n < 7 ? 5 : 10) * mag;
}

/**
 * Gráfico de linhas ao longo do tempo.
 * series: [{ nome, cor, pontos: [{ t, v, id }] }]
 * opcoes: { altura, formato(v), yMin, yMax, aoClicar(id), legenda: bool }
 */
export function linhas(caixa, series, opcoes = {}) {
  const altura = opcoes.altura || 240;
  const formato = opcoes.formato || ((v) => Math.round(v));
  const todas = series.flatMap((s) => s.pontos);
  if (!todas.length) { caixa.innerHTML = `<p class="motivo">Sem dados no período.</p>`; return; }

  const desenhar = () => {
    const largura = Math.max(320, caixa.clientWidth || 600);
    const m = { e: 44, d: series.length > 1 ? 58 : 16, t: 10, b: 26 };
    const L = largura - m.e - m.d, A = altura - m.t - m.b;
    let t0 = Math.min(...todas.map((p) => p.t)), t1 = Math.max(...todas.map((p) => p.t));
    if (t1 === t0) { t0 -= 86400; t1 += 86400; }
    let y0 = opcoes.yMin ?? Math.min(...todas.map((p) => p.v));
    let y1 = opcoes.yMax ?? Math.max(...todas.map((p) => p.v));
    if (y1 === y0) { y0 -= 10; y1 += 10; }
    const passo = passoBonito(y1 - y0);
    y0 = Math.floor(y0 / passo) * passo; y1 = Math.ceil(y1 / passo) * passo;
    const X = (t) => m.e + ((t - t0) / (t1 - t0)) * L;
    const Y = (v) => m.t + A - ((v - y0) / (y1 - y0)) * A;

    let svg = "";
    for (let v = y0; v <= y1 + 1e-9; v += passo) {
      svg += `<line x1="${m.e}" x2="${m.e + L}" y1="${Y(v)}" y2="${Y(v)}" class="g-grade"/>
        <text x="${m.e - 8}" y="${Y(v) + 4}" text-anchor="end">${esc(formato(v))}</text>`;
    }
    const nx = Math.min(5, Math.max(2, Math.floor(L / 120)));
    for (let i = 0; i <= nx; i++) {
      const t = t0 + ((t1 - t0) * i) / nx;
      svg += `<text x="${X(t)}" y="${altura - 6}" text-anchor="${i === 0 ? "start" : i === nx ? "end" : "middle"}">${esc((t1 - t0) > 86400 * 120 ? mesAno(t) : dataCurta(t))}</text>`;
    }
    const rotulos = [];
    for (const s of series) {
      if (!s.pontos.length) continue;
      const d = s.pontos.map((p, i) => `${i ? "L" : "M"}${X(p.t).toFixed(1)},${Y(p.v).toFixed(1)}`).join("");
      svg += `<path d="${d}" fill="none" stroke="${s.cor}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
      const u = s.pontos[s.pontos.length - 1];
      svg += `<circle cx="${X(u.t)}" cy="${Y(u.v)}" r="4" fill="${s.cor}" stroke="#262135" stroke-width="2"/>`;
      if (series.length > 1) rotulos.push({ x: m.e + L + 8, y: Y(u.v) + 4, txt: formato(u.v) });
    }
    // afasta os rótulos do fim das linhas pra não encavalar
    rotulos.sort((a, b) => a.y - b.y);
    for (let i = 1; i < rotulos.length; i++) if (rotulos[i].y - rotulos[i - 1].y < 14) rotulos[i].y = rotulos[i - 1].y + 14;
    rotulos.forEach((r) => { svg += `<text x="${r.x}" y="${r.y}" class="g-rotulo">${esc(r.txt)}</text>`; });
    svg += `<line class="g-mira" x1="0" x2="0" y1="${m.t}" y2="${m.t + A}" stroke="var(--texto-3)" stroke-dasharray="3 3" visibility="hidden"/>
      <g class="g-pontos"></g>
      <rect class="g-alvo" x="${m.e}" y="${m.t}" width="${L}" height="${A}"/>`;

    const legenda = series.length > 1 && opcoes.legenda !== false
      ? `<div class="legenda">${series.map((s) => `<span><i style="background:${s.cor}"></i>${esc(s.nome)}</span>`).join("")}</div>` : "";
    caixa.innerHTML = `${legenda}<svg class="g-svg" width="${largura}" height="${altura}" viewBox="0 0 ${largura} ${altura}" role="img" aria-label="${esc(opcoes.rotulo || "Gráfico")}">${svg}</svg><div class="dica-grafico" hidden></div>`;

    // Camada de passar o mouse
    const el = caixa.querySelector("svg"), dica = caixa.querySelector(".dica-grafico");
    const mira = el.querySelector(".g-mira"), grupo = el.querySelector(".g-pontos"), alvo = el.querySelector(".g-alvo");
    let maisPerto = null;
    alvo.addEventListener("mousemove", (ev) => {
      const r = el.getBoundingClientRect();
      const x = ev.clientX - r.left;
      const t = t0 + ((x - m.e) / L) * (t1 - t0);
      const achados = series.map((s) => {
        let melhor = null;
        for (const p of s.pontos) if (!melhor || Math.abs(p.t - t) < Math.abs(melhor.t - t)) melhor = p;
        return melhor ? { s, p: melhor } : null;
      }).filter(Boolean);
      if (!achados.length) return;
      const ref = achados.reduce((a, b) => (Math.abs(a.p.t - t) <= Math.abs(b.p.t - t) ? a : b));
      maisPerto = ref.p;
      mira.setAttribute("x1", X(ref.p.t)); mira.setAttribute("x2", X(ref.p.t)); mira.setAttribute("visibility", "visible");
      grupo.innerHTML = achados.map(({ s, p }) => `<circle cx="${X(p.t)}" cy="${Y(p.v)}" r="5" fill="${s.cor}" stroke="#262135" stroke-width="2"/>`).join("");
      dica.hidden = false;
      dica.innerHTML = `<b>${esc(new Date(ref.p.t * 1000).toLocaleDateString("pt-BR"))}</b>` +
        achados.map(({ s, p }) => `<div>${series.length > 1 ? `<span style="color:${s.cor}">●</span> ${esc(s.nome)}: ` : ""}${esc(formato(p.v))}</div>`).join("") +
        (opcoes.aoClicar ? `<small class="fraco">Clique pra abrir a partida</small>` : "");
      const cx = X(ref.p.t);
      dica.style.left = Math.min(cx + 14, largura - dica.offsetWidth - 4) + "px";
      dica.style.top = (m.t + 6 + (legenda ? 24 : 0)) + "px";
    });
    alvo.addEventListener("mouseleave", () => { mira.setAttribute("visibility", "hidden"); grupo.innerHTML = ""; dica.hidden = true; });
    if (opcoes.aoClicar) alvo.addEventListener("click", () => { if (maisPerto && maisPerto.id) opcoes.aoClicar(maisPerto.id); });
  };

  desenhar();
  // redesenha quando a largura muda
  if (caixa._observador) caixa._observador.disconnect();
  let ultima = caixa.clientWidth;
  caixa._observador = new ResizeObserver(() => { if (Math.abs(caixa.clientWidth - ultima) > 8) { ultima = caixa.clientWidth; desenhar(); } });
  caixa._observador.observe(caixa);
}

/**
 * Barras horizontais. itens: [{ nome, valor, texto, cor, titulo }]
 * max: valor que enche a barra (padrão: o maior)
 */
export function barras(itens, opcoes = {}) {
  const max = opcoes.max ?? Math.max(...itens.map((i) => i.valor), 1);
  return `<div class="barras">${itens.map((i) => `
    <div class="barra-linha" title="${esc(i.titulo || "")}">
      <span>${esc(i.nome)}</span>
      <div class="trilho-barra"><div style="width:${Math.max(1.5, (i.valor / max) * 100)}%;background:${i.cor || "var(--latao)"}"></div></div>
      <span class="num">${esc(i.texto ?? i.valor)}</span>
    </div>`).join("")}</div>`;
}

/** Barra empilhada única com legenda. partes: [{ nome, valor, cor }] */
export function empilhada(partes) {
  const total = partes.reduce((s, p) => s + p.valor, 0) || 1;
  const visiveis = partes.filter((p) => p.valor > 0);
  return `<div class="empilhada">${visiveis.map((p) => `<div style="width:${(p.valor / total) * 100}%;background:${p.cor}" title="${esc(p.nome)}: ${p.valor}"></div>`).join("")}</div>
    <div class="legenda-empilhada">${visiveis.map((p) => `<span><i style="background:${p.cor}"></i>${esc(p.nome)} <b>${p.valor}</b> <span class="fraco">(${Math.round((p.valor / total) * 100)}%)</span></span>`).join("")}</div>`;
}
