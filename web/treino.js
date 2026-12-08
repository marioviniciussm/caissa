// Seção "Treino": exercícios com posições das suas próprias partidas.
import { Chessground } from "./lib/chessground.js";
import { Chess } from "./lib/chess.js";
import { CLASSES, chanceBrancas, motorVivo } from "./analise.js";
import { TIPOS } from "./explicacoes.js";
import { carregarAnalises } from "./relatorio.js";
import { FASES, RITMOS } from "./relatorio-dados.js";
import { carregarAberturas, traduzir } from "./aberturas.js";
import { DURACAO_ANIMACAO, ouvir as ouvirPrefs, prefs } from "./prefs.js";
import { somDoLance, tocar } from "./sons.js";
import { mascote } from "./mascote.js";
import { montarLicao } from "./licao.js";
import { ICONE_GRUPO, emblema, icone, medalha } from "./treino-icones.js";
import * as T from "./treino-dados.js";

const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const data = (t) => new Date(t * 1000).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit" });
const pct = (a, b) => (b ? Math.round((a / b) * 100) : null);
const $ = (el, s) => el.querySelector(s);
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

function lembrado(k, padrao) { try { return localStorage.getItem(k) ?? padrao; } catch (e) { return padrao; } }
function lembrar(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

let estadosCache = { perfil: null, dados: null };
let S = null; // sessão aberta
let tabela = null;

async function carregarEstados(ctx) {
  if (estadosCache.perfil === ctx.perfil.id && estadosCache.dados) return estadosCache.dados;
  const dados = await ctx.api(`/api/perfis/${ctx.perfil.id}/treino`);
  estadosCache = { perfil: ctx.perfil.id, dados };
  return dados;
}

async function salvarEstado(ctx, id, estado) {
  if (estadosCache.perfil === ctx.perfil.id && estadosCache.dados) estadosCache.dados[id] = estado;
  try { await ctx.api(`/api/perfis/${ctx.perfil.id}/treino/${id}`, { method: "PUT", body: estado }); }
  catch (e) { console.warn("Não salvou o treino:", e); }
}

/** Sessão aberta (usado nos testes) */
export function sessaoAtual() { return S; }

/** Fecha a sessão (ao sair da seção) */
export function fecharTreino() {
  if (!S) return;
  S.fechada = true;
  clearTimeout(S.timer);
  if (S.cg) S.cg.destroy();
  if (S.observador) S.observador.disconnect();
  document.removeEventListener("keydown", S.teclas);
  S.desligarPrefs?.();
  motorVivo.parar();
  S = null;
}

/**
 * Desenha a seção. args vem do endereço:
 *   #treino                    página inicial
 *   #treino/dia                treino do dia
 *   #treino/grupo/<grupo>      uma habilidade (ataque, defesa, mate, abertura...)
 *   #treino/tipo/<tipo>        um tipo de erro
 *   #treino/familia/<nome>     uma abertura
 */
export async function desenharTreino(el, ctx, args = []) {
  fecharTreino();
  el.innerHTML = `<p class="vazio">Separando as posições...</p>`;
  const [analises, estados, tab] = await Promise.all([carregarAnalises(ctx.perfil, ctx.api), carregarEstados(ctx), carregarAberturas()]);
  tabela = tab;
  await new Promise((r) => setTimeout(r, 10));
  const exercicios = T.montarExercicios(ctx.partidas, analises, tabela);
  let [modo, alvo] = args;
  alvo = alvo ? decodeURIComponent(alvo) : alvo;
  if (modo === "tipo" && alvo === "mate_perdido") { modo = "grupo"; alvo = "mate"; }
  const valido = modo === "dia" || (modo === "grupo" && T.GRUPOS[alvo]) || (modo === "tipo" && (TIPOS[alvo] || alvo === "mate" || alvo === "teoria")) || (modo === "familia" && alvo);
  if (valido) {
    const fase = lembrado("treino-fase", "") || undefined;
    const filtro = modo === "dia" ? {} : modo === "familia" ? { familia: alvo } : { [modo]: alvo, fase: modo === "grupo" && alvo === "abertura" ? undefined : fase };
    const lista = T.escolherSessao(exercicios, estados, filtro);
    if (!lista.length) { desenharInicio(el, ctx, exercicios, estados, Object.keys(analises).length, "Nada pra treinar aqui agora."); return; }
    iniciarSessao(el, ctx, { lista, analises, estados, exercicios, modo, alvo, filtro });
    return;
  }
  desenharInicio(el, ctx, exercicios, estados, Object.keys(analises).length);
}

// ---------- página inicial ----------
function anel(valor, meta, tamanho = 84) {
  const r = 34, c = 2 * Math.PI * r;
  const p = Math.min(1, valor / meta);
  return `<svg viewBox="0 0 84 84" width="${tamanho}" height="${tamanho}" class="tr-anel" aria-hidden="true">
    <circle cx="42" cy="42" r="${r}" class="an-trilho"/>
    <circle cx="42" cy="42" r="${r}" class="an-valor ${p >= 1 ? "cheio" : ""}" stroke-dasharray="${c * p} ${c}" transform="rotate(-90 42 42)"/>
  </svg>`;
}

function desenharInicio(el, ctx, exercicios, estados, nAnalisadas, aviso = "") {
  el.classList.remove("tr-em-sessao");
  const R = T.resumoTreino(exercicios, estados);
  const fase = lembrado("treino-fase", "");
  const dia = T.escolherSessao(exercicios, estados, {});
  const revisoes = dia.filter((x) => estados[x.id]).length;
  const novas = dia.length - revisoes;

  const cab = `
    <div class="cabecalho"><div>
      <h1>Treino</h1>
      <p>Posições das suas partidas: seus erros, os mates que apareceram e o ponto em que você saiu da teoria.</p>
    </div></div>`;

  if (!nAnalisadas) {
    el.innerHTML = cab + `<div class="rel-vazio">${mascote("pensando", 84)}<div><p>O treino usa as suas partidas. Analise algumas primeiro.</p><a class="btn primario" href="#partidas">Ir para Partidas</a></div></div>`;
    return;
  }
  if (!exercicios.length) {
    el.innerHTML = cab + `<div class="rel-vazio">${mascote("feliz", 84)}<div><p>Ainda não tem posição pra treinar nas partidas analisadas. Analise mais partidas.</p><a class="btn" href="#partidas">Ir para Partidas</a></div></div>`;
    return;
  }

  let frase;
  if (!dia.length) frase = "Você está em dia. O que já treinou só volta mais pra frente. Escolha uma habilidade abaixo ou analise mais partidas.";
  else if (revisoes && novas) frase = `Hoje tem ${plural(revisoes, "posição", "posições")} pra revisar e ${plural(novas, "nova", "novas")}.`;
  else if (revisoes) frase = `Hoje tem ${plural(revisoes, "posição", "posições")} pra revisar.`;
  else frase = R.vistas ? `${plural(novas, "posição nova", "posições novas")} pra hoje.` : `Seu primeiro treino: ${novas} posições, começando pelos erros mais graves e pelos que mais se repetem.`;

  const seq = R.sequencia;
  const N = R.nivel;
  const hero = `
    <div class="tr-hero">
      <div class="tr-hero-esq">
        ${mascote(dia.length ? "animado" : "feliz", 96)}
        <div class="tr-hero-texto">
          <span class="tr-sobre">Treino do dia</span>
          <h2>${R.feitosHoje >= T.META_DIA ? "Meta de hoje cumprida" : R.feitosHoje ? "Bora terminar a meta?" : "Pronto pra treinar?"}</h2>
          <p>${esc(frase)}</p>
          ${dia.length ? `<a class="btn primario" href="#treino/dia">Começar (${plural(dia.length, "posição", "posições")})</a>` : ""}
        </div>
      </div>
      <div class="tr-hero-dir">
        <div class="tr-stat" title="Meta: ${T.META_DIA} posições por dia">
          <div class="tr-anel-caixa">${anel(R.feitosHoje, T.META_DIA)}<b>${Math.min(R.feitosHoje, 99)}<small>/${T.META_DIA}</small></b></div>
          <span>Meta de hoje</span>
        </div>
        <div class="tr-stat ${seq.dias ? "aceso" : ""}" title="Melhor sequência: ${plural(R.melhorSequencia, "dia", "dias")}">
          <div class="tr-chama">${icone("chama", 40)}<b>${seq.dias}</b></div>
          <span>${seq.dias === 1 ? "dia seguido" : "dias seguidos"}${seq.dias && !seq.hoje ? "<br><small>treine hoje pra manter</small>" : ""}</span>
        </div>
        <div class="tr-stat tr-nivel-geral">
          <div class="tr-nivel-num"><small>Nível</small><b>${N.nivel}</b></div>
          <span>${esc(T.titulo(N.nivel))}</span>
          <div class="tr-xp" title="${N.xp - N.base} de ${N.prox - N.base} XP pro próximo nível"><div style="width:${N.pct}%"></div></div>
        </div>
      </div>
    </div>`;

  const numeros = `
    <div class="placar tr-placar">
      <div><div class="valor">${R.total}</div><div class="rotulo">Posições</div></div>
      <div><div class="valor">${R.vistas}</div><div class="rotulo">Já treinadas</div></div>
      <div><div class="valor">${R.tentativas ? pct(R.acertos, R.tentativas) + "%" : "–"}</div><div class="rotulo">De primeira</div></div>
      <div><div class="valor">${R.dominadas}</div><div class="rotulo">Dominadas</div></div>
      <div><div class="valor">${R.xp}</div><div class="rotulo">XP</div></div>
    </div>`;

  // Habilidades (com o filtro de fase)
  const RF = fase ? T.resumoTreino(T.filtrar(exercicios, { fase }), estados) : R;
  const cartoes = T.ORDEM_GRUPOS.map((g) => {
    const info = T.GRUPOS[g];
    const G = RF.grupos[g];
    const Gt = R.grupos[g]; // nível sempre do total
    const ac = pct(G.acertos, G.acertos + G.ajudas + G.erros);
    let extra = "";
    if (g === "abertura") {
      const fam = Object.entries(R.familias).sort((a, b) => b[1].total - a[1].total).slice(0, 5);
      if (fam.length) extra = `<div class="tr-tipos">${fam.map(([f, v]) => `<a class="tr-tipo" href="#treino/familia/${encodeURIComponent(f)}">${esc(f)} <b>${v.total}</b></a>`).join("")}</div>`;
    } else if (g === "mate") {
      const m = Object.entries(RF.tipos).filter(([k]) => /^mate\d/.test(k)).sort();
      if (m.length) extra = `<div class="tr-tipos">${m.map(([k, v]) => `<span class="tr-tipo">${esc(v.nome)} <b>${v.total}</b></span>`).join("")}</div>`;
    } else {
      const tipos = info.tipos.filter((t) => RF.tipos[t]?.total).sort((a, b) => RF.tipos[b].total - RF.tipos[a].total);
      if (tipos.length > 1) extra = `<div class="tr-tipos">${tipos.map((t) => `<a class="tr-tipo" href="#treino/tipo/${t}">${esc(TIPOS[t])} <b>${RF.tipos[t].total}</b></a>`).join("")}</div>`;
    }
    return `
      <div class="tr-hab ${G.total ? "" : "vazia"}">
        <div class="tr-hab-topo">
          ${emblema(ICONE_GRUPO[g], Gt.nivel.pct, 64)}
          <div class="tr-hab-nome">
            <h3>${esc(info.nome)}</h3>
            <span class="tr-hab-nivel">Nível ${Gt.nivel.nivel}<small>${Gt.nivel.xp - Gt.nivel.base}/${Gt.nivel.prox - Gt.nivel.base} XP</small></span>
          </div>
          ${G.vencidas ? `<span class="tr-pend" title="Revisões vencidas">${G.vencidas}</span>` : ""}
        </div>
        <p class="tr-grupo-desc">${esc(info.desc)}</p>
        <div class="tr-hab-nums">
          <div><b>${G.total}</b><span>posições</span></div>
          <div><b>${G.vistas}</b><span>treinadas</span></div>
          <div><b>${ac == null ? "–" : ac + "%"}</b><span>de primeira</span></div>
          <div><b>${G.dominadas}</b><span>dominadas</span></div>
        </div>
        ${extra}
        ${G.total ? `<a class="btn pequeno" href="#treino/grupo/${g}">Treinar</a>` : `<span class="suave" style="font-size:.86rem">Nenhuma posição${fase ? " nessa fase" : " ainda"}.</span>`}
      </div>`;
  }).join("");

  el.innerHTML = cab + `
    ${aviso ? `<p class="tr-aviso">${esc(aviso)}</p>` : ""}
    ${hero}
    ${numeros}

    <section class="rel-secao tr-sec">
      <div class="tr-temas-cab">
        <h2>Habilidades</h2>
        <label class="qtd">Fase
          <select id="tr-fase">
            <option value="">Todas</option>
            ${Object.entries(FASES).map(([k, v]) => `<option value="${k}" ${fase === k ? "selected" : ""}>${v}</option>`).join("")}
          </select>
        </label>
      </div>
      <p class="rel-intro">Cada exercício resolvido dá XP pra habilidade dele. De primeira vale 10, com ajuda vale 4, e cada posição dominada dá mais 20.</p>
      <div class="tr-habs">${cartoes}</div>
    </section>

    <section class="rel-secao tr-sec">
      <h2>Por tipo de desafio</h2>
      <p class="rel-intro">Quanto você acerta de primeira em cada tipo. Clique pra treinar só ele.</p>
      ${porDesafio(RF)}
    </section>

    <div class="rel-duas tr-duas">
      <section class="rel-secao tr-sec">
        <h2>Atividade</h2>
        <p class="rel-intro">Posições treinadas por dia nas últimas semanas. Melhor sequência: ${plural(R.melhorSequencia, "dia", "dias")}.</p>
        ${calendario(R.dias)}
      </section>
      <section class="rel-secao tr-sec">
        <h2>Medalhas <small class="tr-cont">${R.medalhas.filter((m) => m.ganhou).length} de ${R.medalhas.length}</small></h2>
        <p class="rel-intro">Conquistas do seu treino.</p>
        <div class="tr-medalhas">${R.medalhas.map((m) => `
          <div class="tr-medalha ${m.ganhou ? "ganhou" : ""}" title="${esc(m.desc)}">
            ${medalha(m.icone, m.ganhou)}
            <b>${esc(m.nome)}</b>
            <small>${esc(m.desc)}</small>
            ${m.ganhou ? "" : `<div class="tr-xp fino"><div style="width:${(m.atual / m.meta) * 100}%"></div></div><small class="tr-md-prog">${m.atual}/${m.meta}</small>`}
          </div>`).join("")}</div>
      </section>
    </div>

    <details class="rel-secao tr-sec tr-como-caixa">
      <summary><h2>Como funciona</h2></summary>
      <ul class="tr-como">
        <li><b>Cada posição vem de uma partida sua.</b> Seus erros, os mates que apareceram (a favor e contra) e o momento em que você saiu da teoria.</li>
        <li><b>Golpes e mates pedem a sequência.</b> Você joga até o fim e o adversário responde sozinho.</li>
        <li><b>Outros lances bons também valem.</b> Se o seu lance for tão bom quanto o da análise, o Stockfish confere e conta como certo.</li>
        <li><b>Depois de cada uma, uma lição.</b> A solução em palavras, por que ela funciona, o que deu errado na partida e uma regra pra levar.</li>
        <li><b>Revisão espaçada.</b> Acertou de primeira, a posição volta cada vez mais tarde: 3, 7, 14 e depois 30 dias. Errou ou usou dica, volta amanhã. Com 3 acertos seguidos ela fica dominada.</li>
        <li><b>Cada perfil tem o seu progresso.</b> Fica na pasta dados, junto com as partidas.</li>
      </ul>
    </details>`;

  $(el, "#tr-fase").onchange = (ev) => { lembrar("treino-fase", ev.target.value); desenharInicio(el, ctx, exercicios, estados, nAnalisadas); };
  el.querySelectorAll(".tr-cal-dia").forEach((c) => {
    c.onmouseenter = () => { const d = $(el, "#tr-cal-dica"); d.textContent = c.dataset.dica; };
    c.onmouseleave = () => { const d = $(el, "#tr-cal-dica"); d.textContent = d.dataset.padrao; };
  });
}

// Lista de desafios: barra de "de primeira" (uma cor só; o número vai escrito do lado)
function porDesafio(R) {
  const linhas = Object.entries(R.tipos).filter(([, t]) => t.total).sort((a, b) => b[1].total - a[1].total);
  if (!linhas.length) return `<p class="suave">Nada ainda.</p>`;
  return `<div class="tr-desafios">${linhas.map(([k, t]) => {
    const feitos = t.acertos + t.ajudas + t.erros;
    const ac = pct(t.acertos, feitos);
    const href = /^mate\d/.test(k) ? "#treino/grupo/mate" : k === "teoria" ? "#treino/grupo/abertura" : `#treino/tipo/${k}`;
    return `
      <a class="tr-desafio" href="${href}">
        <span class="tr-des-ic">${icone(ICONE_GRUPO[t.grupo], 18)}</span>
        <span class="tr-des-nome"><b>${esc(t.nome)}</b><small>${T.GRUPOS[t.grupo].curto} · ${plural(t.total, "posição", "posições")}${t.dominadas ? ` · ${t.dominadas} dominadas` : ""}</small></span>
        <span class="tr-des-barra" title="${feitos ? `${t.acertos} de ${feitos} de primeira` : "Ainda não treinou"}"><span style="width:${ac || 0}%"></span></span>
        <span class="tr-des-num">${feitos ? ac + "%" : "<span class='fraco'>novo</span>"}</span>
      </a>`;
  }).join("")}</div>`;
}

// Calendário de atividade: 15 semanas, uma cor (mais escuro = menos, mais claro = mais)
function calendario(dias) {
  const semanas = 15;
  const hojeD = new Date();
  const fimSemana = new Date(hojeD); fimSemana.setDate(hojeD.getDate() + (6 - hojeD.getDay()));
  const inicio = new Date(fimSemana); inicio.setDate(fimSemana.getDate() - semanas * 7 + 1);
  const nivelDe = (n) => (!n ? 0 : n < 5 ? 1 : n < 10 ? 2 : n < 20 ? 3 : 4);
  let total = 0, ativos = 0;
  let cols = "";
  for (let s = 0; s < semanas; s++) {
    let col = "";
    for (let d = 0; d < 7; d++) {
      const dt = new Date(inicio); dt.setDate(inicio.getDate() + s * 7 + d);
      const chave = T.diaDe(dt);
      const info = dias[chave];
      const futuro = dt > hojeD;
      if (info) { total += info.n; ativos++; }
      const dica = `${dt.toLocaleDateString("pt-BR", { day: "numeric", month: "short" })}: ${info ? `${plural(info.n, "posição", "posições")}, ${info.deCara} de primeira` : "sem treino"}`;
      col += `<span class="tr-cal-dia n${nivelDe(info?.n)} ${futuro ? "futuro" : ""} ${chave === T.hoje() ? "hoje" : ""}" data-dica="${esc(dica)}" title="${esc(dica)}"></span>`;
    }
    cols += `<div class="tr-cal-col">${col}</div>`;
  }
  const padrao = ativos ? `${plural(total, "posição", "posições")} em ${plural(ativos, "dia", "dias")}` : "Nenhum treino ainda";
  return `
    <div class="tr-cal">
      <div class="tr-cal-grade">${cols}</div>
      <div class="tr-cal-rodape">
        <span id="tr-cal-dica" data-padrao="${esc(padrao)}">${esc(padrao)}</span>
        <span class="tr-cal-leg">menos <i class="tr-cal-dia n0"></i><i class="tr-cal-dia n1"></i><i class="tr-cal-dia n2"></i><i class="tr-cal-dia n3"></i><i class="tr-cal-dia n4"></i> mais</span>
      </div>
    </div>`;
}

// ---------- sessão ----------
function tituloSessao(modo, alvo) {
  if (modo === "dia") return "Treino do dia";
  if (modo === "grupo") return T.GRUPOS[alvo].nome;
  if (modo === "familia") return alvo;
  if (alvo === "mate") return "Achar o mate";
  if (alvo === "teoria") return "Lances de teoria";
  return TIPOS[alvo];
}

function iniciarSessao(el, ctx, { lista, analises, estados, exercicios, modo, alvo, filtro }) {
  const antes = T.resumoTreino(exercicios, estados);
  S = { el, ctx, lista, analises, estados, exercicios, modo, alvo, filtro, k: 0, resultados: [], cg: null, antes, xpSessao: 0, reproducao: 0 };
  const faseTxt = filtro.fase ? ` · ${FASES[filtro.fase]}` : "";
  el.classList.add("tr-em-sessao");
  el.innerHTML = `
    <div class="partida-topo">
      <a class="btn fantasma" href="#treino" title="Voltar (Esc)"><svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg>Treino</a>
      <div class="pt-titulo"><h1>${esc(tituloSessao(modo, alvo))}</h1><p id="tr-sub">${lista.length} posições${faseTxt}</p></div>
      <span class="espaco"></span>
      <div class="tr-pontos" id="tr-pontos" aria-label="Progresso"></div>
    </div>
    <div class="partida tr-sessao">
      <div class="col-tabuleiro">
        <div class="tr-vez" id="tr-vez"></div>
        <div class="tab-linha"><div class="tabuleiro" id="tr-tab"></div></div>
        <p class="dica-tab" id="tr-contexto"></p>
      </div>
      <div class="tr-info">
        <div class="treinador">
          <div id="tr-mascote"></div>
          <div class="balao" id="tr-balao" aria-live="polite"></div>
        </div>
      </div>
    </div>`;

  S.observador = new ResizeObserver(() => { if (S?.cg) S.cg.redrawAll(); });
  S.observador.observe($(el, "#tr-tab"));
  S.teclas = (ev) => {
    if (ev.target.closest("input, select, textarea, dialog")) return;
    if (ev.key === "Escape") ctx.irPara("#treino");
    else if (ev.key === "Enter" && S.atual?.fim) { ev.preventDefault(); proxima(); }
    else if ((ev.key === "d" || ev.key === "D") && S.atual && !S.atual.fim) dica();
  };
  document.addEventListener("keydown", S.teclas);
  S.desligarPrefs = ouvirPrefs((p, chave) => {
    if (!S || S.fechada) return;
    if (["coordenadas", "animacao", "*"].includes(chave)) { montarTabuleiro(); atualizarTabuleiro(); }
  });
  montarTabuleiro();
  abrirExercicio();
}

function montarTabuleiro() {
  if (S.cg) S.cg.destroy();
  const dur = DURACAO_ANIMACAO[prefs().animacao];
  S.cg = Chessground($(S.el, "#tr-tab"), {
    coordinates: prefs().coordenadas,
    animation: { enabled: dur > 0, duration: dur },
    highlight: { lastMove: true, check: true },
    movable: { free: false, showDests: true, events: { after: aoMover } },
    draggable: { showGhost: true },
    premovable: { enabled: false },
    drawable: { enabled: true, visible: true },
  });
}

function abrirExercicio() {
  const x = S.lista[S.k];
  S.atual = { x, c: new Chess(x.fen), passo: 0, erros: 0, dicas: 0, fim: null, ultimo: x.ultimo ? [x.ultimo.slice(0, 2), x.ultimo.slice(2, 4)] : null, formas: [], msg: null, humor: "pensando", conferindo: false };
  const corTxt = x.cor === "w" ? "brancas" : "pretas";
  $(S.el, "#tr-vez").innerHTML = `<span class="tr-peao ${x.cor}"></span> ${x.origem === "contra" ? `Jogue pelo adversário, com as ${corTxt}` : `Você joga com as ${corTxt}`}`;
  $(S.el, "#tr-contexto").textContent = `Contra ${x.adversario}, ${data(x.fim)}, ${RITMOS[x.ritmo] || x.ritmo}. Lance ${Math.ceil(x.ply / 2)}.`;
  desenharPontos();
  atualizarTabuleiro();
  desenharBalao();
}

function desenharPontos() {
  $(S.el, "#tr-pontos").innerHTML = S.lista.map((_, i) => {
    const r = S.resultados[i];
    const cls = r ? (r.deCara ? "certo" : r.certo ? "ajuda" : "errado") : i === S.k ? "atual" : "";
    return `<span class="tr-ponto ${cls}" title="Posição ${i + 1}"></span>`;
  }).join("");
  $(S.el, "#tr-sub").textContent = `Posição ${Math.min(S.k + 1, S.lista.length)} de ${S.lista.length}`;
}

function destinos(c) {
  const mapa = new Map();
  for (const m of c.moves({ verbose: true })) {
    if (!mapa.has(m.from)) mapa.set(m.from, []);
    mapa.get(m.from).push(m.to);
  }
  return mapa;
}

function atualizarTabuleiro() {
  const a = S.atual;
  if (!a) return;
  const vez = a.c.turn() === "w" ? "white" : "black";
  const minha = a.x.cor === "w" ? "white" : "black";
  const pode = !a.fim && !a.conferindo && !a.esperando && vez === minha;
  S.cg.set({
    fen: a.c.fen(),
    orientation: minha,
    turnColor: vez,
    lastMove: a.ultimo || undefined,
    check: a.c.inCheck() ? vez : false,
    movable: { color: pode ? minha : undefined, dests: pode ? destinos(a.c) : new Map() },
    drawable: { autoShapes: a.formas },
  });
}

function esperado() { const a = S.atual; return a.x.solucao[a.passo * 2]; }

async function aoMover(orig, dest) {
  const a = S.atual;
  if (!a || a.fim) return;
  let m;
  try { m = a.c.move({ from: orig, to: dest, promotion: "q" }); } catch (e) { atualizarTabuleiro(); return; }
  a.ultimo = [m.from, m.to];
  a.formas = [];
  somDoLance(m);
  const x = a.x;

  if (m.san === esperado()) return acertouPasso();
  if (a.c.isCheckmate()) return resolver(true, "Xeque-mate! Também resolve.");
  // Abertura: qualquer lance de livro vale
  if (a.passo === 0 && x.livro) {
    const op = x.livro.find((o) => o.san === m.san);
    if (op) return resolver(true, `${m.san} também é teoria: ${op.nomePt}.`);
  }
  if (a.passo === 0 && m.san === x.jogado) {
    return errou(m, x.origem === "contra" ? `Foi o que ele jogou na partida (${m.san}), e não é mate. Tente outro.` : `Esse foi o lance da partida (${m.san}). Tente outro.`);
  }

  // Lance diferente: o motor confere se é tão bom quanto
  a.conferindo = true;
  a.msg = { texto: "Conferindo com o motor...", classe: "" };
  a.humor = "pensando";
  atualizarTabuleiro(); desenharBalao();
  let chance = null, mate = false;
  if (a.c.isDraw()) chance = 50;
  else {
    const linhas = await motorVivo.vivo(a.c.fen(), 1, 12, null);
    if (!S || S.atual !== a) return;
    if (linhas && linhas[0]) {
      const w = chanceBrancas(linhas[0]); chance = x.cor === "w" ? w : 100 - w;
      const mt = linhas[0].mate; mate = mt != null && (x.cor === "w" ? mt > 0 : mt < 0);
    }
  }
  a.conferindo = false;
  const bom = chance != null && chance >= x.chance - 4 && (x.categoria !== "mate" || mate);
  if (bom && x.categoria === "teoria") {
    // Bom lance, mas não é de livro: não conta como erro, só pede outro
    return errou(m, "Lance razoável, mas não é teoria. Qual é o lance que os livros jogam?", true);
  }
  if (bom) {
    const melhor = esperado();
    return resolver(true, x.categoria === "mate" ? `Seu lance também leva ao mate. O caminho da análise era ${melhor}.` : `Seu lance também funciona${melhor ? `. O da análise era ${melhor}` : ""}.`, true);
  }
  errou(m, chance == null ? "Não deu pra conferir esse lance. Tente outro." : x.categoria === "mate" ? "Esse não leva ao mate. Procure lances que não deem escolha pro rei." : frasePerda(x.chance - chance));
}

function frasePerda(perda) {
  if (perda >= 30) return "Não é esse. Esse lance perde muito. Tente outro.";
  if (perda >= 12) return "Não é esse. Tem um lance bem melhor. Tente de novo.";
  return "Quase. É razoável, mas tem um lance mais forte.";
}

function acertouPasso() {
  const a = S.atual;
  if (a.passo + 1 >= a.x.pedidos) return resolver(true);
  const resposta = a.x.solucao[a.passo * 2 + 1];
  a.passo++;
  a.esperando = true;
  a.msg = { texto: "Isso! Agora ele responde.", classe: "certo" };
  a.humor = "feliz";
  tocar("certo");
  atualizarTabuleiro(); desenharBalao();
  S.timer = setTimeout(() => {
    if (!S || S.atual !== a) return;
    let r = null;
    try { r = a.c.move(resposta); } catch (e) {}
    a.esperando = false;
    if (!r) return resolver(true);
    a.ultimo = [r.from, r.to];
    somDoLance(r);
    const falta = a.x.pedidos - a.passo;
    a.msg = { texto: `Ele jogou ${r.san}. Continue: ${falta === 1 ? "falta 1 lance seu" : `faltam ${falta} lances seus`}.`, classe: "" };
    a.humor = "pensando";
    atualizarTabuleiro(); desenharBalao();
  }, 650);
}

function errou(m, texto, semContar = false) {
  const a = S.atual;
  if (!semContar) a.erros++;
  a.esperando = true;
  a.msg = { texto, classe: semContar ? "" : "errado" };
  a.humor = a.erros >= 2 ? "preocupado" : "pensando";
  a.formas = [{ orig: m.to, brush: semContar ? "yellow" : "red" }];
  if (!semContar) setTimeout(() => tocar("errado"), 120);
  atualizarTabuleiro(); desenharBalao();
  S.timer = setTimeout(() => {
    if (!S || S.atual !== a) return;
    a.c.undo();
    a.esperando = false;
    a.formas = a.dicas >= 2 ? formaDica() : [];
    a.ultimo = ultimoAntes(a);
    atualizarTabuleiro(); desenharBalao();
  }, 900);
}

// Último lance mostrado no tabuleiro antes do lance que está sendo pedido
function ultimoAntes(a) {
  const h = a.c.history({ verbose: true });
  if (h.length) { const u = h[h.length - 1]; return [u.from, u.to]; }
  return a.x.ultimo ? [a.x.ultimo.slice(0, 2), a.x.ultimo.slice(2, 4)] : null;
}

function formaDica() {
  const a = S.atual;
  let m = null;
  try { m = new Chess(a.c.fen()).move(esperado()); } catch (e) {}
  return m ? [{ orig: m.from, brush: "green" }] : [];
}

function dica() {
  const a = S.atual;
  if (!a || a.fim || a.dicas >= 2) return;
  a.dicas++;
  if (a.dicas === 2) a.formas = formaDica();
  atualizarTabuleiro(); desenharBalao();
}

// Joga uma sequência no tabuleiro, devagar, a partir da posição do exercício
async function reproduzir(sans, rotulo) {
  const a = S.atual;
  if (!a) return;
  clearTimeout(S.timer);
  const meu = ++S.reproducao;
  a.c = new Chess(a.x.fen);
  a.ultimo = a.x.ultimo ? [a.x.ultimo.slice(0, 2), a.x.ultimo.slice(2, 4)] : null;
  a.formas = [];
  a.reproduzindo = rotulo;
  atualizarTabuleiro(); desenharBalao(true);
  for (let i = 0; i < sans.length; i++) {
    await new Promise((r) => { S.timer = setTimeout(r, i === 0 ? 400 : 850); });
    if (!S || S.atual !== a || S.reproducao !== meu) return;
    let m = null;
    try { m = a.c.move(sans[i]); } catch (e) { break; }
    a.ultimo = [m.from, m.to];
    a.formas = [{ orig: m.from, dest: m.to, brush: m.color === a.x.cor ? (rotulo === "erro" && i === 0 ? "red" : "green") : "paleBlue" }];
    somDoLance(m);
    atualizarTabuleiro();
  }
  a.reproduzindo = null;
  desenharBalao(true);
}

async function mostrarResposta() {
  const a = S.atual;
  if (!a || a.fim) return;
  clearTimeout(S.timer);
  motorVivo.parar();
  a.conferindo = false; a.esperando = true;
  finalizar(false, "Esta é a resposta.");
  const c = new Chess(a.x.fen);
  for (let i = 0; i < a.passo * 2; i++) c.move(a.x.solucao[i]);
  a.c = c;
  a.ultimo = ultimoAntes(a);
  const resto = a.x.solucao.slice(a.passo * 2);
  for (let i = 0; i < resto.length; i++) {
    await new Promise((r) => { S.timer = setTimeout(r, i === 0 ? 300 : 800); });
    if (!S || S.atual !== a || a.reproduzindo) return;
    let m = null;
    try { m = a.c.move(resto[i]); } catch (e) { break; }
    a.ultimo = [m.from, m.to];
    a.formas = [{ orig: m.from, dest: m.to, brush: m.color === a.x.cor ? "green" : "paleBlue" }];
    somDoLance(m);
    atualizarTabuleiro();
  }
}

function resolver(certo, nota = "", alternativo = false) {
  const a = S.atual;
  a.formas = [];
  if (!alternativo) {
    const u = a.c.history({ verbose: true }).slice(-1)[0];
    if (u) a.formas = [{ orig: u.from, dest: u.to, brush: "green" }];
  }
  setTimeout(() => tocar("certo"), 150);
  finalizar(certo, nota);
}

const XP_RES = { 2: 10, 1: 4, 0: 1 };

function finalizar(certo, nota) {
  const a = S.atual;
  const deCara = certo && a.erros === 0 && a.dicas === 0;
  const grupoAntes = T.resumoTreino(T.filtrar(S.exercicios, { grupo: a.x.grupo }), S.estados).grupos[a.x.grupo].nivel.nivel;
  const caixaAntes = S.estados[a.x.id]?.caixa || 0;
  const novo = T.atualizarEstado(S.estados[a.x.id], { certo, deCara });
  S.estados[a.x.id] = novo;
  salvarEstado(S.ctx, a.x.id, novo);
  const grupoDepois = T.resumoTreino(T.filtrar(S.exercicios, { grupo: a.x.grupo }), S.estados).grupos[a.x.grupo].nivel.nivel;
  const xp = XP_RES[deCara ? 2 : certo ? 1 : 0] + (novo.caixa >= 4 && caixaAntes < 4 ? 20 : 0);
  S.xpSessao += xp;
  a.fim = { certo, deCara, nota, estado: novo, xp, subiu: grupoDepois > grupoAntes ? grupoDepois : 0 };
  a.esperando = false;
  a.humor = deCara ? "animado" : certo ? "feliz" : "neutro";
  try { a.licao = montarLicao(a.x, S.analises[a.x.gid]); } catch (e) { console.warn(e); a.licao = null; }
  S.resultados[S.k] = { x: a.x, certo, deCara, estado: novo, xp };
  desenharPontos();
  atualizarTabuleiro();
  desenharBalao();
}

function quandoVolta(estado) {
  const dias = Math.round((new Date(estado.proxima + "T12:00") - new Date(T.hoje() + "T12:00")) / 86400000);
  if (dias <= 1) return "volta amanhã";
  return `volta em ${dias} dias`;
}

function nomeAberturaAntes(x) {
  const ac = tabela?.[x.fen.split(" ").slice(0, 4).join(" ")];
  return ac ? traduzir(ac[1]) : null;
}

function enunciado(x) {
  const sel = CLASSES[x.classe];
  const tag = sel ? ` <span class="tag" style="--c:${sel.cor}">${esc(sel.nome)}</span>` : "";
  const pedidos = x.pedidos > 1 ? `<p>São ${x.pedidos} lances seus. O adversário responde sozinho.</p>` : "";
  if (x.categoria === "mate") {
    if (x.origem === "contra") return { topo: `Ache o mate dele`, corpo: `<p>Aqui o adversário tinha <b>mate em ${x.mateEm}</b> contra você. Jogue pelo lado dele e encontre.</p>${x.pedidos > 1 ? `<p>São ${x.pedidos} lances. As respostas do outro lado são automáticas.</p>` : ""}` };
    if (x.origem === "achou") return { topo: `Mate em ${x.mateEm}`, corpo: `<p>Você achou esse mate na partida. Consegue de novo?</p>${pedidos}` };
    return { topo: `Mate em ${x.mateEm}`, corpo: `<p>Aqui você tinha <b>mate em ${x.mateEm}</b> e jogou <b>${esc(x.jogado)}</b>. Encontre o mate.</p>${pedidos}` };
  }
  if (x.categoria === "teoria" || x.livro) {
    const ab = nomeAberturaAntes(x);
    return { topo: "Lance de teoria", corpo: `<p>${ab ? `Vocês estavam na <b>${esc(ab)}</b>. ` : ""}Aqui você jogou <b>${esc(x.jogado)}</b>${x.categoria === "erro" ? tag : ""} e saiu da teoria. Qual é o lance que os livros jogam?</p>` };
  }
  return { topo: "Ache o melhor lance", corpo: `<p>Nesta posição você jogou <b>${esc(x.jogado)}</b>${tag}</p>${pedidos}` };
}

function desenharBalao(manterRolagem = false) {
  const a = S.atual;
  const x = a.x;
  const b = $(S.el, "#tr-balao");
  const rolagem = manterRolagem ? b.querySelector(".balao-corpo")?.scrollTop || 0 : 0;
  $(S.el, "#tr-mascote").innerHTML = mascote(a.humor, 76);
  let topo = "", corpo = "", acoes = "";
  if (!a.fim) {
    const e = enunciado(x);
    topo = `<span class="lance-nome">${esc(e.topo)}</span>`;
    corpo = e.corpo;
    const tipoDica = x.categoria === "mate" ? "mate" : x.categoria === "teoria" || x.livro ? "teoria" : x.tipo;
    if (a.dicas >= 1) corpo += `<p class="tr-dica"><b>Dica:</b> ${esc(T.DICAS[tipoDica] || T.DICAS.posicional)}</p>`;
    if (a.dicas >= 2) corpo += `<p class="tr-dica">A peça marcada em verde é a que se mexe.</p>`;
    if (a.msg) corpo += `<p class="tr-msg ${a.msg.classe}">${esc(a.msg.texto)}</p>`;
    acoes = `
      <button class="btn pequeno" id="tr-dica" ${a.dicas >= 2 ? "disabled" : ""} title="Dica (D)">${a.dicas ? "Mais uma dica" : "Dica"}</button>
      <button class="btn pequeno ${a.erros >= 2 ? "primario" : "fantasma"}" id="tr-resposta">Mostrar resposta</button>
      <span class="espaco"></span>
      <button class="btn pequeno fantasma" id="tr-pular" title="Pula sem contar">Pular</button>`;
  } else {
    const f = a.fim;
    topo = f.deCara ? `<span class="lance-nome">De primeira!</span>`
      : f.certo ? `<span class="lance-nome">Resolvido</span><span class="meta">com ajuda</span>`
      : `<span class="lance-nome">Ficou pra revisar</span>`;
    topo += `<span class="tag" style="--c:var(--latao)">${esc(T.rotulo(x))}</span><span class="tr-xp-ganho">+${f.xp} XP</span>`;
    corpo = licaoHtml(a, f);
    const ultima = S.k >= S.lista.length - 1;
    const L = a.licao;
    acoes = `
      <button class="btn pequeno primario" id="tr-proxima" title="Enter">${ultima ? "Ver resultado" : "Próxima"}</button>
      ${L?.replayErro?.length ? `<button class="btn pequeno" id="tr-ver-erro">${x.origem === "contra" ? "Como foi na partida" : x.origem === "achou" ? "" : "Ver o erro"}</button>` : ""}
      <button class="btn pequeno" id="tr-ver-sol">Ver a solução</button>
      <a class="btn pequeno fantasma" href="#p/${x.gid}/${x.ply}">Ver na partida</a>`;
  }
  b.innerHTML = `<div class="balao-topo">${topo}</div><div class="balao-corpo">${corpo}</div><div class="acoes-treino tr-acoes">${acoes}</div>`;
  b.querySelector(".balao-corpo").scrollTop = rolagem;
  const on = (id, fn) => { const e = $(b, id); if (e) e.onclick = fn; };
  on("#tr-dica", dica);
  on("#tr-resposta", mostrarResposta);
  on("#tr-proxima", proxima);
  on("#tr-pular", () => { S.resultados[S.k] = null; proxima(true); });
  on("#tr-ver-erro", () => reproduzir(a.licao.replayErro, "erro"));
  on("#tr-ver-sol", () => reproduzir(x.solucao, "solucao"));
}

function licaoHtml(a, f) {
  const x = a.x;
  const L = a.licao;
  let h = "";
  if (f.subiu) h += `<p class="tr-subiu">${icone(ICONE_GRUPO[x.grupo], 18)} Subiu pro nível ${f.subiu} em ${esc(T.GRUPOS[x.grupo].nome)}!</p>`;
  if (f.nota) h += `<p class="tr-msg ${f.certo ? "certo" : ""}">${esc(f.nota)}</p>`;
  if (a.reproduzindo) h += `<p class="tr-reproduz">${a.reproduzindo === "erro" ? "Mostrando o que aconteceu na partida..." : "Mostrando a solução..."}</p>`;
  if (!L) return h + `<p><b>Solução:</b> ${esc(x.solucao.join(" "))}</p>`;

  h += `<h4 class="tr-lh">A solução</h4><ol class="tr-passos">${L.passos.map((p) => `
    <li class="${p.quem === "joga" ? "meu" : "dele"}"><span class="tr-passo-san">${esc(p.num)} ${esc(p.san)}</span><span>${esc(p.texto)}</span></li>`).join("")}</ol>`;
  if (L.porque.length) h += `<h4 class="tr-lh">Por que funciona</h4>${L.padrao ? `<p class="tr-padrao">${icone("coroa", 16)} ${esc(L.padrao.nome)}</p>` : ""}${L.porque.filter((p) => !L.padrao || !p.startsWith(L.padrao.nome)).map((p) => `<p>${esc(p)}</p>`).join("")}`;
  if (L.padrao) h += `<p>${esc(L.padrao.texto)}</p>`;
  if (L.partida.length) h += `<h4 class="tr-lh">Na partida</h4>${L.partida.map((p) => `<p>${esc(p)}</p>`).join("")}`;
  h += `<div class="tr-regra">${icone("alvo", 18)}<div><b>Pra levar pro próximo jogo</b><p>${esc(L.regra)}</p></div></div>`;
  h += `<p class="meta">Essa posição ${quandoVolta(f.estado)}.</p>`;
  return h;
}

function proxima(pulou = false) {
  if (!S) return;
  clearTimeout(S.timer);
  motorVivo.parar();
  S.reproducao = (S.reproducao || 0) + 1;
  if (pulou !== true && !S.atual?.fim) return;
  S.k++;
  if (S.k >= S.lista.length) return desenharFim();
  abrirExercicio();
}

function desenharFim() {
  const feitos = S.resultados.filter(Boolean);
  const deCara = feitos.filter((r) => r.deCara).length;
  const ajuda = feitos.filter((r) => r.certo && !r.deCara).length;
  const revisar = feitos.filter((r) => !r.certo).length;
  const humor = feitos.length && deCara / feitos.length >= 0.7 ? "animado" : deCara >= ajuda + revisar ? "feliz" : "pensando";
  const frase = !feitos.length ? "Você pulou todas. Sem problema, elas continuam aqui."
    : deCara === feitos.length ? "Todas de primeira. Esses padrões estão ficando seus."
    : revisar > deCara ? "Foi um treino puxado. As que você errou voltam amanhã, e aí costuma ficar mais fácil."
    : "Bom treino. As que deram trabalho voltam amanhã pra fixar.";
  const { ctx, modo, alvo, antes, exercicios, estados } = S;
  const depois = T.resumoTreino(exercicios, estados);
  const novasMedalhas = depois.medalhas.filter((m, i) => m.ganhou && !antes.medalhas[i].ganhou);
  const grupos = [...new Set(feitos.map((r) => r.x.grupo))];
  const args = modo === "dia" ? ["dia"] : [modo, encodeURIComponent(alvo)];
  const itens = feitos.map((r) => {
    const x = r.x;
    const cls = r.deCara ? "certo" : r.certo ? "ajuda" : "errado";
    const rot = r.deCara ? "De primeira" : r.certo ? "Com ajuda" : "Errou";
    return `
      <div class="tr-res">
        <span class="tr-ponto ${cls}"></span>
        <div class="tr-res-txt"><b>${esc(T.rotulo(x))}</b><small>Contra ${esc(x.adversario)}, ${data(x.fim)}. Na partida: ${esc(x.jogado)}. Solução: ${esc(x.solucao[0])}</small></div>
        <span class="tr-res-rot ${cls}">${rot}</span>
        <span class="tr-res-volta">${quandoVolta(r.estado)}</span>
        <a class="btn pequeno fantasma" href="#p/${x.gid}/${x.ply}">Ver na partida</a>
      </div>`;
  }).join("");
  const el = S.el;
  const xpTotal = S.xpSessao;
  fecharTreino();
  el.classList.remove("tr-em-sessao");
  el.innerHTML = `
    <div class="partida-topo">
      <a class="btn fantasma" href="#treino"><svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg>Treino</a>
      <div class="pt-titulo"><h1>Fim do treino</h1><p>${esc(tituloSessao(modo, alvo))}</p></div>
    </div>
    <div class="leitura">${mascote(humor, 92)}<div><p>${esc(frase)}</p><p class="tr-xp-total">+${xpTotal} XP nesse treino${depois.nivel.nivel > antes.nivel.nivel ? ` · subiu pro nível ${depois.nivel.nivel} (${esc(T.titulo(depois.nivel.nivel))})` : ""}</p></div></div>
    <div class="placar" style="margin-top:24px">
      <div><div class="valor" style="color:var(--vitoria)">${deCara}</div><div class="rotulo">De primeira</div></div>
      <div><div class="valor" style="color:var(--latao-claro)">${ajuda}</div><div class="rotulo">Com ajuda</div></div>
      <div><div class="valor" style="color:var(--derrota)">${revisar}</div><div class="rotulo">Pra revisar amanhã</div></div>
      <div><div class="valor">${depois.sequencia.dias}</div><div class="rotulo">${depois.sequencia.dias === 1 ? "Dia seguido" : "Dias seguidos"}</div></div>
    </div>
    ${novasMedalhas.length ? `<div class="tr-novas-medalhas">${novasMedalhas.map((m) => `<div class="tr-medalha ganhou nova">${medalha(m.icone, true)}<b>${esc(m.nome)}</b><small>Medalha nova!</small></div>`).join("")}</div>` : ""}
    ${grupos.length ? `<div class="tr-fim-habs">${grupos.map((g) => {
      const n0 = antes.grupos[g].nivel, n1 = depois.grupos[g].nivel;
      return `<div class="tr-fim-hab">${emblema(ICONE_GRUPO[g], n1.pct, 48)}<div><b>${esc(T.GRUPOS[g].nome)}</b><small>Nível ${n1.nivel}${n1.nivel > n0.nivel ? " · subiu!" : ""} · +${n1.xp - n0.xp} XP</small><div class="tr-xp"><div style="width:${n1.pct}%"></div></div></div></div>`;
    }).join("")}</div>` : ""}
    <div class="tr-resultados">${itens}</div>
    <div style="margin-top:20px;display:flex;gap:10px;flex-wrap:wrap">
      <button class="btn primario" id="tr-mais">Treinar mais</button>
      <a class="btn" href="#treino">Voltar ao treino</a>
    </div>`;
  el.querySelector("#tr-mais").onclick = () => desenharTreino(el, ctx, args);
  window.scrollTo(0, 0);
}
