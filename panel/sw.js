/* =====================================================================
   GrúaXpert · App del equipo · service worker
   La versión y la lista de archivos las pone app_version.py con la huella
   de lo publicado. No hay número que recordar.
   ===================================================================== */
const V = "cfcec48a0a";
const CACHE = "gx-app-" + V;
const BASE = [
 "/panel/",
 "/panel/panel.css?v=cd9d7dd3",
 "/cotizacion/doc.css?v=89fb310b",
 "/panel/cotiza.css?v=fc3ee7d7",
 "/cotizacion/cotizacion.js?v=856ff8df",
 "/panel/panel.js?v=9ae0be67",
 "/assets/fonts/pjs-400.woff2",
 "/assets/fonts/pjs-600.woff2",
 "/assets/fonts/pjs-700.woff2",
 "/assets/fonts/pjs-800.woff2",
 "/assets/fonts/bricolage.woff2",
 "/assets/img/logo-240.webp",
 "/assets/img/logo-blanco-480.webp",
 "/assets/img/icono-192.png?v=4",
 "/assets/img/app/maskable-192.png",
 "/assets/img/app/mono-96.png"
];
const ESTADO = "gx-app-estado";

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE)
    .then((c) => c.addAll(BASE.map((u) => new Request(u, { cache: u === "/panel/" ? "reload" : "default" }))))
    .then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys()
    .then((ks) => Promise.all(ks.filter((k) => /^gx-app-[0-9a-f]+$/.test(k) && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

/* La página: primero la red; si tarda más de 4 segundos o no hay señal, la guardada.
   Los archivos con huella y las fuentes: los guardados. Lo del servidor (sesión,
   comandos, fotos de clientes) nunca pasa por aquí. */
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;
  if (e.request.mode === "navigate") {
    if (u.pathname !== "/panel/") return;
    e.respondWith((async () => {
      const red = fetch(e.request).then((r) => { if (!r.ok) throw new Error(r.status); return r; });
      red.catch(() => {});
      const lenta = new Promise((_, no) => setTimeout(() => no(new Error("lenta")), 4000));
      try { return await Promise.race([red, lenta]); }
      catch (_) { return (await caches.match("/panel/", { cacheName: CACHE })) || red; }
    })());
    return;
  }
  const fijo = u.searchParams.has("v") || /^\/assets\/(fonts|img)\//.test(u.pathname);
  if (!fijo) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE), hay = await c.match(e.request);
    if (hay) return hay;
    const r = await fetch(e.request);
    if (r.ok && r.type === "basic") c.put(e.request, r.clone());
    return r;
  })());
});

/* ---- Avisos ---- */
const leer = async () => { try { const r = await (await caches.open(ESTADO)).match("/panel/pendientes"); return r ? +(await r.text()) || 0 : 0; } catch (_) { return 0; } };
const anotar = async (n) => {
  try { await (await caches.open(ESTADO)).put("/panel/pendientes", new Response(String(n))); } catch (_) { /* sin lugar */ }
  try { if (self.navigator.setAppBadge) await (n ? self.navigator.setAppBadge(n) : self.navigator.clearAppBadge()); } catch (_) { /* sin permiso */ }
};
self.addEventListener("push", (e) => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch (_) { d = { c: e.data && e.data.text() }; }
  e.waitUntil((async () => {
    const vent = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    vent.forEach((v) => v.postMessage({ gx: "llego", tipo: d.tipo }));
    if (d.tipo !== "prueba" && d.tipo !== "resumen") await anotar((await leer()) + 1);
    await self.registration.showNotification(d.t || "GrúaXpert", { body: d.c || "", tag: d.k || "gx", lang: "es-MX",
      icon: "/assets/img/app/maskable-192.png", badge: "/assets/img/app/mono-96.png", data: { u: d.u || "/panel/" } });
  })());
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const u = new URL((e.notification.data && e.notification.data.u) || "/panel/", location.origin);
  if (u.origin !== location.origin || !u.pathname.startsWith("/panel/")) return;
  e.waitUntil((async () => {
    const vent = (await self.clients.matchAll({ type: "window", includeUncontrolled: true })).filter((v) => new URL(v.url).pathname === "/panel/");
    const v = vent.find((x) => x.focused) || vent.find((x) => x.visibilityState === "visible") || vent[0];
    if (v) { try { await v.focus(); } catch (_) { /* el sistema no deja traerla al frente */ } v.postMessage({ gx: "ir", h: u.hash }); return; }
    await self.clients.openWindow(u.href);
  })());
});
self.addEventListener("message", (e) => { if (e.data && e.data.gx === "pendientes") e.waitUntil(anotar(+e.data.n || 0)); });
