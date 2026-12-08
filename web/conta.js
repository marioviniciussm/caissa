// Página "Conta": quem está conectado, instalar no celular, importar dados da versão antiga
// e (pra quem administra) a lista de e-mails que podem entrar.
import { compartilharPerfil, importarPastaAntiga, info, liberarAcesso, listarAcessos, perfisComCompartilhamento, removerAcesso, sair } from "./nuvem.js";
import { mascote } from "./mascote.js";
import { infoMotor } from "./analise.js";
import { avisosLigados, ligarAvisos, ligarTelaLigada, permissao, suportaNotificacao, suportaTelaLigada, telaLigadaAtiva, testarAviso } from "./notificacoes.js";

const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const quando = (d) => (d ? d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit" }) : "nunca entrou");

// O navegador avisa quando dá pra instalar como app (Chrome/Edge/Android)
let pedidoInstalar = null;
window.addEventListener("beforeinstallprompt", (ev) => { ev.preventDefault(); pedidoInstalar = ev; });

export function desenharConta(el, ctx) {
  const c = info();
  const nuvem = c.modo === "nuvem";
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const instalado = matchMedia("(display-mode: standalone)").matches;

  el.innerHTML = `
    <div class="cabecalho"><div><h1>${nuvem ? "Conta e acesso" : "Dados e importação"}</h1>
      <p>${nuvem ? "Seus dados ficam na sua conta e aparecem em qualquer aparelho onde você entrar." : "Modo local: os dados ficam só neste navegador."}</p></div></div>

    <div class="conta-grade">
      <section class="bloco conta-bloco">
        <h2>Sua conta</h2>
        ${nuvem ? `
          <div class="conta-quem">
            <span class="avatar">${esc((c.usuario.nome || "?").charAt(0).toUpperCase())}</span>
            <div><b>${esc(c.usuario.nome)}</b><small>${esc(c.usuario.email)}</small></div>
          </div>
          <p class="suave">Perfis, análises e treino ficam salvos na nuvem. As partidas vêm do Chess.com e ficam guardadas em cada aparelho.</p>
          <button class="btn" id="conta-sair">Sair da conta</button>`
        : `<p class="suave">Sem conta conectada. Com a configuração do Firebase, a Caíssa pede login com o Google e guarda tudo na nuvem.</p>${c.avisoConfig ? `<p class="conta-status erro">${esc(c.avisoConfig)}</p>` : ""}`}
      </section>

      <section class="bloco conta-bloco">
        <h2>Usar no celular</h2>
        ${instalado ? `<p class="suave">Você já está usando a Caíssa como app.</p>` : `
          <p class="suave">Abra este endereço no celular e entre com a mesma conta:</p>
          <p class="conta-endereco"><b>${esc(location.origin + location.pathname.replace(/index\.html$/, ""))}</b> <button class="btn pequeno" id="conta-copiar">Copiar</button></p>
          <p class="suave">${ios
            ? "No iPhone, toque em <b>Compartilhar</b> e depois em <b>Adicionar à Tela de Início</b>. Ela vira um ícone, igual a um app."
            : "No Android, toque no menu <b>⋮</b> do Chrome e depois em <b>Instalar app</b> (ou <b>Adicionar à tela inicial</b>). Ela vira um ícone, igual a um app."}</p>
          <button class="btn primario" id="conta-instalar" hidden>Instalar neste aparelho</button>`}
      </section>

      ${nuvem ? `<section class="bloco conta-bloco">
        <h2>O que os amigos veem</h2>
        <p class="suave">Perfis ligados aparecem em Amigos: quem tem acesso à Caíssa vê as partidas, as análises e o relatório deles. Ninguém consegue mudar nada seu.</p>
        <div class="conta-compart" id="conta-compart"><p class="suave">Carregando...</p></div>
      </section>` : ""}

      <section class="bloco conta-bloco">
        <h2>Avisos da análise</h2>
        <p class="suave">Deixou partidas analisando? A Caíssa avisa o andamento (3 de 20 analisadas) e quando terminar, mesmo com outra janela na frente.</p>
        ${suportaNotificacao() ? `
          <label class="chave"><input type="checkbox" id="conta-avisos" ${avisosLigados() ? "checked" : ""}><span></span> Notificações de andamento</label>
          <button class="btn pequeno" id="conta-testar" ${avisosLigados() ? "" : "hidden"}>Mandar um aviso de teste</button>
          <p class="suave conta-status" id="conta-avisos-status">${permissao() === "denied" ? "Bloqueadas neste navegador. Libere nas configurações do site (o cadeado ao lado do endereço)." : ""}</p>`
        : `<p class="suave">Este navegador não mostra notificações.${ios ? " No iPhone, elas só funcionam com a Caíssa adicionada à Tela de Início (iOS 16.4 ou mais novo)." : ""}</p>`}
        ${suportaTelaLigada() ? `<label class="chave"><input type="checkbox" id="conta-tela" ${telaLigadaAtiva() ? "checked" : ""}><span></span> Manter a tela ligada enquanto analisa</label>` : ""}
        ${(() => { const m = infoMotor(); return `<p class="conta-status ${m.isolado ? "" : "erro"}" id="conta-motor">${m.isolado
          ? `Velocidade: modo rápido. ${m.paralelo > 1 ? `${m.paralelo} análises ao mesmo tempo, com ${m.threads} ${m.threads === 1 ? "núcleo" : "núcleos"} cada` : `${m.threads} ${m.threads === 1 ? "núcleo" : "núcleos"}`} (o aparelho tem ${m.nucleos}).`
          : `Velocidade: modo lento, ${m.paralelo > 1 ? `${m.paralelo} análises ao mesmo tempo com 1 núcleo cada` : "1 núcleo só"}. Recarregue a página (F5) pra tentar o modo rápido. Em aba anônima ele não funciona.`}</p>`; })()}
        <p class="suave" style="font-size:.86rem">No celular, a análise só anda com a Caíssa aberta na tela. Se você trocar de app ou o celular bloquear, ela para. Por isso a tela fica ligada enquanto analisa. Com <b>Analisar sozinho o que faltar</b> ligado, ela retoma quando você abrir de novo. No computador, pode deixar em outra aba.</p>
      </section>

      <section class="bloco conta-bloco">
        <h2>Trazer dados da versão antiga</h2>
        <p class="suave">Tinha a Caíssa no PC (a que abria pelo iniciar.py)? Escolha a pasta <b>dados</b> dela. Perfis, partidas, análises e treino vêm todos pra cá. Pode repetir sem medo: nada é duplicado.</p>
        <label class="btn" id="conta-pasta-rotulo">
          <input type="file" id="conta-pasta" webkitdirectory directory multiple hidden>
          Escolher a pasta dados
        </label>
        <p class="conta-status" id="conta-import-status" aria-live="polite"></p>
      </section>

      ${c.admin ? `
      <section class="bloco conta-bloco conta-acesso">
        <h2>Quem pode entrar</h2>
        <p class="suave">Libere o e-mail da conta Google da pessoa. Cada um vê só os próprios perfis e análises.</p>
        <form class="conta-form" id="conta-form">
          <input type="email" id="conta-email" placeholder="email@gmail.com" required aria-label="E-mail">
          <input id="conta-nome" placeholder="Nome (opcional)" maxlength="40" aria-label="Nome">
          <button class="btn primario" type="submit">Liberar</button>
        </form>
        <p class="conta-status" id="conta-acesso-status"></p>
        <div class="conta-lista" id="conta-lista"><p class="suave">Carregando...</p></div>
      </section>` : ""}
    </div>`;

  const $ = (s) => el.querySelector(s);
  $("#conta-sair")?.addEventListener("click", async () => { await sair(); location.replace("entrar.html"); });
  $("#conta-copiar")?.addEventListener("click", async (ev) => {
    try { await navigator.clipboard.writeText($(".conta-endereco b").textContent); ev.target.textContent = "Copiado"; } catch (e) {}
  });
  const bi = $("#conta-instalar");
  if (bi && pedidoInstalar) {
    bi.hidden = false;
    bi.onclick = async () => { pedidoInstalar.prompt(); await pedidoInstalar.userChoice; pedidoInstalar = null; bi.hidden = true; };
  }

  // Avisos
  const ca = $("#conta-avisos");
  if (ca) ca.onchange = async () => {
    const ok = await ligarAvisos(ca.checked);
    ca.checked = ok;
    $("#conta-testar").hidden = !ok;
    $("#conta-avisos-status").textContent = permissao() === "denied" ? "Bloqueadas neste navegador. Libere nas configurações do site (o cadeado ao lado do endereço)." : "";
  };
  $("#conta-testar")?.addEventListener("click", testarAviso);
  const ct = $("#conta-tela");
  if (ct) ct.onchange = () => ligarTelaLigada(ct.checked);

  // Importação
  $("#conta-pasta").onchange = async (ev) => {
    const st = $("#conta-import-status");
    const arquivos = ev.target.files;
    if (!arquivos?.length) return;
    st.classList.remove("erro");
    st.textContent = "Lendo a pasta...";
    try {
      const r = await importarPastaAntiga(arquivos, (t) => { st.textContent = t; });
      st.innerHTML = "Pronto. " + r.map((p) => `<b>${esc(p.nome)}</b>: ${p.partidas} partidas, ${p.analises} análises e ${p.treino} posições de treino`).join("; ") + ".";
      await ctx.aoImportar?.();
    } catch (e) {
      st.classList.add("erro");
      st.textContent = e.message || String(e);
    }
    ev.target.value = "";
  };

  if (nuvem) desenharCompartilhamento(el);
  if (c.admin) desenharAcessos(el);
}

async function desenharAcessos(el) {
  const $ = (s) => el.querySelector(s);
  const lista = $("#conta-lista");
  const st = $("#conta-acesso-status");
  const recarregar = async () => {
    try {
      const itens = await listarAcessos();
      lista.innerHTML = itens.length ? itens.map((a) => `
        <div class="conta-item">
          <span class="avatar">${esc((a.nome || a.email).charAt(0).toUpperCase())}</span>
          <div><b>${esc(a.nome || a.email)}</b><small>${a.nome ? esc(a.email) + " · " : ""}${a.ultimoAcesso ? "último acesso " + quando(a.ultimoAcesso) : "ainda não entrou"}</small></div>
          <button class="btn pequeno fantasma" data-remover="${esc(a.email)}">Remover</button>
        </div>`).join("") : `<div class="conta-vazio">${mascote("pensando", 48)}<p class="suave">Ninguém liberado ainda além de você.</p></div>`;
      lista.querySelectorAll("[data-remover]").forEach((b) => b.onclick = async () => {
        if (!confirm(`Tirar o acesso de ${b.dataset.remover}? Os dados dessa pessoa continuam guardados.`)) return;
        await removerAcesso(b.dataset.remover);
        recarregar();
      });
    } catch (e) {
      lista.innerHTML = `<p class="erro">Não deu pra ler a lista: ${esc(e.message)}</p>`;
    }
  };
  $("#conta-form").onsubmit = async (ev) => {
    ev.preventDefault();
    st.classList.remove("erro");
    try {
      await liberarAcesso($("#conta-email").value, $("#conta-nome").value);
      st.textContent = `Liberado. Mande o endereço da Caíssa pra ${$("#conta-email").value.trim()} entrar com essa conta Google.`;
      $("#conta-email").value = ""; $("#conta-nome").value = "";
      recarregar();
    } catch (e) {
      st.classList.add("erro");
      st.textContent = e.message;
    }
  };
  recarregar();
}

async function desenharCompartilhamento(el) {
  const caixa = el.querySelector("#conta-compart");
  const perfis = await perfisComCompartilhamento();
  caixa.innerHTML = perfis.length ? perfis.map((p) => `
    <label class="chave"><input type="checkbox" data-pid="${esc(p.id)}" ${p.compartilhar ? "checked" : ""}><span></span> ${esc(p.nome)} <small class="fraco">${esc(p.usuario)}</small></label>`).join("")
    : `<p class="suave">Crie um perfil primeiro.</p>`;
  caixa.querySelectorAll("[data-pid]").forEach((cb) => cb.onchange = async () => {
    cb.disabled = true;
    try { await compartilharPerfil(cb.dataset.pid, cb.checked); } catch (e) { cb.checked = !cb.checked; }
    cb.disabled = false;
  });
}
