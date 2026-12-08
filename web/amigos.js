// Seção "Amigos": quem mais usa a Caíssa, e as partidas e o relatório de cada um.
// Tudo aqui é só pra ver: as análises são do dono.
import { apiDoAmigo, amigo as lerAmigo, info, listarAmigos } from "./nuvem.js";
import { desenharRelatorio } from "./relatorio.js";
import { mascote } from "./mascote.js";
import { botaoAnalise } from "./botao-analise.js";
import * as fila from "./fila.js";

const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const data = (t) => new Date(t * 1000).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit" });
const RITMOS = { bullet: "Bullet", blitz: "Blitz", rapid: "Rápida", daily: "Diária" };
const RESULTADOS = { vitoria: "Vitória", derrota: "Derrota", empate: "Empate" };
const corPrecisao = (p) => (p >= 85 ? "var(--vitoria)" : p >= 70 ? "var(--latao-claro)" : "var(--derrota)");
const POR_PAGINA = 30;

let vez = 0; // evita que uma tela antiga desenhe por cima de uma nova

/**
 * args vem do endereço:
 *   #amigos                         a lista
 *   #c/<conta>/<perfil>              partidas do amigo
 *   #c/<conta>/<perfil>/relatorio    relatório do amigo
 */
export async function desenharAmigos(el, ctx, args = []) {
  const minha = ++vez;
  if (info().modo !== "nuvem" && !window.__amigosTeste) {
    el.innerHTML = cabecalho() + `<div class="rel-vazio">${mascote("pensando", 72)}<div><p>Amigos só aparecem na Caíssa publicada, com login. Aqui ela está em modo local.</p></div></div>`;
    return;
  }
  if (args[0] && args[1]) return desenharPerfilAmigo(el, ctx, args[0], args[1], args[2], minha);
  el.innerHTML = cabecalho() + `<p class="vazio">Procurando amigos...</p>`;
  let lista;
  try { lista = window.__amigosTeste || (await listarAmigos()); }
  catch (e) { el.innerHTML = cabecalho() + `<p class="vazio">Não deu pra ver os amigos: ${esc(e.message)}</p>`; return; }
  if (minha !== vez) return;
  if (!lista.length) {
    el.innerHTML = cabecalho() + `<div class="rel-vazio">${mascote("pensando", 72)}<div>
      <p>Ninguém por aqui ainda. Os amigos aparecem depois que entram na Caíssa pelo menos uma vez.</p>
      <p class="suave">Quem administra libera novos e-mails em Conta e acesso.</p></div></div>`;
    return;
  }
  el.innerHTML = cabecalho() + `<div class="amigos-grade">${lista.map(cartao).join("")}</div>`;
}

function cabecalho() {
  return `<div class="cabecalho"><div><h1>Amigos</h1>
    <p>Quem mais usa a Caíssa. Veja as partidas, as análises e o relatório de cada um.</p></div></div>`;
}

function cartao(c) {
  return `<article class="amigo-cartao">
    <div class="amigo-topo"><span class="avatar">${esc((c.nome || "?").charAt(0).toUpperCase())}</span><h2>${esc(c.nome)}</h2></div>
    <div class="amigo-perfis">${c.perfis.map((p) => `
      <a class="amigo-perfil" href="#c/${encodeURIComponent(c.uid)}/${encodeURIComponent(p.id)}">
        <span><b>${esc(p.nome)}</b><small>${esc(p.usuario)} no Chess.com</small></span>
        <span class="amigo-num">${p.estat?.analisadas ? `${p.estat.analisadas} ${p.estat.analisadas === 1 ? "analisada" : "analisadas"}${p.estat.precisao != null ? ` · <span style="color:${corPrecisao(p.estat.precisao)}">${p.estat.precisao}%</span>` : ""}` : "ver partidas"}</span>
      </a>`).join("")}</div>
  </article>`;
}

