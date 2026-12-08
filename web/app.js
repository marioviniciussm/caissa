// Caíssa - estrutura do app: perfis, navegação, painel, partidas, fila de análise
import { PROFUNDIDADES } from "./analise.js";
import { abrirPartida, fecharPartida } from "./partida.js";
import * as fila from "./fila.js";
import { carregar as carregarPrefs } from "./prefs.js";
import { desenharAparencia, fecharAparencia } from "./aparencia.js";
import { analisesMudaram, carregarAnalises, desenharRelatorio, migrarAnalises } from "./relatorio.js";
import { calcular } from "./relatorio-dados.js";
import { mascote } from "./mascote.js";
import { iconeApp } from "./icone-app.js";
import { preCarregar } from "./sons.js";
import { desenharTreino, fecharTreino } from "./treino.js";
import { api, iniciarNuvem, info as infoConta } from "./nuvem.js";
import { desenharConta } from "./conta.js";
import { desenharAmigos, opcoesPartidaAmigo } from "./amigos.js";
import { iniciarNovidades, mostrarNovidades } from "./novidades.js";
import { botaoAnalise } from "./botao-analise.js";
import { estatisticasDoPerfil, publicarCartao } from "./nuvem.js";
import { avisarDownload, avisosLigados, garantirIsolamento, iniciarAvisos, ligarAvisos, permissao, suportaNotificacao } from "./notificacoes.js";

const $ = (id) => document.getElementById(id);

const RITMOS = { bullet: "Bullet", blitz: "Blitz", rapid: "Rápida", daily: "Diária" };
const MOTIVOS = {
  checkmated: "xeque-mate", resigned: "abandono", timeout: "tempo", abandoned: "saiu da partida",
  agreed: "acordo", repetition: "repetição", stalemate: "afogamento", insufficient: "material insuficiente",
  timevsinsufficient: "tempo x material", "50move": "regra dos 50 lances", lose: "derrota",
};
const RESULTADOS = { vitoria: "Vitória", derrota: "Derrota", empate: "Empate" };
const DIA = 86400;

let perfis = [];
let perfilAtual = null;
let partidas = [];
let mostrando = 0;
let editando = null;
let ultimaPartida = null; // { id, ply, nome } da última partida aberta, pra voltar nela

// ---------- utilidades ----------
function lembrar(chave, valor) { try { valor === undefined ? localStorage.removeItem(chave) : localStorage.setItem(chave, valor); } catch (e) {} }
function lembrado(chave) { try { return localStorage.getItem(chave); } catch (e) { return null; } }

const inicial = (nome) => (nome || "?").trim().charAt(0).toUpperCase();
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const data = (seg) => new Date(seg * 1000).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit" });
const corPrecisao = (v) => (v >= 85 ? "var(--vitoria)" : v >= 70 ? "var(--c-imprecisao)" : "var(--derrota)");

// ---------- perfis ----------
async function carregarPerfis() {
  perfis = await api("/api/perfis");
  publicarCartao().catch(() => {});
  desenharTelaPerfis();
  desenharMenuPerfis();
}

function desenharTelaPerfis() {
  $("perfis-mascote").innerHTML = mascote("feliz", 110);
  const lista = $("lista-perfis");
  lista.innerHTML = perfis.map((p) => `
    <button class="cartao-perfil" data-id="${esc(p.id)}">
      <span class="avatar">${esc(inicial(p.nome))}</span>
      <span class="nome">${esc(p.nome)}</span>
      <span class="usuario">${esc(p.usuario)}</span>
    </button>`).join("") + `
    <button class="cartao-perfil novo" id="cartao-novo">
      <span class="avatar">+</span><span class="nome">Novo perfil</span><span class="usuario">Precisa do usuário do Chess.com</span>
    </button>`;
  lista.querySelectorAll("[data-id]").forEach((b) => b.onclick = () => abrirPerfil(b.dataset.id, true));
  $("cartao-novo").onclick = () => abrirJanela(null);
}

function desenharMenuPerfis() {
  const menu = $("menu-perfis");
  menu.innerHTML = perfis.map((p) => `
    <button data-id="${esc(p.id)}" class="${perfilAtual && p.id === perfilAtual.id ? "ativo" : ""}" role="menuitem">
      <span class="avatar">${esc(inicial(p.nome))}</span>${esc(p.nome)}
    </button>`).join("") + `
    <hr>
    <button id="menu-novo" role="menuitem">Novo perfil</button>
    <button id="menu-editar" role="menuitem">Editar este perfil</button>
    <button id="menu-inicio" role="menuitem">Trocar de perfil</button>
    <hr>
    <button id="menu-novidades" role="menuitem">Novidades</button>
    <a href="#conta" id="menu-conta" role="menuitem">${infoConta().modo === "nuvem" ? "Conta e acesso" : "Dados e importação"}</a>`;
  menu.querySelectorAll("[data-id]").forEach((b) => b.onclick = () => { fecharMenu(); abrirPerfil(b.dataset.id, true); });
  $("menu-editar").onclick = () => { fecharMenu(); abrirJanela(perfilAtual); };
  $("menu-novo").onclick = () => { fecharMenu(); abrirJanela(null); };
  $("menu-inicio").onclick = () => { fecharMenu(); irParaInicio(); };
  $("menu-conta").onclick = () => fecharMenu();
  $("menu-novidades").onclick = () => { fecharMenu(); mostrarNovidades(); };
}

