// O botão grande de "Analisar partidas", usado na sua lista e na dos amigos.
//   parado:      [Analisar 25 partidas]  [Todas as que faltam ▾]
//   analisando:  Analisando 3 de 25 ▬▬▬▬▬▭▭▭  [Pausar] [Parar]
//   tudo pronto: ✓ Todas analisadas
import * as fila from "./fila.js";

const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ESCOLHAS = [["todas", "Todas as que faltam"], ["10", "As 10 mais recentes"], ["25", "As 25 mais recentes"], ["50", "As 50 mais recentes"]];
const CELULAR = /android|iphone|ipad|ipod|mobile/i.test(navigator.userAgent);
const lotes = new Map(); // chave do perfil -> total do lote em andamento (pra mostrar "3 de 25")

function lembrado(k, p) { try { return localStorage.getItem(k) ?? p; } catch (e) { return p; } }
function lembrar(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

/**
 * el: onde desenhar. opcoes:
 *   chave       identifica o perfil na fila ("mario", "amigo:<conta>:<perfil>")
 *   partidas()  lista atual de partidas (com .analise quando já analisada), da mais nova pra mais velha
 *   api         de onde ler e onde salvar (só pra amigos; o seu é o padrão)
 *   rotulo      ex: "partidas do Bruce" (opcional)
 * Devolve uma função pra parar de ouvir a fila.
 */
export function botaoAnalise(el, opcoes) {
  const desenhar = () => {
    const { chave } = opcoes;
    const partidas = opcoes.partidas();
    const naFila = fila.doPerfil(chave);
    const faltam = partidas.filter((p) => !p.analise && !fila.estadoDe(chave, p.id));
    const r = fila.resumo();

    if (naFila.length) {
      const total = Math.max(lotes.get(chave) || 0, naFila.length);
      lotes.set(chave, total);
      const feitas = total - naFila.length;
      const atual = naFila.find((x) => x.estado === "analisando");
      const pct = total ? ((feitas + (atual ? atual.progresso : 0)) / total) * 100 : 0;
      el.innerHTML = `
        <div class="ba ba-rodando" role="status">
          <div class="ba-texto"><b>${r.pausado ? "Análise pausada" : `Analisando ${feitas + 1 > total ? total : feitas + 1} de ${total}`}</b>
            <small>${r.pausado ? "Clique em Continuar quando quiser." : atual ? `Esta partida: ${Math.round(atual.progresso * 100)}%. ${CELULAR ? "Deixe a tela ligada: bloqueado, o celular pausa a análise. Ela continua de onde parou quando você voltar." : "Pode navegar à vontade."}` : "Esperando a vez na fila."}</small></div>
          <div class="trilho ba-trilho"><div class="progresso" style="width:${pct}%"></div></div>
          <div class="ba-botoes">
            <button class="btn pequeno" data-ba="pausa">${r.pausado ? "Continuar" : "Pausar"}</button>
            <button class="btn pequeno fantasma" data-ba="parar">Parar</button>
          </div>
        </div>`;
    } else {
      lotes.delete(chave);
      if (!faltam.length) {
        el.innerHTML = partidas.length ? `<div class="ba ba-pronto"><span class="ba-ok">✓</span> Todas as partidas${opcoes.rotulo ? ` ${esc(opcoes.rotulo)}` : ""} estão analisadas.</div>` : "";
      } else {
        const escolha = lembrado("ba-quantas", "todas");
        const n = escolha === "todas" ? faltam.length : Math.min(faltam.length, parseInt(escolha, 10));
        el.innerHTML = `
          <div class="ba ba-parado">
            <button class="btn primario ba-principal" data-ba="analisar">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>
              Analisar ${n} ${n === 1 ? "partida" : "partidas"}${opcoes.rotulo ? ` ${esc(opcoes.rotulo)}` : ""}</button>
            <select class="ba-quantas" aria-label="Quais partidas analisar">
              ${ESCOLHAS.map(([v, t]) => `<option value="${v}" ${v === escolha ? "selected" : ""}>${t}${v === "todas" ? ` (${faltam.length})` : ""}</option>`).join("")}
            </select>
          </div>`;
      }
    }
    el.querySelectorAll("[data-ba]").forEach((b) => b.onclick = () => acao(b.dataset.ba));
    const sel = el.querySelector(".ba-quantas");
    if (sel) sel.onchange = () => { lembrar("ba-quantas", sel.value); desenhar(); };
  };

  const acao = (qual) => {
    const { chave } = opcoes;
    if (qual === "analisar") {
      const escolha = lembrado("ba-quantas", "todas");
      let lista = opcoes.partidas().filter((p) => !p.analise && !fila.estadoDe(chave, p.id));
      if (escolha !== "todas") lista = lista.slice(0, parseInt(escolha, 10));
      lotes.set(chave, lista.length);
      if (fila.resumo().pausado) fila.retomar();
      fila.adicionar(chave, lista.map((p) => p.id), false, opcoes.api || null);
    } else if (qual === "pausa") {
      fila.resumo().pausado ? fila.retomar() : fila.pausar();
    } else if (qual === "parar") {
      fila.limpar(chave);
      lotes.delete(chave);
    }
    desenhar();
  };

  let ultimo = 0;
  const desligar = fila.ouvir((ev) => {
    if (!el.isConnected) { desligar(); return; }
    // o progresso chega muitas vezes por segundo: redesenha no máximo 4 vezes por segundo
    if (ev.tipo === "progresso") { const t = Date.now(); if (t - ultimo < 250) return; ultimo = t; }
    desenhar();
  });
  desenhar();
  el.__baRedesenhar = desenhar; // quem muda a lista de partidas chama isso
  return desligar;
}
