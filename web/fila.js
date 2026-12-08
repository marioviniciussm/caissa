// Fila de análise em segundo plano.
// Analisa uma partida por vez, enquanto você navega pelo programa.
// Só para se a aba do navegador for fechada (continua quando abrir de novo, no modo automático).
import { analisarPartida } from "./analise.js";

const itens = [];          // { perfil, id, estado: "fila" | "analisando", progresso }
const falharam = new Set(); // "perfil/id" que deram erro, pra não tentar sem parar
const ouvintes = new Set();
let rodando = false;
let pausado = false;
let cancelarAtual = false;
let sessao = { feitas: 0, total: 0 };
let cfg = null;

const chave = (perfil, id) => `${perfil}/${id}`;

/** cfg: { api, profundidade(), aoTerminar(perfil, id, resumo) } */
export function configurar(c) { cfg = c; }

export function ouvir(fn) { ouvintes.add(fn); return () => ouvintes.delete(fn); }
function avisar(evento) { ouvintes.forEach((f) => f(evento)); }

/** Põe partidas na fila. frente = passa na frente das outras. api: de onde ler e onde salvar (padrão: o seu) */
export function adicionar(perfil, ids, frente = false, api = null) {
  let novos = 0;
  for (const id of ids) {
    const k = chave(perfil, id);
    const ja = itens.findIndex((x) => chave(x.perfil, x.id) === k);
    if (ja >= 0) {
      if (frente && itens[ja].estado === "fila") {
        const [it] = itens.splice(ja, 1);
        itens.splice(primeiraPosicaoLivre(), 0, it);
      }
      continue;
    }
    if (frente) falharam.delete(k);
    else if (falharam.has(k)) continue;
    const it = { perfil, id, estado: "fila", progresso: 0, api };
    if (frente) itens.splice(primeiraPosicaoLivre(), 0, it);
    else itens.push(it);
    novos++;
  }
  sessao.total += novos;
  avisar({ tipo: "mudou" });
  processar();
  return novos;
}

function primeiraPosicaoLivre() {
  return itens.length && itens[0].estado === "analisando" ? 1 : 0;
}

export function estadoDe(perfil, id) {
  return itens.find((x) => x.perfil === perfil && x.id === id) || null;
}

/** Quantas partidas de um perfil estão na fila agora */
export function doPerfil(perfil) {
  return itens.filter((x) => x.perfil === perfil);
}

export function resumo() {
  const atual = itens.find((x) => x.estado === "analisando") || null;
  return {
    rodando: itens.length > 0,
    pausado,
    pendentes: itens.length,
    feitas: sessao.feitas,
    total: sessao.total,
    atual,
  };
}

export function pausar() { pausado = true; avisar({ tipo: "mudou" }); }
export function retomar() { pausado = false; avisar({ tipo: "mudou" }); processar(); }

/** Esvazia a fila (de um perfil ou de todos). A partida em andamento é interrompida. */
export function limpar(perfil = null) {
  for (let i = itens.length - 1; i >= 0; i--) {
    if (perfil && itens[i].perfil !== perfil) continue;
    if (itens[i].estado === "analisando") cancelarAtual = true;
    else itens.splice(i, 1);
  }
  if (!itens.some((x) => x.estado === "analisando")) sessao = { feitas: 0, total: 0 };
  avisar({ tipo: "mudou" });
}

async function processar() {
  if (rodando || !cfg) return;
  rodando = true;
  try {
    while (itens.length && !pausado) {
      const it = itens[0];
      it.estado = "analisando";
      it.progresso = 0;
      cancelarAtual = false;
      avisar({ tipo: "mudou" });
      try {
        const api = it.api || cfg.api;
        const partida = await api(`/api/perfis/${it.perfil}/partidas/${it.id}`);
        const a = await analisarPartida(partida, cfg.profundidade(), (feito, total) => {
          it.progresso = feito / total;
          avisar({ tipo: "progresso", item: it });
        }, () => cancelarAtual);
        await api(`/api/perfis/${it.perfil}/analises/${it.id}`, { method: "PUT", body: a });
        sessao.feitas++;
        cfg.aoTerminar(it.perfil, it.id, { precisao: a.precisao, contagem: a.contagem });
        avisar({ tipo: "terminou", item: it });
      } catch (e) {
        if (e.message !== "cancelado") {
          falharam.add(chave(it.perfil, it.id));
          avisar({ tipo: "erro", item: it, mensagem: e.message });
          if (/Rota não encontrada|Failed to fetch|NetworkError/i.test(e.message)) {
            pausado = true; // problema no servidor: não adianta seguir
          }
        }
      }
      itens.splice(itens.indexOf(it), 1);
      if (!itens.length) avisar({ tipo: "fim", feitas: sessao.feitas });
      avisar({ tipo: "mudou" });
    }
    if (!itens.length) { sessao = { feitas: 0, total: 0 }; pausado = false; }
  } finally {
    rodando = false;
  }
}
