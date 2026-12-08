// Caíssa na nuvem: conta Google, dados no Firebase e partidas direto do Chess.com.
//
// O resto do app conversa com api("/api/...") como fazia com o servidor Python.
// Aqui essas rotas viram:
//   - perfis, análises e treino  -> Firestore (usuarios/<conta>/perfis/<perfil>/...)
//   - partidas                   -> baixadas do Chess.com pelo navegador e guardadas no aparelho (IndexedDB)
//   - cópia das análises/treino  -> também no aparelho, pra abrir rápido e gastar pouco da cota
// Sem configuração do Firebase (rodando no próprio PC pra testar), entra no "modo local":
// tudo fica só neste navegador.
import * as fb from "./lib/firebase.js";

// E-mails que administram o acesso. Tem que bater com o firestore.rules.
export const ADMINS = ["marioviniciussm@gmail.com"];

let modo = "local";          // "nuvem" ou "local"
let conta = "local";         // uid do Firebase (separa os dados de cada conta no aparelho)
let usuario = null;          // { email, nome, foto }
let db = null, auth = null;
let avisoConfig = ""; // por que entrou no modo local, quando dá pra saber

// ======================================================================
// IndexedDB: um "armário" simples de chave -> valor
// ======================================================================
const LOJAS = ["partidas", "meses", "docs", "cache", "meta"];
let idbPromessa = null;
function idb() {
  if (!idbPromessa) idbPromessa = new Promise((ok, erro) => {
    const r = indexedDB.open("caissa", 1);
    r.onupgradeneeded = () => { for (const l of LOJAS) if (!r.result.objectStoreNames.contains(l)) r.result.createObjectStore(l); };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => erro(r.error);
  });
  return idbPromessa;
}
async function tx(loja, modoTx, fn) {
  const banco = await idb();
  return new Promise((ok, erro) => {
    const t = banco.transaction(loja, modoTx);
    const s = t.objectStore(loja);
    let resultado;
    Promise.resolve(fn(s)).then((r) => { resultado = r; });
    t.oncomplete = () => ok(resultado);
    t.onerror = () => erro(t.error);
    t.onabort = () => erro(t.error);
  });
}
const req = (r) => new Promise((ok, erro) => { r.onsuccess = () => ok(r.result); r.onerror = () => erro(r.error); });
const faixa = (prefixo) => IDBKeyRange.bound(prefixo, prefixo + "￿");
const idbLer = (loja, chave) => tx(loja, "readonly", (s) => req(s.get(chave)));
const idbGravar = (loja, chave, valor) => tx(loja, "readwrite", (s) => { s.put(valor, chave); });
const idbGravarVarios = (loja, pares) => tx(loja, "readwrite", (s) => { for (const [k, v] of pares) s.put(v, k); });
const idbApagarPrefixo = (loja, prefixo) => tx(loja, "readwrite", (s) => { s.delete(faixa(prefixo)); });
async function idbPrefixo(loja, prefixo) {
  return tx(loja, "readonly", async (s) => {
    const [chaves, valores] = await Promise.all([req(s.getAllKeys(faixa(prefixo))), req(s.getAll(faixa(prefixo)))]);
    return chaves.map((k, i) => [k.slice(prefixo.length), valores[i]]);
  });
}

// ======================================================================
// Compactação: análises ocupam bem menos espaço (e internet) com gzip
// ======================================================================
const temGzip = typeof CompressionStream !== "undefined";
async function compactar(texto) {
  const s = new Blob([texto]).stream().pipeThrough(new CompressionStream("gzip"));
  return new Uint8Array(await new Response(s).arrayBuffer());
}
async function descompactar(bytes) {
  const s = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Response(s).text();
}

// ======================================================================
// Armazém dos documentos (perfis, análises, treino)
//   nuvem: Firestore + cópia no aparelho, atualizada só com o que mudou
//   local: só o aparelho
// ======================================================================
const caminhoConta = () => `usuarios/${conta}`;

async function paraNuvem(obj) {
  const texto = JSON.stringify(obj);
  if (temGzip && texto.length > 2000) return { z: fb.Bytes.fromUint8Array(await compactar(texto)) };
  return { json: texto };
}
async function daNuvem(d) {
  if (d.z) return JSON.parse(temGzip ? await descompactar(d.z.toUint8Array()) : "{}");
  if (d.json) return JSON.parse(d.json);
  return null;
}

const memoria = new Map(); // caminho da coleção -> Map(id -> objeto)