function fecharMenu() { $("menu-perfis").hidden = true; }

function irParaInicio() {
  perfilAtual = null;
  lembrar("ultimoPerfil");
  history.replaceState(null, "", location.pathname);
  fecharPartida();
  fecharAparencia();
  $("app").hidden = true;
  $("tela-perfis").hidden = false;
}

async function abrirPerfil(id, irProPainel = false) {
  perfilAtual = perfis.find((p) => p.id === id);
  if (!perfilAtual) return irParaInicio();
  lembrar("ultimoPerfil", id);
  carregarPrefs(id);
  preCarregar();
  $("tela-perfis").hidden = true;
  $("app").hidden = false;
  $("nome-atual").textContent = perfilAtual.nome;
  $("usuario-atual").textContent = perfilAtual.usuario;
  $("avatar-atual").textContent = inicial(perfilAtual.nome);
  $("marca-icone").innerHTML = iconeApp(40);
  desenharMenuPerfis();
  $("barra-sync").hidden = true;
  partidas = [];
  $("secao-partidas").innerHTML = "";
  try { ultimaPartida = JSON.parse(lembrado("ultimaPartida:" + id) || "null"); } catch (e) { ultimaPartida = null; }
  if (irProPainel || !location.hash || location.hash === "#painel") history.replaceState(null, "", "#partidas");
  await carregarPartidas();
  rota();
  // Análises feitas com regras antigas de classificação: atualiza em segundo plano
  migrarAnalises(perfilAtual, api).then(async (n) => {
    // Atualiza o cartão que os amigos veem (com as estatísticas deste perfil)
    estatisticasDoPerfil(id).then(publicarCartao).catch(() => {});
    if (!n || !perfilAtual || perfilAtual.id !== id) return;
    await carregarPartidas();
    if (!$("secao-partidas").hidden) { atualizarLista(); desenharTopo(false); }
  }).catch(() => {});
  const st = await api(`/api/perfis/${id}/sync`);
  if (st.rodando) acompanharSync(id);
  else if (partidas.length === 0) iniciarSync();
  enfileirarAuto();
}

// ---------- janela de perfil ----------
function abrirJanela(perfil) {
  editando = perfil;
  $("janela-titulo").textContent = perfil ? "Editar perfil" : "Novo perfil";
  $("campo-nome").value = perfil ? perfil.nome : "";
  $("campo-usuario").value = perfil ? perfil.usuario : "";
  $("btn-apagar").hidden = !perfil;
  $("aviso-usuario").hidden = true;
  $("erro-perfil").hidden = true;
  $("janela-perfil").showModal();
  $("campo-nome").focus();
}

$("campo-usuario").oninput = () => {
  $("aviso-usuario").hidden = !editando || $("campo-usuario").value.trim().toLowerCase() === editando.usuario.toLowerCase();
};
$("btn-cancelar").onclick = () => $("janela-perfil").close();
$("form-perfil").onsubmit = async (ev) => {
  ev.preventDefault();
  const corpo = { nome: $("campo-nome").value, usuario: $("campo-usuario").value };
  try {
    if (editando) fila.limpar(editando.id);
    const salvo = editando
      ? await api(`/api/perfis/${editando.id}`, { method: "PUT", body: corpo })
      : await api("/api/perfis", { method: "POST", body: corpo });
    $("janela-perfil").close();
    analisesMudaram();
    await carregarPerfis();
    await abrirPerfil(salvo.id, true);
  } catch (e) {
    $("erro-perfil").textContent = e.message;
    $("erro-perfil").hidden = false;
  }
};
$("btn-apagar").onclick = async () => {
  if (!confirm(`Apagar o perfil "${editando.nome}" com todas as partidas e análises?`)) return;
  fila.limpar(editando.id);
  await api(`/api/perfis/${editando.id}`, { method: "DELETE" });
  $("janela-perfil").close();
  await carregarPerfis();
  irParaInicio();
};
$("btn-perfil").onclick = (ev) => { ev.stopPropagation(); $("menu-perfis").hidden = !$("menu-perfis").hidden; };
document.addEventListener("click", (ev) => { if (!$("menu-perfis").contains(ev.target)) fecharMenu(); });

// ---------- download ----------
async function iniciarSync() {
  const id = perfilAtual.id;
  try {
    await api(`/api/perfis/${id}/sync`, { method: "POST" });
    acompanharSync(id);
  } catch (e) { mostrarSync(e.message, 0, true); }
}

function mostrarSync(texto, pct, erro = false) {
  $("barra-sync").hidden = false;
  $("barra-sync").classList.toggle("erro", erro);
  $("sync-texto").textContent = texto;
  $("sync-progresso").style.width = pct + "%";
}

