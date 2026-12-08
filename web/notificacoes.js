// Avisos do andamento da análise e do download de partidas:
//   - notificação do sistema (no PC e no celular), que vai sendo atualizada: "3 de 20 analisadas"
//   - contador no título da aba e no ícone do app instalado
//   - tela ligada enquanto analisa no celular (senão o celular dorme e a análise para)
import * as fila from "./fila.js";

const TAG = "caissa-analise";
let registro = null;
let travaTela = null;
let ultimaNota = 0;
let tituloBase = document.title;

function lembrado(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
function lembrar(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

export const suportaNotificacao = () => "Notification" in window && "serviceWorker" in navigator;
export const permissao = () => (suportaNotificacao() ? Notification.permission : "indisponivel");
export const avisosLigados = () => lembrado("notificar") === "1" && permissao() === "granted";
export const telaLigadaAtiva = () => lembrado("telaLigada") !== "0"; // ligado por padrão
export const suportaTelaLigada = () => "wakeLock" in navigator;

async function registrarSW() {
  if (registro || !("serviceWorker" in navigator)) return registro;
  try { registro = await navigator.serviceWorker.register("sw.js"); } catch (e) { registro = null; }
  return registro;
}

/**
 * Sem os cabeçalhos de isolamento (GitHub Pages), o service worker coloca eles.
 * Se a página abriu sem isolamento (primeira visita, ou depois de um Ctrl+F5, que pula o service worker),
 * recarrega uma vez, só na abertura, nunca no meio do uso. Devolve true se vai recarregar.
 * Navegador que não deixa (aba anônima, bloqueio de privacidade): depois de 2 tentativas sem efeito,
 * para de tentar por 7 dias. A análise funciona do mesmo jeito, só mais devagar.
 */
export async function garantirIsolamento() {
  let ss, ls;
  try { ss = sessionStorage; ls = localStorage; } catch (e) { return false; }
  const pendente = ss.getItem("caissa-coi-pendente") === "1";
  ss.removeItem("caissa-coi-pendente");
  if (window.crossOriginIsolated) { ls.removeItem("caissa-coi-falhas"); return false; }
  if (!("serviceWorker" in navigator)) return false;

  let falhas = { n: 0, quando: 0 };
  try { falhas = JSON.parse(ls.getItem("caissa-coi-falhas")) || falhas; } catch (e) {}
  if (pendente) { falhas = { n: falhas.n + 1, quando: Date.now() }; ls.setItem("caissa-coi-falhas", JSON.stringify(falhas)); }
  if (falhas.n >= 2 && Date.now() - falhas.quando < 7 * 86400000) return false;
  // trava extra contra loop: nunca duas vezes em menos de 20 segundos
  const antes = parseInt(ss.getItem("caissa-coi") || "0", 10);
  if (Date.now() - antes < 20000) return false;
  ss.setItem("caissa-coi", String(Date.now()));

  const reg = await registrarSW();
  if (!reg) return false;
  if (!navigator.serviceWorker.controller) {
    await new Promise((ok) => { navigator.serviceWorker.addEventListener("controllerchange", ok, { once: true }); setTimeout(ok, 4000); });
  }
  ss.setItem("caissa-coi-pendente", "1");
  location.reload();
  return true;
}

export async function iniciarAvisos() {
  await registrarSW();
  fila.ouvir(aoMudarFila);
  // A tela ligada cai quando o app sai da frente: pede de novo ao voltar
  document.addEventListener("visibilitychange", () => { if (!document.hidden) atualizarTela(); });
}

/** Liga ou desliga as notificações. Pede permissão na primeira vez (tem que vir de um clique). */
export async function ligarAvisos(ligar) {
  if (!ligar) { lembrar("notificar", "0"); fecharNota(); return false; }
  if (!suportaNotificacao()) return false;
  let p = Notification.permission;
  if (p === "default") p = await Notification.requestPermission();
  lembrar("notificar", p === "granted" ? "1" : "0");
  return p === "granted";
}

export function ligarTelaLigada(on) { lembrar("telaLigada", on ? "1" : "0"); atualizarTela(); }

export async function notificar(titulo, corpo, { silenciosa = false, tag = TAG, url = "./" } = {}) {
  if (!avisosLigados()) return;
  const opcoes = { body: corpo, tag, renotify: !silenciosa, silent: silenciosa, icon: "icone-192.png", badge: "icone-192.png", data: { url } };
  try {
    const reg = registro || (await navigator.serviceWorker.getRegistration());
    if (reg) await reg.showNotification(titulo, opcoes);
    else new Notification(titulo, opcoes);
  } catch (e) {}
}

async function fecharNota() {
  try {
    const reg = registro || (await navigator.serviceWorker?.getRegistration());
    (await reg?.getNotifications({ tag: TAG }))?.forEach((n) => n.close());
  } catch (e) {}
}

export function testarAviso() {
  return notificar("Caíssa", "Os avisos estão funcionando. Você vai ver o andamento da análise aqui.", { tag: "caissa-teste" });
}

// ---------- andamento da análise ----------
let ultimoErro = null;
function aoMudarFila(ev) {
  const r = fila.resumo();
  if (ev.tipo === "erro") ultimoErro = ev.mensagem;

  // Título da aba e ícone do app
  if (r.rodando && r.total) {
    document.title = `(${r.feitas}/${r.total}) ${tituloSemContador()}`;
    navigator.setAppBadge?.(r.pendentes).catch?.(() => {});
  } else {
    document.title = tituloSemContador();
    navigator.clearAppBadge?.().catch?.(() => {});
  }
  atualizarTela();

  if (ev.tipo === "fim") {
    const n = ev.feitas;
    if (n) notificar("Análise pronta", `${n} partida${n === 1 ? "" : "s"} analisada${n === 1 ? "" : "s"}. Toque pra ver.`);
    ultimoErro = null;
    return;
  }
  if (ev.tipo === "mudou" && r.pausado && ultimoErro) {
    notificar("Análise pausada", `Deu erro: ${ultimoErro}`);
    return;
  }
  // Andamento: atualiza a mesma notificação, sem som, no máximo a cada 3 segundos
  if ((ev.tipo === "terminou" || ev.tipo === "mudou") && r.rodando && !r.pausado && r.total > 1) {
    const agora = Date.now();
    if (agora - ultimaNota < 3000 && ev.tipo !== "terminou") return;
    ultimaNota = agora;
    notificar("Analisando partidas", `${r.feitas} de ${r.total} analisadas`, { silenciosa: true });
  }
}

function tituloSemContador() {
  const t = document.title.replace(/^\(\d+\/\d+\) /, "");
  tituloBase = t || tituloBase;
  return tituloBase;
}

// ---------- tela ligada (celular) ----------
async function atualizarTela() {
  const r = fila.resumo();
  const quer = r.rodando && !r.pausado && telaLigadaAtiva() && suportaTelaLigada() && !document.hidden;
  if (quer && !travaTela) {
    try {
      travaTela = await navigator.wakeLock.request("screen");
      travaTela.addEventListener("release", () => { travaTela = null; });
    } catch (e) { travaTela = null; }
  } else if (!quer && travaTela) {
    try { await travaTela.release(); } catch (e) {}
    travaTela = null;
  }
}

// ---------- download de partidas ----------
export function avisarDownload(novas, erro) {
  if (!document.hidden) return; // na tela, a faixa de cima já mostra
  if (erro) notificar("Download parou", erro, { tag: "caissa-download" });
  else notificar("Partidas baixadas", novas ? `${novas} partida${novas === 1 ? "" : "s"} nova${novas === 1 ? "" : "s"}.` : "Nenhuma partida nova.", { tag: "caissa-download" });
}