/** Todos os documentos de uma coleção (análises ou treino de um perfil), já como objetos */
async function colecao(caminho) {
  if (memoria.has(caminho) && modo === "local") return memoria.get(caminho);
  const prefixo = `${conta}|${caminho}|`;
  let mapa = memoria.get(caminho);
  if (!mapa) {
    mapa = new Map();
    for (const [id, texto] of await idbPrefixo(modo === "nuvem" ? "cache" : "docs", prefixo)) {
      try { mapa.set(id, JSON.parse(texto)); } catch (e) {}
    }
    memoria.set(caminho, mapa);
  }
  if (modo === "nuvem") await puxarNovidades(caminho, mapa);
  return mapa;
}

// Busca no Firestore só os documentos que mudaram desde a última vez
const puxando = new Map();
function puxarNovidades(caminho, mapa) {
  if (puxando.has(caminho)) return puxando.get(caminho);
  const p = (async () => {
    const chaveMarca = `${conta}|${caminho}|marca`;
    const marca = await idbLer("meta", chaveMarca);
    const col = fb.collection(db, caminho);
    const q = marca
      ? fb.query(col, fb.where("atualizado", ">", new fb.Timestamp(marca.s, marca.ns)), fb.orderBy("atualizado"))
      : fb.query(col, fb.orderBy("atualizado"));
    const snap = await fb.getDocs(q);
    const novos = [];
    let ultima = marca;
    for (const d of snap.docs) {
      const dados = d.data();
      const obj = await daNuvem(dados);
      if (!obj) continue;
      mapa.set(d.id, obj);
      novos.push([`${conta}|${caminho}|${d.id}`, JSON.stringify(obj)]);
      if (dados.atualizado) ultima = { s: dados.atualizado.seconds, ns: dados.atualizado.nanoseconds };
    }
    if (novos.length) await idbGravarVarios("cache", novos);
    if (ultima && ultima !== marca) await idbGravar("meta", chaveMarca, ultima);
  })().finally(() => puxando.delete(caminho));
  puxando.set(caminho, p);
  return p;
}

async function salvarDoc(caminho, id, obj) {
  const mapa = memoria.get(caminho);
  if (mapa) mapa.set(id, obj);
  const texto = JSON.stringify(obj);
  if (modo === "nuvem") {
    await idbGravar("cache", `${conta}|${caminho}|${id}`, texto);
    await fb.setDoc(fb.doc(db, `${caminho}/${id}`), { ...(await paraNuvem(obj)), atualizado: fb.serverTimestamp() });
  } else {
    await idbGravar("docs", `${conta}|${caminho}|${id}`, texto);
  }
}

/** Grava muitos documentos de uma vez (importação). Divide em lotes pequenos. */
async function salvarVarios(caminho, pares, aoAvancar) {
  const mapa = memoria.get(caminho);
  let feitos = 0;
  if (modo === "local") {
    await idbGravarVarios("docs", pares.map(([id, obj]) => [`${conta}|${caminho}|${id}`, JSON.stringify(obj)]));
    pares.forEach(([id, obj]) => mapa?.set(id, obj));
    aoAvancar?.(pares.length);
    return;
  }
  let lote = fb.writeBatch(db), n = 0, bytes = 0;
  const enviar = async () => { if (n) await lote.commit(); feitos += n; aoAvancar?.(feitos); lote = fb.writeBatch(db); n = 0; bytes = 0; };
  for (const [id, obj] of pares) {
    const dados = await paraNuvem(obj);
    const tam = dados.z ? dados.z.toUint8Array().length : dados.json.length;
    if (n >= 400 || bytes + tam > 6e6) await enviar();
    lote.set(fb.doc(db, `${caminho}/${id}`), { ...dados, atualizado: fb.serverTimestamp() });
    n++; bytes += tam;
    mapa?.set(id, obj);
    await idbGravar("cache", `${conta}|${caminho}|${id}`, JSON.stringify(obj));
  }
  await enviar();
}

/** Apaga uma coleção inteira (ao apagar ou resetar um perfil) */
async function apagarColecao(caminho) {
  memoria.delete(caminho);
  await idbApagarPrefixo(modo === "nuvem" ? "cache" : "docs", `${conta}|${caminho}|`);
  await idbGravar("meta", `${conta}|${caminho}|marca`, null);
  if (modo !== "nuvem") return;
  const snap = await fb.getDocs(fb.collection(db, caminho));
  let lote = fb.writeBatch(db), n = 0;
  for (const d of snap.docs) {
    lote.delete(d.ref);
    if (++n >= 450) { await lote.commit(); lote = fb.writeBatch(db); n = 0; }
  }
  if (n) await lote.commit();
}

