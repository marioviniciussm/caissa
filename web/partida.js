// Tela de uma partida: tabuleiro interativo, variantes, motor ao vivo,
// explicações dos lances e os botões "Melhor", "Ver o que acontece" e "Tentar de novo".
import { Chessground } from "./lib/chessground.js";
import { Chess } from "./lib/chess.js";
import { CLASSES, ORDEM_CLASSES, PLURAIS, analisarPartida, atualizarAnalise, bom, chanceBrancas, lerPartida, motorVivo, relogios, ruim, textoAval } from "./analise.js";
import { numerar } from "./explicacoes.js";
import { narrar } from "./narrador.js";
import { carregarAberturas, identificar } from "./aberturas.js";
import * as fila from "./fila.js";
import { DURACAO_ANIMACAO, PECAS, TEMAS, TEXTURAS, imagemTema, mudar as mudarPref, ouvir as ouvirPrefs, prefs } from "./prefs.js";
import { somDoLance, tocar } from "./sons.js";
import { humorDaClasse, mascote } from "./mascote.js";
import { resumirPartida } from "./resumo-partida.js";

const FASES = { abertura: "Abertura", meio: "Meio-jogo", final: "Final" };
const NOMES_PECA = { k: "Rei", q: "Dama", r: "Torre", b: "Bispo", n: "Cavalo", p: "Peão" };
const TAMANHOS = [460, 540, 620, 720, 820, 940, 1080];
const ICONE = {
  virar: '<svg viewBox="0 0 24 24"><path d="M7 4v14M3 14l4 4 4-4M17 20V6M13 10l4-4 4 4"/></svg>',
  menor: '<svg viewBox="0 0 24 24"><path d="M5 12h14"/></svg>',
  maior: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  teatro: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 9h18"/></svg>',
  cheia: '<svg viewBox="0 0 24 24"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
  ajustes: '<svg viewBox="0 0 24 24"><path d="M12 3a9 9 0 1 0 0 18c1.4 0 2-1 2-2 0-1.6-1.6-2-1.6-3.4 0-1 .8-1.6 1.8-1.6H17a4 4 0 0 0 4-4c0-3.9-4-7-9-7z"/><circle cx="7.5" cy="11" r="1.2"/><circle cx="10.5" cy="7" r="1.2"/><circle cx="15" cy="7.5" r="1.2"/></svg>',
  menu: '<svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h16"/></svg>',
};
const RITMOS = { bullet: "Bullet", blitz: "Blitz", rapid: "Rápida", daily: "Diária" };

const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function relogioTexto(seg) {
  if (seg == null) return "";
  const m = Math.floor(seg / 60), s = Math.floor(seg % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

function ucidoLance(m) { return m.from + m.to + (m.promotion || ""); }

function moverUci(c, uci) {
  return c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || "q" });
}

let atual = null; // estado da partida aberta

export function fecharPartida() {
  document.body.classList.remove("teatro", "menu-gaveta");
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  if (atual) {
    atual.observador && atual.observador.disconnect();
    document.removeEventListener("keydown", atual.teclas);
    atual.desligar.forEach((f) => f());
    clearTimeout(atual.autoplay);
    clearTimeout(atual.motorTimer);
    motorVivo.parar();
    atual.cg && atual.cg.destroy();
  }
  atual = null;
}