let sincronizando = false;
async function acompanharSync(id) {
  sincronizando = true;
  document.querySelectorAll("[data-acao=sync]").forEach((b) => b.disabled = true);
  while (true) {
    const st = await api(`/api/perfis/${id}/sync`);
    if (!perfilAtual || perfilAtual.id !== id) break;
    const pct = st.total ? Math.round((st.feitos / st.total) * 100) : 0;
    if (st.rodando) {
      mostrarSync(st.total ? `Baixando partidas de ${st.mes}. ${st.feitos} de ${st.total} meses, ${st.novas} partidas novas.` : "Procurando partidas no Chess.com...", pct);
    } else {
      avisarDownload(st.novas, st.erro);
      if (st.erro) mostrarSync(st.erro, pct, true);
      else mostrarSync(st.novas ? `Pronto. ${st.novas} partidas novas.` : "Tudo em dia. Nenhuma partida nova.", 100);
      await carregarPartidas();
      rota(true);
      enfileirarAuto();
      setTimeout(() => { if (!st.erro) $("barra-sync").hidden = true; }, 4000);
      break;
    }
    if (st.novas && st.feitos % 3 === 0) await carregarPartidas();
    await new Promise((r) => setTimeout(r, 700));
  }
  sincronizando = false;
  document.querySelectorAll("[data-acao=sync]").forEach((b) => b.disabled = false);
}

async function carregarPartidas() {
  partidas = await api(`/api/perfis/${perfilAtual.id}/partidas`);
}

// ---------- navegação ----------
const SECOES = ["partidas", "relatorio", "treino", "amigos", "aparencia", "conta", "partida"];

function rota(soAtualizar = false) {
  if (!perfilAtual) return;
  const h = location.hash.slice(1) || "partidas";
  const [secao, ...resto] = h.split("/");
  const deAmigo = secao === "c";
  const alvo = secao === "p" || (deAmigo && resto[2] === "p") ? "partida" : deAmigo ? "amigos" : SECOES.includes(secao) ? secao : "partidas";

  document.querySelectorAll(".nav-principal a").forEach((a) => a.classList.toggle("ativo", a.dataset.secao === alvo || (alvo === "partida" && a.dataset.secao === (deAmigo ? "amigos" : "partidas"))));
  SECOES.forEach((s) => { $("secao-" + s).hidden = s !== alvo; });
  // telas que já mostram o botão de analisar com o andamento: no celular, esconde o aviso flutuante repetido
  document.body.dataset.tela = alvo === "partida" ? "partida" : alvo === "partidas" || (deAmigo && alvo === "amigos") ? "com-analise" : "";
  if (alvo !== "partida") fecharPartida();
  desenharContinuar(alvo);
  if (alvo !== "aparencia") fecharAparencia();
  if (alvo !== "treino") fecharTreino();

  const titulos = { partidas: "Partidas", relatorio: "Relatório", treino: "Treino", amigos: "Amigos", aparencia: "Aparência", conta: "Conta", partida: "Partida" };
  document.title = `${titulos[alvo]} · Caíssa`;

  if (alvo === "partidas") desenharPartidas(!soAtualizar);
  else if (alvo === "relatorio") { if (!soAtualizar) { window.scrollTo(0, 0); desenharRelatorio($("secao-relatorio"), { perfil: perfilAtual, partidas, api, irPara }, resto[0]); } }
  else if (alvo === "treino") {
    if (!soAtualizar) {
      window.scrollTo(0, 0);
      desenharTreino($("secao-treino"), { perfil: perfilAtual, partidas, api, irPara }, resto)
        .catch((e) => { $("secao-treino").innerHTML = `<p class="vazio">Não deu pra abrir o treino: ${esc(e.message)}</p>`; });
    }
  }
  else if (alvo === "amigos") { if (!soAtualizar) { window.scrollTo(0, 0); desenharAmigos($("secao-amigos"), { irPara }, deAmigo ? resto : []); } }
  else if (alvo === "partida" && deAmigo && !soAtualizar) {
    window.scrollTo(0, 0);
    const [uid, pid, , gid, ply] = resto;
    opcoesPartidaAmigo(uid, pid).then((o) => abrirPartida($("secao-partida"), decodeURIComponent(gid), {
      ...o, ply: ply ? parseInt(ply, 10) : null, irPara,
      profundidade: () => PROFUNDIDADES[filtrosSalvos().qualidade || "normal"],
      aoMudarLance: (k) => { const h = `${o.base}/p/${gid}/${k}`; if (location.hash !== h) history.replaceState(null, "", h); },
      aoVoltar: () => (history.length > 1 ? history.back() : irPara(o.base)),
    })).catch((e) => { $("secao-partida").innerHTML = `<p class="vazio">Não deu pra abrir essa partida: ${esc(e.message)}</p>`; });
  }
  else if (alvo === "conta") { if (!soAtualizar) desenharConta($("secao-conta"), { perfil: perfilAtual, aoImportar: async () => { analisesMudaram(); await carregarPerfis(); await carregarPartidas(); } }); }
  else if (alvo === "aparencia") { if (!soAtualizar) desenharAparencia($("secao-aparencia"), ultimaPartida ? { href: hashDaUltima(), nome: ultimaPartida.nome } : null); }
  else if (alvo === "partida" && !soAtualizar) {
    window.scrollTo(0, 0);
    abrirPartida($("secao-partida"), resto[0], {
      perfil: perfilAtual, api, ply: resto[1] ? parseInt(resto[1], 10) : null,
      aoMudarLance: guardarLance,
      aoVoltar: () => (history.length > 1 ? history.back() : irPara("#partidas")),
      irPara,
    }).catch((e) => { $("secao-partida").innerHTML = `<p class="vazio">Não deu pra abrir essa partida: ${esc(e.message)}</p>`; });
  }
}