// ======================================================================
// Perfis
// ======================================================================
let perfisCache = null;

function slug(texto) {
  const t = texto.normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-+|-+$/g, "").toLowerCase();
  return t || "perfil";
}

async function listarPerfis() {
  if (modo === "nuvem") {
    const snap = await fb.getDocs(fb.query(fb.collection(db, `${caminhoConta()}/perfis`), fb.orderBy("criado")));
    perfisCache = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } else {
    perfisCache = (await idbLer("meta", `${conta}|perfis`)) || [];
  }
  return perfisCache.map(({ id, nome, usuario }) => ({ id, nome, usuario }));
}

async function perfilPorId(pid) {
  if (!perfisCache) await listarPerfis();
  const p = perfisCache.find((x) => x.id === pid);
  if (!p) throw new Error("Perfil não encontrado.");
  return p;
}
// A "geração" muda quando o usuário do Chess.com muda: os dados antigos ficam pra trás
const base = (p, dono = conta) => `usuarios/${dono}/perfis/${p.id}/geracoes/g${p.geracao || 0}`;

async function gravarPerfil(p) {
  if (modo === "nuvem") {
    const { id, ...dados } = p;
    await fb.setDoc(fb.doc(db, `${caminhoConta()}/perfis/${id}`), dados);
  } else {
    const lista = (await idbLer("meta", `${conta}|perfis`)) || [];
    const i = lista.findIndex((x) => x.id === p.id);
    if (i >= 0) lista[i] = p; else lista.push(p);
    await idbGravar("meta", `${conta}|perfis`, lista);
  }
  perfisCache = null;
}

async function criarPerfil({ nome, usuario }) {
  nome = (nome || "").trim(); usuario = (usuario || "").trim();
  if (!nome || !usuario) throw new Error("Preencha nome e usuário.");
  const existentes = await listarPerfis();
  let id = slug(nome), n = 2;
  while (existentes.some((p) => p.id === id)) id = `${slug(nome)}-${n++}`;
  const p = { id, nome, usuario, criado: Date.now(), geracao: Date.now() };
  await gravarPerfil(p);
  return { id, nome, usuario };
}

async function limparDadosDoPerfil(p) {
  await apagarColecao(`${base(p)}/analises`);
  await apagarColecao(`${base(p)}/treino`);
  await idbApagarPrefixo("partidas", `${conta}|${p.id}|`);
  await idbApagarPrefixo("meses", `${conta}|${p.id}|`);
}

async function editarPerfil(pid, { nome, usuario }) {
  const p = { ...(await perfilPorId(pid)) };
  nome = (nome || "").trim(); usuario = (usuario || "").trim();
  if (!nome || !usuario) throw new Error("Preencha nome e usuário.");
  if (p.usuario.toLowerCase() !== usuario.toLowerCase()) {
    await limparDadosDoPerfil(p);
    p.geracao = Date.now();
  }
  p.nome = nome; p.usuario = usuario;
  await gravarPerfil(p);
  return { id: p.id, nome, usuario };
}

async function apagarPerfil(pid) {
  const p = await perfilPorId(pid);
  await limparDadosDoPerfil(p);
  if (modo === "nuvem") await fb.deleteDoc(fb.doc(db, `${caminhoConta()}/perfis/${pid}`));
  else await idbGravar("meta", `${conta}|perfis`, ((await idbLer("meta", `${conta}|perfis`)) || []).filter((x) => x.id !== pid));
  perfisCache = null;
  return { ok: true };
}

// ======================================================================
// Chess.com (direto do navegador)
// ======================================================================
const CC = "https://api.chess.com/pub/player";
const EMPATES = new Set(["agreed", "repetition", "stalemate", "insufficient", "50move", "timevsinsufficient"]);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

async function ccJSON(url, novo = false) {
  let ultimoErro;
  for (let t = 0; t < 4; t++) {
    try {
      const r = await fetch(url, { cache: novo ? "no-cache" : "default" });
      if (r.status === 404) { const e = new Error("Usuário não encontrado no Chess.com. Confira o nome."); e.final = true; throw e; }
      if (r.status === 429) { ultimoErro = new Error("O Chess.com pediu pra esperar um pouco. Tente de novo em 1 minuto."); await espera(4000 * (t + 1)); continue; }
      if (!r.ok) throw new Error(`O Chess.com respondeu com erro (${r.status}).`);
      return await r.json();
    } catch (e) {
      if (e.final) throw e;
      ultimoErro = e instanceof TypeError ? new Error("Não deu pra falar com o Chess.com. Confira a internet e tente de novo.") : e;
      await espera(1200 * (t + 1));
    }
  }
  throw ultimoErro;
}