async function desenharPerfilAmigo(el, ctx, uidBruto, pidBruto, aba, minha) {
  const uid = decodeURIComponent(uidBruto), pid = decodeURIComponent(pidBruto);
  el.innerHTML = `<p class="vazio">Abrindo...</p>`;
  let c, api;
  try {
    c = window.__amigosTeste ? window.__amigosTeste.find((x) => x.uid === uid) : await lerAmigo(uid);
    api = apiDoAmigo(c, pid);
  } catch (e) { el.innerHTML = `<p class="vazio">${esc(e.message)} <a href="#amigos">Voltar aos amigos</a></p>`; return; }
  if (minha !== vez) return;
  const p = c.perfis.find((x) => x.id === pid);
  const perfil = { id: `amigo:${uid}:${pid}`, nome: p.nome, usuario: p.usuario };
  const base = `#c/${encodeURIComponent(uid)}/${encodeURIComponent(pid)}`;
  const outros = c.perfis.filter((x) => x.id !== pid);

  el.innerHTML = `
    <div class="amigo-cab">
      <a class="btn fantasma" href="#amigos"><svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg>Amigos</a>
      <div class="amigo-titulo"><span class="avatar">${esc((p.nome || "?").charAt(0).toUpperCase())}</span>
        <div><h1>${esc(p.nome)}</h1><p>${esc(p.usuario)} no Chess.com${c.nome !== p.nome ? ` · conta de ${esc(c.nome)}` : ""}</p></div></div>
      ${outros.length ? `<div class="amigo-outros">${outros.map((o) => `<a class="btn pequeno fantasma" href="#c/${encodeURIComponent(uid)}/${encodeURIComponent(o.id)}">${esc(o.nome)}</a>`).join("")}</div>` : ""}
    </div>
    <nav class="amigo-abas" role="tablist">
      <a href="${base}" role="tab" class="${aba !== "relatorio" ? "ativa" : ""}">Partidas</a>
      <a href="${base}/relatorio" role="tab" class="${aba === "relatorio" ? "ativa" : ""}">Relatório</a>
    </nav>
    <div id="amigo-corpo"></div>`;
  const corpo = el.querySelector("#amigo-corpo");

  // As partidas vêm do Chess.com (são públicas); a primeira vez neste aparelho leva alguns segundos
  let partidas = await api(`/api/perfis/${pid}/partidas`);
  const precisaBaixar = !partidas.length || (Date.now() / 1000 - (partidas[0]?.fim || 0)) > 3600;
  if (precisaBaixar) {
    await api(`/api/perfis/${pid}/sync`, { method: "POST" });
    for (;;) {
      if (minha !== vez) return;
      const st = await api(`/api/perfis/${pid}/sync`);
      if (!partidas.length) corpo.innerHTML = `<p class="vazio">Baixando as partidas de ${esc(p.usuario)} do Chess.com${st.total ? ` (mês ${st.feitos} de ${st.total})` : ""}...</p>`;
      if (!st.rodando) {
        if (st.erro && !partidas.length) { corpo.innerHTML = `<p class="vazio">${esc(st.erro)}</p>`; return; }
        break;
      }
      await new Promise((r) => setTimeout(r, 700));
    }
    partidas = await api(`/api/perfis/${pid}/partidas`);
  }
  if (minha !== vez) return;

  if (aba === "relatorio") {
    desenharRelatorio(corpo, { perfil, partidas, api, irPara: ctx.irPara, prefixo: `${base}/p/`, amigo: p.nome }, null);
    return;
  }
  desenharLista(corpo, partidas, base, p, perfil.id, api);
}