function irPara(hash) { location.hash = hash; }

// Guarda a partida e o lance que estão na tela: o endereço muda (sem recarregar)
// e o menu ganha o atalho "Continuar partida"
function guardarLance(ply, partida) {
  if (!perfilAtual || !partida) return;
  const hash = `#p/${partida.id}/${ply}`;
  if (location.hash !== hash) history.replaceState(null, "", hash);
  const nome = { vitoria: "Vitória contra", derrota: "Derrota para", empate: "Empate com" }[partida.resultado] + " " + partida.adversario;
  ultimaPartida = { id: partida.id, ply, nome };
  lembrar("ultimaPartida:" + perfilAtual.id, JSON.stringify(ultimaPartida));
}

function hashDaUltima() { return ultimaPartida ? `#p/${ultimaPartida.id}/${ultimaPartida.ply}` : "#partidas"; }

function desenharContinuar(alvo) {
  const a = $("continuar");
  const mostrar = !!ultimaPartida && alvo !== "partida";
  a.hidden = !mostrar;
  if (!mostrar) return;
  a.href = hashDaUltima();
  a.title = `Continuar: ${ultimaPartida.nome}, lance ${Math.ceil(ultimaPartida.ply / 2)}`;
  $("continuar-nome").textContent = ultimaPartida.nome;
}

// Menu lateral recolhível
function aplicarRecolhido(on) {
  $("app").classList.toggle("recolhido", on);
  $("btn-recolher").title = on ? "Abrir o menu" : "Recolher o menu";
  $("btn-recolher").setAttribute("aria-label", $("btn-recolher").title);
}
$("btn-recolher").onclick = () => {
  const on = !$("app").classList.contains("recolhido");
  aplicarRecolhido(on);
  lembrar("menuRecolhido", on ? "1" : "0");
};
aplicarRecolhido(lembrado("menuRecolhido") === "1");
window.addEventListener("hashchange", () => rota());

// ---------- Partidas (página inicial: resumo + lista) ----------
// No celular a visão geral começa fechada (o botão de analisar já fica no topo)
function visaoAberta() {
  const v = lembrado("visaoFechada");
  if (v === "1") return false;
  if (v === "0") return true;
  return !matchMedia("(max-width: 760px)").matches;
}
function filtrosSalvos() { try { return JSON.parse(lembrado("filtros") || "{}"); } catch (e) { return {}; } }
const QUANTIDADES = [10, 25, 50, 100, 0]; // 0 = todas

function porPagina() {
  const v = parseInt(lembrado("porPagina") ?? "25", 10);
  return QUANTIDADES.includes(v) ? v : 25;
}