function cabecalho(pgn, nome) {
  const m = (pgn || "").match(new RegExp(`\\[${nome} "([^"]*)"\\]`));
  return m ? m[1] : "";
}
function nomeAbertura(pgn) {
  const url = cabecalho(pgn, "ECOUrl");
  if (!url) return "Desconhecida";
  const s = url.replace(/\/+$/, "").split("/").pop();
  return s.split(/-\d+\./)[0].replace(/-/g, " ");
}
export function resumirPartida(partida, usuarioCC) {
  const u = usuarioCC.toLowerCase();
  const souBrancas = partida.white.username.toLowerCase() === u;
  const eu = souBrancas ? partida.white : partida.black;
  const adv = souBrancas ? partida.black : partida.white;
  const r = eu.result || "";
  const resultado = r === "win" ? "vitoria" : EMPATES.has(r) ? "empate" : "derrota";
  const pgn = partida.pgn || "";
  return {
    id: partida.uuid || partida.url.replace(/\/+$/, "").split("/").pop(),
    url: partida.url || "",
    fim: partida.end_time || 0,
    ritmo: partida.time_class || "",
    controle: partida.time_control || "",
    valendo_rating: !!partida.rated,
    cor: souBrancas ? "brancas" : "pretas",
    adversario: adv.username || "",
    meu_rating: eu.rating ?? null,
    rating_adversario: adv.rating ?? null,
    resultado,
    motivo: resultado === "vitoria" ? adv.result || "" : r,
    eco: cabecalho(pgn, "ECO"),
    abertura: nomeAbertura(pgn),
    pgn,
  };
}

const statusSync = new Map();

/** Baixa as partidas de um usuário do Chess.com pro aparelho. chave: identifica o download; prefixo: onde guardar */
function iniciarSync(chave, prefixo, usuarioCC) {
  const atual = statusSync.get(chave);
  if (atual?.rodando) return atual;
  const st = { rodando: true, feitos: 0, total: 0, novas: 0, mes: "", erro: null };
  statusSync.set(chave, st);
  (async () => {
    try {
      const u = (await usuarioCC()).toLowerCase();
      const dados = await ccJSON(`${CC}/${encodeURIComponent(u)}/games/archives`, true);
      const meses = (dados.archives || []).map((url) => { const s = url.replace(/\/+$/, "").split("/"); return `${s[s.length - 2]}-${s[s.length - 1]}`; });
      const prontos = new Set((await idbPrefixo("meses", prefixo)).map(([m]) => m));
      const pendentes = meses.filter((m) => !prontos.has(m));
      const agora = new Date();
      const mesAtual = `${agora.getUTCFullYear()}-${String(agora.getUTCMonth() + 1).padStart(2, "0")}`;
      const jaTem = new Set((await tx("partidas", "readonly", (s) => req(s.getAllKeys(faixa(prefixo))))).map((k) => k.split("|")[2]));
      st.total = pendentes.length;
      for (const mes of pendentes) {
        st.mes = mes;
        const [ano, m] = mes.split("-");
        const r = await ccJSON(`${CC}/${encodeURIComponent(u)}/games/${ano}/${m}`, mes >= mesAtual);
        const novas = [];
        for (const bruta of r.games || []) {
          if (bruta.rules !== "chess" || !bruta.white || !bruta.black) continue;
          const g = resumirPartida(bruta, u);
          if (jaTem.has(g.id)) continue;
          jaTem.add(g.id);
          novas.push([`${prefixo}${g.id}`, g]);
        }
        if (novas.length) { await idbGravarVarios("partidas", novas); st.novas += novas.length; }
        if (mes < mesAtual) await idbGravar("meses", `${prefixo}${mes}`, true);
        st.feitos++;
        await espera(250); // gentileza com a API
      }
    } catch (e) {
      st.erro = e.message || "Erro inesperado ao baixar as partidas.";
    } finally {
      st.rodando = false;
    }
  })();
  return st;
}

// ======================================================================
// Partidas, análises e treino
// ======================================================================
async function listarPartidas(pid) {
  const p = await perfilPorId(pid);
  const [lista, analises] = await Promise.all([idbPrefixo("partidas", `${conta}|${pid}|`), colecao(`${base(p)}/analises`)]);
  return lista.map(([, g]) => {
    const { pgn, ...resto } = g;
    const a = analises.get(g.id);
    return { ...resto, analise: a ? { precisao: a.precisao, contagem: a.contagem } : null };
  }).sort((x, y) => y.fim - x.fim);
}

