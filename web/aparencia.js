// Seção "Aparência": tabuleiro, peças, sons e o que mostrar na tela.
import { Chessground } from "./lib/chessground.js";
import { DURACAO_ANIMACAO, PECAS, TEMAS, TEMAS_APP, TEXTURAS, imagemPeca, imagemTema, mudar, ouvir, prefs, restaurarPadrao } from "./prefs.js";
import { CONJUNTOS, preCarregar, tocar } from "./sons.js";

let previa = null;
let desligar = null;
const POSICAO = "r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/3P1N2/PPP2PPP/RNBQK2R w KQkq - 3 5";

const opcao = (chave, titulo, sub) => `
  <label class="opcao"><span class="opcao-texto">${titulo}${sub ? `<small>${sub}</small>` : ""}</span>
  <span class="chave"><input type="checkbox" data-pref="${chave}" ${prefs()[chave] ? "checked" : ""}><span></span></span></label>`;

const seletor = (chave, titulo, itens, sub) => `
  <label class="opcao"><span class="opcao-texto">${titulo}${sub ? `<small>${sub}</small>` : ""}</span>
  <select data-pref-sel="${chave}">${itens.map(([v, n]) => `<option value="${v}" ${String(prefs()[chave]) === String(v) ? "selected" : ""}>${n}</option>`).join("")}</select></label>`;

