// Seção "Relatório": como você está jogando, pontos fortes e fracos.
import { mascote } from "./mascote.js";
import { miniTabuleiro } from "./mini-tabuleiro.js";
import { CLASSES } from "./classificar.js";
import { barras, empilhada, linhas } from "./graficos.js";
import { FAIXAS_RELOGIO, FASES, RITMOS, calcular, leitura } from "./relatorio-dados.js";
import { TIPOS } from "./explicacoes.js";
import { atualizarAnalise } from "./analise.js";

const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmt = (v, casas = 0) => (v == null ? "–" : v.toFixed(casas).replace(".", ","));
const data = (t) => new Date(t * 1000).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit" });
const COR_RITMO = { blitz: "#BB7F22", rapid: "#2FA596", daily: "#9A7BE6", bullet: "#DF6655" };
const DIA = 86400;

let cacheAnalises = { perfil: null, dados: null, versao: -1 };
let versaoAnalises = 0;

/** Avisa que há análise nova (o relatório recarrega na próxima vez) */
export function analisesMudaram() { versaoAnalises++; }

export async function carregarAnalises(perfil, api) {
  if (cacheAnalises.perfil === perfil.id && cacheAnalises.versao === versaoAnalises && cacheAnalises.dados) return cacheAnalises.dados;
  const dados = await api(`/api/perfis/${perfil.id}/analises`);
  // Análises com regras antigas: reclassifica e salva de volta
  const mudaram = [];
  for (const [id, a] of Object.entries(dados)) {
    if (await atualizarAnalise(a)) {
      mudaram.push(id);
      await new Promise((r) => setTimeout(r, 0)); // não trava a tela
    }
  }
  for (const id of mudaram) {
    try { await api(`/api/perfis/${perfil.id}/analises/${id}`, { method: "PUT", body: dados[id] }); } catch (e) {}
  }
  cacheAnalises = { perfil: perfil.id, dados, versao: versaoAnalises, mudaram: mudaram.length };
  return dados;
}

/** Atualiza as análises antigas pra regra nova. Devolve quantas mudaram. */
export async function migrarAnalises(perfil, api) {
  await carregarAnalises(perfil, api);
  const n = cacheAnalises.mudaram || 0;
  cacheAnalises.mudaram = 0;
  return n;
}