async function obterPartida(pid, gid) {
  const g = await idbLer("partidas", `${conta}|${pid}|${gid}`);
  if (!g) throw new Error("Partida não encontrada neste aparelho. Baixe as partidas de novo.");
  return g;
}

async function todasAnalises(pid) {
  const p = await perfilPorId(pid);
  return Object.fromEntries(await colecao(`${base(p)}/analises`));
}
async function obterAnalise(pid, gid) {
  const p = await perfilPorId(pid);
  return obterDoc(`${base(p)}/analises`, gid);
}
async function obterDoc(caminho, gid) {
  const mapa = memoria.get(caminho);
  if (mapa?.has(gid)) return mapa.get(gid);
  if (modo === "nuvem") {
    const salvo = await idbLer("cache", `${conta}|${caminho}|${gid}`);
    if (salvo) return JSON.parse(salvo);
    const d = await fb.getDoc(fb.doc(db, `${caminho}/${gid}`));
    if (!d.exists()) return null;
    const obj = await daNuvem(d.data());
    await idbGravar("cache", `${conta}|${caminho}|${gid}`, JSON.stringify(obj));
    return obj;
  }
  const salvo = await idbLer("docs", `${conta}|${caminho}|${gid}`);
  return salvo ? JSON.parse(salvo) : null;
}
async function salvarAnalise(pid, gid, analise) {
  if (!analise || !analise.lances) throw new Error("Análise inválida.");
  const p = await perfilPorId(pid);
  await salvarDoc(`${base(p)}/analises`, gid, analise);
  return { ok: true };
}
async function todoTreino(pid) {
  const p = await perfilPorId(pid);
  return Object.fromEntries(await colecao(`${base(p)}/treino`));
}
async function salvarTreino(pid, tid, estado) {
  const p = await perfilPorId(pid);
  await salvarDoc(`${base(p)}/treino`, tid, estado);
  return { ok: true };
}