/** Abre a partida dentro de `el`. opcoes: { perfil, api, aoVoltar() } */
export async function abrirPartida(el, partidaId, opcoes) {
  fecharPartida();
  const { perfil, api } = opcoes;
  el.innerHTML = `<p class="vazio">Carregando partida...</p>`;
  const partida = await api(`/api/perfis/${perfil.id}/partidas/${partidaId}`);
  let analise = null;
  try { analise = await api(`/api/perfis/${perfil.id}/analises/${partidaId}`); } catch (e) { analise = null; }
  if (await atualizarAnalise(analise)) api(`/api/perfis/${perfil.id}/analises/${partidaId}`, { method: "PUT", body: analise }).catch(() => {});

  const { lances, fens } = lerPartida(partida.pgn);
  await carregarAberturas();
  const aberturas = identificar(fens);
  const aberturaFinal = [...aberturas].reverse().find((a) => a.nomePt);
  const st = {
    partida, analise, lances, fens,
    ply: fens.length - 1,
    v: null,            // variante: { base, lances: [verbose], idx, rotulo, legenda, tipo }
    tentar: null,       // modo "tentar de novo": { k, resultado, melhor }
    cg: null, teclas: null, desligar: [], autoplay: null,
    motorLinhas: null, motorFen: null, motorProf: 0, motorTimer: null,
    motorLigado: prefs().motor,
    explicacoes: {},
    aba: "lances", abaAntes: null, humor: null,
    clk: relogios(partida.pgn),
  };
  atual = st;

  const euBrancas = partida.cor === "brancas";
  const meuLado = euBrancas ? "w" : "b";
  const nomeEu = perfil.usuario, nomeAdv = partida.adversario;
  const resTexto = { vitoria: "Vitória", derrota: "Derrota", empate: "Empate" }[partida.resultado];
  let orientacao = euBrancas ? "white" : "black";

  const titulo = { vitoria: `Vitória contra ${nomeAdv}`, derrota: `Derrota para ${nomeAdv}`, empate: `Empate com ${nomeAdv}` }[partida.resultado];
  el.innerHTML = `
    <div class="partida-topo">
      <button class="btn fantasma so-teatro" id="pt-sair-teatro" title="Abrir o menu sem sair do modo teatro" aria-expanded="false">${ICONE.menu}Menu</button>
      <button class="btn fantasma" id="pt-voltar" title="Voltar (Esc)"><svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg>Voltar</button>
      <div class="pt-titulo ${partida.resultado}">
        <h1>${esc(titulo)}</h1>
        <p>${new Date(partida.fim * 1000).toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric" })}, ${esc(RITMOS[partida.ritmo] || partida.ritmo)}, <span title="${esc(aberturaFinal ? aberturaFinal.nome : partida.abertura)}">${esc(aberturaFinal ? aberturaFinal.nomePt : partida.abertura)}</span></p>
      </div>
      <span class="espaco"></span>
      <a class="btn" href="${esc(partida.url)}" target="_blank" rel="noopener">Abrir no Chess.com</a>
    </div>
    ${opcoes.amigo ? `<p class="aviso-amigo">Partida de <b>${esc(opcoes.amigo.nome)}</b> (${esc(opcoes.amigo.usuario)}). Aqui, quando o treinador diz "você", é ${esc(opcoes.amigo.nome)}.</p>` : ""}
    <div class="partida">
      <div class="col-tabuleiro">
        <div class="jogador" id="pt-jog-cima"></div>
        <div class="tab-linha">
          <div class="barra-aval" id="pt-barra"><div class="barra-branca" id="pt-barra-branca"></div><span id="pt-barra-num"></span></div>
          <div class="tabuleiro" id="pt-tab"></div>
        </div>
        <div class="jogador" id="pt-jog-baixo"></div>
        <div class="nav">
          <button class="btn" data-ir="inicio" title="Início (Home)" aria-label="Início">⏮</button>
          <button class="btn" data-ir="-1" title="Voltar um lance (←)" aria-label="Voltar um lance">◀</button>
          <button class="btn" data-ir="+1" title="Avançar um lance (→)" aria-label="Avançar um lance">▶</button>
          <button class="btn" data-ir="fim" title="Fim (End)" aria-label="Fim">⏭</button>
          <span class="sep"></span>
          <button class="btn btn-icone" id="pt-virar" title="Virar o tabuleiro (F)" aria-label="Virar o tabuleiro">${ICONE.virar}</button>
          <button class="btn btn-icone" id="pt-menor" title="Diminuir o tabuleiro (-)" aria-label="Diminuir o tabuleiro">${ICONE.menor}</button>
          <span class="tamanho-txt" id="pt-tamanho" title="Tamanho do tabuleiro"></span>
          <button class="btn btn-icone" id="pt-maior" title="Aumentar o tabuleiro (+)" aria-label="Aumentar o tabuleiro">${ICONE.maior}</button>
          <button class="btn btn-icone" id="pt-teatro" title="Modo teatro (T): esconde o menu e aumenta o tabuleiro" aria-label="Modo teatro">${ICONE.teatro}</button>
          <button class="btn btn-icone" id="pt-cheia" title="Tela cheia" aria-label="Tela cheia">${ICONE.cheia}</button>
          <span class="sep"></span>
          <button class="btn btn-icone" id="pt-ajustes-btn" title="Aparência do tabuleiro" aria-label="Aparência do tabuleiro" aria-expanded="false">${ICONE.ajustes}</button>
        </div>
        <div class="ajustes-rapidos" id="pt-ajustes" hidden></div>
        <svg id="pt-grafico" class="grafico-partida" preserveAspectRatio="none" role="img" aria-label="Avaliação ao longo da partida"></svg>
        <p class="dica-tab">Arraste as peças pra testar outros lances.</p>
      </div>
      <div class="col-info">
        <div class="treinador">
          <div id="pt-mascote"></div>
          <div class="balao" id="pt-explica" aria-live="polite"></div>
        </div>
        <div id="pt-variante" class="variante" hidden></div>
        <div class="abas" role="tablist">
          <button role="tab" data-aba="resumo">Resumo</button>
          <button role="tab" data-aba="lances">Lances</button>
          <button role="tab" data-aba="motor">Motor</button>
          <span class="pular-erros" id="pt-pular" hidden>
            <span class="fraco">Seus erros</span>
            <button class="btn pequeno btn-icone" id="pt-erro-ant" title="Erro anterior ([)" aria-label="Erro anterior">◀</button>
            <button class="btn pequeno btn-icone" id="pt-erro-prox" title="Próximo erro (] ou E)" aria-label="Próximo erro">▶</button>
          </span>
        </div>
        <div class="aba-corpo">
          <div id="pt-resumo" class="resumo-aba" hidden></div>
          <div id="aba-lances">
            <div id="pt-analise"></div>
            <div id="pt-lances" class="lances"></div>
          </div>
          <div id="pt-motor" class="motor-vivo" hidden></div>
        </div>
      </div>
    </div>`;
  const $ = (sel) => el.querySelector(sel);

  // ---------- posição mostrada ----------
  function posAtual() {
    if (st.v) {
      const fen = st.v.idx === 0 ? st.fens[st.v.base] : st.v.lances[st.v.idx - 1].after;
      const ultimo = st.v.idx === 0 ? (st.v.base > 0 ? st.lances[st.v.base - 1] : null) : st.v.lances[st.v.idx - 1];
      return { fen, ultimo };
    }
    return { fen: st.fens[st.ply], ultimo: st.ply > 0 ? st.lances[st.ply - 1] : null };
  }

  function destinos(fen) {
    const mapa = new Map();
    let c;
    try { c = new Chess(fen); } catch (e) { return mapa; }
    for (const m of c.moves({ verbose: true })) {
      if (!mapa.has(m.from)) mapa.set(m.from, []);
      mapa.get(m.from).push(m.to);
    }
    return mapa;
  }

  // ---------- tabuleiro ----------
  function montarTabuleiro() {
    if (st.cg) st.cg.destroy();
    const dur = DURACAO_ANIMACAO[prefs().animacao];
    st.cg = Chessground($("#pt-tab"), {
      orientation: orientacao,
      coordinates: prefs().coordenadas,
      animation: { enabled: dur > 0, duration: dur },
      highlight: { lastMove: true, check: true },
      movable: { free: false, showDests: true, events: { after: aoMoverNoTabuleiro } },
      draggable: { showGhost: true },
      premovable: { enabled: false },
      drawable: { enabled: true, visible: true },
    });
  }

  function atualizarTabuleiro() {
    const { fen, ultimo } = posAtual();
    const vez = fen.split(" ")[1] === "w" ? "white" : "black";
    const formas = [];
    const p = prefs();

    // Na linha da partida, com análise: seta do melhor lance e selo do lance
    if (!st.v && !st.tentar && st.analise && st.ply > 0) {
      const info = st.analise.lances[st.ply - 1];
      if (p.setas && info.melhor && ruim(info.classe)) {
        formas.push({ orig: info.melhor.slice(0, 2), dest: info.melhor.slice(2, 4), brush: "green" });
      }
      if (p.selos) {
        const svg = seloSvg(info.classe);
        if (svg) formas.push({ orig: ultimo.to, customSvg: { html: svg } });
      }
      // setas da explicação: ameaça, garfo, cravada...
      if (p.setas) for (const f of (explicacao(st.ply - 1).setas || [])) formas.push(f);
    }
    // Explorando: seta azul com o lance do motor
    if (!st.tentar && p.setas && st.motorLigado && st.motorLinhas && st.motorFen === fen && (st.v || !st.analise)) {
      const pv = st.motorLinhas[0]?.pv?.[0];
      if (pv) formas.push({ orig: pv.slice(0, 2), dest: pv.slice(2, 4), brush: "blue" });
    }
    if (st.tentar && st.tentar.resultado && st.tentar.mostrarSeta && st.tentar.melhor) {
      formas.push({ orig: st.tentar.melhor.slice(0, 2), dest: st.tentar.melhor.slice(2, 4), brush: "green" });
    }

    let corMovel = vez;
    if (st.tentar && st.tentar.resultado) corMovel = undefined; // espera escolher "tentar outro"
    st.cg.set({
      fen,
      turnColor: vez,
      lastMove: ultimo ? [ultimo.from, ultimo.to] : undefined,
      check: ultimo && /[+#]/.test(ultimo.san) ? vez : false,
      movable: { color: corMovel, dests: corMovel ? destinos(fen) : new Map() },
      drawable: { autoShapes: formas },
    });
  }

  function seloSvg(classe) {
    const c = CLASSES[classe];
    if (!ruim(classe) && classe !== "brilhante") return "";
    return `<g transform="translate(70 0)"><circle cx="15" cy="15" r="15" fill="${c.cor}"/>
      <text x="15" y="21" text-anchor="middle" font-size="17" font-weight="700" fill="#fff" font-family="sans-serif">${c.simbolo}</text></g>`;
  }

  // Quando você arrasta uma peça
  function aoMoverNoTabuleiro(orig, dest) {
    pararAutoplay();
    const { fen } = posAtual();
    const c = new Chess(fen);
    let m;
    try { m = c.move({ from: orig, to: dest, promotion: "q" }); } catch (e) { atualizarTela(); return; }

    if (st.tentar && !st.tentar.resultado) return conferirTentativa(m);

    somDoLance(m);
    const uci = ucidoLance(m);
    if (!st.v) {
      // Fez o mesmo lance da partida? Só avança.
      if (st.ply < st.lances.length && ucidoLance(st.lances[st.ply]) === uci) { st.ply++; return atualizarTela(); }
      st.v = { base: st.ply, lances: [m], idx: 1, rotulo: "Sua variante", tipo: "livre" };
    } else {
      if (st.v.idx < st.v.lances.length && ucidoLance(st.v.lances[st.v.idx]) === uci) { st.v.idx++; return atualizarTela(); }
      st.v.lances = st.v.lances.slice(0, st.v.idx);
      st.v.lances.push(m);
      st.v.idx++;
      if (st.v.tipo !== "livre") { st.v.tipo = "livre"; st.v.rotulo = "Sua variante"; st.v.legenda = null; }
    }
    atualizarTela();
  }

  // ---------- variantes ----------
  function criarVariante(base, ucisOuSans, rotulo, legenda, tipo, animar = true, volta = base) {
    pararAutoplay();
    const c = new Chess(st.fens[base]);
    const feitos = [];
    for (const x of ucisOuSans) {
      try { feitos.push(/^[a-h][1-8][a-h][1-8]/.test(x) ? moverUci(c, x) : c.move(x)); } catch (e) { break; }
    }
    st.tentar = null;
    st.v = { base, lances: feitos, idx: 0, rotulo, legenda, tipo, volta };
    atualizarTela();
    if (animar && feitos.length) tocarVariante();
  }

  function criarVarianteAqui(ucis, rotulo) {
    // A partir da posição que está na tela (pode ser dentro de outra variante)
    const { fen } = posAtual();
    if (st.v) {
      const c = new Chess(fen);
      const novos = [];
      for (const u of ucis) { try { novos.push(moverUci(c, u)); } catch (e) { break; } }
      st.v.lances = st.v.lances.slice(0, st.v.idx).concat(novos);
      st.v.rotulo = rotulo; st.v.tipo = "motor"; st.v.legenda = null;
      atualizarTela();
      tocarVariante();
    } else {
      criarVariante(st.ply, ucis, rotulo, null, "motor");
    }
  }

  function sairVariante() {
    pararAutoplay();
    if (st.v) st.ply = st.tentar ? st.tentar.k : (st.v.volta ?? st.v.base);
    st.v = null;
    st.tentar = null;
    atualizarTela();
  }

  function passoVariante(d) {
    if (!st.v) return;
    const novo = st.v.idx + d;
    if (novo < 0) return sairVariante();
    if (novo > st.v.lances.length) return;
    st.v.idx = novo;
    if (d > 0) somDoLance(st.v.lances[novo - 1]);
    atualizarTela();
  }

  function tocarVariante() {
    pararAutoplay();
    const passo = () => {
      if (!st.v || atual !== st) return;
      if (st.v.idx >= st.v.lances.length) { st.autoplay = null; desenharVariante(); return; }
      passoVariante(1);
      st.autoplay = setTimeout(passo, prefs().autoplay);
    };
    st.autoplay = setTimeout(passo, 350);
    desenharVariante();
  }

  function pararAutoplay() {
    if (st.autoplay) { clearTimeout(st.autoplay); st.autoplay = null; }
  }

  function desenharVariante() {
    const caixa = $("#pt-variante");
    if (!st.v) { caixa.hidden = true; return; }
    caixa.hidden = false;
    const baseFen = st.fens[st.v.base];
    const partes = baseFen.split(" ");
    let n = parseInt(partes[5], 10) || 1, vez = partes[1];
    let html = "";
    st.v.lances.forEach((m, i) => {
      if (vez === "w") html += `<span class="v-num">${n}.</span>`;
      else if (i === 0) html += `<span class="v-num">${n}...</span>`;
      html += `<button class="v-lance ${i + 1 === st.v.idx ? "atual" : ""}" data-vi="${i + 1}">${esc(m.san)}</button>`;
      if (vez === "b") n++;
      vez = vez === "w" ? "b" : "w";
    });
    caixa.innerHTML = `
      <div class="v-topo">
        <b>${esc(st.v.rotulo)}</b>
        <span class="espaco"></span>
        ${st.v.lances.length && !st.tentar ? `<button class="btn pequeno" id="v-play">${st.autoplay ? "Pausar" : "Mostrar de novo"}</button>` : ""}
        <button class="btn pequeno fantasma" id="v-sair" title="Esc">Voltar à partida</button>
      </div>
      ${st.v.legenda ? `<p class="v-legenda">${st.v.legenda}</p>` : ""}
      <div class="v-lances">${html || `<span class="motivo">Mexa uma peça no tabuleiro.</span>`}</div>`;
    caixa.querySelectorAll("[data-vi]").forEach((b) => b.onclick = () => { pararAutoplay(); st.v.idx = +b.dataset.vi; atualizarTela(); });
    $("#v-sair").onclick = sairVariante;
    const play = $("#v-play");
    if (play) play.onclick = () => {
      if (st.autoplay) { pararAutoplay(); desenharVariante(); return; }
      if (st.v.idx >= st.v.lances.length) st.v.idx = 0;
      atualizarTela();
      tocarVariante();
    };
  }

  // ---------- "Tentar de novo" ----------
  function iniciarTentativa(k) {
    pararAutoplay();
    const info = st.analise.lances[k - 1];
    st.v = { base: k - 1, lances: [], idx: 0, rotulo: "Tente achar o melhor lance", tipo: "tentar" };
    st.tentar = { k, resultado: null, melhor: info.melhor, mostrarSeta: false };
    const quem = info.cor === "w" ? "as brancas" : "as pretas";
    st.v.legenda = `Jogue com ${quem}. Arraste a peça no tabuleiro.`;
    atualizarTela();
  }

  async function conferirTentativa(m) {
    const t = st.tentar;
    const info = st.analise.lances[t.k - 1];
    st.v.lances = [m]; st.v.idx = 1;
    somDoLance(m);
    const uci = ucidoLance(m);
    if (uci === info.melhor) {
      t.resultado = { classe: "otimo", texto: "Isso! Esse é o melhor lance." };
      setTimeout(() => tocar("certo"), 150);
    } else if (uci === info.uci) {
      t.resultado = { classe: info.classe, texto: "Esse foi o lance da partida. Tente outro." };
      setTimeout(() => tocar("errado"), 150);
    } else {
      t.resultado = { classe: null, texto: "Conferindo com o motor..." };
      st.v.rotulo = "Sua tentativa";
      atualizarTela();
      const linhas = await motorVivo.vivo(m.after, 1, 12, null);
      if (atual !== st || st.tentar !== t) return;
      if (!linhas || !linhas[0]) t.resultado = { classe: null, texto: "Não deu pra conferir." };
      else {
        const ch = (av) => (info.cor === "w" ? chanceBrancas(av) : 100 - chanceBrancas(av));
        const perda = Math.max(0, ch(st.analise.avals[t.k - 1]) - ch(linhas[0]));
        const classe = perda < 2 ? "otimo" : perda < 10 ? "bom" : perda < 20 ? "imprecisao" : perda < 30 ? "erro" : "erro_grave";
        const frases = {
          otimo: "Muito bom! Tão forte quanto o melhor lance.",
          bom: "Bom lance, mas tinha um melhor.",
          imprecisao: "Melhor que o da partida, mas ainda é uma imprecisão.",
          erro: "Ainda é um erro. Tente outro.",
          erro_grave: "Esse também é um erro grave. Tente outro.",
        };
        t.resultado = { classe, texto: frases[classe] };
        tocar(perda < 10 ? "certo" : "errado");
      }
    }
    st.v.rotulo = "Sua tentativa";
    atualizarTela();
  }

  // ---------- motor ao vivo ----------
  function pedirMotor() {
    clearTimeout(st.motorTimer);
    const { fen } = posAtual();
    if (!st.motorLigado || st.tentar) { motorVivo.parar(); st.motorLinhas = null; st.motorFen = null; return; }
    if (st.motorFen === fen) return;
    st.motorFen = fen;
    st.motorLinhas = null;
    st.motorProf = 0;
    let c;
    try { c = new Chess(fen); } catch (e) { return; }
    if (c.isGameOver()) { motorVivo.parar(); return; }
    st.motorTimer = setTimeout(() => {
      motorVivo.vivo(fen, prefs().linhasMotor, 20, (linhas, prof) => {
        if (atual !== st || st.motorFen !== fen) return;
        st.motorLinhas = linhas;
        st.motorProf = prof;
        desenharMotor();
        desenharBarra();
        if (st.v || !st.analise) atualizarTabuleiro();
      }).catch(() => {});
    }, 120);
  }

  function desenharMotor() {
    const caixa = $("#pt-motor");
    const { fen } = posAtual();
    let corpo = "";
    if (st.tentar) corpo = `<p class="motivo">Desligado enquanto você tenta achar o lance.</p>`;
    else if (st.motorLigado) {
      let c = null; try { c = new Chess(fen); } catch (e) {}
      if (c && c.isGameOver()) corpo = `<p class="motivo">Fim de jogo nesta posição.</p>`;
      else if (!st.motorLinhas || st.motorFen !== fen) corpo = `<p class="motivo">Calculando...</p>`;
      else corpo = st.motorLinhas.map((l, i) => {
        const sans = [];
        const cc = new Chess(fen);
        for (const u of l.pv.slice(0, 10)) { try { sans.push(moverUci(cc, u).san); } catch (e) { break; } }
        const clara = chanceBrancas(l) >= 50;
        return `<button class="linha-motor" data-linha="${i}" title="Clique pra ver essa linha no tabuleiro">
          <span class="lm-aval ${clara ? "clara" : "escura"}">${esc(textoAval(l))}</span>
          <span class="lm-lances">${esc(numerar(fen, sans))}</span></button>`;
      }).join("");
    }
    caixa.innerHTML = `
      <div class="mv-topo">
        <label class="chave"><input type="checkbox" id="mv-liga" ${st.motorLigado ? "checked" : ""}><span></span> Motor ao vivo</label>
        <span class="motivo">${st.motorLigado && !st.tentar && st.motorProf ? `profundidade ${st.motorProf}` : ""}</span>
      </div>${corpo}`;
    $("#mv-liga").onchange = (ev) => { st.motorLigado = ev.target.checked; st.motorFen = null; atualizarTela(); };
    caixa.querySelectorAll("[data-linha]").forEach((b) => b.onclick = () => {
      const l = st.motorLinhas[+b.dataset.linha];
      if (l) criarVarianteAqui(l.pv.slice(0, 10), "Linha do motor");
    });
  }

  // ---------- barra de avaliação ----------
  function desenharBarra() {
    const barra = $("#pt-barra");
    const { fen } = posAtual();
    let av = null;
    if (st.motorLigado && !st.tentar && st.motorLinhas && st.motorFen === fen && (st.v || !st.analise)) av = st.motorLinhas[0];
    else if (!st.v && st.analise) av = st.analise.avals[st.ply];
    if (!prefs().barra) { barra.style.display = "none"; return; }
    barra.style.display = "";
    barra.style.visibility = av ? "visible" : "hidden";
    if (!av) return;
    barra.classList.toggle("invertida", orientacao === "black");
    $("#pt-barra-branca").style.height = chanceBrancas(av) + "%";
    $("#pt-barra-num").textContent = textoAval(av);
  }

  // ---------- jogadores ----------
  const jogador = (nome, rating, cor, prec, relogio) => `
    <span class="peca ${cor}"></span><b>${esc(nome)}</b> <span class="motivo">${esc(rating)}</span>
    ${prec != null ? `<span class="prec" title="Precisão nesta partida">${prec}%</span>` : ""}
    ${relogio != null ? `<span class="relogio" title="Tempo no relógio">${relogioTexto(relogio)}</span>` : ""}`;

  // Tempo que cada lado tinha no lance mostrado
  function relogioDe(corLado) {
    const k = st.v ? st.v.base : st.ply;
    for (let i = k - 1; i >= 0; i--) if (st.lances[i].color === corLado) return st.clk[i] ?? null;
    return st.clk.length ? (st.clk[corLado === "w" ? 0 : 1] ?? null) : null;
  }

  function desenharJogadores() {
    const a = st.analise;
    const eu = jogador(nomeEu, partida.meu_rating, partida.cor, a?.precisao.eu, relogioDe(meuLado));
    const adv = jogador(nomeAdv, partida.rating_adversario, euBrancas ? "pretas" : "brancas", a?.precisao.adv, relogioDe(meuLado === "w" ? "b" : "w"));
    const euEmBaixo = (orientacao === "white") === euBrancas;
    $("#pt-jog-baixo").innerHTML = euEmBaixo ? eu : adv;
    $("#pt-jog-cima").innerHTML = euEmBaixo ? adv : eu;
  }

  // ---------- resumo (em cima da lista de lances) ----------
  // Cada contagem é um botão: mostra os lances daquele tipo e destaca eles na lista.
  function desenharPainel() {
    const caixa = $("#pt-analise");
    const a = st.analise;
    if (!a) { caixa.innerHTML = ""; return; }
    const visiveis = ORDEM_CLASSES.filter((k) => k !== "livro" && (["melhor", "otimo", "bom", "imprecisao", "erro", "erro_grave"].includes(k) || (a.contagem.eu[k] || 0) + (a.contagem.adv[k] || 0) > 0));
    const linha = (nome, cor, lado, prec, cont, voce) => {
      const chips = visiveis.map((k) => {
        const ativo = st.filtro && st.filtro.lado === lado && st.filtro.classe === k;
        const v = cont[k] || 0;
        return `<button class="rp-chip ${v ? "" : "zero"} ${ativo ? "ativo" : ""}" data-filtro="${lado}:${k}" ${v ? "" : "disabled"}
          title="${CLASSES[k].nome}: ${v}${v ? ". Clique pra ver quais foram" : ""}" style="--c:${CLASSES[k].cor}">
          <span class="selo" style="--c:${CLASSES[k].cor}">${CLASSES[k].simbolo}</span>${v}</button>`;
      }).join("");
      return `
        <div class="rp-linha ${voce ? "voce" : ""}">
          <div class="rp-nome"><span class="peca ${cor}"></span><b>${esc(nome)}</b></div>
          <div class="rp-num" title="Precisão">${prec}%</div>
          <div class="rp-chips" style="grid-template-columns:repeat(${visiveis.length}, 1fr)">${chips}</div>
        </div>`;
    };
    const lados = { eu: meuLado, adv: meuLado === "w" ? "b" : "w" };
    let filtroHtml = "";
    if (st.filtro) {
      const { lado, classe } = st.filtro;
      const lista = a.lances.map((l, i) => ({ l, i })).filter(({ l }) => l.cor === lados[lado] && l.classe === classe);
      filtroHtml = `
        <div class="rp-filtro" style="--c:${CLASSES[classe].cor}">
          <div class="rp-filtro-topo">
            <span><span class="selo" style="--c:${CLASSES[classe].cor}">${CLASSES[classe].simbolo}</span>
            ${lista.length} ${lista.length === 1 ? CLASSES[classe].nome.toLowerCase() : PLURAIS[classe]} ${lado === "eu" ? (lista.length === 1 ? (["imprecisao", "chance_perdida"].includes(classe) ? "sua" : "seu") : (["imprecisao", "chance_perdida"].includes(classe) ? "suas" : "seus")) : "dele"}</span>
            <button class="btn-texto" id="rp-limpar">Fechar</button>
          </div>
          <div class="rp-filtro-lances">${lista.map(({ l, i }) => `<button class="rp-pulo ${st.ply === i + 1 ? "atual" : ""}" data-ply="${i + 1}">
            <span class="fraco">${Math.ceil((i + 1) / 2)}${i % 2 ? "..." : "."}</span> ${esc(l.san)} <small>${FASES[l.fase] || ""}</small></button>`).join("")}</div>
        </div>`;
    }
    caixa.innerHTML = `
      <div class="resumo-partida">
        ${linha("Você", partida.cor, "eu", a.precisao.eu, a.contagem.eu, true)}
        ${linha(nomeAdv, euBrancas ? "pretas" : "brancas", "adv", a.precisao.adv, a.contagem.adv, false)}
        ${filtroHtml}
      </div>`;
    caixa.querySelectorAll("[data-filtro]").forEach((b) => b.onclick = () => {
      const [lado, classe] = b.dataset.filtro.split(":");
      st.filtro = st.filtro && st.filtro.lado === lado && st.filtro.classe === classe ? null : { lado, classe };
      desenharPainel();
      desenharLances();
      if (st.filtro) {
        const primeiro = caixa.querySelector(".rp-pulo");
        if (primeiro) irPara(+primeiro.dataset.ply);
      }
    });
    caixa.querySelectorAll(".rp-pulo").forEach((b) => b.onclick = () => irPara(+b.dataset.ply));
    const limpar = $("#rp-limpar");
    if (limpar) limpar.onclick = () => { st.filtro = null; desenharPainel(); desenharLances(); };
  }

  // Pula pro erro seu anterior/seguinte (imprecisão, erro ou erro grave)
  function pularErro(d) {
    if (!st.analise) return;
    const ruins = st.analise.lances.map((l, i) => ({ l, i })).filter(({ l }) => l.cor === meuLado && ruim(l.classe)).map(({ i }) => i + 1);
    if (!ruins.length) return;
    const atualPly = st.v ? (st.v.volta ?? st.v.base) : st.ply;
    const alvo = d > 0 ? ruins.find((p) => p > atualPly) ?? ruins[0] : [...ruins].reverse().find((p) => p < atualPly) ?? ruins[ruins.length - 1];
    irPara(alvo);
  }

  // ---------- abas ----------
  function mostrarAba(aba) {
    st.aba = aba;
    el.querySelectorAll("[data-aba]").forEach((b) => { b.classList.toggle("ativa", b.dataset.aba === aba); b.setAttribute("aria-selected", b.dataset.aba === aba); });
    $("#aba-lances").hidden = aba !== "lances";
    $("#pt-motor").hidden = aba !== "motor";
    $("#pt-resumo").hidden = aba !== "resumo";
    if (aba === "resumo") desenharResumo();
  }

  // ---------- aba Resumo: a revisão geral da partida ----------
  function desenharResumo() {
    const caixa = $("#pt-resumo");
    const a = st.analise;
    if (!a) { caixa.innerHTML = `<p class="vazio">Analise a partida pra ver o resumo: como foi, o que decidiu e os momentos-chave.</p>`; return; }
    if (!st.resumo) {
      try { st.resumo = resumirPartida(partida, a, aberturas); } catch (e) { console.warn(e); st.resumo = { titulo: "Resumo", humor: "neutro", paragrafos: [], momentos: [], fases: { eu: {}, adv: {} } }; }
    }
    const R = st.resumo;
    const ce = a.contagem.eu, ca = a.contagem.adv;
    const linhas = ORDEM_CLASSES.map((k) => {
      const c = CLASSES[k];
      const v1 = ce[k] || 0, v2 = ca[k] || 0;
      return `<div class="rz-linha">
        <span class="rz-rot">${c.nome}</span>
        <button class="rz-num ${v1 ? "" : "zero"}" style="--c:${c.cor}" data-filtro="eu:${k}" ${v1 ? "" : "disabled"}>${v1}</button>
        <span class="selo" style="--c:${c.cor}">${c.simbolo}</span>
        <button class="rz-num ${v2 ? "" : "zero"}" style="--c:${c.cor}" data-filtro="adv:${k}" ${v2 ? "" : "disabled"}>${v2}</button>
      </div>`;
    }).join("");
    const fase = (f) => {
      const e = R.fases.eu[f], d = R.fases.adv[f];
      if (!e && !d) return "";
      const cor = (x) => (x == null ? "" : x >= 85 ? "bom" : x >= 70 ? "medio" : "ruim");
      return `<div class="rz-linha"><span class="rz-rot">${FASES[f]}</span>
        <span class="rz-fase ${cor(e?.prec)}">${e ? e.prec + "%" : "–"}</span><span></span>
        <span class="rz-fase ${cor(d?.prec)}">${d ? d.prec + "%" : "–"}</span></div>`;
    };
    caixa.innerHTML = `
      <div class="rz-treinador">
        <div class="rz-masc">${mascote(R.humor, 58)}</div>
        <div class="rz-fala"><b>${esc(R.titulo)}</b>${R.paragrafos.map((p) => `<p>${esc(p)}</p>`).join("")}</div>
      </div>
      <button class="btn primario rz-comecar" id="rz-comecar">Começar a revisão</button>
      ${R.momentos.length ? `<h4 class="rz-h">Momentos-chave</h4>
      <div class="rz-momentos">${R.momentos.map((m) => `
        <button class="rz-momento ${m.meu ? "meu" : "dele"}" data-ply="${m.ply}" style="--c:${CLASSES[m.classe]?.cor || "var(--texto-3)"}">
          <span class="rz-m-topo"><span class="selo" style="--c:${CLASSES[m.classe]?.cor}">${CLASSES[m.classe]?.simbolo || ""}</span><b>${esc(m.titulo)}</b><small>${m.meu ? "você" : esc(nomeAdv)}</small></span>
          <span class="rz-m-txt">${esc(m.texto)}</span>
        </button>`).join("")}</div>` : ""}
      <div class="rz-tabela">
        <div class="rz-linha rz-cab"><span></span><b>Você</b><span></span><b title="${esc(nomeAdv)}">${esc(nomeAdv)}</b></div>
        <div class="rz-linha rz-prec"><span class="rz-rot">Precisão</span><b>${a.precisao.eu ?? "–"}%</b><span></span><b>${a.precisao.adv ?? "–"}%</b></div>
        ${linhas}
        <div class="rz-sep">Precisão por fase</div>
        ${fase("abertura")}${fase("meio")}${fase("final")}
      </div>`;
    caixa.querySelectorAll("[data-ply]").forEach((b) => b.onclick = () => { mostrarAba("lances"); irPara(+b.dataset.ply); });
    caixa.querySelectorAll("[data-filtro]").forEach((b) => b.onclick = () => {
      const [lado, classe] = b.dataset.filtro.split(":");
      st.filtro = { lado, classe };
      mostrarAba("lances");
      desenharPainel(); desenharLances();
      const primeiro = $("#pt-analise .rp-pulo");
      if (primeiro) irPara(+primeiro.dataset.ply);
    });
    $("#rz-comecar").onclick = () => {
      mostrarAba("lances");
      const m = R.momentos.find((x) => x.meu) || R.momentos[0];
      irPara(m ? m.ply : 1);
    };
  }

  function analisar() {
    if (opcoes.amigo) return analisarSoPraVer();
    fila.adicionar(perfil.id, [partida.id], true);
    mostrarEstadoFila();
  }

  // Partida de um amigo: analisa aqui, só pra ver (não salva na conta dele)
  async function analisarSoPraVer() {
    st.soPraVer = true;
    const botao = $("#pt-analisar");
    if (botao) botao.hidden = true;
    $("#pt-trilho").hidden = false;
    const texto = $("#pt-prog-texto");
    try {
      const a = await analisarPartida(partida, opcoes.profundidade ? opcoes.profundidade() : 15, (feito, total) => {
        if (atual !== st) return;
        $("#pt-prog").style.width = Math.round((feito / total) * 100) + "%";
        texto.textContent = `Analisando... ${Math.round((feito / total) * 100)}%. Esta análise é só pra ver: não fica salva.`;
      }, () => atual !== st);
      if (atual !== st) return;
      st.analise = a; st.explicacoes = {};
      desenharTudo();
    } catch (e) {
      st.soPraVer = false;
      if (atual === st && e.message !== "cancelado") { texto.textContent = "Erro na análise: " + e.message; if (botao) botao.hidden = false; }
    }
  }

  function mostrarEstadoFila(erro) {
    if (st.analise || atual !== st) return;
    if (opcoes.amigo) {
      if (st.soPraVer && $("#pt-analisar")) { $("#pt-analisar").hidden = true; $("#pt-trilho").hidden = false; $("#pt-prog-texto").textContent = "Analisando... Esta análise é só pra ver: não fica salva."; }
      return;
    }
    const botao = $("#pt-analisar");
    if (!botao) return;
    const it = fila.estadoDe(perfil.id, partida.id);
    const texto = $("#pt-prog-texto");
    $("#pt-trilho").hidden = !it;
    botao.hidden = !!it;
    if (erro) texto.textContent = "Erro na análise: " + erro;
    else if (!it) texto.textContent = "";
    else if (it.estado === "fila") {
      $("#pt-prog").style.width = "0%";
      texto.textContent = fila.resumo().pausado
        ? "Na fila, mas a análise está pausada."
        : "Na fila. Começa quando a partida atual terminar. Pode sair desta tela.";
    } else {
      $("#pt-prog").style.width = Math.round(it.progresso * 100) + "%";
      texto.textContent = `Analisando... ${Math.round(it.progresso * 100)}%. Pode sair desta tela, a análise continua.`;
    }
  }

  st.desligar.push(fila.ouvir(async (ev) => {
    if (atual !== st) return;
    const minha = ev.item && ev.item.perfil === perfil.id && ev.item.id === partida.id;
    if (ev.tipo === "terminou" && minha) {
      try { st.analise = await api(`/api/perfis/${perfil.id}/analises/${partida.id}`); } catch (e) {}
      await atualizarAnalise(st.analise);
      if (st.analise) { st.explicacoes = {}; desenharTudo(); }
    } else if (ev.tipo === "erro" && minha) mostrarEstadoFila(ev.mensagem);
    else if (ev.tipo === "progresso" ? minha : ev.tipo === "mudou") mostrarEstadoFila();
  }));

  // ---------- explicação do lance (o "treinador") ----------
  function explicacao(i) {
    if (!st.explicacoes[i]) {
      try { st.explicacoes[i] = narrar(st.analise, i, { aberturas }); }
      catch (e) { st.explicacoes[i] = { textos: [], tipo: null, linhaMelhor: [], linhaResposta: [] }; }
    }
    return st.explicacoes[i];
  }

  function trocarHumor(humor) {
    if (st.humor === humor) return;
    st.humor = humor;
    $("#pt-mascote").innerHTML = mascote(humor, 84);
    const svg = $("#pt-mascote svg");
    if (svg && !matchMedia("(prefers-reduced-motion: reduce)").matches) svg.classList.add("entra");
  }

  function desenharExplicacao() {
    montarExplicacao();
    // topo e botões ficam fixos; só o texto rola, então o painel não muda de tamanho
    const ex = $("#pt-explica");
    const topo = ex.querySelector(":scope > .balao-topo");
    const acoes = ex.querySelector(":scope > .acoes-treino");
    const corpo = document.createElement("div");
    corpo.className = "balao-corpo";
    [...ex.childNodes].forEach((n) => { if (n !== topo && n !== acoes) corpo.appendChild(n); });
    ex.innerHTML = "";
    if (topo) ex.appendChild(topo);
    ex.appendChild(corpo);
    if (acoes) ex.appendChild(acoes);
  }

  function montarExplicacao() {
    const ex = $("#pt-explica");
    if (!st.analise && !st.v) {
      trocarHumor("pensando");
      ex.innerHTML = opcoes.amigo
        ? `<p style="margin-top:0"><b>${esc(opcoes.amigo.nome)} ainda não analisou esta partida.</b> Dá pra analisar aqui, só pra ver. Não fica salvo na conta dele.</p>`
        : `<p style="margin-top:0"><b>Ainda não analisei esta partida.</b> Quando analisar, explico cada lance: o que deu certo, o que deu errado e qual era o melhor.</p>`;
      ex.innerHTML += `
        <div class="acoes-treino"><button class="btn primario pequeno" id="pt-analisar">Analisar agora</button></div>
        <div class="trilho largo" hidden id="pt-trilho"><div class="progresso" id="pt-prog"></div></div>
        <p class="meta" id="pt-prog-texto"></p>`;
      $("#pt-analisar").onclick = analisar;
      mostrarEstadoFila();
      return;
    }
    if (st.tentar) {
      const rt = st.tentar.resultado;
      trocarHumor(!rt || !rt.classe ? "pensando" : rt.classe === "otimo" ? "animado" : rt.classe === "bom" ? "feliz" : "preocupado");
      const t = st.tentar;
      const r = t.resultado;
      const c = r && r.classe ? CLASSES[r.classe] : null;
      ex.innerHTML = r
        ? `<div class="balao-topo">${c ? `<span class="tag" style="--c:${c.cor}">${c.simbolo} ${c.nome}</span>` : ""}</div>
           <p>${esc(r.texto)}</p>
           <div class="acoes-treino">
             <button class="btn pequeno" id="ex-outra">Tentar outro lance</button>
             <button class="btn pequeno primario" id="ex-melhor2">Ver o melhor</button>
             <button class="btn pequeno fantasma" id="ex-sair">Voltar à partida</button>
           </div>`
        : `<p style="margin-top:0"><b>Sua vez.</b> Ache um lance melhor que o da partida e arraste a peça no tabuleiro.</p>
           <div class="acoes-treino"><button class="btn pequeno" id="ex-desisto">Mostrar a resposta</button>
           <button class="btn pequeno fantasma" id="ex-sair">Voltar à partida</button></div>`;
      const k = t.k;
      const outra = $("#ex-outra"); if (outra) outra.onclick = () => iniciarTentativa(k);
      const m2 = $("#ex-melhor2"); if (m2) m2.onclick = () => verMelhor(k);
      const des = $("#ex-desisto"); if (des) des.onclick = () => verMelhor(k);
      $("#ex-sair").onclick = sairVariante;
      return;
    }
    if (st.v && st.v.tipo === "livre") {
      trocarHumor("pensando");
      ex.innerHTML = `<p style="margin-top:0"><b>Explorando.</b> Teste o que quiser. A aba Motor mostra a avaliação e a seta azul é o lance que o motor faria.</p>`;
      return;
    }
    if (st.v && st.v.tipo === "motor") {
      trocarHumor("neutro");
      ex.innerHTML = `<p style="margin-top:0">Linha sugerida pelo motor a partir desta posição.</p>`;
      return;
    }
    const k = st.v ? st.v.volta : st.ply; // em Melhor / Ver o que acontece, explica o lance de origem
    if (st.v) trocarHumor(st.v.tipo === "ameaca" ? "assustado" : "feliz");
    const lance = k > 0 ? st.lances[k - 1] : null;
    const info = k > 0 && st.analise ? st.analise.lances[k - 1] : null;
    if (!lance) {
      trocarHumor("neutro");
      ex.innerHTML = `<p style="margin-top:0">Posição inicial. Use as setas do teclado ou clique nos lances. Quer testar uma ideia? Arraste as peças.</p>`;
      return;
    }

    const num = Math.ceil(k / 2) + (k % 2 ? ". " : "... ");
    const meu = lance.color === meuLado;
    const quem = meu ? "você" : nomeAdv;
    let html = `<div class="balao-topo"><span class="lance-nome">${num}${esc(lance.san)}</span>`;
    if (!info) { ex.innerHTML = html + `</div>`; return; }

    const c = CLASSES[info.classe];
    const abAqui = aberturas[k];
    trocarHumor(humorDaClasse(info.classe, meu, lance.san.includes("#")));
    html += `<span class="tag" style="--c:${c.cor}">${c.simbolo} ${c.nome}</span><span class="meta">de ${esc(quem)}</span></div>`;
    const e = explicacao(k - 1);
    if (abAqui && abAqui.nomePt) html += `<p class="abertura-linha" title="${esc(abAqui.nomePt)}${abAqui.teoria ? "" : ", fora da teoria"} (${esc(abAqui.nome)})"><span class="eco">${esc(abAqui.eco)}</span><span class="ab-nome">${esc(abAqui.nomePt)}</span>${abAqui.teoria ? "" : `<small>fora da teoria</small>`}</p>`;
    html += e.textos.map((t) => `<p>${esc(t)}</p>`).join("");
    const extras = [FASES[info.fase], info.relogio != null ? `${relogioTexto(info.relogio)} no relógio` : null, `avaliação ${textoAval(st.analise.avals[k])}`].filter(Boolean);
    html += `<p class="meta">${extras.join(", ")}</p>`;

    const ehRuim = ruim(info.classe);
    const temMelhor = info.melhor && info.melhor !== info.uci;
    const botoes = [];
    if (temMelhor) botoes.push(`<button class="btn pequeno primario" id="ex-melhor" title="Joga o melhor lance e a continuação no tabuleiro">Melhor lance</button>`);
    if (ehRuim && e.linhaResposta.length) botoes.push(`<button class="btn pequeno" id="ex-ameaca" title="Mostra como o adversário castiga esse lance">O que acontece</button>`);
    if (ehRuim && temMelhor && meu) botoes.push(`<button class="btn pequeno" id="ex-tentar" title="Volte pra posição e tente achar o lance certo">Tentar de novo</button>`);
    if (botoes.length) html += `<div class="acoes-treino">${botoes.join("")}</div>`;
    ex.innerHTML = html;

    const bm = $("#ex-melhor"); if (bm) bm.onclick = () => verMelhor(k);
    const ba = $("#ex-ameaca"); if (ba) ba.onclick = () => verAmeaca(k);
    const bt = $("#ex-tentar"); if (bt) bt.onclick = () => iniciarTentativa(k);
  }

  // Mostra o melhor lance e a continuação, jogando no tabuleiro
  function verMelhor(k) {
    const info = st.analise.lances[k - 1];
    const e = explicacao(k - 1);
    const linha = e.linhaMelhor.length ? e.linhaMelhor : [info.melhor];
    criarVariante(k - 1, linha, `Melhor lance: ${info.melhor_san}`, melhorPorque(k - 1, e), "melhor", true, k);
  }

  function verAmeaca(k) {
    const e = explicacao(k - 1);
    criarVariante(k, e.linhaResposta, `O que acontece depois de ${st.lances[k - 1].san}`, esc(e.textos[0] || ""), "ameaca", true, k);
  }

  // Frase curta dizendo por que o melhor lance é melhor
  function melhorPorque(i, e) {
    const info = st.analise.lances[i];
    const sobreMelhor = e.textos.find((t) => t.startsWith(info.melhor_san) || t.startsWith("Com ") || t.startsWith("Havia"));
    const ch = (av) => Math.round(info.cor === "w" ? chanceBrancas(av) : 100 - chanceBrancas(av));
    const chances = `Com ${esc(info.melhor_san)}, a chance de vitória fica em ${ch(st.analise.avals[i])}%. Com ${esc(info.san)}, ficou em ${ch(st.analise.avals[i + 1])}%.`;
    return sobreMelhor ? `${esc(sobreMelhor)} ${chances}` : `${chances} Veja a continuação:`;
  }

  // ---------- lista de lances ----------
  // Peça como ícone (do conjunto escolhido), selo do erro, tempo gasto e divisões por fase.
  const baseRelogio = (() => {
    const c = partida.controle || "";
    if (c.includes("/")) return null;
    const [b, inc] = c.split("+").map((x) => parseInt(x, 10));
    return b ? { base: b, inc: inc || 0 } : null;
  })();

  function tempoGasto(i) {
    if (!baseRelogio || st.clk[i] == null) return null;
    const antes = i >= 2 ? st.clk[i - 2] : baseRelogio.base;
    if (antes == null) return null;
    return Math.max(0, antes - st.clk[i] + baseRelogio.inc);
  }

  function textoTempo(seg) {
    if (seg == null) return "";
    if (seg < 10) return seg.toFixed(1).replace(".", ",") + "s";
    if (seg < 60) return Math.round(seg) + "s";
    return `${Math.floor(seg / 60)}:${String(Math.round(seg % 60)).padStart(2, "0")}`;
  }

  function desenharLances() {
    const caixa = $("#pt-lances");
    const gastos = st.lances.map((_, i) => tempoGasto(i));
    const maxGasto = Math.max(1, ...gastos.filter((g) => g != null));
    let html = "";
    let faseAtual = null;
    const filtroLado = st.filtro ? (st.filtro.lado === "eu" ? meuLado : (meuLado === "w" ? "b" : "w")) : null;
    for (let i = 0; i < st.lances.length; i += 2) {
      const fase = st.analise?.lances[i]?.fase;
      if (fase && fase !== faseAtual) {
        html += `<div class="fase-sep"><span>${FASES[fase]}</span></div>`;
        faseAtual = fase;
      }
      html += `<div class="linha-lance"><span class="num-lance">${i / 2 + 1}</span>${celula(i, gastos, maxGasto, filtroLado)}${celula(i + 1, gastos, maxGasto, filtroLado)}</div>`;
    }
    caixa.classList.toggle("filtrando", !!st.filtro);
    caixa.innerHTML = (html || `<p class="motivo">Partida sem lances.</p>`) +
      (st.analise ? `<p class="resumo-rodape">${esc(st.analise.motor)}, profundidade ${st.analise.profundidade}. <button class="btn-texto" id="pt-reanalisar">Analisar de novo</button></p>` : "");
    const re = $("#pt-reanalisar");
    if (re) re.onclick = () => { st.analise = null; st.explicacoes = {}; desenharTudo(); analisar(); };
    caixa.querySelectorAll("[data-ply]").forEach((b) => b.onclick = () => irPara(+b.dataset.ply));
  }

  function celula(i, gastos, maxGasto, filtroLado) {
    if (i >= st.lances.length) return `<span class="lance vazio"></span>`;
    const m = st.lances[i];
    const l = st.analise?.lances[i];
    const c = l ? CLASSES[l.classe] : null;
    const marca = c && (ruim(l.classe) || l.classe === "brilhante" || l.classe === "livro") ? `<span class="selo" style="--c:${c.cor}">${c.simbolo}</span>` : "";
    const icone = m.piece !== "p" ? `<img class="fig" src="lib/pecas/${prefs().pecas}/${m.color}${m.piece.toUpperCase()}.svg" alt="${NOMES_PECA[m.piece]}">` : "";
    const texto = m.piece !== "p" ? m.san.replace(/^[KQRBN]/, "") : m.san;
    const g = gastos[i];
    const destaque = st.filtro && l && l.cor === filtroLado && l.classe === st.filtro.classe;
    return `<button class="lance ${l ? "c-" + l.classe : ""} ${destaque ? "realce" : ""}" data-ply="${i + 1}" title="${esc(m.san)}${l ? `: ${c.nome}` : ""}${g != null ? `, ${textoTempo(g)} pra jogar` : ""}">
      <span class="lance-san">${icone}${esc(texto)}</span>${marca}
      ${g != null ? `<span class="lance-tempo"><i style="width:${Math.max(4, (g / maxGasto) * 100)}%"></i><small>${textoTempo(g)}</small></span>` : ""}
    </button>`;
  }

  // ---------- gráfico ----------
  function desenharGrafico() {
    const svg = $("#pt-grafico");
    const a = st.analise;
    if (!a || !prefs().grafico) { svg.style.display = "none"; return; }
    svg.style.display = "";
    const n = a.avals.length - 1 || 1;
    const L = 600, A = 90;
    svg.setAttribute("viewBox", `0 0 ${L} ${A}`);
    const y = (av) => { const ch = chanceBrancas(av); return A - ((euBrancas ? ch : 100 - ch) / 100) * A; };
    const pts = a.avals.map((av, i) => `${(i / n) * L},${y(av).toFixed(1)}`);
    let marcas = "";
    a.lances.forEach((l, i) => {
      if (l.cor === a.meu_lado && ["erro", "chance_perdida", "erro_grave"].includes(l.classe)) {
        marcas += `<circle cx="${((i + 1) / n) * L}" cy="${y(a.avals[i + 1])}" r="4" fill="${CLASSES[l.classe].cor}"/>`;
      }
    });
    svg.innerHTML = `
      <rect x="0" y="0" width="${L}" height="${A}" class="g-fundo"/>
      <polygon points="0,${A} ${pts.join(" ")} ${L},${A}" class="g-area"/>
      <line x1="0" y1="${A / 2}" x2="${L}" y2="${A / 2}" class="g-meio"/>
      <line id="pt-cursor" x1="0" y1="0" x2="0" y2="${A}" class="g-cursor"/>${marcas}`;
    svg.onclick = (ev) => { const r = svg.getBoundingClientRect(); irPara(Math.round(((ev.clientX - r.left) / r.width) * n)); };
  }

  // ---------- navegação ----------
  function irPara(ply, comSom = false) {
    pararAutoplay();
    const anterior = st.ply;
    const estavaNaVariante = !!st.v;
    st.v = null; st.tentar = null;
    st.ply = Math.max(0, Math.min(st.fens.length - 1, ply));
    if (comSom && !estavaNaVariante && st.ply === anterior + 1) {
      const m = st.lances[st.ply - 1];
      somDoLance(m, st.ply === st.lances.length && m.san.includes("#"));
    }
    atualizarTela();
  }

  function passo(d) {
    if (st.v) return passoVariante(d);
    irPara(st.ply + d, d > 0);
  }

  function atualizarTela() {
    if (opcoes.aoMudarLance) opcoes.aoMudarLance(st.v ? (st.tentar ? st.tentar.k : (st.v.volta ?? st.v.base)) : st.ply, partida);
    // explorando? mostra a aba do motor; ao voltar, volta pra aba de antes
    const explorando = st.v && (st.v.tipo === "livre" || st.v.tipo === "motor");
    if (explorando && st.aba !== "motor") { st.abaAntes = st.aba; mostrarAba("motor"); }
    if (!st.v && st.abaAntes) { mostrarAba(st.abaAntes); st.abaAntes = null; }
    desenharJogadores();
    pedirMotor();
    atualizarTabuleiro();
    desenharBarra();
    desenharExplicacao();
    desenharVariante();
    desenharMotor();
    const k = st.v ? (st.tentar ? st.tentar.k : (st.v.volta ?? st.v.base)) : st.ply;
    el.querySelectorAll(".rp-pulo").forEach((b) => b.classList.toggle("atual", +b.dataset.ply === k));
    const cur = $("#pt-cursor");
    if (cur && st.analise) { const x = (k / (st.analise.avals.length - 1 || 1)) * 600; cur.setAttribute("x1", x); cur.setAttribute("x2", x); }
    el.querySelectorAll(".lance.atual").forEach((b) => b.classList.remove("atual", "base-var"));
    const b = el.querySelector(`.lance[data-ply="${k}"]`);
    if (b) {
      b.classList.add("atual"); b.classList.toggle("base-var", !!st.v);
      const lista = $("#pt-lances");
      const topo = b.offsetTop, fundo = topo + b.offsetHeight; // .lances é position: relative
      if (topo < lista.scrollTop) lista.scrollTop = topo - 8;
      else if (fundo > lista.scrollTop + lista.clientHeight) lista.scrollTop = fundo - lista.clientHeight + 8;
    }
  }

  function desenharTudo() {
    st.resumo = null;
    if (st.aba === "resumo") desenharResumo();
    const temErros = st.analise && st.analise.lances.some((l) => l.cor === meuLado && ruim(l.classe));
    $("#pt-pular").hidden = !temErros;
    desenharJogadores();
    desenharPainel();
    desenharLances();
    desenharGrafico();
    atualizarTela();
  }

  // ---------- montar ----------
  montarTabuleiro();

  el.querySelectorAll("[data-ir]").forEach((b) => b.onclick = () => {
    const v = b.dataset.ir;
    if (v === "inicio") irPara(0);
    else if (v === "fim") irPara(st.fens.length - 1);
    else passo(parseInt(v, 10));
  });
  $("#pt-virar").onclick = () => {
    orientacao = orientacao === "white" ? "black" : "white";
    st.cg.set({ orientation: orientacao });
    desenharJogadores();
    atualizarTela();
  };
  $("#pt-voltar").onclick = () => { fecharPartida(); opcoes.aoVoltar(); };
  function mostrarTamanho() {
    const t = prefs().tamanho || 620;
    $("#pt-tamanho").textContent = Math.round((t / 620) * 100) + "%";
    $("#pt-menor").disabled = t <= TAMANHOS[0];
    $("#pt-maior").disabled = t >= TAMANHOS[TAMANHOS.length - 1];
  }
  function mudarTamanho(d) {
    const t = prefs().tamanho || 620;
    const i = TAMANHOS.reduce((m, v, j) => (Math.abs(v - t) < Math.abs(TAMANHOS[m] - t) ? j : m), 0);
    const novo = TAMANHOS[Math.max(0, Math.min(TAMANHOS.length - 1, i + d))];
    mudarPref("tamanho", novo);
    mostrarTamanho();
  }
  function alternarTeatro(ligar) {
    const on = ligar ?? !document.body.classList.contains("teatro");
    document.body.classList.toggle("teatro", on);
    if (!on) document.body.classList.remove("menu-gaveta");
    $("#pt-teatro").classList.toggle("ligado", on);
    window.scrollTo(0, 0);
  }
  async function alternarTelaCheia() {
    if (document.fullscreenElement) { await document.exitFullscreen().catch(() => {}); return; }
    try {
      await document.documentElement.requestFullscreen();
      st.teatroAntes = document.body.classList.contains("teatro");
      alternarTeatro(true);
    } catch (e) {}
  }
  st.telaCheia = () => {
    $("#pt-cheia").classList.toggle("ligado", !!document.fullscreenElement);
    if (!document.fullscreenElement && st.teatroAntes === false) alternarTeatro(false);
    if (!document.fullscreenElement) st.teatroAntes = null;
  };
  document.addEventListener("fullscreenchange", st.telaCheia);
  st.desligar.push(() => document.removeEventListener("fullscreenchange", st.telaCheia));
  $("#pt-menor").onclick = () => mudarTamanho(-1);
  $("#pt-maior").onclick = () => mudarTamanho(1);
  $("#pt-teatro").onclick = () => alternarTeatro();
  $("#pt-cheia").onclick = alternarTelaCheia;
  mostrarTamanho();
  // No teatro, o menu abre por cima (gaveta), sem sair do modo teatro
  function alternarGaveta(abrir) {
    const on = abrir ?? !document.body.classList.contains("menu-gaveta");
    document.body.classList.toggle("menu-gaveta", on);
    $("#pt-sair-teatro").setAttribute("aria-expanded", on);
  }
  $("#pt-sair-teatro").onclick = (ev) => { ev.stopPropagation(); alternarGaveta(); };
  st.fecharGaveta = (ev) => {
    if (!document.body.classList.contains("menu-gaveta")) return;
    if (ev.target.closest(".lateral") && !ev.target.closest("a")) return;
    if (ev.target.closest("#pt-sair-teatro")) return;
    alternarGaveta(false);
  };
  document.addEventListener("click", st.fecharGaveta);
  st.desligar.push(() => document.removeEventListener("click", st.fecharGaveta));

  // Painel rápido de aparência (o mesmo que a página Aparência, só o essencial)
  function desenharAjustes() {
    const p = prefs();
    const sw = (k, t) => `<button class="sw ${p.tema === k ? "ativo" : ""}" data-sw="${k}" title="${t.nome}" aria-label="${t.nome}" style="background-image:${imagemTema(k)}"></button>`;
    const escuros = [...Object.entries(TEMAS).filter(([, t]) => t.escuro), ...Object.entries(TEXTURAS).filter(([, t]) => t.escuro)];
    const claros = [...Object.entries(TEXTURAS).filter(([, t]) => !t.escuro), ...Object.entries(TEMAS).filter(([, t]) => !t.escuro)];
    $("#pt-ajustes").innerHTML = `
      <div class="ar-grupo"><b>Escuros</b><div class="ar-sw">${escuros.map(([k, t]) => sw(k, t)).join("")}</div></div>
      <div class="ar-grupo"><b>Claros</b><div class="ar-sw">${claros.map(([k, t]) => sw(k, t)).join("")}</div></div>
      <label class="ar-linha">Peças <select data-ar="pecas">${Object.entries(PECAS).map(([k, n]) => `<option value="${k}" ${p.pecas === k ? "selected" : ""}>${n}</option>`).join("")}</select></label>
      <label class="ar-linha">Brilho <input type="range" min="0.55" max="1" step="0.05" value="${p.brilho ?? 1}" data-ar-brilho></label>
      <label class="ar-linha">Sons <span class="chave"><input type="checkbox" data-ar-bool="sons" ${p.sons ? "checked" : ""}><span></span></span></label>
      <label class="ar-linha">Coordenadas <span class="chave"><input type="checkbox" data-ar-bool="coordenadas" ${p.coordenadas ? "checked" : ""}><span></span></span></label>
      <label class="ar-linha">Setas <span class="chave"><input type="checkbox" data-ar-bool="setas" ${p.setas ? "checked" : ""}><span></span></span></label>
      <a class="btn-texto ar-mais" href="#aparencia">Todas as opções de aparência</a>`;
    const caixa = $("#pt-ajustes");
    caixa.querySelectorAll("[data-sw]").forEach((b) => b.onclick = () => { mudarPref("tema", b.dataset.sw); caixa.querySelectorAll(".sw").forEach((x) => x.classList.toggle("ativo", x === b)); });
    caixa.querySelector("[data-ar=pecas]").onchange = (ev) => mudarPref("pecas", ev.target.value);
    caixa.querySelector("[data-ar-brilho]").oninput = (ev) => mudarPref("brilho", parseFloat(ev.target.value));
    caixa.querySelectorAll("[data-ar-bool]").forEach((c) => c.onchange = () => mudarPref(c.dataset.arBool, c.checked));
  }
  function alternarAjustes(abrir) {
    const caixa = $("#pt-ajustes");
    const on = abrir ?? caixa.hidden;
    if (on) desenharAjustes();
    caixa.hidden = !on;
    $("#pt-ajustes-btn").classList.toggle("ligado", on);
    $("#pt-ajustes-btn").setAttribute("aria-expanded", on);
  }
  $("#pt-ajustes-btn").onclick = (ev) => { ev.stopPropagation(); alternarAjustes(); };
  st.fecharAjustes = (ev) => { if (!$("#pt-ajustes").hidden && !ev.target.closest("#pt-ajustes, #pt-ajustes-btn")) alternarAjustes(false); };
  document.addEventListener("click", st.fecharAjustes);
  st.desligar.push(() => document.removeEventListener("click", st.fecharAjustes));
  // o tabuleiro se ajusta quando muda de tamanho
  st.observador = new ResizeObserver(() => { if (st.cg) st.cg.redrawAll(); });
  st.observador.observe($("#pt-tab"));
  $("#pt-erro-ant").onclick = () => pularErro(-1);
  $("#pt-erro-prox").onclick = () => pularErro(1);
  el.querySelectorAll("[data-aba]").forEach((b) => b.onclick = () => { st.abaAntes = null; mostrarAba(b.dataset.aba); });
  mostrarAba(st.analise && opcoes.ply == null ? "resumo" : "lances");

  st.desligar.push(ouvirPrefs((p, chave) => {
    if (atual !== st) return;
    if (["coordenadas", "animacao", "*"].includes(chave)) montarTabuleiro();
    if (chave === "tamanho" || chave === "*") mostrarTamanho();
    if (chave === "pecas" || chave === "*") desenharLances();
    if (chave === "motor" || chave === "*") { st.motorLigado = p.motor; st.motorFen = null; }
    if (chave === "linhasMotor") st.motorFen = null;
    desenharGrafico();
    atualizarTela();
  }));

  st.teclas = (ev) => {
    if (ev.target.closest("input, select, textarea, dialog")) return;
    if (ev.key === "ArrowLeft") { passo(-1); ev.preventDefault(); }
    else if (ev.key === "ArrowRight") { passo(1); ev.preventDefault(); }
    else if (ev.key === "Home") irPara(0);
    else if (ev.key === "End") irPara(st.fens.length - 1);
    else if (ev.key === "f" || ev.key === "F") $("#pt-virar").click();
    else if (ev.key === "t" || ev.key === "T") alternarTeatro();
    else if (ev.key === "]" || ev.key === "e" || ev.key === "E") pularErro(1);
    else if (ev.key === "[") pularErro(-1);
    else if (ev.key === "+" || ev.key === "=") mudarTamanho(1);
    else if (ev.key === "-") mudarTamanho(-1);
    else if (ev.key === "Escape") {
      if (document.body.classList.contains("menu-gaveta")) alternarGaveta(false);
      else if (!$("#pt-ajustes").hidden) alternarAjustes(false);
      else if (st.v || st.tentar) sairVariante();
      else if (document.body.classList.contains("teatro")) alternarTeatro(false);
      else { fecharPartida(); opcoes.aoVoltar(); }
    }
  };
  document.addEventListener("keydown", st.teclas);

  // Abre no lance pedido (link do relatório), ou no primeiro erro seu, ou no fim
  if (opcoes.ply != null && !isNaN(opcoes.ply)) st.ply = Math.max(0, Math.min(st.fens.length - 1, opcoes.ply));
  else if (st.analise) {
    const i = st.analise.lances.findIndex((l) => l.cor === st.analise.meu_lado && ["erro", "chance_perdida", "erro_grave"].includes(l.classe));
    if (i >= 0) st.ply = i + 1;
  }
  desenharTudo();
}
