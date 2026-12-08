// Service worker da Caíssa.
// 1) Notificações: o Android exige um service worker pra mostrar notificação de site/app.
// 2) Isolamento: em hospedagens que não deixam configurar cabeçalhos (como o GitHub Pages),
//    ele mesmo coloca os cabeçalhos que liberam o Stockfish a usar vários núcleos.
//    No Firebase Hosting os cabeçalhos já vêm do firebase.json, e isto não muda nada.
// Não guarda nada em cache.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (ev) => ev.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (ev) => {
  const r = ev.request;
  if (r.cache === "only-if-cached" && r.mode !== "same-origin") return;
  const url = new URL(r.url);
  if (url.origin !== self.location.origin) return;
  // A página de login fica de fora (a janela do Google precisa conversar com ela)
  const pagina = r.mode === "navigate" && !url.pathname.endsWith("entrar.html");
  const motor = url.pathname.includes("/lib/stockfish");
  if (!pagina && !motor) return;
  ev.respondWith((async () => {
    const res = await fetch(r);
    if (!res || res.status === 0 || res.type === "opaque") return res;
    const h = new Headers(res.headers);
    h.set("Cross-Origin-Opener-Policy", "same-origin");
    h.set("Cross-Origin-Embedder-Policy", "require-corp");
    h.set("Cross-Origin-Resource-Policy", "same-origin");
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
  })());
});

// Tocar na notificação abre (ou traz pra frente) a Caíssa
self.addEventListener("notificationclick", (ev) => {
  ev.notification.close();
  const alvo = new URL(ev.notification.data?.url || "./", self.registration.scope).href;
  ev.waitUntil((async () => {
    const abertas = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of abertas) {
      if (c.url.startsWith(self.registration.scope)) { await c.focus(); return; }
    }
    await self.clients.openWindow(alvo);
  })());
});