function desenharPartidas(reiniciar = true) {
  const el = $("secao-partidas");
  if (!el.querySelector("#f-periodo")) {
    const f = filtrosSalvos();
    const sel = (v, atual) => (String(v) === String(atual) ? "selected" : "");
    const hora = new Date().getHours();
    const saudacao = hora < 12 ? "Bom dia" : hora < 18 ? "Boa tarde" : "Boa noite";
    el.innerHTML = `
      <header class="cabecalho">
        <div><h1>${saudacao}, ${esc(perfilAtual.nome)}</h1><p id="cab-sub"></p></div>
        <div class="acoes-cab"><button class="btn" data-acao="sync">
          <svg viewBox="0 0 24 24"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>Baixar partidas novas</button></div>
      </header>

      <div id="ba-topo" class="ba-lugar"></div>
      <div id="placar"></div>

      <details class="visao" id="visao" ${visaoAberta() ? "open" : ""}>
        <summary><span>Visão geral</span><small class="fraco" id="visao-resumo"></small></summary>
        <div class="painel-grade">
          <div class="bloco">
            <h2>O que a Caíssa notou</h2>
            <div class="notou" id="notou"><p class="suave">Lendo suas análises...</p></div>
          </div>
          <div class="bloco analise-status" id="analise-status"></div>
        </div>
      </details>

      <section class="lista-sec">
        <div class="lista-topo">
          <h2>Partidas</h2>
          <span id="contagem" class="contagem"></span>
          <span class="espaco"></span>
          <label class="qtd">Mostrar
            <select id="f-qtd" aria-label="Quantas partidas mostrar">${QUANTIDADES.map((q) => `<option value="${q}" ${q === porPagina() ? "selected" : ""}>${q || "Todas"}</option>`).join("")}</select>
          </label>
        </div>
        <div class="filtros">
          <select id="f-periodo" aria-label="Período">
            ${[["7", "Últimos 7 dias"], ["30", "Últimos 30 dias"], ["90", "Últimos 3 meses"], ["180", "Últimos 6 meses"], ["365", "Últimos 12 meses"], ["ano", "Este ano"], ["tudo", "Todo o período"], ["custom", "Escolher datas"]]
              .map(([v, n]) => `<option value="${v}" ${sel(v, f.periodo || "tudo")}>${n}</option>`).join("")}
          </select>
          <span id="datas-custom" class="datas" hidden><input type="date" id="f-de" value="${esc(f.de || "")}" aria-label="De"> até <input type="date" id="f-ate" value="${esc(f.ate || "")}" aria-label="Até"></span>
          <select id="f-ritmo" aria-label="Ritmo"><option value="">Todos os ritmos</option></select>
          <select id="f-cor" aria-label="Cor"><option value="">Brancas e pretas</option><option value="brancas" ${sel("brancas", f.cor)}>Só brancas</option><option value="pretas" ${sel("pretas", f.cor)}>Só pretas</option></select>
          <select id="f-resultado" aria-label="Resultado"><option value="">Todos os resultados</option><option value="vitoria" ${sel("vitoria", f.resultado)}>Vitórias</option><option value="derrota" ${sel("derrota", f.resultado)}>Derrotas</option><option value="empate" ${sel("empate", f.resultado)}>Empates</option></select>
          <select id="f-analise" aria-label="Análise"><option value="">Analisadas ou não</option><option value="sim" ${sel("sim", f.analise)}>Só analisadas</option><option value="nao" ${sel("nao", f.analise)}>Só não analisadas</option></select>
        </div>
        <p id="periodo-texto" class="periodo"></p>
        <div class="lista-partidas" id="corpo-lista"></div>
        <p id="vazio" class="vazio" hidden></p>
        <div class="lista-rodape" id="lista-rodape"></div>
      </section>`;

    ["f-periodo", "f-de", "f-ate", "f-ritmo", "f-cor", "f-resultado", "f-analise"].forEach((id) => $(id).onchange = () => {
      $("datas-custom").hidden = $("f-periodo").value !== "custom";
      salvarFiltros();
      atualizarLista(true);
    });
    $("f-qtd").onchange = () => { lembrar("porPagina", $("f-qtd").value); atualizarLista(true); };
    $("visao").ontoggle = () => lembrar("visaoFechada", $("visao").open ? "0" : "1");
    el.querySelectorAll("[data-acao=sync]").forEach((b) => { b.onclick = iniciarSync; b.disabled = sincronizando; });
    $("corpo-lista").addEventListener("click", (ev) => {
      const b = ev.target.closest("[data-analisar]");
      if (b) { ev.preventDefault(); ev.stopPropagation(); fila.adicionar(perfilAtual.id, [b.dataset.analisar]); }
    }, true);
    $("datas-custom").hidden = $("f-periodo").value !== "custom";
  }
  preencherRitmos();
  desenharTopo();
  atualizarLista(reiniciar);
}

// Cabeçalho: rating por ritmo e o bloco de análise
function desenharTopo(comNotou = true) {
  const analisadas = partidas.filter((p) => p.analise).length;
  const faltam = partidas.length - analisadas;
  $("cab-sub").textContent = partidas.length
    ? `${partidas.length} partidas na Caíssa. A última foi em ${data(partidas[0].fim)}.`
    : "Nenhuma partida ainda. Baixe suas partidas do Chess.com pra começar.";

  const agora = Date.now() / 1000;
  const porRitmo = {};
  [...partidas].reverse().forEach((p) => {
    if (!p.valendo_rating || p.meu_rating == null) return;
    const r = (porRitmo[p.ritmo] ||= { atual: null, antes: null, n: 0 });
    r.atual = p.meu_rating; r.n++;
    if (p.fim < agora - 30 * DIA) r.antes = p.meu_rating;
  });
  const itens = Object.entries(porRitmo).sort((a, b) => b[1].n - a[1].n).map(([k, r]) => {
    const dif = r.antes != null ? r.atual - r.antes : null;
    return `<div><div class="valor">${r.atual}${dif ? `<span class="delta ${dif > 0 ? "sobe" : "desce"}">${dif > 0 ? "+" : ""}${dif}</span>` : ""}</div>
      <div class="rotulo">${RITMOS[k] || k}${dif != null ? ", em 30 dias" : ""}</div></div>`;
  }).join("");
  $("placar").innerHTML = itens ? `<div class="placar">${itens}</div>` : "";
  $("visao-resumo").textContent = `${analisadas} de ${partidas.length} analisadas`;

  $("analise-status").innerHTML = `
    <h2>Análise das partidas</h2>
    <div class="grande">${analisadas}<span class="suave" style="font-size:1.1rem;font-weight:600"> de ${partidas.length}</span></div>
    <div class="trilho"><div class="progresso" style="width:${partidas.length ? (analisadas / partidas.length) * 100 : 0}%"></div></div>
    <div class="linha-acoes">
      <div class="linha-botoes">
        <label class="qtd">Qualidade
          <select id="f-qualidade">${[["rapida", "Rápida"], ["normal", "Normal"], ["profunda", "Profunda"]].map(([v, n]) => `<option value="${v}" ${v === (filtrosSalvos().qualidade || "normal") ? "selected" : ""}>${n}</option>`).join("")}</select>
        </label>
      </div>
      <label class="chave"><input type="checkbox" id="f-auto" ${autoLigado() ? "checked" : ""}><span></span> Analisar sozinho o que faltar</label>
      ${suportaNotificacao() ? `<label class="chave" title="Notificação no computador ou no celular com o andamento: 3 de 20 analisadas"><input type="checkbox" id="f-avisos" ${avisosLigados() ? "checked" : ""}><span></span> Me avisar do andamento</label>` : ""}
      <p class="suave aviso-bloqueado" id="aviso-bloqueado" ${permissao() === "denied" ? "" : "hidden"}>As notificações estão bloqueadas neste navegador. Libere nas configurações do site (o cadeado ao lado do endereço).</p>
    </div>`;
  const bl = $("btn-lote");
  if (bl) bl.onclick = () => { enfileirar(partidas); atualizarBotaoLote(); };
  $("f-qualidade").onchange = salvarFiltros;
  $("f-auto").onchange = () => { lembrar("auto", $("f-auto").checked ? "1" : "0"); enfileirarAuto(); };
  if ($("f-avisos")) $("f-avisos").onchange = async () => {
    const ok = await ligarAvisos($("f-avisos").checked);
    $("f-avisos").checked = ok;
    $("aviso-bloqueado").hidden = permissao() !== "denied";
  };
  atualizarBotaoLote();
  const lugar = $("ba-topo");
  if (lugar && lugar.dataset.perfil !== perfilAtual.id) {
    lugar.dataset.perfil = perfilAtual.id;
    botaoAnalise(lugar, { chave: perfilAtual.id, partidas: () => partidas });
  } else lugar?.__baRedesenhar?.();
  if (comNotou) desenharNotou();
}