function lembrado(k, padrao) { try { return localStorage.getItem(k) ?? padrao; } catch (e) { return padrao; } }
function lembrar(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

function intervalo(valor) {
  const agora = Date.now() / 1000;
  if (valor === "tudo") return [0, Infinity];
  if (valor === "ano") return [new Date(new Date().getFullYear(), 0, 1).getTime() / 1000, Infinity];
  return [agora - parseInt(valor, 10) * DIA, Infinity];
}

/** Desenha o relatório. ctx: { perfil, partidas, api, irPara(hash) } */
export async function desenharRelatorio(el, ctx, ancora) {
  const periodo = lembrado("rel-periodo", "90");
  const ritmo = lembrado("rel-ritmo", "");
  const ritmos = [...new Set(ctx.partidas.map((p) => p.ritmo))];

  el.innerHTML = `
    <header class="cabecalho">
      <div>
        <h1>${ctx.amigo ? `Relatório de ${esc(ctx.amigo)}` : "Relatório"}</h1>
        <p>${ctx.amigo ? `Como ${esc(ctx.amigo)} está jogando. Aqui, "você" é ${esc(ctx.amigo)}.` : "Como você está jogando: o que funciona, o que custa pontos e onde treinar."}</p>
      </div>
      <div class="acoes-cab">
        <select id="rel-periodo" aria-label="Período">
          ${[["30", "Últimos 30 dias"], ["90", "Últimos 3 meses"], ["180", "Últimos 6 meses"], ["365", "Últimos 12 meses"], ["ano", "Este ano"], ["tudo", "Todo o período"]]
            .map(([v, n]) => `<option value="${v}" ${v === periodo ? "selected" : ""}>${n}</option>`).join("")}
        </select>
        <select id="rel-ritmo" aria-label="Ritmo">
          <option value="">Todos os ritmos</option>
          ${ritmos.map((r) => `<option value="${r}" ${r === ritmo ? "selected" : ""}>${RITMOS[r] || r}</option>`).join("")}
        </select>
      </div>
    </header>
    <div id="rel-corpo"><p class="vazio">Montando o relatório...</p></div>`;

  el.querySelector("#rel-periodo").onchange = (ev) => { lembrar("rel-periodo", ev.target.value); desenharRelatorio(el, ctx); };
  el.querySelector("#rel-ritmo").onchange = (ev) => { lembrar("rel-ritmo", ev.target.value); desenharRelatorio(el, ctx); };

  const analises = await carregarAnalises(ctx.perfil, ctx.api);
  const [de, ate] = intervalo(periodo);
  const lista = ctx.partidas.filter((p) => p.fim >= de && p.fim <= ate && (!ritmo || p.ritmo === ritmo));
  const corpo = el.querySelector("#rel-corpo");

  if (!lista.length) {
    corpo.innerHTML = `<div class="rel-vazio">${mascote("pensando", 84)}<div><p>Nenhuma partida nesse período.</p><button class="btn" id="rel-tudo">Ver todo o período</button></div></div>`;
    corpo.querySelector("#rel-tudo").onclick = () => { lembrar("rel-periodo", "tudo"); desenharRelatorio(el, ctx); };
    return;
  }

  // Dá uma folga pro navegador antes da conta pesada
  await new Promise((r) => setTimeout(r, 20));
  const R = calcular(lista, analises);
  corpo.innerHTML = montar(R, ctx);
  ligar(corpo, R, ctx);

  if (ancora) {
    const alvo = corpo.querySelector("#rel-" + ancora);
    if (alvo) alvo.scrollIntoView({ behavior: "smooth", block: "start" });
  }
}

function montar(R, ctx) {
  const semAnalise = R.nAnalisadas === 0;
  const leituraHtml = leitura(R).map((f) => `<p>${esc(f)}</p>`).join("");
  const humor = R.pontos.fracos.length > R.pontos.fortes.length + 1 ? "pensando" : "feliz";

  const ratings = Object.entries(R.variacaoRating).map(([k, v]) => `
    <div><div class="valor">${v.atual}${v.n > 1 ? `<span class="delta ${v.dif > 0 ? "sobe" : v.dif < 0 ? "desce" : ""}">${v.dif > 0 ? "+" : ""}${v.dif}</span>` : ""}</div>
    <div class="rotulo">Rating ${RITMOS[k] || k}</div></div>`).join("");

  const ponto = (p, simbolo) => `<li><span class="icone">${simbolo}</span><div><b>${esc(p.titulo)}</b><span class="det">${esc(p.det)}</span>
    ${p.link ? ` <a href="${p.link}">Ver detalhes</a>` : ""}</div></li>`;

  return `
    <div class="leitura">${mascote(humor, 92)}<div>${leituraHtml}</div></div>

    <div class="placar" style="margin-top:28px">
      <div><div class="valor">${R.n}</div><div class="rotulo">Partidas</div></div>
      <div><div class="valor">${fmt(R.aproveitamento)}%</div><div class="rotulo">Dos pontos</div></div>
      <div><div class="valor">${fmt(R.precisaoMedia, 1)}${R.precisaoMedia != null ? "%" : ""}</div><div class="rotulo">Precisão média</div></div>
      ${ratings}
    </div>

    ${semAnalise ? `<div class="rel-vazio">${mascote("pensando", 72)}<div><p>Analise algumas partidas pra ver erros, fases e padrões. O resto do relatório depende disso.</p>${ctx.amigo ? "" : `<a class=\"btn primario\" href=\"#partidas\">Ir para Partidas</a>`}</div></div>` : ""}

    ${semAnalise ? "" : brilhantes(R, ctx)}

    <section class="rel-secao" id="rel-fortes">
      <h2>Pontos fortes e fracos</h2>
      <p class="rel-intro">A Caíssa compara suas partidas entre si: fases, relógio, cores, aberturas e tipos de erro.</p>
      <div class="rel-duas">
        <div><h3>Funciona</h3>
          ${R.pontos.fortes.length ? `<ul class="pontos fortes">${R.pontos.fortes.map((p) => ponto(p, "+")).join("")}</ul>` : `<p class="suave">Ainda não dá pra apontar com segurança. Mais partidas analisadas ajudam.</p>`}</div>
        <div><h3>Custa pontos</h3>
          ${R.pontos.fracos.length ? `<ul class="pontos fracos">${R.pontos.fracos.map((p) => ponto(p, "!")).join("")}</ul>` : `<p class="suave">Nada se destaca como problema nesse período.</p>`}</div>
      </div>
    </section>

    <section class="rel-secao" id="rel-evolucao">
      <h2>Evolução</h2>
      <p class="rel-intro">Passe o mouse pra ver cada partida. Clique pra abrir.</p>
      <div class="rel-duas">
        <div class="grafico-caixa"><h3>Rating</h3><div class="sub">Partidas valendo rating</div><div id="g-rating"></div></div>
        <div class="grafico-caixa"><h3>Precisão</h3><div class="sub">Média das últimas 10 partidas analisadas</div><div id="g-precisao"></div></div>
      </div>
    </section>

    ${semAnalise ? "" : `
    <section class="rel-secao" id="rel-fases">
      <h2>Onde você erra</h2>
      <p class="rel-intro">Porcentagem dos seus lances que foram erro ou erro grave.</p>
      <div class="rel-duas">
        <div><h3>Por fase da partida</h3><p class="rel-intro">Abertura são os primeiros 12 lances. Final é quando sobra pouco material.</p>
          ${barras(Object.entries(FASES).map(([k, nome]) => {
            const f = R.fases[k];
            const taxa = f.lances ? (f.erros / f.lances) * 100 : 0;
            return { nome, valor: taxa, texto: f.lances ? fmt(taxa, 1) + "%" : "–", cor: "#E5823A", titulo: `${f.lances} lances, ${f.erros} erros, precisão ${f.lances ? fmt(f.somaPrec / f.lances) : "–"}%` };
          }))}
          <p class="motivo" style="margin-top:10px">${Object.entries(FASES).map(([k, n]) => `${n}: precisão ${R.fases[k].lances ? fmt(R.fases[k].somaPrec / R.fases[k].lances) + "%" : "–"}`).join(". ")}.</p>
        </div>
        <div id="rel-relogio"><h3>Pelo tempo no relógio</h3><p class="rel-intro">Quanto do tempo inicial ainda restava quando você jogou.</p>
          ${R.relogio.folga.lances + R.relogio.aperto.lances === 0 ? `<p class="suave">Sem dados de relógio (partidas diárias não contam).</p>` :
            barras(FAIXAS_RELOGIO.map((f) => {
              const r = R.relogio[f.id];
              const taxa = r.lances ? (r.erros / r.lances) * 100 : 0;
              return { nome: f.nome, valor: taxa, texto: r.lances ? fmt(taxa, 1) + "%" : "–", cor: "#E5484D", titulo: `${r.lances} lances, ${r.erros} erros` };
            }))}
        </div>
      </div>
    </section>

    <section class="rel-secao" id="rel-padroes">
      <h2>Erros que se repetem</h2>
      <p class="rel-intro">Seus lances ruins agrupados pelo motivo. Clique num exemplo pra ver a posição.</p>
      ${padroes(R, ctx)}
    </section>`}

    <section class="rel-secao" id="rel-aberturas">
      <h2>Aberturas</h2>
      <p class="rel-intro">As famílias de abertura que você mais joga, separadas por cor.</p>
      <div class="tabela-caixa"><table class="tabela">
        <thead><tr><th>Abertura</th><th>Cor</th><th class="num">Partidas</th><th class="num">V</th><th class="num">E</th><th class="num">D</th><th class="num">Pontos</th><th class="num">Precisão</th></tr></thead>
        <tbody>${R.aberturas.slice(0, 14).map((a) => `
          <tr><td>${esc(a.nome)}</td><td><span class="peca ${a.cor}"></span>${a.cor === "brancas" ? "Brancas" : "Pretas"}</td>
          <td class="num">${a.n}</td><td class="num">${a.v}</td><td class="num">${a.e}</td><td class="num">${a.d}</td>
          <td class="num"><b style="color:${a.aproveitamento >= 55 ? "var(--vitoria)" : a.aproveitamento <= 40 ? "var(--derrota)" : "var(--texto)"}">${fmt(a.aproveitamento)}%</b></td>
          <td class="num">${a.precisao != null ? fmt(a.precisao) + "%" : "–"}</td></tr>`).join("")}</tbody>
      </table></div>
      <p class="motivo" style="margin-top:8px">Brancas: ${fmt(R.cor.brancas.aproveitamento)}% dos pontos em ${R.cor.brancas.n} partidas. Pretas: ${fmt(R.cor.pretas.aproveitamento)}% em ${R.cor.pretas.n}.</p>
    </section>

    <section class="rel-secao" id="rel-fim">
      <h2>Como as partidas terminam</h2>
      <div class="rel-duas">
        <div><h3>Suas vitórias</h3>${Object.keys(R.comoGanha).length ? empilhada(Object.entries(R.comoGanha).sort((a, b) => b[1] - a[1]).map(([nome, valor], i) => ({ nome, valor, cor: ["#5FBF8F", "#2FA596", "#9A7BE6", "#BB7F22", "#8D859C"][i] || "#8D859C" }))) : `<p class="suave">Nenhuma vitória no período.</p>`}</div>
        <div><h3>Suas derrotas</h3>${Object.keys(R.comoPerde).length ? empilhada(Object.entries(R.comoPerde).sort((a, b) => b[1] - a[1]).map(([nome, valor], i) => ({ nome, valor, cor: ["#E5484D", "#E5823A", "#BB7F22", "#9A7BE6", "#8D859C"][i] || "#8D859C" }))) : `<p class="suave">Nenhuma derrota no período.</p>`}</div>
      </div>
      ${R.vantagemPerdida.length ? `<h3 style="margin-top:22px">Vantagens que escaparam</h3><p class="rel-intro">Você chegou a ter mais de 85% de chance de vencer.</p>
        <div class="padrao-exemplos">${R.vantagemPerdida.slice(-10).reverse().map((p) => `<a class="exemplo" href="${ctx.prefixo || "#p/"}${p.id}">${data(p.fim)} contra ${esc(p.adversario)}</a>`).join("")}</div>` : ""}
      ${R.viradas.length ? `<h3 style="margin-top:22px">Partidas salvas</h3><p class="rel-intro">Estavam quase perdidas e você não perdeu.</p>
        <div class="padrao-exemplos">${R.viradas.slice(-10).reverse().map((p) => `<a class="exemplo" href="${ctx.prefixo || "#p/"}${p.id}">${data(p.fim)} contra ${esc(p.adversario)}</a>`).join("")}</div>` : ""}
    </section>`;
}

const MOSTRAR_BRILHANTES = 6;
function brilhantes(R, ctx) {
  const lista = [...R.brilhantes].sort((a, b) => b.fim - a.fim);
  const quem = ctx.amigo ? esc(ctx.amigo) : "Você";
  const selo = { simbolo: CLASSES.brilhante.simbolo, cor: CLASSES.brilhante.cor };
  const cartao = (b, k) => `
    <a class="brilhante-cartao" href="${ctx.prefixo || "#p/"}${b.id}/${b.ply}" ${k >= MOSTRAR_BRILHANTES ? "hidden" : ""}>
      ${miniTabuleiro(b.fen, b.uci, { lado: b.lado, selo, san: b.san })}
      <span class="brilhante-info"><b>${Math.ceil(b.ply / 2)}${b.ply % 2 ? "." : "..."} ${esc(b.san)}</b>
        <small>contra ${esc(b.adversario)} · ${data(b.fim)}${b.resultado === "vitoria" ? " · venceu" : b.resultado === "empate" ? " · empatou" : ""}</small></span>
    </a>`;
  return `
    <section class="rel-secao" id="rel-brilhantes">
      <h2><span class="selo-titulo" style="--c:${selo.cor}">!!</span> ${lista.length ? `Brilhantes <span class="fraco">(${lista.length})</span>` : "Brilhantes"}</h2>
      <p class="rel-intro">Brilhante é um sacrifício que deu certo: ${ctx.amigo ? "a pessoa entregou" : "você entregou"} material de propósito e o lance era o melhor ou quase. ${lista.length ? "Toque num pra ver o lance na partida." : ""}</p>
      ${lista.length ? `<div class="brilhantes-grade">${lista.map(cartao).join("")}</div>
        ${lista.length > MOSTRAR_BRILHANTES ? `<button class="btn" id="rel-mais-brilhantes" style="margin-top:12px">Ver todos os ${lista.length}</button>` : ""}`
      : `<p class="suave">${quem === "Você" ? "Nenhum brilhante" : `${quem} não tem brilhante`} nas partidas analisadas desse período. Eles são raros mesmo.</p>`}
    </section>`;
}

function padroes(R, ctx) {
  const lista = Object.entries(R.tipos).sort((a, b) => b[1].n - a[1].n);
  if (!lista.length) return `<p class="suave">Nenhum erro classificado ainda.</p>`;
  const max = lista[0][1].n;
  const total = lista.reduce((s, [, t]) => s + t.n, 0);
  return lista.map(([k, t]) => `
    <div class="padrao">
      <div class="padrao-topo">
        <b>${esc(TIPOS[k])}</b>
        <div class="trilho-barra" style="height:12px;background:var(--sup-2);border-radius:0 6px 6px 0;overflow:hidden">
          <div style="height:100%;width:${(t.n / max) * 100}%;background:#E5823A;border-radius:0 6px 6px 0"></div></div>
        <span class="num" style="text-align:right;font-weight:600">${t.n} <span class="fraco">(${Math.round((t.n / total) * 100)}%)</span></span>
        ${ctx.amigo ? "" : `<a class="treinar-tema" href="#treino/tipo/${k}" title="Treinar posições suas com esse erro">Treinar</a>`}
      </div>
      <div class="padrao-exemplos">${t.exemplos.map((e) => `<a class="exemplo" href="${ctx.prefixo || "#p/"}${e.id}/${e.ply}">${Math.ceil(e.ply / 2)}${e.ply % 2 ? "." : "..."} ${esc(e.san)}, contra ${esc(e.adversario)}</a>`).join("")}</div>
    </div>`).join("");
}

function ligar(corpo, R, ctx) {
  const mais = corpo.querySelector("#rel-mais-brilhantes");
  if (mais) mais.onclick = () => { corpo.querySelectorAll(".brilhante-cartao[hidden]").forEach((c) => c.hidden = false); mais.remove(); };
  const series = Object.entries(R.ratings).map(([k, pts]) => ({ nome: RITMOS[k] || k, cor: COR_RITMO[k] || "#8D859C", pontos: pts }));
  linhas(corpo.querySelector("#g-rating"), series, { altura: 240, rotulo: "Rating ao longo do tempo", aoClicar: (id) => ctx.irPara(`${ctx.prefixo || "#p/"}${id}`) });
  const prec = corpo.querySelector("#g-precisao");
  if (R.precisaoMovel.length >= 2) {
    const ids = Object.fromEntries(R.precisaoSerie.map((x) => [x.t, x.id]));
    linhas(prec, [{ nome: "Precisão", cor: "#E2A63C", pontos: R.precisaoMovel.map((x) => ({ ...x, id: ids[x.t] })) }],
      { altura: 240, formato: (v) => Math.round(v) + "%", rotulo: "Precisão média móvel", aoClicar: (id) => ctx.irPara(`${ctx.prefixo || "#p/"}${id}`) });
  } else {
    prec.innerHTML = `<p class="suave">Analise pelo menos 2 partidas pra ver a evolução.</p>`;
  }
}