function desenharLista(corpo, partidas, base, p, chave, api) {
  let qtd = POR_PAGINA, ritmo = "", res = "", soAnalisadas = false;
  const ritmos = [...new Set(partidas.map((x) => x.ritmo))];
  corpo.innerHTML = `
    <div class="ba-lugar" id="cf-analise"></div>
    <p class="suave amigo-resumo" id="cf-resumo"></p>
    <div class="lista-topo amigo-filtros">
      <select id="cf-ritmo" aria-label="Ritmo"><option value="">Todos os ritmos</option>${ritmos.map((r) => `<option value="${esc(r)}">${esc(RITMOS[r] || r)}</option>`).join("")}</select>
      <select id="cf-res" aria-label="Resultado"><option value="">Todos os resultados</option><option value="vitoria">Vitórias</option><option value="derrota">Derrotas</option><option value="empate">Empates</option></select>
      <label class="chave"><input type="checkbox" id="cf-analisadas"><span></span> Só analisadas</label>
    </div>
    <div class="lista-partidas" id="cf-lista"></div>
    <div class="lista-rodape" id="cf-rodape"></div>`;
  const $ = (s) => corpo.querySelector(s);
  const celula = (g) => {
    const it = fila.estadoDe(chave, g.id);
    if (it && it.estado === "analisando") return `<span class="status-analise"><span class="mini-trilho"><div style="width:${Math.round(it.progresso * 100)}%"></div></span>${Math.round(it.progresso * 100)}%</span>`;
    if (it) return `<span class="status-analise">na fila</span>`;
    if (g.analise?.precisao?.eu != null) return `<span class="prec-pilula" style="color:${corPrecisao(g.analise.precisao.eu)}" title="${g.analise.porVoce ? "Analisada por você" : `Analisada por ${esc(p.nome)}`}">${g.analise.precisao.eu}%</span>`;
    return `<button class="btn-analisar" data-analisar="${esc(g.id)}">Analisar</button>`;
  };
  const desenhar = () => {
    const analisadas = partidas.filter((x) => x.analise).length;
    $("#cf-resumo").textContent = `${partidas.length} partidas · ${analisadas} analisadas. O que você analisar aqui fica salvo na sua conta.`;
    const f = partidas.filter((x) => (!ritmo || x.ritmo === ritmo) && (!res || x.resultado === res) && (!soAnalisadas || x.analise));
    $("#cf-lista").innerHTML = f.slice(0, qtd).map((g) => `
      <a class="item-partida" href="${base}/p/${encodeURIComponent(g.id)}" data-id="${esc(g.id)}">
        <span class="marca-res ${g.resultado}"></span>
        <span><span class="res ${g.resultado}">${RESULTADOS[g.resultado]}</span><br><small class="fraco">${data(g.fim)}</small></span>
        <span class="adv"><b><span class="peca ${g.cor}"></span>${esc(g.adversario)}</b> <span class="fraco">${esc(g.rating_adversario)}</span><small>${esc(g.abertura)}</small></span>
        <span class="ritmo"><span class="suave">${esc(RITMOS[g.ritmo] || g.ritmo)}</span></span>
        <span class="col-analise">${celula(g)}</span>
      </a>`).join("") || `<p class="vazio">Nenhuma partida com esses filtros.</p>`;
    $("#cf-rodape").innerHTML = f.length > qtd ? `<button class="btn" id="cf-mais">Mostrar mais (${f.length - qtd})</button>` : "";
    const mais = $("#cf-mais");
    if (mais) mais.onclick = () => { qtd += POR_PAGINA; desenhar(); };
  };
  $("#cf-lista").addEventListener("click", (ev) => {
    const b = ev.target.closest("[data-analisar]");
    if (!b) return;
    ev.preventDefault();
    fila.adicionar(chave, [b.dataset.analisar], true, api);
  });
  $("#cf-ritmo").onchange = (e) => { ritmo = e.target.value; qtd = POR_PAGINA; desenhar(); };
  $("#cf-res").onchange = (e) => { res = e.target.value; qtd = POR_PAGINA; desenhar(); };
  $("#cf-analisadas").onchange = (e) => { soAnalisadas = e.target.checked; qtd = POR_PAGINA; desenhar(); };
  botaoAnalise($("#cf-analise"), { chave, partidas: () => partidas, api, rotulo: `de ${p.nome}` });
  // Acompanha a fila: atualiza a linha da partida e, quando termina, a precisão
  let ultimo = 0;
  const desligar = fila.ouvir(async (ev) => {
    if (!corpo.isConnected) { desligar(); return; }
    if (ev.item && ev.item.perfil !== chave) return;
    if (ev.tipo === "terminou") {
      const novas = await api(`/api/perfis/x/partidas`);
      for (const g of novas) { const v = partidas.find((x) => x.id === g.id); if (v) v.analise = g.analise; }
      desenhar();
    } else if (ev.tipo === "progresso") {
      const t = Date.now(); if (t - ultimo < 300) return; ultimo = t;
      const cel = $(`#cf-lista [data-id="${CSS.escape(ev.item.id)}"] .col-analise`);
      const g = partidas.find((x) => x.id === ev.item.id);
      if (cel && g) cel.innerHTML = celula(g);
    } else desenhar();
  });
  desenhar();
}

/** Opções pra abrir a partida de um amigo na tela de revisão */
export async function opcoesPartidaAmigo(uidBruto, pidBruto) {
  const uid = decodeURIComponent(uidBruto), pid = decodeURIComponent(pidBruto);
  const c = window.__amigosTeste ? window.__amigosTeste.find((x) => x.uid === uid) : await lerAmigo(uid);
  const p = c.perfis.find((x) => x.id === pid);
  if (!p) throw new Error("Esse perfil não está mais compartilhado.");
  return {
    perfil: { id: `amigo:${uid}:${pid}`, nome: p.nome, usuario: p.usuario },
    api: apiDoAmigo(c, pid),
    amigo: { nome: p.nome, usuario: p.usuario },
    base: `#c/${encodeURIComponent(uid)}/${encodeURIComponent(pid)}`,
  };
}