async function desenharNotou() {
  const notou = $("notou");
  if (!notou) return;
  const analisadas = partidas.filter((p) => p.analise).length;
  if (!analisadas) {
    notou.innerHTML = `${mascote("pensando", 72)}<ul><li><span class="ponto dica"></span><span>Assim que algumas partidas forem analisadas, aparecem aqui seus pontos fortes e o que mais custa pontos.</span></li></ul>`;
    return;
  }
  try {
    const analises = await carregarAnalises(perfilAtual, api);
    if (!notou.isConnected) return;
    const agora = Date.now() / 1000;
    const recentes = partidas.filter((p) => p.fim >= agora - 90 * DIA);
    const R = calcular(recentes.length >= 10 ? recentes : partidas, analises);
    const itens = [
      ...R.pontos.fortes.slice(0, 2).map((p) => ({ ...p, c: "forte" })),
      ...R.pontos.fracos.slice(0, 2).map((p) => ({ ...p, c: "fraco" })),
    ];
    notou.innerHTML = `${mascote(R.pontos.fracos.length > R.pontos.fortes.length ? "pensando" : "feliz", 72)}
      <div style="flex:1"><ul>${itens.map((p) => `<li><span class="ponto ${p.c}"></span><span><b>${esc(p.titulo)}.</b> <span class="suave">${esc(p.det)}</span></span></li>`).join("") ||
        `<li><span class="ponto dica"></span><span>Ainda poucas partidas pra apontar padrões. Analise mais algumas.</span></li>`}</ul>
      <div class="notou-rodape"><a class="btn pequeno" href="#relatorio">Abrir o relatório completo</a></div></div>`;
  } catch (e) {
    notou.innerHTML = `<p class="suave">Não deu pra ler as análises: ${esc(e.message)}</p>`;
  }
}

function itemPartida(p) {
  return `<a class="item-partida" href="#p/${esc(p.id)}" data-id="${esc(p.id)}">
    <span class="marca-res ${p.resultado}"></span>
    <span><span class="res ${p.resultado}">${RESULTADOS[p.resultado]}</span><br><small class="fraco">${data(p.fim)}</small></span>
    <span class="adv"><b><span class="peca ${p.cor}"></span>${esc(p.adversario)}</b> <span class="fraco">${esc(p.rating_adversario)}</span><small>${esc(p.abertura)}</small></span>
    <span class="ritmo"><span class="suave">${esc(RITMOS[p.ritmo] || p.ritmo)}</span><small class="fraco">por ${esc(MOTIVOS[p.motivo] || p.motivo)}</small></span>
    <span class="col-analise">${celulaAnalise(p)}</span>
  </a>`;
}

function salvarFiltros() {
  lembrar("filtros", JSON.stringify({
    periodo: $("f-periodo").value, de: $("f-de").value, ate: $("f-ate").value, ritmo: $("f-ritmo").value,
    cor: $("f-cor").value, resultado: $("f-resultado").value, analise: $("f-analise").value,
    qualidade: $("f-qualidade") ? $("f-qualidade").value : (filtrosSalvos().qualidade || "normal"),
  }));
}

function preencherRitmos() {
  const sel = $("f-ritmo");
  const atual = sel.value || filtrosSalvos().ritmo || "";
  const ritmos = [...new Set(partidas.map((p) => p.ritmo))];
  sel.innerHTML = `<option value="">Todos os ritmos</option>` + ritmos.map((r) => `<option value="${esc(r)}">${esc(RITMOS[r] || r)}</option>`).join("");
  sel.value = ritmos.includes(atual) ? atual : "";
}