// ======================================================================
// As rotas /api/... que o resto do app usa
// ======================================================================
export async function api(caminho, opcoes = {}) {
  const metodo = (opcoes.method || "GET").toUpperCase();
  const corpo = opcoes.body;
  const p = caminho.replace(/^\/api\//, "").split("/").map(decodeURIComponent);
  if (p[0] !== "perfis") throw new Error("Rota não encontrada.");
  if (p.length === 1) return metodo === "POST" ? criarPerfil(corpo) : listarPerfis();
  const pid = p[1];
  if (p.length === 2) {
    if (metodo === "PUT") return editarPerfil(pid, corpo);
    if (metodo === "DELETE") return apagarPerfil(pid);
    return perfilPorId(pid);
  }
  const [, , rec, id] = p;
  if (rec === "partidas") return id ? obterPartida(pid, id) : listarPartidas(pid);
  if (rec === "sync") return metodo === "POST" ? { ...iniciarSync(pid, `${conta}|${pid}|`, async () => (await perfilPorId(pid)).usuario) } : { ...(statusSync.get(pid) || { rodando: false }) };
  if (rec === "analises") {
    if (!id) return todasAnalises(pid);
    return metodo === "PUT" ? salvarAnalise(pid, id, corpo) : obterAnalise(pid, id);
  }
  if (rec === "treino") return id && metodo === "PUT" ? salvarTreino(pid, id, corpo) : todoTreino(pid);
  throw new Error("Rota não encontrada.");
}

// ======================================================================
// Conta e acesso
// ======================================================================
async function configFirebase() {
  // No Firebase Hosting, a configuração do projeto vem pronta neste endereço
  try {
    const r = await fetch("/__/firebase/init.json", { cache: "no-store" });
    if (r.ok && (r.headers.get("content-type") || "").includes("json")) return await r.json();
  } catch (e) {}
  // Em outra hospedagem (ex: GitHub Pages): firebase-config.json, preenchido à mão
  try {
    const r = await fetch("firebase-config.json", { cache: "no-store" });
    if (r.ok) {
      const texto = await r.text();
      let c = null;
      try { c = JSON.parse(texto); }
      catch (e) {
        // Aceita também o formato que o console do Firebase mostra (apiKey: "...", sem aspas nas chaves)
        c = {};
        for (const m of texto.matchAll(/(\w+)\s*:\s*["']([^"']+)["']/g)) c[m[1]] = m[2];
      }
      if (c.apiKey && !/COLE/i.test(c.apiKey)) return c;
      avisoConfig = c.apiKey ? "O arquivo web/firebase-config.json ainda está com os valores de exemplo." : "Não consegui ler o web/firebase-config.json. Confira se colou a configuração do Firebase inteira.";
    }
  } catch (e) {}
  return null;
}

/**
 * Liga a conexão. tela: "app" (página principal) ou "entrar" (página de login).
 * Devolve { modo, usuario, admin, autorizado }.
 */
export async function iniciarNuvem(tela = "app") {
  if (new URLSearchParams(location.search).has("local")) return entrarLocal();
  const cfg = await configFirebase();
  if (!cfg) return entrarLocal();
  // O login usa o próprio domínio do app (evita problemas de cookies no celular)
  const naHospedagem = /\.(web\.app|firebaseapp\.com)$/.test(location.hostname) || cfg.authDomain === location.hostname;
  const app = fb.initializeApp({ ...cfg, authDomain: naHospedagem ? location.hostname : cfg.authDomain });
  auth = fb.initializeAuth(app, {
    persistence: [fb.indexedDBLocalPersistence, fb.browserLocalPersistence],
    ...(tela === "entrar" ? { popupRedirectResolver: fb.browserPopupRedirectResolver } : {}),
  });
  db = fb.initializeFirestore(app, { localCache: fb.memoryLocalCache() });
  modo = "nuvem";
  const u = await new Promise((ok) => { const des = fb.onAuthStateChanged(auth, (x) => { des(); ok(x); }); });
  if (!u) return { modo, usuario: null, admin: false, autorizado: false };
  return conferirConta(u);
}

async function conferirConta(u) {
  conta = u.uid;
  usuario = { email: (u.email || "").toLowerCase(), nome: u.displayName || u.email, foto: u.photoURL };
  const admin = ADMINS.includes(usuario.email);
  let autorizado = admin;
  if (!autorizado) {
    try { autorizado = (await fb.getDoc(fb.doc(db, `autorizados/${usuario.email}`))).exists(); } catch (e) { autorizado = false; }
  }
  if (autorizado) {
    // Ficha da conta (ajuda o administrador a saber quem já entrou)
    fb.setDoc(fb.doc(db, caminhoConta()), { email: usuario.email, nome: usuario.nome, ultimoAcesso: fb.serverTimestamp() }, { merge: true }).catch(() => {});
  }
  return { modo, usuario, admin, autorizado };
}

function entrarLocal() {
  modo = "local"; conta = "local";
  usuario = { email: "", nome: "Este navegador", foto: null };
  return { modo, usuario, admin: false, autorizado: true };
}

/** Login com o Google (só na página de entrar). No celular, se o popup for bloqueado, vai por redirecionamento. */
export async function entrarComGoogle() {
  const prov = new fb.GoogleAuthProvider();
  prov.setCustomParameters({ prompt: "select_account" });
  // Instalado como app no celular, a janela de login não volta pro app: vai por redirecionamento
  if (matchMedia("(display-mode: standalone)").matches) { await fb.signInWithRedirect(auth, prov); return null; }
  try {
    const r = await fb.signInWithPopup(auth, prov);
    return conferirConta(r.user);
  } catch (e) {
    if (["auth/popup-blocked", "auth/operation-not-supported-in-this-environment", "auth/cancelled-popup-request"].includes(e.code)) {
      await fb.signInWithRedirect(auth, prov);
      return null;
    }
    if (e.code === "auth/popup-closed-by-user") return null;
    throw e;
  }
}
export async function voltaDoRedirecionamento() {
  try { const r = await fb.getRedirectResult(auth); return r ? conferirConta(r.user) : null; } catch (e) { return null; }
}

export async function sair() {
  memoria.clear(); perfisCache = null;
  if (auth) await fb.signOut(auth);
}

export const info = () => ({ modo, usuario, admin: !!usuario && ADMINS.includes(usuario.email), avisoConfig });

// ---------- administração do acesso ----------
export async function listarAcessos() {
  const [aut, contas] = await Promise.all([
    fb.getDocs(fb.collection(db, "autorizados")),
    fb.getDocs(fb.collection(db, "usuarios")).catch(() => ({ docs: [] })),
  ]);
  const vistos = new Map(contas.docs.map((d) => [String(d.data().email || "").toLowerCase(), d.data()]));
  return aut.docs.map((d) => {
    const v = vistos.get(d.id);
    return { email: d.id, nome: d.data().nome || "", ultimoAcesso: v?.ultimoAcesso?.toDate?.() || null };
  }).sort((a, b) => a.email.localeCompare(b.email));
}
export async function liberarAcesso(email, nome) {
  email = (email || "").trim().toLowerCase();
  if (!/^[^@\s/]+@[^@\s/]+\.[^@\s/]+$/.test(email)) throw new Error("E-mail inválido.");
  await fb.setDoc(fb.doc(db, `autorizados/${email}`), { nome: (nome || "").trim(), por: usuario.email, quando: fb.serverTimestamp() });
}
export async function removerAcesso(email) {
  await fb.deleteDoc(fb.doc(db, `autorizados/${email}`));
  // Some também da lista de amigos
  const pub = await fb.getDocs(fb.query(fb.collection(db, "publico"), fb.where("email", "==", email)));
  for (const d of pub.docs) await fb.deleteDoc(d.ref);
}

// ======================================================================
// Importar a pasta dados/ da versão antiga (a que rodava com o iniciar.py)
// ======================================================================
export async function importarPastaAntiga(arquivos, aoAvisar = () => {}) {
  const lista = [...arquivos].filter((f) => f.name.endsWith(".json"));
  const perfisArq = lista.find((f) => f.name === "perfis.json");
  if (!perfisArq) throw new Error("Não achei o perfis.json. Escolha a pasta dados da versão antiga.");
  const raiz = perfisArq.webkitRelativePath.slice(0, -"perfis.json".length);
  const antigos = JSON.parse(await perfisArq.text());
  const atuais = await listarPerfis();
  const resumo = [];
  for (const velho of antigos) {
    let alvo = atuais.find((p) => p.usuario.toLowerCase() === String(velho.usuario).toLowerCase());
    if (!alvo) alvo = await criarPerfil({ nome: velho.nome, usuario: velho.usuario });
    const p = await perfilPorId(alvo.id);
    const doPerfil = (sub) => lista.filter((f) => f.webkitRelativePath.startsWith(`${raiz}${velho.id}/${sub}/`));
    const ler = async (f) => { try { return JSON.parse(await f.text()); } catch (e) { return null; } };
    const id = (f) => f.name.slice(0, -5);

    aoAvisar(`${velho.nome}: lendo partidas...`);
    const partidas = (await Promise.all(doPerfil("partidas").map(ler))).filter((g) => g && g.id);
    await idbGravarVarios("partidas", partidas.map((g) => [`${conta}|${p.id}|${g.id}`, g]));
    await idbGravarVarios("meses", doPerfil("meses").map((f) => [`${conta}|${p.id}|${id(f)}`, true]));

    const analises = [];
    for (const f of doPerfil("analises")) { const a = await ler(f); if (a?.lances) analises.push([id(f), a]); }
    await salvarVarios(`${base(p)}/analises`, analises, (n) => aoAvisar(`${velho.nome}: enviando análises (${n} de ${analises.length})...`));

    const treino = [];
    for (const f of doPerfil("treino")) { const t = await ler(f); if (t) treino.push([id(f), t]); }
    await salvarVarios(`${base(p)}/treino`, treino, (n) => aoAvisar(`${velho.nome}: enviando treino (${n} de ${treino.length})...`));
    resumo.push({ nome: alvo.nome, partidas: partidas.length, analises: analises.length, treino: treino.length });
  }
  perfisCache = null;
  return resumo;
}

// ======================================================================
// Amigos: cada conta publica um cartão (publico/<conta>) com os perfis
// que quer mostrar. Os amigos leem as análises desses perfis, só pra ver.
// ======================================================================
const compartilha = (p) => p.compartilhar !== false;

/** Atualiza o cartão público desta conta. estatisticas: { pid: { analisadas, precisao } } (opcional) */
export async function publicarCartao(estatisticas = {}) {
  if (modo !== "nuvem") return;
  if (!perfisCache) await listarPerfis();
  const ref = fb.doc(db, `publico/${conta}`);
  let antes = {};
  try { const d = await fb.getDoc(ref); if (d.exists()) antes = d.data(); } catch (e) {}
  const perfis = perfisCache.filter(compartilha).map((p) => ({
    id: p.id, nome: p.nome, usuario: p.usuario, geracao: p.geracao || 0,
    ...(antes.perfis?.find((x) => x.id === p.id && x.usuario === p.usuario)?.estat ? { estat: antes.perfis.find((x) => x.id === p.id).estat } : {}),
    ...(estatisticas[p.id] ? { estat: estatisticas[p.id] } : {}),
  }));
  await fb.setDoc(ref, {
    nome: usuario.nome, email: usuario.email, perfis,
    compartilhados: Object.fromEntries(perfis.map((p) => [p.id, true])),
    atualizado: fb.serverTimestamp(),
  });
}

/** Liga/desliga o compartilhamento de um perfil com os amigos */
export async function compartilharPerfil(pid, ligar) {
  const p = { ...(await perfilPorId(pid)), compartilhar: !!ligar };
  await gravarPerfil(p);
  await publicarCartao();
}
export async function perfisComCompartilhamento() {
  if (!perfisCache) await listarPerfis();
  return perfisCache.map((p) => ({ id: p.id, nome: p.nome, usuario: p.usuario, compartilhar: compartilha(p) }));
}

/** Estatística simples de um perfil, a partir das análises já carregadas */
export async function estatisticasDoPerfil(pid) {
  const p = await perfilPorId(pid);
  const mapa = await colecao(`${base(p)}/analises`);
  const precs = [...mapa.values()].map((a) => a.precisao?.eu).filter((x) => typeof x === "number");
  return { [pid]: { analisadas: mapa.size, precisao: precs.length ? Math.round((precs.reduce((a, b) => a + b, 0) / precs.length) * 10) / 10 : null } };
}

export async function listarAmigos() {
  if (modo !== "nuvem") return null;
  const snap = await fb.getDocs(fb.collection(db, "publico"));
  return snap.docs.filter((d) => d.id !== conta).map((d) => ({ uid: d.id, ...d.data() }))
    .filter((c) => c.perfis?.length).sort((a, b) => String(a.nome).localeCompare(String(b.nome)));
}

export async function amigo(uid) {
  const d = await fb.getDoc(fb.doc(db, `publico/${uid}`));
  if (!d.exists()) throw new Error("Esse amigo não está mais na Caíssa.");
  return { uid, ...d.data() };
}

/**
 * Um "api" só de leitura pro perfil de um amigo. Tem as mesmas rotas que as telas usam
 * (partidas, análises), então o relatório e a revisão da partida funcionam igual.
 * Gravar não faz nada: a análise é dele.
 */
export function apiDoAmigo(c, pid) {
  const p = c.perfis.find((x) => x.id === pid);
  if (!p) throw new Error("Esse perfil não está mais compartilhado.");
  const prefixo = `${conta}|amigo:${c.uid}:${pid}|`;
  const caminho = `${base(p, c.uid)}/analises`;                                // as dele (só leitura)
  const caminhoMeu = `usuarios/${conta}/amigos/${c.uid}__${pid}__g${p.geracao || 0}/analises`; // as que você fez das partidas dele
  const chaveSync = `amigo:${c.uid}:${pid}`;
  const juntas = async () => {
    const [dele, minhas] = await Promise.all([colecao(caminho).catch(() => new Map()), colecao(caminhoMeu)]);
    const m = new Map(minhas);
    for (const [k, v] of dele) m.set(k, v); // a do dono vale mais
    return { m, dele };
  };
  return async (rota, opcoes = {}) => {
    const metodo = (opcoes.method || "GET").toUpperCase();
    const partes = rota.replace(/^\/api\//, "").split("/").map(decodeURIComponent);
    const [, , rec, id] = partes;
    if (rec === "analises" && metodo === "PUT") {
      // A análise que você fez da partida do amigo fica na SUA conta
      await salvarDoc(caminhoMeu, id, opcoes.body);
      return { ok: true };
    }
    if (metodo !== "GET" && rec !== "sync") return { ok: true };
    if (rec === "partidas") {
      if (id) {
        const g = await idbLer("partidas", prefixo + id);
        if (!g) throw new Error("Partida não encontrada neste aparelho.");
        return g;
      }
      const [lista, { m, dele }] = await Promise.all([idbPrefixo("partidas", prefixo), juntas()]);
      return lista.map(([, g]) => {
        const { pgn, ...resto } = g;
        const a = m.get(g.id);
        return { ...resto, analise: a ? { precisao: a.precisao, contagem: a.contagem, porVoce: !dele.has(g.id) } : null };
      }).sort((x, y) => y.fim - x.fim);
    }
    if (rec === "sync") return metodo === "POST" ? { ...iniciarSync(chaveSync, prefixo, async () => p.usuario) } : { ...(statusSync.get(chaveSync) || { rodando: false }) };
    if (rec === "analises") {
      if (id) return (await obterDoc(caminho, id).catch(() => null)) || obterDoc(caminhoMeu, id);
      return Object.fromEntries((await juntas()).m);
    }
    if (rec === "treino") return {};
    return null;
  };
}
