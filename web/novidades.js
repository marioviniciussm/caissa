// Novidades: mostra o que mudou quando sai uma versão nova da Caíssa,
// e avisa quem está com o app aberto que já dá pra atualizar.
// Pra publicar uma versão nova: suba o número em versao.json e escreva as notas lá.
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const dataBr = (d) => new Date(d + "T12:00").toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric" });

let carregada = null; // versão que está rodando agora
let notas = [];
let avisado = false;

function lembrado(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
function lembrar(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

/** Compara "2.10.0" com "2.9.1" */
export function maisNova(a, b) {
  const x = String(a).split(".").map(Number), y = String(b).split(".").map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  }
  return false;
}

async function lerVersao() {
  const r = await fetch("versao.json", { cache: "no-store" });
  if (!r.ok) throw new Error("sem versao.json");
  return r.json();
}

export async function iniciarNovidades() {
  try {
    const v = await lerVersao();
    carregada = v.versao; notas = v.notas || [];
  } catch (e) { return; }
  const vista = lembrado("versaoVista");
  if (!vista) lembrar("versaoVista", carregada); // primeira vez: nada de "novidades"
  else if (maisNova(carregada, vista)) mostrarNovidades(vista);
  // Confere de tempos em tempos se publicaram uma versão nova
  setInterval(conferir, 15 * 60 * 1000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) conferir(); });
}

export async function conferir() {
  if (!carregada || avisado) return;
  try {
    const v = await lerVersao();
    if (maisNova(v.versao, carregada)) { avisado = true; mostrarFaixa(v); }
  } catch (e) { console.warn("Não deu pra conferir a versão:", e); }
}

function mostrarFaixa(v) {
  const nota = (v.notas || []).find((n) => n.versao === v.versao);
  const f = document.createElement("div");
  f.className = "faixa-versao";
  f.setAttribute("role", "status");
  f.innerHTML = `<span><b>Saiu uma versão nova da Caíssa${nota?.titulo ? `: ${esc(nota.titulo)}` : ""}.</b> Atualize pra ver as novidades.</span>
    <button class="btn primario pequeno" id="fv-atualizar">Atualizar</button>
    <button class="btn pequeno fantasma" id="fv-depois" aria-label="Depois">Depois</button>`;
  document.body.appendChild(f);
  f.querySelector("#fv-atualizar").onclick = () => location.reload();
  f.querySelector("#fv-depois").onclick = () => f.remove();
}

/** Abre a janela de novidades. desde: mostra só o que saiu depois dessa versão (sem ela: todas) */
export function mostrarNovidades(desde = null) {
  const lista = notas.filter((n) => !desde || maisNova(n.versao, desde));
  if (!lista.length) return;
  let d = document.getElementById("janela-novidades");
  if (!d) {
    d = document.createElement("dialog");
    d.id = "janela-novidades";
    d.className = "janela janela-novidades";
    document.body.appendChild(d);
  }
  d.innerHTML = `
    <h2>${desde ? "O que há de novo" : "Novidades da Caíssa"}</h2>
    <div class="novidades-lista">${lista.map((n) => `
      <section class="novidade">
        <div class="novidade-topo"><b>${esc(n.titulo || "Versão " + n.versao)}</b><small>versão ${esc(n.versao)} · ${dataBr(n.data)}</small></div>
        <ul>${n.itens.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>
      </section>`).join("")}</div>
    <div class="janela-botoes"><button class="btn primario" id="nv-ok">Entendi</button></div>`;
  d.querySelector("#nv-ok").onclick = () => d.close();
  d.addEventListener("close", () => lembrar("versaoVista", carregada), { once: true });
  d.showModal();
}