function intervalo() {
  const v = $("f-periodo") ? $("f-periodo").value : "tudo";
  const agora = Date.now() / 1000;
  if (v === "tudo") return [0, Infinity];
  if (v === "ano") return [new Date(new Date().getFullYear(), 0, 1).getTime() / 1000, Infinity];
  if (v === "custom") {
    const de = $("f-de").value ? new Date($("f-de").value + "T00:00:00").getTime() / 1000 : 0;
    const ate = $("f-ate").value ? new Date($("f-ate").value + "T23:59:59").getTime() / 1000 : Infinity;
    return [de, ate];
  }
  return [agora - parseInt(v, 10) * DIA, Infinity];
}

function filtradas() {
  if (!$("f-periodo")) return partidas;
  const [de, ate] = intervalo();
  const r = $("f-ritmo").value, c = $("f-cor").value, res = $("f-resultado").value, an = $("f-analise").value;
  return partidas.filter((p) => p.fim >= de && p.fim <= ate && (!r || p.ritmo === r) && (!c || p.cor === c) &&
    (!res || p.resultado === res) && (!an || (an === "sim") === !!p.analise));
}

function atualizarLista(reiniciar = false) {
  if (!$("corpo-lista")) return;
  const lista = filtradas();
  const nome = $("f-periodo").selectedOptions[0].textContent;
  const pontos = lista.reduce((s, p) => s + (p.resultado === "vitoria" ? 1 : p.resultado === "empate" ? .5 : 0), 0);
  $("periodo-texto").innerHTML = !partidas.length ? "" : !lista.length ? `${esc(nome)}: nenhuma partida com esses filtros.` :
    `<b>${esc(nome)}</b>, de ${data(lista[lista.length - 1].fim)} a ${data(lista[0].fim)}. ${lista.filter((p) => p.resultado === "vitoria").length} vitórias, ${lista.filter((p) => p.resultado === "derrota").length} derrotas e ${lista.filter((p) => p.resultado === "empate").length} empates (${Math.round((pontos / lista.length) * 100)}% dos pontos).`;
  const passo = porPagina() || Infinity;
  if (reiniciar || !mostrando) mostrando = passo;
  $("contagem").textContent = `${lista.length} partida${lista.length === 1 ? "" : "s"}`;
  $("vazio").hidden = lista.length > 0;
  $("vazio").textContent = partidas.length ? "Nenhuma partida com esses filtros." : "Nenhuma partida ainda. Clique em Baixar partidas novas.";
  $("corpo-lista").innerHTML = lista.slice(0, mostrando).map(itemPartida).join("");

  const rod = $("lista-rodape");
  const resto = lista.length - Math.min(mostrando, lista.length);
  rod.innerHTML = `${resto > 0 ? `<button class="btn" id="mais">Mostrar mais ${Math.min(passo, resto)}</button>` : ""}
    ${mostrando > passo && lista.length > passo ? `<button class="btn fantasma" id="menos">Mostrar menos</button>` : ""}
    ${resto > 0 ? `<span class="fraco">Mostrando ${Math.min(mostrando, lista.length)} de ${lista.length}</span>` : ""}`;
  const mais = $("mais"), menos = $("menos");
  if (mais) mais.onclick = () => { mostrando += passo; atualizarLista(); };
  if (menos) menos.onclick = () => { mostrando = passo; atualizarLista(); $("lista-sec")?.scrollIntoView?.(); };
  atualizarBotaoLote();
}

function celulaAnalise(p) {
  const it = perfilAtual && fila.estadoDe(perfilAtual.id, p.id);
  if (it && it.estado === "analisando") return `<span class="status-analise"><span class="mini-trilho"><div style="width:${Math.round(it.progresso * 100)}%"></div></span>${Math.round(it.progresso * 100)}%</span>`;
  if (it) return `<span class="status-analise">na fila</span>`;
  const prec = p.analise?.precisao?.eu;
  if (prec != null) return `<span class="prec-pilula" style="color:${corPrecisao(prec)}" title="Sua precisão">${prec}%</span>`;
  return `<button class="btn-analisar" data-analisar="${esc(p.id)}">Analisar</button>`;
}

function atualizarCelula(item) {
  if (!perfilAtual || item.perfil !== perfilAtual.id) return;
  const linha = document.querySelector(`#corpo-lista [data-id="${CSS.escape(item.id)}"] .col-analise`);
  const p = partidas.find((x) => x.id === item.id);
  if (linha && p) linha.innerHTML = celulaAnalise(p);
}

function atualizarBotaoLote() {
  const b = $("btn-lote");
  if (!b || !perfilAtual) return;
  const falta = partidas.filter((p) => !p.analise && !fila.estadoDe(perfilAtual.id, p.id)).length;
  b.disabled = falta === 0;
  b.textContent = falta ? `Analisar as ${falta} que faltam` : partidas.some((p) => !p.analise) ? "Tudo na fila" : "Tudo analisado";
}

// ---------- fila de análise ----------
function autoLigado() { return lembrado("auto") === "1" || (lembrado("auto") === null && filtrosSalvos().auto === true); }

function enfileirar(lista) {
  const ids = lista.filter((p) => !p.analise).map((p) => p.id);
  if (ids.length) fila.adicionar(perfilAtual.id, ids);
}
function enfileirarAuto() { if (autoLigado() && perfilAtual) enfileirar(partidas); }