export function desenharAparencia(el, voltar = null) {
  fecharAparencia();
  const p = prefs();
  const tema = (k, t) => `<button class="tema ${p.tema === k ? "ativo" : ""}" data-tema="${k}" aria-pressed="${p.tema === k}">
    <span class="amostra" style="background-image:${imagemTema(k)}"></span>${t.nome}</button>`;

  el.innerHTML = `
    <header class="cabecalho">
      <div><h1>Aparência</h1><p>Tabuleiro, peças, sons e cores do app. Vale só pra este perfil, neste computador.</p></div>
      <div class="acoes-cab">
        <button class="btn fantasma" id="ap-padrao">Voltar ao padrão</button>
        ${voltar ? `<a class="btn primario" href="${voltar.href}"><svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg>Voltar pra partida</a>` : ""}
      </div>
    </header>
    <div class="ap-layout">
      <div>
        <div class="ap-grupo">
          <h2>Tabuleiro</h2>
          <p>As texturas imitam tabuleiros de verdade. As cores lisas cansam menos a vista em telas pequenas.</p>
          <h3>Escuros, cor lisa</h3>
          <div class="grade-temas">${Object.entries(TEMAS).filter(([, t]) => t.escuro).map(([k, t]) => tema(k, t)).join("")}</div>
          <h3>Escuros, com textura</h3>
          <div class="grade-temas">${Object.entries(TEXTURAS).filter(([, t]) => t.escuro).map(([k, t]) => tema(k, t)).join("")}</div>
          <h3>Claros, cor lisa</h3>
          <div class="grade-temas">${Object.entries(TEMAS).filter(([, t]) => !t.escuro).map(([k, t]) => tema(k, t)).join("")}</div>
          <h3>Claros, com textura</h3>
          <div class="grade-temas">${Object.entries(TEXTURAS).filter(([, t]) => !t.escuro).map(([k, t]) => tema(k, t)).join("")}</div>
          <div class="opcoes" style="margin-top:16px">
            <label class="opcao"><span class="opcao-texto">Brilho do tabuleiro<small>Escurece as casas sem mexer nas peças. Bom pra jogar de noite.</small></span>
              <input type="range" min="0.55" max="1" step="0.05" value="${p.brilho ?? 1}" data-brilho></label>
            <label class="opcao"><span class="opcao-texto">Tamanho do tabuleiro<small>Também dá pra mudar na tela da partida, com os botões − e +</small></span>
              <select data-pref-sel="tamanho">${[[460, "Pequeno"], [540, "Médio"], [620, "Normal"], [720, "Grande"], [820, "Maior"], [940, "Enorme"], [1080, "Máximo"]].map(([v, n]) => `<option value="${v}" ${+p.tamanho === v ? "selected" : ""}>${n}</option>`).join("")}</select></label>
          </div>
        </div>

        <div class="ap-grupo">
          <h2>Cores do app</h2>
          <p>Muda o fundo e a cor de destaque da Caíssa inteira.</p>
          <div class="grade-app">${Object.entries(TEMAS_APP).map(([k, t]) => `
            <button class="tema-app ${p.temaApp === k ? "ativo" : ""}" data-tema-app="${k}" aria-pressed="${p.temaApp === k}">
              <span class="amostra-app app-${k}"><i></i><i></i><i></i></span><b>${t.nome}</b><small>${t.desc}</small></button>`).join("")}</div>
        </div>

        <div class="ap-grupo">
          <h2>Peças</h2>
          <div class="grade-pecas">${Object.entries(PECAS).map(([k, nome]) => `
            <button class="tema ${p.pecas === k ? "ativo" : ""}" data-pecas="${k}" aria-pressed="${p.pecas === k}">
              <span class="amostra-pecas"><img src="${imagemPeca(k, "wN")}" alt=""><img src="${imagemPeca(k, "bQ")}" alt=""></span>${nome}</button>`).join("")}
          </div>
        </div>

        <div class="ap-grupo">
          <h2>Som</h2>
          <div class="opcoes">
            ${opcao("sons", "Sons das peças")}
            ${seletor("estiloSom", "Conjunto de sons", Object.entries(CONJUNTOS), "Madeira é o som próprio da Caíssa")}
            <label class="opcao"><span class="opcao-texto">Volume</span><input type="range" min="0" max="1" step="0.05" value="${p.volume}" data-volume></label>
            <div class="teste-sons">
              <button class="btn pequeno" data-som="lance">Ouvir lance</button>
              <button class="btn pequeno" data-som="captura">Captura</button>
              <button class="btn pequeno" data-som="xeque">Xeque</button>
              <button class="btn pequeno" data-som="roque">Roque</button>
              <button class="btn pequeno" data-som="fim">Fim de jogo</button>
            </div>
          </div>
        </div>

        <div class="ap-grupo">
          <h2>Na tela da partida</h2>
          <div class="opcoes">
            ${opcao("coordenadas", "Coordenadas", "Letras e números nas bordas do tabuleiro")}
            ${opcao("ultimoLance", "Destacar o último lance")}
            ${opcao("setas", "Seta com o melhor lance")}
            ${opcao("selos", "Marcas de erro nas peças", "?!, ? e ?? em cima da peça que errou")}
            ${opcao("barra", "Barra de avaliação")}
            ${opcao("grafico", "Gráfico da partida")}
            ${opcao("motor", "Motor ao vivo", "Liga sozinho quando você explora uma variante")}
            ${seletor("linhasMotor", "Linhas do motor", [[1, "1"], [2, "2"], [3, "3"]])}
            ${seletor("animacao", "Animação das peças", [["rapida", "Rápida"], ["normal", "Normal"], ["lenta", "Lenta"], ["nenhuma", "Sem animação"]])}
            ${seletor("autoplay", "Velocidade ao mostrar lances", [[600, "Rápida"], [900, "Normal"], [1400, "Devagar"]], "Nos botões Melhor e Ver o que acontece")}
          </div>
        </div>
      </div>

      <aside class="ap-previa">
        <div class="tabuleiro" id="ap-tab"></div>
        <p>Prévia com as suas escolhas.</p>
      </aside>
    </div>`;

  const montarPrevia = () => {
    if (previa) previa.destroy();
    const dur = DURACAO_ANIMACAO[prefs().animacao];
    previa = Chessground(el.querySelector("#ap-tab"), {
      fen: POSICAO, viewOnly: true, coordinates: prefs().coordenadas, lastMove: ["f1", "c4"],
      animation: { enabled: dur > 0, duration: dur },
      drawable: { autoShapes: prefs().setas ? [{ orig: "e1", dest: "g1", brush: "green" }] : [] },
    });
  };
  montarPrevia();
  desligar = ouvir((_, chave) => { if (["coordenadas", "setas", "animacao", "*"].includes(chave)) montarPrevia(); });

  const marcar = (sel, attr, valor) => el.querySelectorAll(sel).forEach((b) => {
    const ativo = b.dataset[attr] === valor;
    b.classList.toggle("ativo", ativo); b.setAttribute("aria-pressed", ativo);
  });
  el.querySelectorAll("[data-tema]").forEach((b) => b.onclick = () => { mudar("tema", b.dataset.tema); marcar("[data-tema]", "tema", b.dataset.tema); });
  el.querySelectorAll("[data-pecas]").forEach((b) => b.onclick = () => { mudar("pecas", b.dataset.pecas); marcar("[data-pecas]", "pecas", b.dataset.pecas); });
  el.querySelectorAll("[data-pref]").forEach((c) => c.onchange = () => mudar(c.dataset.pref, c.checked));
  el.querySelectorAll("[data-pref-sel]").forEach((s) => s.onchange = () => {
    const v = s.value;
    mudar(s.dataset.prefSel, /^\d+$/.test(v) ? parseInt(v, 10) : v);
    if (s.dataset.prefSel === "estiloSom") { preCarregar(); tocar("lance"); }
  });
  el.querySelector("[data-volume]").oninput = (ev) => mudar("volume", parseFloat(ev.target.value));
  el.querySelector("[data-brilho]").oninput = (ev) => mudar("brilho", parseFloat(ev.target.value));
  el.querySelectorAll("[data-tema-app]").forEach((b) => b.onclick = () => { mudar("temaApp", b.dataset.temaApp); marcar("[data-tema-app]", "temaApp", b.dataset.temaApp); });
  el.querySelector("[data-volume]").onchange = () => tocar("lance");
  el.querySelectorAll("[data-som]").forEach((b) => b.onclick = () => tocar(b.dataset.som));
  el.querySelector("#ap-padrao").onclick = () => { restaurarPadrao(); desenharAparencia(el, voltar); };
}

export function fecharAparencia() {
  if (desligar) { desligar(); desligar = null; }
  if (previa) { previa.destroy(); previa = null; }
}