fila.configurar({
  api,
  profundidade: () => PROFUNDIDADES[($("f-qualidade") && $("f-qualidade").value) || filtrosSalvos().qualidade || "normal"],
  aoTerminar: (perfilId, id, resumo) => {
    analisesMudaram();
    if (!perfilAtual || perfilAtual.id !== perfilId) return;
    const p = partidas.find((x) => x.id === id);
    if (p) p.analise = resumo;
    if (!$("secao-partidas").hidden) { atualizarLista(); desenharTopo(false); }
  },
});

let ultimoErro = null;
fila.ouvir((ev) => {
  if (ev.tipo === "erro") ultimoErro = ev.mensagem;
  if (ev.tipo === "fim" && perfilAtual && !$("secao-partidas").hidden) desenharNotou();
  if (ev.tipo === "mudou" && fila.resumo().rodando && !fila.resumo().pausado) ultimoErro = null;
  desenharStatusFila(ev);
  if (ev.tipo === "progresso") atualizarCelula(ev.item);
  else if (ev.tipo === "mudou" && perfilAtual && !$("secao-partidas").hidden) {
    document.querySelectorAll("#corpo-lista [data-id]").forEach((a) => atualizarCelula({ perfil: perfilAtual.id, id: a.dataset.id }));
    atualizarBotaoLote();
  }
});

let fimTimer = null, fimAtivo = false;
function desenharStatusFila(ev) {
  const caixa = $("status-fila");
  const r = fila.resumo();
  const botoes = (mostrar) => { $("btn-pausar-fila").hidden = $("btn-cancelar-fila").hidden = !mostrar; };
  if (ev && ev.tipo === "fim") {
    if (!ultimoErro) {
      caixa.hidden = false; caixa.classList.remove("erro");
      $("sf-texto").textContent = `Pronto. ${ev.feitas} partida${ev.feitas === 1 ? "" : "s"} analisada${ev.feitas === 1 ? "" : "s"}.`;
      $("sf-progresso").style.width = "100%";
      botoes(false);
      fimAtivo = true; clearTimeout(fimTimer);
      fimTimer = setTimeout(() => { fimAtivo = false; if (!fila.resumo().rodando) caixa.hidden = true; }, 5000);
    }
    return;
  }
  if (!r.rodando) {
    if (ultimoErro) { caixa.hidden = false; caixa.classList.add("erro"); $("sf-texto").textContent = "Erro na análise: " + ultimoErro; botoes(false); }
    else if (!fimAtivo) caixa.hidden = true;
    return;
  }
  fimAtivo = false; clearTimeout(fimTimer);
  caixa.hidden = false;
  caixa.classList.toggle("erro", r.pausado && !!ultimoErro);
  const pct = r.total ? ((r.feitas + (r.atual ? r.atual.progresso : 0)) / r.total) * 100 : 0;
  $("sf-progresso").style.width = pct + "%";
  $("sf-texto").textContent = r.pausado
    ? (ultimoErro ? `Pausado por erro: ${ultimoErro}` : r.atual ? "Pausando ao terminar esta partida." : `Análise pausada. ${r.pendentes} na fila.`)
    : `${r.feitas} de ${r.total} analisadas${r.atual ? ` · a próxima está em ${Math.round(r.atual.progresso * 100)}%` : ""}`;
  botoes(true);
  $("btn-pausar-fila").textContent = r.pausado ? "Continuar" : "Pausar";
}

$("btn-pausar-fila").onclick = () => (fila.resumo().pausado ? fila.retomar() : fila.pausar());
$("btn-cancelar-fila").onclick = () => { lembrar("auto", "0"); if ($("f-auto")) $("f-auto").checked = false; fila.limpar(); };

// ---------- início ----------
function desenharContaNaTelaInicial(c) {
  const el = $("conta-inicio");
  if (!el) return;
  el.innerHTML = c.modo === "nuvem"
    ? `Entrou como <b>${esc(c.usuario.email)}</b> · <a href="#" id="sair-inicio">Sair</a>`
    : `Modo local: os dados ficam só neste navegador.${infoConta().avisoConfig ? ` <b>${esc(infoConta().avisoConfig)}</b>` : ""}`;
  const s = $("sair-inicio");
  if (s) s.onclick = async (ev) => { ev.preventDefault(); const { sair } = await import("./nuvem.js"); await sair(); location.replace("entrar.html"); };
}

(async function iniciar() {
  if (await garantirIsolamento()) return; // recarrega uma vez pra ligar o Stockfish com vários núcleos
  let c;
  try { c = await iniciarNuvem("app"); }
  catch (e) { document.body.innerHTML = `<p class="vazio" style="padding:40px">Não deu pra conectar: ${esc(e.message)}</p>`; return; }
  if (c.modo === "nuvem" && (!c.usuario || !c.autorizado)) { location.replace("entrar.html"); return; }
  document.body.classList.toggle("modo-local", c.modo === "local");
  iniciarAvisos();
  iniciarNovidades();
  desenharContaNaTelaInicial(c);
  await carregarPerfis();
  const ultimo = lembrado("ultimoPerfil");
  if (ultimo && perfis.some((p) => p.id === ultimo)) await abrirPerfil(ultimo);
  else desenharTelaPerfis();
})();
