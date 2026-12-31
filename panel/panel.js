
(() => {
"use strict";

// ---- Configuración pública (la clave publicable no es secreta) -------
const SB  = "https://ybnkmqvrawbgpimtsese.supabase.co";
const PUB = "sb_publishable_EN3AQB3GdgZYS-jnwKODgA_egpBCMXa";
const WA  = "525659002924";
const SESION = "gx_panel_sesion";

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const mxn = (n) => n == null ? "—" : new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 0 }).format(n);
const fecha = (s, conHora) => {
  if (!s) return "—";
  const d = new Date(s.length === 10 ? s + "T12:00:00" : s);
  const o = { day: "numeric", month: "short" };
  if (d.getFullYear() !== new Date().getFullYear()) o.year = "numeric";
  if (conHora) { o.hour = "numeric"; o.minute = "2-digit"; }
  // La hora no se parte en dos renglones («10:45 / p.m.»).
  return d.toLocaleString("es-MX", o).replace(".", "").replace(/(\d) ([ap])/g, "$1\u00a0$2").replace(/([ap])\. m\./g, "$1.\u00a0m.");
};
// Un folio no se parte en el guion.
const fol = (f) => `<span class="nw">${esc(f)}</span>`;
const hace = (s) => {
  if (!s || isNaN(new Date(s))) return "";
  const m = Math.round((Date.now() - new Date(s)) / 60000);
  if (m < 60) return `hace ${Math.max(m, 1)} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `hace ${h} h`;
  const d = Math.round(h / 24);
  return `hace ${d} día${d === 1 ? "" : "s"}`;
};
const wa = (tel, texto) => {
  const d = String(tel || "").replace(/\D/g, "").slice(-10);
  return d.length === 10 ? `https://wa.me/52${d}?text=${encodeURIComponent(texto || "")}` : null;
};
const FAMILIA = { rough_terrain: "Todo terreno", telescopic: "Telescópica", titan: "Titán",
                  articulated_hiab: "Articulada", carry_deck: "Carry deck" };
const TIPO = { visit_request: "Quiere visitar", looking_for: "Busca una grúa",
               configuration: "No sabe qué grúa", sell_crane: "Quiere vender", unit_interest: "Interés en unidad" };

$("#ayuda-wa").href = `https://wa.me/${WA}?text=${encodeURIComponent("Hola, necesito acceso a mi panel de GrúaXpert.")}`;

// ---- Sesión --------------------------------------------------------
let sesion = null;
try { sesion = JSON.parse(localStorage.getItem(SESION) || "null"); } catch (e) { sesion = null; }
const guardar = (s) => { sesion = s; try { s ? localStorage.setItem(SESION, JSON.stringify(s)) : localStorage.removeItem(SESION); } catch (e) {} if (!s) copiaBorrar(); };

// Toda llamada al servidor pasa por aquí: si no hay red se dice claro y se enseña «Sin señal».
async function pedir(url, o) {
  let r;
  try { r = await fetch(url, o); }
  catch (e) { marcaSenal(false); const x = new Error("Sin señal: no se guardó nada. Vuelve a intentarlo cuando tengas internet."); x.red = true; throw x; }
  if (APP.sinSenal) marcaSenal(true);
  return r;
}
async function auth(grant, body) {
  const r = await pedir(`${SB}/auth/v1/token?grant_type=${grant}`, {
    method: "POST", headers: { apikey: PUB, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.error_code === "invalid_credentials" || j.error === "invalid_grant"
    ? "Correo o contraseña incorrectos." : (j.msg || j.error_description || "No pudimos entrar. Intenta de nuevo."));
    e.fatal = r.status >= 400 && r.status < 500 && r.status !== 429; throw e; }
  return { access: j.access_token, refresh: j.refresh_token, vence: Date.now() + (j.expires_in - 60) * 1000 };
}
async function token() {
  if (!sesion) throw new Error("sin sesión");
  if (Date.now() <= sesion.vence) return sesion.access;
  // 30 dic 2026: con la app y una pestaña abiertas a la vez, las dos renovaban con la misma
  // llave y Supabase cerraba la sesión en ambas. Ahora renueva una y la otra toma la nueva.
  const renovar = async () => {
    let g = null; try { g = JSON.parse(localStorage.getItem(SESION) || "null"); } catch (e) { g = null; }
    if (g) sesion = g;
    if (!sesion) throw new Error("Tu sesión terminó. Vuelve a entrar.");
    if (Date.now() <= sesion.vence) return sesion.access;
    try { guardar(await auth("refresh_token", { refresh_token: sesion.refresh })); }
    catch (e) { if (e.fatal) { guardar(null); throw new Error("Tu sesión terminó. Vuelve a entrar."); } throw e; }
    return sesion.access;
  };
  return navigator.locks ? navigator.locks.request("gx_sesion", renovar) : renovar();
}
async function comando(command, args, llave) {
  if (demo && !esSitio && window.GX_DEMO) return demoComando(command, args);
  const r = await pedir(`${SB}/functions/v1/gx-command`, {
    method: "POST",
    headers: { Authorization: "Bearer " + await token(), "Content-Type": "application/json" },
    body: JSON.stringify(llave ? { command, args: args || {}, idempotency_key: llave } : { command, args: args || {} }) });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401) { guardar(null); throw new Error("Tu sesión terminó. Vuelve a entrar."); }
  if (!r.ok) throw new Error(j.error || "No pudimos cargar tu panel.");
  if (command === "mi_panel" && j.result && j.result.perfil === "interno") copiaGuardar(j.result);
  return j.result;
}

// ---- Vista previa sin sesión (sólo fuera del dominio real) ----------
const demo = new URLSearchParams(location.search).get("demo");
const esSitio = /(^|\.)gruaxpert\.com\.mx$/.test(location.hostname);

// En la vista previa sólo se puede mirar: expedientes y revisiones vienen
// guardados con los datos de prueba; nada se registra.
function demoComando(command, args) {
  const l = (window.GX_DEMO.lecturas || {})[command + ":" + ((args || {}).p_deal_id || (args || {}).p_asset_id || "")];
  if (l) return Promise.resolve(l);
  return Promise.reject(new Error("Vista previa: aquí se puede mirar todo, pero no se guarda nada."));
}

// ---- Flujo ---------------------------------------------------------
function mostrarEntrada(msg) {
  $("#panel").classList.add("oculto");
  $("#entrada").classList.remove("oculto");
  const e = $("#error");
  e.textContent = msg || ""; e.classList.toggle("oculto", !msg);
}
let sinPintar = false;
setInterval(() => { if (!sinPintar || ocupado() || !sesion || !ultimo) return; sinPintar = false; const y = window.scrollY; pintar(ultimo); window.scrollTo(0, y); }, 500);
async function cargar() {
  if (demo && !esSitio && window.GX_DEMO && window.GX_DEMO[demo]) { ultimo = window.GX_DEMO[demo]; return pintar(ultimo); }
  if (!sesion) return mostrarEntrada();
  // Abre con lo último que se cargó en este equipo y se pone al día solo.
  if (!ultimo) { const g = await copiaLeer(); if (g && g.p && g.p.perfil === "interno" && sesion && !ultimo) { APP.hora = g.t; ultimo = g.p; pintar(ultimo); } }
  // 28 dic 2026: tras una acción (marcar un punto, guardar una nota) la página
  // se quedaba en «Cargando…» y volvía hasta arriba. Si ya hay panel pintado
  // se conserva mientras llega el nuevo, y si sigue en la misma pestaña se
  // respeta la altura en la que estaba quien lo usa.
  const pintada = ultimo && !$("#panel").classList.contains("oculto") ? vistaPintada : null, y = window.scrollY;
  if (!pintada) $("#contenido").innerHTML = `<div class="vacio" style="margin-top:20px">Cargando tu panel…</div>`;
  $("#entrada").classList.add("oculto"); $("#panel").classList.remove("oculto");
  try { const nuevo = await comando("mi_panel");
    if (pintada && ocupado() && !vista.expediente && !vista.revision && !document.querySelector(".cajon-fondo")) { ultimo = nuevo; sinPintar = true; return; }
    sinPintar = false;
    ultimo = nuevo;
    if (vista.expediente) await abrirExpediente(vista.expediente);
    else if (vista.revision) await abrirRevision(vista.revision);
    else { pintar(ultimo); if (pintada && pintada === vistaPintada) window.scrollTo(0, y); } }
  catch (err) {
    if (!sesion) return mostrarEntrada(err.message);
    if (pintada && ultimo) { if (!err.red) avisar(err.message); return; }
    quitaArranque();
    $("#contenido").innerHTML = `<div class="vacio" style="margin-top:20px">${esc(err.red ? "No hay señal y todavía no hay nada guardado en este equipo." : err.message)}<br><button type="button" class="btn btn-yl btn-sm" id="reintentar" style="margin-top:14px">Volver a intentar</button></div>`;
    $("#reintentar").addEventListener("click", cargar);
  }
}
$("#form-entrar").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const b = $("#btn-entrar"); b.disabled = true; b.textContent = "Entrando…";
  try { guardar(await auth("password", { email: $("#correo").value.trim(), password: $("#clave").value })); $("#clave").value = ""; await cargar(); }
  catch (err) { mostrarEntrada(err.message); }
  finally { b.disabled = false; b.textContent = "Entrar"; }
});
// Si algo falla sin que nadie lo atienda, se dice; antes el botón simplemente no hacía nada.
addEventListener("unhandledrejection", (e) => { const m = e.reason && e.reason.message; if (m && sesion && !/^(AbortError|ResizeObserver)/.test(m)) avisar(m); });
$("#btn-campana").addEventListener("click", () => irA("alertas"));
$("#btn-mas").addEventListener("click", () => ACCIONES.mas());
$("#btn-buscar").addEventListener("click", () => { const i = $("#busca-global"), si = document.body.classList.toggle("busca"); if (!i) return; if (si) { scrollTo({ top: 0 }); i.focus(); } else { i.value = ""; $("#busca-res").classList.add("oculto"); } });
$("#btn-salir").addEventListener("click", async () => { if (demo) { location.search = ""; return; } await salir(); mostrarEntrada(); });
$("#btn-recargar").addEventListener("click", cargar);

// ---- Pintado común -------------------------------------------------
let ultimo = null;
const vista = { pestana: "bandeja", expediente: null, revision: null };
let vistaPintada = null;
const PERFIL = { interno: "Equipo GrúaXpert", vendedor: "Vendes con nosotros", comprador: "Compras con nosotros", inspector: "Inspección" };
function pintar(p) {
  $("#entrada").classList.add("oculto"); $("#panel").classList.remove("oculto");
  $("#quien-nombre").textContent = p.nombre || "";
  $("#quien-perfil").textContent = PERFIL[p.perfil] || "";
  $("#aviso-prueba").classList.toggle("oculto", !p.prueba);
  const v = { interno: vInterno, vendedor: vVendedor, comprador: vComprador, inspector: vInspector }[p.perfil];
  $("#contenido").innerHTML = v ? v(p.datos || {}, p) : `<div class="vacio">Tu cuenta no tiene panel asignado.</div>`;
  document.body.classList.toggle("app-interno", p.perfil === "interno");
  $("#btn-firma").classList.toggle("oculto", p.perfil !== "interno");
  if (p.perfil === "interno") { $("#btn-firma").textContent = "Atiende: " + firma(); activarApp(); }
  // 14 nov 2026: este navegador es del equipo; el sitio deja de contar
  // sus clics como conversión de Ads (ver conversion() en site.js).
  if (p.perfil === "interno") { try { localStorage.setItem("gx_interno", "1"); } catch (e) {} }
  vistaPintada = p.perfil + "|" + vista.pestana;
  // En celular las pestañas de la sección se recorren de lado: la activa debe quedar a la vista.
  document.querySelectorAll('.subt [aria-current="true"]').forEach((b) => { const c = b.parentElement;
    if (c.scrollWidth > c.clientWidth + 2) c.scrollLeft = Math.max(0, c.scrollLeft + b.getBoundingClientRect().left - c.getBoundingClientRect().left - (c.clientWidth - b.offsetWidth) / 2); });
  activarAcciones();
  if (p.perfil === "interno") fotosArchivo();
  if (p.perfil === "interno" && vista.unidad) abrirUnidad(vista.unidad);
}
// Con volumen (decenas de interesados) cada pestaña larga lleva buscador y
// enseña doce; «Ver todos» o buscar muestran el resto.
const LISTA_CORTA = 12;
function activarListas() {
  document.querySelectorAll("#contenido section[data-panel]").forEach((sec) => {
    const tarjetas = [...sec.querySelectorAll(":scope > .rejilla > article")];
    if (tarjetas.length <= LISTA_CORTA) return;
    const cab = document.createElement("div"); cab.className = "lista-cab";
    cab.innerHTML = `<label class="campo lista-busca"><span>Buscar en ${tarjetas.length}</span>
      <input type="search" placeholder="Nombre, empresa, unidad o folio" autocomplete="off"></label>
      <button class="btn btn-cl btn-sm lista-todos" type="button">Ver los ${tarjetas.length}</button>`;
    sec.prepend(cab);
    const input = cab.querySelector("input"), todos = cab.querySelector(".lista-todos");
    let abierta = false;
    const aplicar = () => {
      const q = input.value.trim().toLowerCase();
      tarjetas.forEach((t, i) => t.classList.toggle("oculto",
        q ? !t.textContent.toLowerCase().includes(q) : (!abierta && i >= LISTA_CORTA)));
      todos.classList.toggle("oculto", abierta || Boolean(q));
    };
    input.addEventListener("input", aplicar);
    todos.addEventListener("click", () => { abierta = true; aplicar(); });
    aplicar();
  });
}
// El primer nombre, sin el título («Ing.», «Lic.»): «Hola, Adriana.»
const primerNombre = (n) => { const p = String(n || "").trim().split(/\s+/); return (p.length > 1 && /\.$/.test(p[0]) ? p[1] : p[0]).replace(/\.$/, ""); };
// El paso de «ahora» es el siguiente al último hecho. Un paso anterior que
// sigue sin hacerse (p. ej. documentos de una grúa ya publicada en vitrina)
// dice «Falta», no se marca como el actual.
function ruta(pasos) {
  let ult = -1; pasos.forEach((x, k) => { if (x.listo) ult = k; });
  const i = pasos.findIndex((x, k) => !x.listo && k > ult);
  return `<ol class="ruta">${pasos.map((x, k) =>
    `<li class="${x.listo ? "listo" : k === i ? "ahora" : k < ult ? "falta" : ""}"><span class="pt">${x.listo ? "✓" : k + 1}</span>${esc(x.paso)}</li>`).join("")}</ol>`;
}
function ayudaFinal(texto) {
  return `<section class="pie-ayuda"><div class="oscura"><div><h3>¿Dudas? Te contestamos hoy.</h3>
    <p style="margin-top:6px">Escríbenos por WhatsApp y te atiende una persona del equipo.</p></div>
    <a class="btn btn-yl" href="https://wa.me/${WA}?text=${encodeURIComponent(texto)}"><svg><use href="#i-wa"/></svg>Escribir por WhatsApp</a></div></section>`;
}

// ---- Ilustración de cada tipo de grúa -------------------------------
// La misma pieza que build.py dibuja en el sitio (ilustracion()): volumen
// con luz arriba a la izquierda, rines con birlos y gancho con su bloque.
// Cada llamada usa ids propios para sus degradados.
let iluN = 0;
const ILU_TIPO = { articulated_hiab: "articulada", titan: "titan", telescopic: "telescopica", rough_terrain: "todo_terreno", carry_deck: "carry_deck" };
function ilu(fam) {
  const k = "p" + (++iluN), f = ILU_TIPO[fam] || fam;
  const C = `url(#${k}c)`, S = `url(#${k}s)`, V = `url(#${k}v)`, Y = `url(#${k}y)`;
  const R = (x, y, w, h, rx, col) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${col}"/>`;
  const brillo = (x, y, w) => `<rect x="${x}" y="${y}" width="${w}" height="2" rx="1" fill="#fff" fill-opacity=".9"/>`;
  const L = (x1, y1, x2, y2, col, w) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${col}" stroke-width="${w}" stroke-linecap="round"/>`;
  const pluma = (x1, y1, x2, y2, w) => L(x1, y1, x2, y2, S, w + 2) + L(x1, y1 - 1, x2, y2 - 1, C, w) + L(x1, y1 - w / 2 + 1.5, x2, y2 - w / 2 + 1.5, "#fff", 1.2);
  const rueda = (x, y, r) => {
    let b = "";
    for (let i = 0; i < 5; i++) b += `<circle cx="${(x + Math.cos(i * 1.2566 - 1.57) * r * .28).toFixed(1)}" cy="${(y + Math.sin(i * 1.2566 - 1.57) * r * .28).toFixed(1)}" r="${(r * .06).toFixed(1)}" fill="#7D8DA8"/>`;
    return `<circle cx="${x}" cy="${y}" r="${r}" fill="url(#${k}r)"/><circle cx="${x}" cy="${y}" r="${(r * .5).toFixed(1)}" fill="#E2E9F4"/>`
      + `<circle cx="${x}" cy="${y}" r="${(r * .5).toFixed(1)}" fill="none" stroke="#B9C7DD" stroke-width="1.5"/>${b}<circle cx="${x}" cy="${y}" r="${(r * .14).toFixed(1)}" fill="#9AA9C2"/>`;
  };
  const gancho = (x, y1, y2) => L(x - 1.5, y1, x - 1.5, y2, "#C9D4E6", 1.2) + L(x + 1.5, y1, x + 1.5, y2, "#C9D4E6", 1.2) + R(x - 6, y2, 12, 9, 3, Y)
    + `<path d="M${x} ${y2 + 9} v4 a4 4 0 1 0 4 4" fill="none" stroke="#C9D4E6" stroke-width="2.4" stroke-linecap="round"/>`;
  const ventana = (x, y, w, h) => R(x, y, w, h, 4, V) + `<path d="M${x + 3} ${y + h - 3} L${(x + w * .55).toFixed(1)} ${y + 3}" stroke="#fff" stroke-opacity=".45" stroke-width="3" stroke-linecap="round"/>`;
  const faro = (x, y) => R(x, y, 5, 4, 1.5, Y);
  const g = ({
    articulada: () => R(26, 97, 188, 13, 5, S) + R(26, 60, 46, 44, 10, C) + brillo(32, 62, 30) + ventana(47, 67, 20, 17) + faro(26, 92) + R(78, 85, 136, 15, 5, C) + brillo(84, 86, 120) + R(80, 56, 14, 34, 5, S) + L(97, 80, 123, 51, "#9AAAC4", 4.5) + pluma(87, 62, 145, 28, 10) + pluma(145, 28, 191, 52, 8) + `<circle cx="145" cy="28" r="5.5" fill="#E2E9F4" stroke="#B9C7DD" stroke-width="2"/>` + gancho(191, 55, 70) + rueda(52, 114, 14) + rueda(150, 114, 14) + rueda(184, 114, 14),
    titan: () => R(22, 99, 198, 12, 5, S) + R(22, 79, 34, 25, 8, C) + R(46, 54, 36, 50, 9, C) + brillo(51, 56, 26) + ventana(55, 62, 20, 18) + faro(22, 96) + R(146, 74, 48, 28, 7, C) + brillo(150, 76, 40) + pluma(196, 84, 76, 44, 13) + pluma(76, 44, 40, 32, 8) + gancho(40, 35, 52) + rueda(46, 116, 14) + rueda(152, 116, 14) + rueda(186, 116, 14),
    telescopica: () => R(20, 88, 200, 21, 8, C) + brillo(28, 89, 184) + R(20, 69, 36, 23, 7, C) + ventana(28, 74, 19, 12) + R(116, 63, 64, 27, 8, S) + R(92, 58, 30, 32, 7, C) + ventana(97, 63, 17, 14) + pluma(172, 74, 142, 34, 15) + pluma(142, 34, 120, 8, 10) + gancho(120, 11, 36) + R(14, 106, 20, 6, 2, S) + R(206, 106, 20, 6, 2, S) + rueda(52, 117, 12.5) + rueda(84, 117, 12.5) + rueda(160, 117, 12.5) + rueda(192, 117, 12.5),
    todo_terreno: () => R(36, 77, 168, 30, 12, C) + brillo(44, 78, 150) + R(56, 50, 34, 32, 8, C) + ventana(62, 56, 20, 16) + R(108, 57, 64, 25, 8, S) + pluma(162, 66, 62, 24, 14) + pluma(62, 24, 38, 16, 8) + gancho(38, 19, 40) + rueda(72, 110, 21) + rueda(170, 110, 21),
    carry_deck: () => R(40, 91, 160, 16, 7, C) + brillo(46, 92, 148) + R(100, 73, 46, 21, 8, S) + R(150, 72, 30, 22, 7, C) + L(154, 72, 176, 56, "#9AAAC4", 4) + pluma(126, 80, 66, 38, 11) + gancho(66, 41, 62) + faro(195, 96) + rueda(68, 115, 11.5) + rueda(172, 115, 11.5),
  }[f] || (() => ""))();
  if (!g) return "";
  return `<svg class="ilu" viewBox="0 0 240 150" aria-hidden="true" focusable="false"><defs>`
    + `<linearGradient id="${k}c" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#DCE5F4"/></linearGradient>`
    + `<linearGradient id="${k}s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#E9EFF8"/><stop offset="1" stop-color="#B9C7DD"/></linearGradient>`
    + `<linearGradient id="${k}v" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7FA6D9"/><stop offset=".55" stop-color="#2B4E80"/><stop offset="1" stop-color="#1A3459"/></linearGradient>`
    + `<radialGradient id="${k}r" cx=".5" cy=".5" r=".5"><stop offset=".55" stop-color="#1A2740"/><stop offset="1" stop-color="#0B1426"/></radialGradient>`
    + `<radialGradient id="${k}o" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#000" stop-opacity=".3"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>`
    + `<linearGradient id="${k}y" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFE45C"/><stop offset="1" stop-color="#E8B800"/></linearGradient></defs>`
    + `<ellipse cx="120" cy="134" rx="112" ry="9" fill="url(#${k}o)"/>${g}</svg>`;
}
// Anillo de avance: cuántos pasos lleva de cuántos.
function anillo(hechos, total, texto) {
  const c = 2 * Math.PI * 26, p = total ? Math.min(1, hechos / total) : 0;
  return `<span class="anillo" role="img" aria-label="${hechos} de ${total}"><svg viewBox="0 0 64 64" aria-hidden="true">
    <circle cx="32" cy="32" r="26" fill="none" stroke="#E9EDF5" stroke-width="6"/>
    <circle class="anillo-v" cx="32" cy="32" r="26" fill="none" stroke="var(--f2,#1F55BE)" stroke-width="6" stroke-linecap="round"
      stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${(c * (1 - p)).toFixed(1)}" transform="rotate(-90 32 32)" style="--total:${c.toFixed(1)}"/></svg>
    <b>${hechos}/${total}</b>${texto ? `<small>${texto}</small>` : ""}</span>`;
}
// Cabecera de color de una grúa: nombre, avance y su ilustración.
function heroe({ pre, titulo, meta, chip, fam, hechos, total, texto }) {
  return `<div class="cab heroe"><div class="heroe-t"><p class="pre">${pre}</p><h3>${titulo}</h3>${meta ? `<p class="meta">${meta}</p>` : ""}</div>
    ${total ? anillo(hechos, total, texto) : ""}
    <div class="heroe-pie">${chip || ""}<span class="heroe-ilu">${ilu(fam)}</span></div></div>`;
}
const conf = (ic, c, t, d) => `<div><span class="ic ${c}"><svg><use href="#${ic}"/></svg></span><b>${t}</b>${d}</div>`;

// ---- Comprador -----------------------------------------------------
// Estrategia: seguridad. Que vea que cada paso está cubierto, cuánto
// lleva y cuánto falta, y que lo que le toca hacer lo hace aquí mismo:
// declarar el uso, mandar su comprobante y reportar una falla por escrito.
function vComprador(d, p) {
  const compras = d.compras || [], sol = d.solicitudes || [];
  const activa = compras.find((c) => c.etapa !== "concluida");
  let h = `<section class="saludo aparece"><h1>Hola, ${esc(primerNombre(p.nombre))}.</h1>
    <p>${compras.length ? "Aquí ves cada paso de tu compra y haces lo que te toca: declarar el uso, mandar comprobantes y reportar cualquier detalle." : "Aquí verás tus solicitudes y, cuando apartes una grúa, cada paso de tu compra."}</p></section>
    <div class="confianza aparece">
      ${conf("i-escudo", "", "Te vende GrúaXpert", "Una sola empresa te vende, te factura y responde.")}
      ${conf("i-lupa", "vi", "Revisada antes de pagar", "Inspección completa y papeles en regla.")}
      ${conf("i-reloj", "ve", "Garantía de 30 días", "Desde el día de la entrega.")}
      ${conf("i-recibo", "na", "Tu dinero, documentado", "Cada pago con su comprobante.")}
    </div>`;
  if (compras.length) {
    h += `<section class="sec"><h2>Tus compras</h2><div class="rejilla">`;
    for (const c of compras) {
      const uso = c.uso || {}, pagos = c.pagos_reportados || [], reps = c.reportes || [];
      const acc = [];
      if (uso.puede_declarar) acc.push(`<button class="btn ${uso.valor ? "btn-cl" : "btn-yl"} btn-sm" data-accion="c_uso" data-id="${c.id}">${uso.valor ? "Cambiar uso declarado" : "Declarar el uso"}</button>`);
      if (c.etapa !== "garantia" && c.etapa !== "concluida") acc.push(`<button class="btn btn-cl btn-sm" data-accion="c_pago" data-id="${c.id}">Mandar comprobante de pago</button>`);
      if (!c.constancia || c.constancia.estado === "rechazado") acc.push(`<button class="btn btn-cl btn-sm" data-accion="c_constancia" data-id="${c.id}">Mandar constancia fiscal</button>`);
      if (c.puede_reportar) acc.push(`<button class="btn ${c.etapa === "garantia" ? "btn-yl" : "btn-cl"} btn-sm" data-accion="c_falla" data-id="${c.id}">Reportar una falla</button>`);
      const cp = c.pasos || [];
      h += `<article class="oscura aparece" data-fam="${esc(c.familia || "")}"><div class="dos"><div>
        ${heroe({ pre: `${esc(FAMILIA[c.familia] || "Grúa")} · ${esc(c.ciudad || "")}`, titulo: esc(c.nombre_unidad), meta: `Operación ${fol(c.folio)}`,
          chip: `<span class="chip yl">${esc(etapaComprador(c.etapa))}</span>`, fam: c.familia, hechos: cp.filter((x) => x.listo).length, total: cp.length, texto: "pasos" })}
        <div class="cifras">
          <div class="cifra grande"><small>${c.saldo > 0 ? "Saldo por pagar" : "Pagada"}</small><b>${c.saldo > 0 ? mxn(c.saldo) : mxn(c.precio)}</b></div>
          <div class="cifra"><small>Precio</small><b>${mxn(c.precio)}</b></div>
          <div class="cifra"><small>${c.apartado_devuelto > 0 ? "Apartado devuelto" : "Apartado"}</small><b>${mxn(c.apartado_devuelto > 0 ? c.apartado_devuelto : c.apartado)}</b></div>
        </div>
        <p class="siguiente">${esc(c.siguiente)}</p>
        ${c.garantia_hasta ? `<p class="siguiente" style="margin-top:8px">Garantía vigente hasta el <b>${fecha(c.garantia_hasta)}</b>.</p>` : ""}
        ${acc.length ? `<div class="barra-acciones">${acc.join("")}</div>` : ""}
      </div><div>${ruta(c.pasos || [])}</div></div></article>`;
      // Lo que ya hizo y en qué va cada cosa
      const filas = [];
      if (c.uso) filas.push(fila("Uso declarado", uso.valor ? esc(uso.texto) : "Todavía no lo declaras. Lo necesitamos antes de comprarle la grúa al vendedor.",
        uso.valor ? `<span class="chip ok">Declarado</span>` : `<span class="chip yl">Pendiente</span>`));
      for (const x of pagos) filas.push(fila(`Comprobante ${x.concepto === "apartado" ? "del apartado" : "de pago"} · ${mxn(x.monto)}`,
        x.estado === "rechazado" ? `<span class="motivo">${esc(x.motivo)}</span>` : x.estado === "aceptado" ? "Lo vimos en el banco; se refleja en tu saldo al registrarlo." : `Enviado ${fecha(x.fecha)}`, chipArchivo(x.estado, "Visto en el banco")));
      if (c.constancia) filas.push(fila("Constancia de situación fiscal",
        c.constancia.estado === "rechazado" ? `<span class="motivo">${esc(c.constancia.motivo)}</span>` : `Enviada ${fecha(c.constancia.fecha)}`, chipArchivo(c.constancia.estado, "Aceptada")));
      for (const r of reps) filas.push(fila(`Reporte ${fol(r.folio)} · ${esc(TIPO_FALLA[r.tipo] ? TIPO_FALLA[r.tipo].t : "Falla")}`,
        `Avisado el ${fecha(r.fecha, true)}${r.fotos ? ` · ${r.fotos} foto${r.fotos > 1 ? "s" : ""}` : ""}`,
        `<span class="chip ${r.estado === "Cerrado" ? "ok" : "yl"}">${esc(r.estado)}</span>${r.estado !== "Cerrado" ? `<button class="btn btn-cl btn-sm" data-accion="c_fotos" data-id="${r.id}">Agregar fotos</button>` : ""}`));
      if (filas.length) h += `<div class="pieza aparece"><p class="pre">Lo que nos has mandado</p><div class="lista">${filas.join("")}</div></div>`;
      if ((c.documentos || []).length) {
        h += `<div class="pieza aparece"><p class="pre">Documentos de tu grúa</p><div class="lista">${c.documentos.map((x) =>
          `<div class="fila"><div class="t"><b>${esc(x.documento)}</b><span>Disponible${x.disponible_hasta ? " hasta el " + fecha(x.disponible_hasta) : ""}</span></div>
           <a class="btn btn-cl btn-sm" href="https://wa.me/${WA}?text=${encodeURIComponent(`Hola, quiero el documento «${x.documento}» de la operación ${c.folio}.`)}">Pedir</a></div>`).join("")}</div></div>`;
      }
    }
    h += `</div></section>`;
  }
  if (sol.length) {
    h += `<section class="sec"><h2>Tus solicitudes</h2><div class="rejilla r2">${sol.map((s) => {
      // Con la compra en curso (o cerrada) la visita ya no se mueve.
      const v = /Compra en curso|Cerrada/.test(s.estado || "") ? null : s.visita, acc = [];
      if (v && v.puede_confirmar && !v.confirmada) acc.push(`<button class="btn btn-yl btn-sm" data-accion="c_visita_si" data-id="${s.id}">Confirmo mi visita</button>`);
      if (v && v.puede_mover && !v.otra_fecha_pedida) acc.push(`<button class="btn btn-cl btn-sm" data-accion="c_visita_otra" data-id="${s.id}">Necesito otra fecha</button>`);
      return `<div class="tarjeta aparece"><div class="arriba"><div><h4>${esc(s.nombre_unidad || TIPO[s.tipo] || "Solicitud")}</h4>
        <p class="sub">${esc(TIPO[s.tipo] || "")}${s.ciudad ? " · " + esc(s.ciudad) : ""} · ${fecha(s.creada)}</p></div>
        <span class="chip">${esc(s.estado)}</span></div>
        ${v ? `<div class="datos"><span class="chip ${v.estado === "Agendada" ? "yl" : v.estado === "Realizada" ? "ok" : ""}">Visita: ${esc(v.estado)}${v.fecha ? " · " + fecha(v.fecha, true) : ""}</span>
          ${v.confirmada ? `<span class="chip ok">Confirmaste</span>` : ""}${v.otra_fecha_pedida ? `<span class="chip yl">Pediste otra fecha</span>` : ""}</div>` : ""}
        ${acc.length ? `<div class="acciones">${acc.join("")}</div>` : ""}
      </div>`; }).join("")}</div></section>`;
  }
  if ((d.ofertas || []).length) {
    h += `<section class="sec"><h2>Tus ofertas</h2><div class="pieza"><div class="lista">${d.ofertas.map((o) => `
      <div class="fila"><div class="t"><b>${esc(o.nombre_unidad)}</b><span>${fecha(o.fecha)}</span></div>
      <div style="text-align:right"><div class="monto">${mxn(o.monto)}</div><span class="chip ${o.estado === "Aceptada" ? "ok" : ""}">${esc(o.estado)}</span></div></div>`).join("")}</div></div></section>`;
  }
  if (!compras.length && !sol.length) h += `<div class="vacio sec">Todavía no tienes solicitudes. <a href="/gruas/">Ver grúas disponibles</a></div>`;
  h += misAvisos(d.avisos);
  return h + ayudaFinal(activa ? `Hola, tengo una duda sobre mi compra ${activa.folio}.` : "Hola, tengo una duda sobre mi solicitud.");
}
const etapaComprador = (e) => ({ apartada: "Apartada", papeles: "Revisión y papeles", pago: "Pago",
  entrega: "Entrega", garantia: "En garantía", concluida: "Concluida" }[e] || e);
// Unidades a la venta que le sirven a quien escribió «Busco una grúa».
function coincidencias(x) {
  if (x.tipo !== "looking_for") return "";
  const co = x.coincidencias || [], bu = x.busca || {};
  const pide = [FAMILIA[bu.familia] || bu.familia, bu.capacidad ? bu.capacidad + (/(t|ton|toneladas?)\s*$/i.test(bu.capacidad) ? "" : " t") : "", bu.ciudad].filter(Boolean).join(" · ");
  if (!co.length) return `<div class="datos">${pide ? `<span class="chip">Busca: ${esc(pide)}</span>` : ""}<span class="chip">Ninguna a la venta le sirve hoy</span></div>`;
  return `<div class="datos"><span class="chip">Busca: ${esc(pide)}</span><span class="chip ok">Tenemos ${co.length} que le ${co.length === 1 ? "sirve" : "sirven"}</span></div>
    <div class="lista">${co.slice(0, 3).map((c) => fila(esc(c.nombre), `Folio ${fol(c.folio)}${c.ciudad ? " · " + esc(c.ciudad) : ""}`,
      `<span class="monto">${mxn(c.precio)}</span>`)).join("")}</div>`;
}
const fila = (titulo, detalle, derecha) => `<div class="fila"><div class="t"><b>${titulo}</b><span>${detalle}</span></div><div class="acc">${derecha || ""}</div></div>`;
const chipArchivo = (e, ok) => e === "aceptado" ? `<span class="chip ok">${ok}</span>` : e === "rechazado" ? `<span class="chip alta">Revisa el motivo</span>` : `<span class="chip">En revisión</span>`;

// ---- Vendedor ------------------------------------------------------
// Estrategia: avance y certeza de cobro. Lo primero que ve es en qué va
// su grúa y lo que va a recibir; lo que falta lo resuelve aquí mismo
// (subir documentos, confirmar que sigue disponible, decir dónde se ve).
function vVendedor(d, p) {
  const us = d.unidades || [];
  let h = `<section class="saludo aparece"><h1>Hola, ${esc(primerNombre(p.nombre))}.</h1>
    <p>Así va tu grúa con nosotros. Lo que nos falta lo mandas aquí mismo.</p></section>
    <div class="confianza aparece">
      ${conf("i-etiqueta", "", "Precio acordado", "Lo que recibes queda firmado desde el inicio.")}
      ${conf("i-persona", "vi", "Tú no atiendes curiosos", "Nosotros filtramos y mostramos la grúa.")}
      ${conf("i-recibo", "ve", "Pago documentado", "Con factura y fecha de cada movimiento.")}
      ${conf("i-campana", "na", "Siempre informado", "Cada avance queda en tu panel.")}
    </div>`;
  if (!us.length) return h + `<div class="vacio sec">Todavía no hay grúas registradas a tu nombre.</div>` + ayudaFinal("Hola, quiero vender mi grúa con GrúaXpert.");
  h += `<section class="sec"><h2>${us.length === 1 ? "Tu grúa" : "Tus grúas"}</h2><div class="rejilla">`;
  for (const u of us) {
    const docs = u.documentos || [], obs = (u.revision && u.revision.observaciones) || [], conf = u.confirmacion, vl = u.visitas_lugar;
    const acc = [];
    if (u.puede_confirmar) acc.push(`<button class="btn ${conf && diasDesde(conf.fecha) < 30 ? "btn-cl" : "btn-yl"} btn-sm" data-accion="v_confirmar" data-id="${u.id}">¿Sigue disponible?</button>`);
    if (u.puede_confirmar) acc.push(`<button class="btn btn-cl btn-sm" data-accion="v_horario" data-id="${u.id}">${vl ? "Cambiar lugar y horario" : "Lugar y horario para visitas"}</button>`);
    const up = u.pasos || [];
    h += `<article class="oscura aparece" data-fam="${esc(u.familia || "")}"><div class="dos"><div>
      ${heroe({ pre: `${esc(FAMILIA[u.familia] || "Grúa")} · ${esc(u.ciudad || "")}`, titulo: esc(u.nombre), meta: `Folio ${fol(u.folio)}`,
        chip: `<span class="chip yl">${esc(etapaVendedor(u.etapa))}</span>`, fam: u.familia, hechos: up.filter((x) => x.listo).length, total: up.length, texto: "pasos" })}
      <div class="cifras">
        <div class="cifra grande"><small>${u.pago ? "Te pagamos" : "Lo que recibes"}</small>${u.pago ? `<b>${mxn(u.pago.monto)}</b>` : u.recibes ? `<b>${mxn(u.recibes)}</b>` : `<b class="suave">Lo fijamos tras la revisión</b>`}</div>
        <div class="cifra"><small>Interesados</small><b>${u.interes ? u.interes.personas : 0}</b></div>
        <div class="cifra"><small>Visitas</small><b>${u.interes ? u.interes.visitas : 0}</b></div>
      </div>
      <p class="siguiente">${esc(u.siguiente)}</p>
      ${u.pago && u.pago.retencion ? `<p class="siguiente" style="margin-top:8px">Retención de ${mxn(u.pago.retencion)}: se libera el <b>${fecha(u.pago.retencion_libera)}</b>, al cerrar la garantía.</p>` : ""}
      ${conf || vl ? `<div class="estado-mini">${conf ? `<span class="chip ${conf.estado === "disponible" ? "ok" : "yl"}">${conf.estado === "disponible" ? "Confirmaste que sigue disponible" : conf.estado === "con_cambios" ? "Avisaste cambios" : "Avisaste que ya no está disponible"} · ${hace(conf.fecha)}</span>` : ""}
        ${vl ? `<span class="chip">Se muestra en ${esc(vl.lugar)} · ${esc(vl.horario)}</span>` : ""}</div>` : ""}
      ${acc.length ? `<div class="barra-acciones">${acc.join("")}</div>` : ""}
    </div><div>${ruta(u.pasos || [])}</div></div></article>`;
    const oblig = docs.filter((x) => x.obligatorio), opc = docs.filter((x) => !x.obligatorio);
    const faltan = oblig.filter((x) => x.puede_subir && x.estado !== "approved" && x.estado !== "received" && x.estado !== "under_review").length;
    const docFila = (x) => fila(esc(x.documento),
      x.motivo ? `<span class="motivo">${esc(x.texto)}: ${esc(x.motivo)}</span>` : esc(x.texto),
      x.estado === "approved" ? `<span class="casilla ok" aria-label="Aprobado"></span>`
      : x.puede_subir && x.estado !== "received" && x.estado !== "under_review"
        ? `<button class="btn ${x.obligatorio ? "btn-yl" : "btn-cl"} btn-sm" data-accion="v_doc" data-id="${u.id}" data-clase="${esc(x.clave)}">Subir</button>`
        : `<span class="casilla"></span>`);
    if (oblig.length) {
      h += `<div class="pieza aparece"><div class="cab"><div><p class="pre">Documentos de ${esc(u.nombre)}</p>
        <h3 style="margin-top:4px;font-size:20px">${faltan ? `Te falta${faltan > 1 ? "n" : ""} ${faltan} documento${faltan > 1 ? "s" : ""}` : "Lo tuyo está completo"}</h3></div></div>
        <div class="lista">${oblig.map(docFila).join("")}</div>
        ${opc.length ? `<p class="pre" style="margin-top:18px">Opcionales que ayudan a vender</p><div class="lista">${opc.map(docFila).join("")}</div>` : ""}
        <p class="nota" style="margin-top:12px;font-size:13.5px;color:var(--tinta-3)">Foto clara o PDF. Si prefieres, también nos los puedes mandar por <a href="https://wa.me/${WA}?text=${encodeURIComponent(`Hola, les mando documentos de mi grúa ${u.folio}.`)}">WhatsApp</a>.</p></div>`;
    }
    if (obs.length) {
      h += `<div class="pieza aparece"><p class="pre">Lo que vimos en la revisión</p><div class="lista">${obs.map((o) =>
        `<div class="fila"><div class="t"><b>${esc(o.texto)}</b><span>${o.bloquea ? "Hay que resolverlo antes de la entrega" : "Se informa al comprador; no frena la venta"}</span></div></div>`).join("")}</div></div>`;
    }
  }
  return h + `</div></section>` + misAvisos(d.avisos) + ayudaFinal("Hola, tengo una duda sobre la venta de mi grúa.");
}
const etapaVendedor = (e) => ({ documentos: "Documentos", revision: "Revisión", publicada: "A la venta", pausada: "Fuera de venta",
  apartada: "Apartada", vendida: "Vendida", pagada: "Pagada" }[e] || e);
// Lo que le hemos avisado: el mismo texto que le llegó por correo o WhatsApp.
function misAvisos(av) {
  if (!(av || []).length) return "";
  return `<section class="sec"><h2>Tus avisos</h2><div class="pieza"><div class="lista">${av.slice(0, 8).map((m) =>
    fila(esc(m.asunto), `${esc(String(m.texto || "").split(/\n\n/)[0])} · ${fecha(m.fecha, true)}`, "")).join("")}</div></div></section>`;
}
const diasDesde = (f) => (Date.now() - new Date(f)) / 864e5;

// ---- Interno -------------------------------------------------------
// Estrategia: que nada se quede sin contestar. Primero lo urgente,
// luego cada frente en su pestaña. Cada tarjeta trae su siguiente
// acción; la base valida todo y responde en lenguaje claro.
function vInterno(d, p) {
  if (!vista.elegida || !SECCIONES[vista.pestana]) vista.pestana = "hoy";
  vista.pestana = real(vista.pestana);
  const oc = (k) => k === vista.pestana ? "" : " oculto";
  return armarApp(seccionHoy(d, p, oc("hoy")) + secBandeja(d, oc("bandeja")) + secInteresados(d, oc("interesados")) + secUnidades(d, oc("unidades")) + seccionTablero(d, oc("tablero")) + secRecepcion(d, oc("recepcion"))
    + secOfertas(d, oc("ofertas")) + secOperaciones(d, oc("operaciones")) + seccionResultados(d, oc("resultados")), conteos(d));
}
// Detalle de la unidad en el expediente: precio, documentos, revisión, publicación y todas sus acciones.
function detalleUnidad(u, d) {
  return `    <article class="tarjeta det">${datosX([["Estado", `${esc(estadoU(u, rcDe(u.id)))}${["published", "reserved"].includes(u.publicacion) && u.nivel ? `, ficha ${u.nivel === "revisada" ? "revisada en sitio" : "en vitrina"}` : ""}`], ["Documentos", u.documentos_pendientes ? est(`Faltan ${u.documentos_pendientes}`, "r") : "Completos"],
        ["Revisión en sitio", u.inspeccion_vigente_hasta ? "Vigente al " + fecha(u.inspeccion_vigente_hasta) : u.revision ? `${fol(u.revision.folio)}, ${esc(estadoRevision(u.revision))}` : "Sin hacer"], ["Hallazgos", u.revision && u.revision.bloqueantes ? est(`${u.revision.bloqueantes} bloquean la venta`, "r") : u.hallazgos_abiertos ? pl(u.hallazgos_abiertos, "observación", "observaciones") : ""],
        ["El vendedor confirmó", u.publicacion === "published" ? (u.confirmacion ? `${u.confirmacion.estado === "disponible" ? "Sigue disponible" : "Avisó cambios"}, ${hace(u.confirmacion.fecha)}` : est("Todavía no", "a")) : ""], ["Se muestra en", u.visitas_lugar ? `${esc(u.visitas_lugar.lugar)}${u.visitas_lugar.telefono ? ", " + esc(u.visitas_lugar.telefono) : ""}` : ""],
        ["Excepción al mínimo", u.excepcion ? `${mxn(u.excepcion.minimo)}: ${esc(u.excepcion.motivo)}` : ""], ["Publicación pedida", u.solicitud ? `${esc(u.solicitud.por || "El equipo")}. ${u.solicitud.falta ? "Falta: " + esc(u.solicitud.falta) : "Todo listo"}` : ""], ["Pidió pasar a revisada", u.revisada_pedida ? `${esc(u.revisada_pedida.por || "El equipo")}${u.revisada_pedida.puedo_aprobar ? "" : "; la aprueba otra persona de Dirección"}` : ""]])}
      <div class="acciones">
        ${u.puede_programar ? `<button class="btn ${u.revision ? "btn-cl" : "btn-yl"} btn-sm" data-accion="programar" data-id="${u.id}">${u.revision ? "Programar otra revisión" : "Programar revisión"}</button>` : ""}
        ${u.revision && u.revision.enviada ? `<button class="btn btn-cl btn-sm" data-accion="ver_revision" data-id="${u.id}">Ver revisión</button>` : ""}
        ${u.revision && !u.revision.enviada && ["scheduled", "in_progress", "draft"].includes(u.revision.estado) ? `<button class="btn btn-cl btn-sm" data-accion="mover_revision" data-id="${u.id}">Mover o cancelar revisión</button>` : ""}
        ${d.soy_direccion !== false && u.publicacion !== "sold" && u.publicacion !== "reserved" ? `<button class="btn btn-cl btn-sm" data-accion="precio" data-id="${u.id}">Autorizar precio</button>
          <button class="btn btn-cl btn-sm" data-accion="excepcion" data-id="${u.id}">Excepción al mínimo</button>` : ""}
        ${u.puede_pedir ? `<button class="btn btn-cl btn-sm" data-accion="pub_pedir" data-id="${u.id}">Pedir publicación</button>` : ""}
        ${d.soy_direccion !== false && u.publicacion === "published" && u.publicacion_id ? `<button class="btn btn-cl btn-sm" data-accion="pub_quitar" data-id="${u.id}">Quitar de la venta</button>` : ""}
        ${u.solicitud && u.solicitud.puedo_aprobar ? `<button class="btn btn-yl btn-sm" data-accion="pub_aprobar" data-id="${u.id}">Aprobar y publicar</button>
          <button class="btn btn-cl btn-sm" data-accion="pub_rechazar" data-id="${u.id}">Rechazar</button>` : ""}
        ${u.revisada_pedida && u.revisada_pedida.puedo_aprobar ? `<button class="btn btn-yl btn-sm" data-accion="pub_revisada" data-id="${u.id}">Aprobar revisada</button>
          <button class="btn btn-cl btn-sm" data-accion="rev_rechazar" data-id="${u.id}">Rechazar revisada</button>`
          : u.puede_revisada && !u.revisada_pedida ? `<button class="btn btn-yl btn-sm" data-accion="rev_pedir" data-id="${u.id}">Pedir pasar a revisada</button>` : ""}
      </div>
    </article>`;
}
// Cuentas y paneles del equipo. Cada una pide su propio inicio de sesión.
const HERRAMIENTAS = [
  ["Medición y anuncios", [
    ["https://metricas.maringruas.com.mx/", "i-grafica", "Panel de métricas", "Search Console, Analytics y Ads de las tres marcas"],
    ["https://ads.google.com/", "i-etiqueta", "Google Ads", "Campañas de GrúaXpert"],
    ["https://analytics.google.com/", "i-grafica", "Google Analytics", "Visitas, de dónde llegan y qué hacen en el sitio"],
    ["https://search.google.com/search-console", "i-lupa", "Search Console", "Cómo aparece el sitio en Google"],
    ["https://tagmanager.google.com/", "i-codigo", "Tag Manager", "Etiquetas de medición del sitio"]]],
  ["Operación", [
    ["/inspect/", "i-escudo", "App del inspector", "Revisión en campo punto por punto; funciona sin señal"]]],
  ["Infraestructura", [
    ["https://supabase.com/dashboard/project/ybnkmqvrawbgpimtsese", "i-base", "Base de datos", "Supabase: unidades, solicitudes y usuarios"],
    ["https://cliente.hostgator.mx/", "i-servidor", "HostGator", "Hospedaje, cPanel y correos del dominio"],
    ["https://resend.com/emails", "i-correo", "Resend", "Correos de aviso que manda el sitio"],
    ["https://github.com/marin-sistemas", "i-codigo", "GitHub", "Código del sitio y cada versión que sube al servidor"]]],
];
const mayus = (t) => String(t || "").charAt(0).toUpperCase() + String(t || "").slice(1);
const estadoRevision = (r) => r.enviada ? ({ approved: "aprobada", findings: "con hallazgos", expired: "vencida" }[r.estado] || "enviada")
  : r.cancelada || !["scheduled", "in_progress", "draft"].includes(r.estado) ? "cancelada"
  : r.estado === "in_progress" ? `en curso con ${r.inspector || "el inspector"}` : `agendada con ${r.inspector || "el inspector"}`;
const ROL_AVISO = { equipo: "Equipo", vendedor: "Vendedor", comprador: "Comprador", inspector: "Inspector" };
const ESTADO_AVISO = { simulado: ["Simulado", ""], pendiente: ["Por enviar", "yl"], enviando: ["Enviando", "yl"], enviado: ["Enviado", "ok"],
  fallido: ["Falló", "alta"], sin_contacto: ["Sin contacto", "alta"], sin_canal: ["WhatsApp sin conectar", "yl"] };
// Cómo se ve el aviso en el correo o en el WhatsApp de quien lo recibe.
function vistaAviso(m) {
  if (m.canal === "whatsapp") return `<div class="wa-fondo"><div class="wa-burbuja">${esc(m.whatsapp || m.texto).replace(/\n/g, "<br>")}
    <span class="wa-hora">${new Date(m.enviar_desde || m.creado).toLocaleTimeString("es-MX", { hour: "numeric", minute: "2-digit" })}</span></div></div>`;
  return `<div class="correo"><p class="pre">GrúaXpert</p><h3>${esc(m.asunto)}</h3>
    ${String(m.texto || "").split(/\n\n+/).map((x) => `<p>${esc(x).replace(/\n/g, "<br>")}</p>`).join("")}
    ${(m.detalle || []).length ? `<div class="lista">${m.detalle.map(([k, v]) => `<div class="fila"><div class="t"><span>${esc(k)}</span><b>${esc(v)}</b></div></div>`).join("")}</div>` : ""}
    ${m.boton && m.boton.texto ? `<span class="btn btn-yl btn-sm" style="margin-top:14px">${esc(m.boton.texto)}</span>` : ""}</div>`;
}
const TIPO_AVISO = { documento_subido: "Documento del vendedor", pago_reportado: "Comprobante de pago", constancia_subida: "Constancia fiscal",
  falla_reportada: "Falla reportada", unidad_con_cambios: "Cambios en la unidad", unidad_no_disponible: "Unidad no disponible",
  visita_otra_fecha: "Piden otra fecha", uso_declarado: "Consumidor final", visita_confirmada: "Visita confirmada", cobranza: "Cobranza" };
const estadoPub = (u) => ({ published: "A la venta", reserved: "Apartada", sold: "Vendida", paused: "Pausada", draft: "Borrador" }[u.publicacion]
  || (u.documentos_pendientes ? "Documentos" : u.inspeccion ? "Revisión" : "Recibida"));
const estadoVisita = (e) => ({ requested: "Pedida", contacted: "Contactado", scheduled: "Agendada", completed: "Realizada", no_show: "No llegó" }[e] || e);
const estadoOferta = (o) => ({ received: "Por responder", countered: "Contrapropuesta", accepted: "Aceptada",
  rejected: o.motivo === "below_floor" ? "Rechazada · bajo piso" : "Rechazada", expired: "Venció", withdrawn: "Retirada" }[o.estado] || o.estado);
// Barra de etapas de una operación: cuántas de las ocho lleva.
const ETAPAS = ["opened", "negotiation", "reserved", "due_diligence", "funding", "closing", "delivery", "post_sale"];
const etapas = (e) => { const i = ETAPAS.indexOf(e); return i < 0 ? "" :
  `<div class="etapas" role="img" aria-label="Etapa ${i + 1} de ${ETAPAS.length}">${ETAPAS.map((_, k) => `<i${k <= i ? ' class="si"' : ""}></i>`).join("")}</div>`; };
const estadoOp = (e) => ({ opened: "Abierta", negotiation: "Negociación", reserved: "Apartada", due_diligence: "Papeles",
  funding: "Pago", closing: "Cierre", delivery: "Entrega", post_sale: "Vendida", cancelled: "Cancelada", lost: "Perdida" }[e] || e);
function activarPestanas() {
  document.querySelectorAll(".pestanas button").forEach((b) => b.addEventListener("click", () => {
    vista.pestana = b.dataset.tab; vista.elegida = true;
    document.querySelectorAll(".pestanas button").forEach((x) => x.setAttribute("aria-selected", x === b));
    document.querySelectorAll("[data-panel]").forEach((s) => s.classList.toggle("oculto", s.dataset.panel !== b.dataset.tab));
  }));
}

// ---- Formularios ----------------------------------------------------
// Una hoja (abajo en el teléfono, al centro en escritorio) con los campos
// del comando. Cada hoja abre con su llave de idempotencia: dos toques al
// botón son una sola orden.
const MOTIVOS = { price_too_low: "Precio muy bajo", below_floor: "Debajo del mínimo", buyer_withdrew: "El comprador se retiró",
  financing_denied: "Le negaron el financiamiento", condition_not_met: "No se cumplió una condición", unit_reserved: "La unidad ya está apartada",
  unit_sold: "La unidad ya se vendió", seller_declined: "El vendedor no aceptó", timeline_mismatch: "Los tiempos no coinciden", other: "Otro" };
const USOS = { production: "La usará en su propia producción", rental_to_third_parties: "La rentará a terceros",
  services_to_third_parties: "Dará servicios a terceros con ella", commercialization: "La revenderá",
  final_use: "Uso personal, no empresarial (consumidor final)" };
const FUENTES = { identity: "Identidad y facultades del vendedor", sat_cfdi: "Factura vigente en el SAT", rug: "RUG (garantías mobiliarias)",
  repuve: "REPUVE", chassis_crane: "Chasis y grúa coinciden", import: "Pedimento de importación", no_lien: "Sin gravamen", no_change: "Sin cambios desde la revisión" };
const CASOS = { closed_and_delivered: "Venta entregada", material_finding: "Hallazgo material en la inspección",
  title_lien_import: "Problema de propiedad, gravamen o importación", gx_cannot_acquire: "GrúaXpert no pudo comprar la unidad",
  seller_breach: "El vendedor incumplió", withdrawal_without_cause: "El comprador se retiró sin causa" };
const opciones = (o) => Object.entries(o).map(([v, t]) => ({ v, t }));
const hoyLocal = (dias) => { const d = new Date(Date.now() + (dias || 0) * 864e5); return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-"); };
const numero = (v) => { const n = Number(String(v ?? "").replace(/[^0-9.]/g, "")); return Number.isFinite(n) ? n : null; };

// Dinero: «5.6 millones» y «250 mil» también se entienden; con números se le ponen comas mientras se escribe.
function dineroDe(t) {
  const s = String(t ?? "").toLowerCase(), n = numero(s); if (!/\d/.test(s) || n == null) return null;
  return /mill|mdp|\d\s*m\b/.test(s) ? Math.round(n * 1e6) : /\bmil\b|\d\s*k\b/.test(s) ? Math.round(n * 1e3) : n;
}
const conComas = (t) => { const [e, ...d] = String(t).replace(/[^0-9.]/g, "").split("."); return e.replace(/^0+(?=\d)/, "").replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (d.length ? "." + d.join("").slice(0, 2) : ""); };
// ---- Capturas a medias: lo que se estaba escribiendo se guarda en este equipo hasta que se registra o se descarta ----
const borrLee = (k) => { try { const b = JSON.parse(localStorage.getItem("gx_borr_" + k) || "null"); return b && Date.now() - b.t < 48 * 36e5 ? b : null; } catch (e) { return null; } };
const borrPon = (k, v) => { try { v ? localStorage.setItem("gx_borr_" + k, JSON.stringify({ t: Date.now(), v })) : localStorage.removeItem("gx_borr_" + k); } catch (e) { /* sin espacio: la captura sigue en pantalla */ } };
const borrTodos = () => { try { Object.keys(localStorage).filter((k) => k.startsWith("gx_borr_")).forEach((k) => localStorage.removeItem(k)); } catch (e) { /* nada que borrar */ } };
const leeForm = (f) => Object.fromEntries([...new FormData(f)].filter(([, v]) => typeof v === "string" && v !== ""));
function ponForm(form, vals) {
  Object.entries(vals).forEach(([k, v]) => { if (v == null || v === "") return; const xs = [...form.querySelectorAll(`[name="${k}"]`)]; if (!xs.length) return;
    if (xs[0].type === "radio") { const r = xs.find((x) => x.value === v); if (r) r.checked = true; } else if (xs[0].type === "checkbox") xs[0].checked = true;
    else { xs[0].value = xs[0].dataset.din != null ? conComas(v) : v; if (xs[0].type === "hidden" && xs[0].pinta) xs[0].pinta(); } });
}
const ultimaHoja = () => [...document.querySelectorAll(".hoja-fondo")].pop();
// Pregunta corta antes de perder algo. Regresa true si dijo que sí.
const pregunta = (t, s, si, no) => new Promise((ok) => {
  const f = document.createElement("div"); f.className = "hoja-fondo";
  f.innerHTML = `<div class="hoja aparece chica" role="alertdialog" aria-label="${esc(t)}"><h3>${esc(t)}</h3><p class="nota">${esc(s)}</p><div class="pie"><button type="button" class="btn btn-cl" data-si>${esc(si)}</button><button type="button" class="btn btn-yl" data-no>${esc(no)}</button></div></div>`;
  const fin = (v) => { f.remove(); document.removeEventListener("keydown", te, true); ok(v); }, te = (e) => { if (e.key === "Escape") { e.stopPropagation(); fin(false); } };
  f.addEventListener("click", (e) => { if (e.target.closest("[data-si]")) fin(true); else if (e.target === f || e.target.closest("[data-no]")) fin(false); });
  document.addEventListener("keydown", te, true); document.body.appendChild(f); f.querySelector("[data-no]").focus();
});

// despues(v, r): lo que sigue, ya con el panel al día · borrador: clave para no perder una captura larga
function hoja({ titulo, nota, campos, boton, peligro, enviar, despues, borrador }) {
  const llave = (crypto.randomUUID && crypto.randomUUID()) || String(Date.now()) + Math.random();
  const fondo = document.createElement("div");
  fondo.className = "hoja-fondo";
  fondo.innerHTML = `<form class="hoja aparece" novalidate><h3>${esc(titulo)}</h3>${nota ? `<p class="nota">${nota}</p>` : ""}
    ${campos.map((c) => campoHtml(c)).join("")}
    <div class="error oculto" role="alert"></div>
    <div class="pie"><button type="button" class="btn btn-cl" data-cerrar>Cancelar</button>
      <button type="submit" class="btn ${peligro ? "btn-peligro" : "btn-yl"}">${esc(boton || "Guardar")}</button></div></form>`;
  document.body.appendChild(fondo);
  const form = fondo.querySelector("form"), err = fondo.querySelector(".error"), btn = form.querySelector("[type=submit]");
  let guardando = false, ajeno = false;
  const caja = (c) => form.querySelector(`[data-c="${c.nombre}"]`), porNombre = (n) => campos.find((c) => c.nombre === n);
  campos.filter((c) => c.tipo === "busca").forEach((c) => armarBusca(caja(c), c));
  const conArchivos = () => [...form.querySelectorAll("[type=file]")].some((i) => i.files.length);
  const inicial = JSON.stringify(leeForm(form)), tocada = () => conArchivos() || JSON.stringify(leeForm(form)) !== inicial;
  const cerrar = () => { fondo.remove(); document.removeEventListener("keydown", tecla); if (ajeno && sesion && ultimo && !ocupado()) pintar(ultimo); };
  // Un toque afuera, Escape o «Cancelar» no borran lo escrito sin preguntar.
  const salir1 = async () => { if (guardando) return; if (!tocada()) return cerrar();
    if (await pregunta("¿Descartas lo que escribiste?", "Todavía no se ha guardado.", "Descartar", "Seguir aquí")) { if (borrador) borrPon(borrador, null); cerrar(); } };
  const tecla = (e) => { if (e.key === "Escape" && ultimaHoja() === fondo) salir1(); };
  document.addEventListener("keydown", tecla);
  fondo.addEventListener("click", (e) => { if (e.target === fondo || e.target.closest("[data-cerrar]")) return salir1();
    const p = e.target.closest("[data-pon]"); if (p) { const i = form.elements[p.dataset.pon]; i.value = p.dataset.v; i.dispatchEvent(new Event("input", { bubbles: true })); i.focus(); } });
  form.querySelectorAll(".subir input").forEach((inp) => inp.addEventListener("change", () => {
    const n = inp.files.length, b = inp.closest(".subir").querySelector("[data-elegido]");
    b.textContent = n > 1 ? `${n} archivos elegidos` : n ? inp.files[0].name : "Toma una foto o elige un archivo";
  }));
  const quitaMal = (el) => { const x = el.closest("[data-c]"); if (x) x.classList.remove("mal"); if (!form.querySelector(".mal")) err.classList.add("oculto"); };
  form.addEventListener("input", (e) => {
    const t = e.target; quitaMal(t);
    if (t.dataset.din != null && /^[\d,.$\s]*$/.test(t.value)) { const fin = t.value.length - t.selectionStart; t.value = conComas(t.value); const p = Math.max(0, t.value.length - fin); try { t.setSelectionRange(p, p); } catch (x) { /* el cursor se queda donde está */ } }
    const c = porNombre(t.name); if (c && c.alEscribir) { const a = caja(c).querySelector(".campo-av"), h = c.alEscribir(t.value, form) || ""; if (a && a.innerHTML !== h) a.innerHTML = h; }
    if (borrador) borrPon(borrador, tocada() ? leeForm(form) : null);
  });
  form.addEventListener("change", (e) => { const t = e.target; quitaMal(t);
    if (t.dataset.din != null && t.value.trim()) { const n = dineroDe(t.value); if (n != null) t.value = conComas(n); }
    const c = porNombre(t.name); if (c && c.alCambiar) c.alCambiar(t.value, form, cerrar); });
  // «Siguiente» del teclado pasa al otro campo; guardar es sólo con su botón o al terminar el último.
  form.addEventListener("keydown", (e) => { if (e.key !== "Enter" || e.target.tagName !== "INPUT" || ["checkbox", "radio", "file"].includes(e.target.type) || e.defaultPrevented) return; e.preventDefault();
    const xs = [...form.querySelectorAll("input:not([type=hidden]):not([type=file]):not([type=radio]):not([type=checkbox]),select,textarea")], i = xs.indexOf(e.target); xs[i + 1] ? xs[i + 1].focus() : form.requestSubmit(btn); });
  const previo = borrador && borrLee(borrador);
  if (previo && !tocada()) {
    form.querySelector("h3").insertAdjacentHTML("afterend", `<div class="borr"><p>Dejaste una captura a medias ${hace(new Date(previo.t).toISOString())}${previo.v.p_marca || previo.v.p_nombre ? `: <b>${esc([previo.v.p_marca, previo.v.p_modelo].filter(Boolean).join(" ") || previo.v.p_nombre)}</b>` : ""}.</p><button type="button" class="btn btn-yl btn-sm" data-b1>Seguir con ella</button><button type="button" class="btn btn-cl btn-sm" data-b0>Empezar de cero</button></div>`);
    const b = form.querySelector(".borr"); b.querySelector("[data-b1]").onclick = () => { form.reset(); ponForm(form, previo.v); b.remove(); }; b.querySelector("[data-b0]").onclick = () => { borrPon(borrador, null); b.remove(); };
  }
  const primero = form.querySelector("input:not([type=file]):not([type=radio]):not([type=checkbox]):not([type=hidden]),select,textarea");
  if (primero && matchMedia("(pointer:fine)").matches && !previo) primero.focus();
  const falla = (c, t) => { err.textContent = t; err.classList.remove("oculto"); const x = c && caja(c); if (!x) return;
    x.classList.add("mal"); const i = x.querySelector("input:not([type=hidden]),select,textarea"); if (i) i.focus({ preventScroll: true }); x.scrollIntoView({ block: "center", behavior: "smooth" }); };
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault(); if (guardando) return;
    form.querySelectorAll(".mal").forEach((x) => x.classList.remove("mal"));
    const v = {};
    for (const c of campos) {
      if (c.tipo === "sino") { const m = form.querySelector(`[name="${c.nombre}"]:checked`); if (!m) return falla(c, `Elige una opción en «${c.etiqueta}».`); v[c.nombre] = m.value === "si"; continue; }
      if (c.tipo === "opciones") {
        const x = form.querySelector(`[name="${c.nombre}"]:checked`)?.value || null;
        if (c.requerido && !x) return falla(c, `Elige «${c.etiqueta}».`);
        v[c.nombre] = x; continue;
      }
      if (c.tipo === "acepto") {
        v[c.nombre] = !!form.querySelector(`[name="${c.nombre}"]`).checked;
        if (c.requerido && !v[c.nombre]) return falla(c, c.falta || "Confirma para continuar.");
        continue;
      }
      if (c.tipo === "archivo") {
        const fs = Array.from(form.querySelector(`[name="${c.nombre}"]`).files || []);
        if (c.requerido && !fs.length) return falla(c, `Falta «${c.etiqueta}».`);
        if (fs.length > (c.max || 1)) return falla(c, `Máximo ${c.max || 1} archivo${(c.max || 1) > 1 ? "s" : ""}.`);
        v[c.nombre] = c.max > 1 ? fs : fs[0] || null; continue;
      }
      const el = form.elements[c.nombre]; let x = el ? el.value.trim() : "";
      if (c.tipo === "busca" && !x) { const q = caja(c).querySelector("[data-q]").value.trim(); if (q || c.requerido) return falla(c, q ? `Toca a quién te refieres en la lista de «${c.etiqueta}».` : `Elige «${c.etiqueta}».`); }
      if (c.tipo === "dinero") { if (x !== "" && dineroDe(x) == null) return falla(c, `En «${c.etiqueta}» escribe una cantidad.`); x = dineroDe(x); }
      if (x === "") x = null;
      if (c.requerido && x == null) return falla(c, `Falta «${c.etiqueta}».`);
      if (x != null && /10 dígitos/.test(c.etiqueta) && digitos(x).length !== 10) return falla(c, `Revisa el teléfono: lleva 10 dígitos y escribiste ${String(x).replace(/\D/g, "").length}.`);
      if (x != null && c.min && String(x).length < c.min) return falla(c, c.falta || `Cuéntalo un poco más en «${c.etiqueta}».`);
      const mal = c.valida && c.valida(x, v); if (mal) return falla(c, mal);
      v[c.nombre] = x;
    }
    guardando = true; form.inert = true; btn.disabled = true; btn.textContent = "Guardando…"; err.classList.add("oculto");
    try { const r = await enviar(v, llave); if (borrador) borrPon(borrador, null); guardando = false; cerrar(); avisar((r && r.msg) || (typeof r === "string" ? r : "") || "Listo."); await cargar(); if (despues && sesion && ultimo) despues(v, r); }
    catch (e) { guardando = false; form.inert = false; if (/^Alguien más cambió/.test(e.message)) { ajeno = true; cargar(); } // trae lo nuevo para cuando vuelva a abrir
      falla(null, e.message); btn.disabled = false; btn.textContent = boton || "Guardar"; }
  });
  return fondo;
}
// Elegir de una lista larga escribiendo: nombre, teléfono, grúa o folio. Hay que tocar una opción; no toma la primera sola.
function armarBusca(box, c) {
  const q = box.querySelector("[data-q]"), val = box.querySelector("[type=hidden]"), l = box.querySelector(".busca-l"), xs = c.opciones.map((o) => Object.assign({ n: normal([o.t, o.s, o.x].join(" ")), d: digitos(o.x) }, o)); let hits = [], sel = 0;
  const pon = (o) => { val.value = o ? o.v : ""; if (o) q.value = o.t; box.classList.toggle("ya", !!o); l.classList.add("oculto"); };
  val.pinta = () => { const o = xs.find((x) => x.v === val.value); if (o) pon(o); };
  const pinta = () => { const t = normal(q.value.trim()), n = t.replace(/\D/g, ""), ws = t.split(/\s+/).filter(Boolean);
    hits = xs.filter((o) => ws.every((w) => o.n.includes(w)) || (n.length >= 4 && o.d.includes(n))); sel = 0; const m = hits.slice(0, 7);
    l.innerHTML = m.map((o, i) => `<button type="button" data-o="${i}"${i ? "" : ' class="sel"'}><b>${esc(o.t)}</b><small>${esc(o.s || "")}</small></button>`).join("") + (hits.length > 7 ? `<p>${hits.length - 7} más. Escribe para acercarte.</p>` : hits.length ? "" : `<p>Nadie con «${esc(q.value.trim())}».</p>`); l.classList.remove("oculto"); };
  q.addEventListener("input", () => { val.value = ""; box.classList.remove("ya"); pinta(); }); q.addEventListener("click", () => { if (!val.value) pinta(); });
  q.addEventListener("keydown", (e) => { const m = Math.min(7, hits.length); if (l.classList.contains("oculto")) { if (e.key === "ArrowDown") { e.preventDefault(); pinta(); } return; }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); if (!m) return; sel = (sel + (e.key === "ArrowDown" ? 1 : -1) + m) % m; l.querySelectorAll("button").forEach((b, i) => b.classList.toggle("sel", i === sel)); }
    if (e.key === "Enter") { e.preventDefault(); if (hits[sel]) pon(hits[sel]); }
    if (e.key === "Escape") { e.stopPropagation(); l.classList.add("oculto"); } });
  l.addEventListener("pointerdown", (e) => e.preventDefault()); l.addEventListener("click", (e) => { const b = e.target.closest("[data-o]"); if (b) { pon(hits[+b.dataset.o]); val.dispatchEvent(new Event("change", { bubbles: true })); } });
  q.addEventListener("blur", () => setTimeout(() => l.classList.add("oculto"), 120));
  if (c.valor) { val.value = c.valor; val.pinta(); }
}
function campoHtml(c) {
  const id = "c-" + c.nombre, val = c.valor == null ? "" : c.valor, k = ` data-c="${c.nombre}"`;
  let ctl;
  if (c.tipo === "select") ctl = `<select id="${id}" name="${c.nombre}">${c.vacio ? `<option value="">${esc(c.vacio)}</option>` : ""}${c.opciones.map((o) =>
      `<option value="${esc(o.v)}"${String(o.v) === String(val) ? " selected" : ""}>${esc(o.t)}</option>`).join("")}</select>`;
  else if (c.tipo === "texto_largo") ctl = `<textarea id="${id}" name="${c.nombre}"${c.pista ? ` placeholder="${esc(c.pista)}"` : ""}>${esc(val)}</textarea>`;
  else if (c.tipo === "busca") return `<div class="campo busca"${k}><span>${esc(c.etiqueta)}</span><input type="text" data-q placeholder="${esc(c.pista || "Escribe nombre, teléfono o grúa")}" autocomplete="off" aria-label="${esc(c.etiqueta)}"><input type="hidden" name="${c.nombre}"><div class="busca-l oculto"></div></div>`;
  else if (c.tipo === "opciones") return `<div class="campo"${k}><span>${esc(c.etiqueta)}</span><div class="opciones${c.corta ? " cortas" : ""}" role="radiogroup">${c.opciones.map((o) =>
      `<label class="opcion"><input type="radio" name="${c.nombre}" value="${esc(o.v)}"${String(o.v) === String(val) ? " checked" : ""}><span class="pt"></span>
       <span><b>${esc(o.t)}</b>${o.d ? `<small>${esc(o.d)}</small>` : ""}</span></label>`).join("")}</div></div>`;
  else if (c.tipo === "acepto") return `<label class="acepto"${k}><input type="checkbox" name="${c.nombre}"${c.valor ? " checked" : ""}><span>${esc(c.etiqueta)}</span></label>`;
  else if (c.tipo === "archivo") return `<div class="campo"${k}><span>${esc(c.etiqueta)}${c.requerido ? "" : " (opcional)"}</span>
      <label class="subir"><input type="file" name="${c.nombre}" accept="${c.acepta || "image/*,application/pdf"}"${c.max > 1 ? " multiple" : ""}>
      <span class="ic">+</span><span><b data-elegido>${c.max > 1 ? "Toma fotos o elígelas" : "Toma una foto o elige un archivo"}</b>
      <small>${esc(c.ayuda || "Foto clara o PDF, hasta 8 MB.")}</small></span></label></div>`;
  // elegir: no viene marcado nada; quien captura tiene que decirlo
  else if (c.tipo === "sino") return `<div class="campo"${k}><span>${esc(c.etiqueta)}</span><div class="seg">
      <label><input type="radio" name="${c.nombre}" value="si"${!c.elegir && c.valor !== false ? " checked" : ""}>${esc(c.si || "Sí")}</label>
      <label><input type="radio" name="${c.nombre}" value="no"${!c.elegir && c.valor === false ? " checked" : ""}>${esc(c.no || "No")}</label></div></div>`;
  else {
    const t = { dinero: "text", fecha: "date", fechahora: "datetime-local", tel: "tel" }[c.tipo] || "text";
    const im = c.tipo === "dinero" ? ` inputmode="decimal" data-din` : c.tipo === "tel" ? ` inputmode="tel"` : "";
    const v = c.tipo === "dinero" && val !== "" ? new Intl.NumberFormat("es-MX").format(val) : val;
    ctl = `<input id="${id}" name="${c.nombre}" type="${t}"${im} value="${esc(v)}" autocomplete="off">`;
  }
  return `<div${k}><label class="campo" for="${id}"><span>${esc(c.etiqueta)}${c.requerido ? "" : " (opcional)"}</span>${ctl}${c.ayuda ? `<small>${esc(c.ayuda)}</small>` : ""}</label>${c.atajos ? `<div class="atajos">${c.atajos.map((a) => `<button type="button" class="btn btn-cl btn-sm" data-pon="${c.nombre}" data-v="${esc(a.v)}">${esc(a.t)}</button>`).join("")}</div>` : ""}${c.alEscribir ? `<div class="campo-av">${val ? c.alEscribir(val) || "" : ""}</div>` : ""}</div>`;
}
function avisar(t) {
  document.querySelectorAll(".aviso").forEach((x) => x.remove());
  const a = document.createElement("div"); a.className = "aviso aparece"; a.setAttribute("role", "status"); a.textContent = t;
  document.body.appendChild(a); setTimeout(() => a.remove(), 3200);
}
const buscar = (lista, id) => ((ultimo && ultimo.datos && ultimo.datos[lista]) || []).find((x) => x.id === id) || {};

// Revisión en sitio: al inspector le llega en su app; si se dice el día, queda en la Agenda.
function programarRev(id, dia) {
  const u = ((ultimo.datos.unidades) || []).find((x) => x.id === id) || {}, ins = ultimo.datos.inspectores || [];
  if (!ins.length) return avisar("Todavía no hay quien haga revisiones. Se da de alta en Ajustes, Equipo.");
  return hoja({ titulo: "Programar revisión en sitio", nota: `${esc(u.nombre || "")}. Le aparece al inspector en su app con el protocolo de ${esc(FAMILIA[u.familia] || "su familia")}.`,
    campos: [{ nombre: "p_inspector_id", etiqueta: "Quién la hace", tipo: "select", requerido: true, valor: ins.length === 1 ? ins[0].id : "", vacio: ins.length > 1 ? "Elige quién" : "", opciones: ins.map((x) => ({ v: x.id, t: `${x.nombre} · ${x.rol}` })) },
      { nombre: "dia", etiqueta: "Qué día", tipo: "fecha", valor: dia || "", ayuda: "Queda en la Agenda y en Hoy." },
      { nombre: "p_type", etiqueta: "Tipo", tipo: "select", requerido: true, valor: "gx_standard", opciones: [{ v: "gx_standard", t: "Revisión GX completa" }, { v: "functional_test", t: "Prueba funcional" }, { v: "load_test", t: "Prueba de carga" }] }],
    boton: "Programar", enviar: async (v, k) => { const r = await comando("schedule_inspection", { p_asset_id: id, p_inspector_id: v.p_inspector_id, p_type: v.p_type }, k), q = ins.find((x) => x.id === v.p_inspector_id) || {};
      if (v.dia) { try { await comando("nota_agregar", { p_entidad: "unidad", p_entidad_id: id, p_texto: `Revisión en sitio ${r.folio} con ${q.nombre || "el inspector"}.`, p_firma: firma(), p_seguimiento: v.dia, p_responsable: firma() }, k + ":dia"); } catch (e) { return `Revisión ${r.folio} programada. No se pudo poner en la Agenda: ${e.message}`; } }
      return `Revisión ${r.folio} programada${v.dia ? " para el " + fecha(v.dia) : ""}.`; } });
}
// ---- Quien pregunta: registrar, agendar, ofertar, cerrar o retomar ----
const CANALES = [{ v: "whatsapp", t: "WhatsApp" }, { v: "phone", t: "Teléfono" }, { v: "referral", t: "Recomendación" }, { v: "other", t: "Otro" }];
const enVentaOp = () => ((ultimo.datos.unidades) || []).filter((u) => u.publicacion === "published" || u.publicacion === "reserved" || (rcDe(u.id).en_sitio && rcDe(u.id).estado === "aceptada")).map((u) => ({ v: u.folio, t: `${u.nombre} · ${u.folio}` }));
const deLead = (id) => buscar("visitas", id), quienEs = (v) => v.contacto || v.cliente || "Cliente";
const aLocal = (iso) => { const d = new Date(iso); return `${hoyLocalDe(d)}T${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
const cuandoEs = (iso) => new Date(iso).toLocaleString("es-MX", { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" });
// Si ese teléfono ya está en el panel se dice al momento, con su ficha a un toque.
const yaEsta = (tel, menos) => { const t = digitos(tel); if (t.length !== 10) return ""; const p = personas(datosP())[t]; if (!p || (p.vis.length + p.sol.length + p.cer.length) <= (menos || 0)) return "";
  const g = [...new Set(p.vis.map((v) => v.nombre_unidad).filter(Boolean))].slice(0, 2).join(" y "); return `Ya está registrado: <b>${esc([...p.nombres][0] || p.tel)}</b>${g ? `, preguntó por ${esc(g)}` : ""}. <button type="button" class="lnk" data-cliente="${t}">Ver su ficha</button>`; };
function hojaContacto(pre) {
  pre = pre || {};
  const f = hoja({ titulo: "Registrar contacto", nota: "Para quien escribió por WhatsApp o llamó. Queda como atendido.", borrador: Object.keys(pre).length ? "" : "contacto",
    campos: [{ nombre: "p_nombre", etiqueta: "Nombre", requerido: true, valor: pre.p_nombre }, { nombre: "p_telefono", etiqueta: "Teléfono (10 dígitos)", tipo: "tel", requerido: true, valor: pre.p_telefono, alEscribir: (t) => yaEsta(t) },
      { nombre: "p_empresa", etiqueta: "Empresa", valor: pre.p_empresa },
      { nombre: "p_unidad_folio", etiqueta: "Grúa que le interesa", tipo: "select", vacio: "Todavía no sabe cuál", valor: pre.p_unidad_folio, opciones: enVentaOp().concat([{ v: "_busca", t: "Busca otra que no tenemos" }]),
        alCambiar: (x, form, cerrar) => { if (x !== "_busca") return; const v = leeForm(form); borrPon("contacto", null); cerrar(); hojaBusqueda(v); } },
      { nombre: "p_canal", etiqueta: "Llegó por", tipo: "select", requerido: true, valor: pre.p_canal || "whatsapp", opciones: CANALES },
      { nombre: "p_quiere_visita", etiqueta: "¿Quiere ir a verla?", tipo: "sino", valor: false },
      { nombre: "p_nota", etiqueta: "Nota", tipo: "texto_largo", valor: pre.p_nota }],
    boton: "Registrar", enviar: async (v, k) => { const r = await comando("registrar_contacto", v, k); return { msg: v.p_unidad_folio ? "Contacto registrado en Interesados." : "Contacto registrado. Está en Interesados, en «Sin grúa elegida».", id: r.lead_id }; },
    despues: (v, r) => { if (v.p_quiere_visita && v.p_unidad_folio && deLead(r.id).id) ACCIONES.agendar(r.id); } });
  return f;
}
// Quien busca algo que no vio en el sitio: queda en la bandeja con lo que tenemos que le sirve.
function hojaBusqueda(pre) {
  pre = pre || {};
  return hoja({ titulo: "Registrar búsqueda", nota: "Para quien escribió o llamó buscando una grúa. Te decimos al instante si ya tenemos una que le sirva.", borrador: Object.keys(pre).length ? "" : "busqueda",
    campos: [{ nombre: "p_nombre", etiqueta: "Nombre", requerido: true, valor: pre.p_nombre }, { nombre: "p_telefono", etiqueta: "Teléfono (10 dígitos)", tipo: "tel", requerido: true, valor: pre.p_telefono },
      { nombre: "p_empresa", etiqueta: "Empresa", valor: pre.p_empresa },
      { nombre: "p_familia", etiqueta: "Tipo de grúa", tipo: "select", vacio: "Cualquiera", opciones: Object.entries(FAMILIA).map(([v, t]) => ({ v, t })) },
      { nombre: "p_capacidad", etiqueta: "Capacidad (t)", tipo: "tel" },
      { nombre: "p_ciudad", etiqueta: "Ciudad de la obra" },
      { nombre: "p_canal", etiqueta: "Llegó por", tipo: "select", requerido: true, valor: pre.p_canal || "whatsapp", opciones: CANALES },
      { nombre: "p_nota", etiqueta: "Lo que dijo", tipo: "texto_largo", valor: pre.p_nota }],
    boton: "Registrar", enviar: async (v, k) => { const r = await comando("registrar_busqueda", { ...v, p_familia: v.p_familia || null }, k), n = (r.coincidencias || []).length;
      return { msg: n ? `Búsqueda registrada. Tenemos ${n} que le ${n === 1 ? "sirve" : "sirven"}.` : "Búsqueda registrada. Hoy no tenemos una que le sirva.", id: n ? r.submission_id : "" }; },
    despues: (v, r) => { if (r.id) irA("bandeja", r.id); } });
}
// Guardar aquí no le avisa a nadie: después de cada cambio se abre el mensaje ya escrito.
function avisoVisita(id, que, antes) {
  const v = deLead(id), n = primerNombre(quienEs(v)), g = `*${v.nombre_unidad || "grúa"}*`, u = uDe(datosP(), v), r = rcDe(u.id), L = [];
  if (que === "cancelada") { L.push(["Al comprador", `Hola ${n}, quedó cancelada tu visita del ${cuandoEs(antes)} para ver la ${g}. Cuando quieras la volvemos a agendar; sólo dime qué día te acomoda.`, v.telefono]);
    if (r.telefono) L.push(["Al vendedor", `Hola ${primerNombre(r.vendedor)}, se canceló la visita del ${cuandoEs(antes)} para ver tu ${g}. Te aviso en cuanto tengamos nueva fecha.`, r.telefono]); }
  else { L.push(["Al comprador", `Hola ${n} 👋 ${que === "movida" ? "Tu visita cambió de fecha" : "Quedó agendada tu visita"} para ver la ${g}: *${cuandoEs(v.agendada)}*. Un día antes te mando la ubicación exacta. ¿Me confirmas?`, v.telefono]);
    if (r.telefono) L.push(["Al vendedor", `Hola ${primerNombre(r.vendedor)}, ${que === "movida" ? "la visita para ver" : "van a ir a ver"} tu ${g} ${que === "movida" ? "cambió al" : "el"} *${cuandoEs(v.agendada)}*. ¿Puedes recibirnos a esa hora?`, r.telefono]); }
  mensajes(quienEs(v), v.telefono, L, { titulo: que === "cancelada" ? "Avisa que se canceló" : "Avisa de la visita", nota: "Ya quedó guardado en el panel. Falta avisarles: toca «Mandar» y revisa el texto antes de enviarlo." });
}
const MOT_CIERRE = { precio: "Se le hizo caro", otra: "Compró otra", sin_necesidad: "Ya no la necesita", credito: "No consiguió el crédito", no_contesta: "No contesta", no_cumple: "La grúa no le sirve", otro: "Otro motivo" };
// Una oferta contestada se manda por WhatsApp: el panel sólo la registra.
function avisoOferta(id, que, monto) {
  const o = buscar("ofertas", id), v = deLead(o.lead_id), n = primerNombre(v.id ? quienEs(v) : o.comprador), g = `*${o.nombre_unidad}*`, p = mxn(que === "aceptada" ? o.monto : que === "contra" ? monto || (datosP().contras || {})[id] || o.precio_lista : o.precio_lista);
  const L = que === "aceptada" ? [["Aceptamos tu oferta", `Hola ${n} 👋 Te confirmo que *aceptamos tu oferta de ${p}* por la ${g}, más IVA si requieres factura.\n\nPara preparar tu contrato mándame por favor:\n• Razón social y constancia de situación fiscal\n• Nombre y correo de quien firma`]]
    : que === "rechazada" ? [["Gracias por tu oferta", `Hola ${n}, gracias por tu oferta por la ${g}. Esta vez no la podemos aceptar. Si te interesa en *${p}*, o quieres ver otra parecida, aquí estoy para ayudarte.`]]
    : [["Contestar con el precio", `Hola ${n}, gracias por tu oferta por la ${g}. Su precio es *${p}*, más IVA si requieres factura, e incluye la revisión en sitio, los papeles en regla y 30 días de garantía. ¿Seguimos adelante?`], ["Si pide descuento", MSJ.descuento]];
  mensajes(v.id ? quienEs(v) : o.comprador, v.telefono, L, { titulo: "Mándale la respuesta", nota: "En el panel ya quedó. Falta decírselo: toca «Mandar» y revisa el texto antes de enviarlo." });
}
function sinPublicar(v, u) {
  const r = rcDe(u.id), falta = sinVendedor(r.asset_id ? r : null) ? "registrar al vendedor y su neto" : !u.precio_lista ? "autorizar su precio" : "pedir su publicación";
  ventanaAcciones("Todavía no recibe ofertas", `<p class="nota">Para registrar una oferta por la ${esc(u.nombre || v.nombre_unidad || "grúa")} falta ${falta}. Mientras, anota cuánto ofreció para no perderlo.</p><div class="accs">
    <button type="button" class="p" data-va="unidad" data-dia="${u.id || ""}">${gi(u.familia)}<span><b>Abrir la grúa</b><small>Falta ${falta}</small></span></button>
    <button type="button" data-va="nota_int" data-dia="${v.id}"><span class="ti"><svg><use href="#i-reloj"/></svg></span><span><b>Anotar lo que ofreció</b><small>Con fecha para retomarlo</small></span></button></div>`);
}

const ACCIONES = {
  contacto: () => hojaContacto(),
  busqueda: () => hojaBusqueda(),
  atendida: (id) => hoja({ titulo: "¿Ya le contestaron?", nota: "La solicitud sale de pendientes y queda el interesado registrado.",
    campos: [{ nombre: "p_nota", etiqueta: "Qué se le dijo", tipo: "texto_largo" }], boton: "Sí, ya le contestamos",
    enviar: async (v, k) => { await comando("marcar_atendida", { p_submission_id: id, ...v }, k); return "Marcada como contestada."; } }),
  // Agendar, mover o volver a agendar: la misma hoja según en qué va
  agendar: (id) => { const v = deLead(id), mueve = v.estado === "scheduled", otra = v.estado === "completed", vuelve = v.estado === "no_show";
    if (!v.unidad) return ACCIONES.int_corregir(id);
    return hoja({ titulo: mueve ? "Mover la visita" : otra ? "Agendar otra visita" : vuelve ? "Volver a agendar" : "Agendar visita",
      nota: `<b>${esc(quienEs(v))}</b>, ${esc(v.nombre_unidad || "")}.${mueve && v.agendada ? ` Estaba para el ${esc(cuandoEs(v.agendada))}.` : v.preferida ? ` Pidió el ${fecha(v.preferida)}.` : ""}`,
      campos: [{ nombre: "p_scheduled_at", etiqueta: "Fecha y hora", tipo: "fechahora", requerido: true, valor: mueve && v.agendada ? aLocal(v.agendada) : "", valida: (x) => new Date(x) < Date.now() - 6e5 ? "Esa fecha y hora ya pasaron." : mueve && v.agendada && x === aLocal(v.agendada) ? "Es la misma fecha que ya tenía." : "" },
        { nombre: "p_notes", etiqueta: "Lugar o notas", tipo: "texto_largo" }],
      boton: mueve ? "Mover" : "Agendar", enviar: async (x, k) => { await comando("advance_visit", { p_lead_id: id, p_status: "scheduled", p_scheduled_at: new Date(x.p_scheduled_at).toISOString(), p_notes: x.p_notes }, k); return mueve ? "Visita movida." : "Visita agendada."; },
      despues: () => avisoVisita(id, mueve ? "movida" : "agendada") }); },
  cancelar_cita: (id) => { const v = deLead(id), antes = v.agendada;
    return hoja({ titulo: "Cancelar la visita", nota: `<b>${esc(quienEs(v))}</b>, ${esc(cuandoEs(antes))}. El cliente sigue en Interesados, listo para otra fecha.`,
      campos: [{ nombre: "m", etiqueta: "¿Quién canceló?", tipo: "opciones", corta: 1, requerido: true, opciones: [{ v: "Canceló el comprador", t: "El comprador" }, { v: "Canceló el vendedor", t: "El vendedor" }, { v: "La cancelamos nosotros", t: "Nosotros" }] }, { nombre: "n", etiqueta: "Qué pasó", tipo: "texto_largo" }],
      boton: "Cancelar la visita", peligro: true, enviar: async (x, k) => { await comando("advance_visit", { p_lead_id: id, p_status: "contacted", p_notes: x.m + (x.n ? ": " + x.n : ".") }, k); return "Visita cancelada."; }, despues: () => avisoVisita(id, "cancelada", antes) }); },
  realizada: (id) => hoja({ titulo: "¿Cómo le fue en la visita?", nota: `<b>${esc(quienEs(deLead(id)))}</b>, ${esc(deLead(id).nombre_unidad || "")}.`,
    campos: [{ nombre: "p_notes", etiqueta: "Qué le pareció", tipo: "texto_largo", requerido: true, pista: "Le gustó, le preocupa el motor, trae presupuesto de…" },
      { nombre: "sigue", etiqueta: "¿Qué sigue?", tipo: "opciones", corta: 1, requerido: true, opciones: [{ v: "oferta", t: "Va a ofertar" }, { v: "paso", t: "Llamarle otro día" }, { v: "cerrar", t: "No le interesó" }] }],
    boton: "Guardar", enviar: async (v, k) => { await comando("advance_visit", { p_lead_id: id, p_status: "completed", p_notes: v.p_notes }, k); return "Visita registrada."; },
    despues: (v) => v.sigue === "oferta" ? ACCIONES.oferta(id) : v.sigue === "cerrar" ? ACCIONES.cerrar_int(id) : ACCIONES.sig_paso(id, { dataset: { ent: "interesado" } }) }),
  no_llego: (id) => hoja({ titulo: "No llegó a la visita", nota: `<b>${esc(quienEs(deLead(id)))}</b>. Se queda en Interesados hasta que le pongas nueva fecha o lo cierres.`,
    campos: [{ nombre: "m", etiqueta: "¿Qué pasó?", tipo: "opciones", corta: 1, requerido: true, opciones: [{ v: "No avisó y no llegó", t: "No avisó" }, { v: "Avisó que no podía llegar", t: "Avisó que no podía" }, { v: "No encontró el lugar", t: "No encontró el lugar" }] }, { nombre: "n", etiqueta: "Nota", tipo: "texto_largo" },
      { nombre: "sigue", etiqueta: "¿Qué sigue?", tipo: "opciones", corta: 1, requerido: true, opciones: [{ v: "agendar", t: "Nueva fecha" }, { v: "paso", t: "Llamarle después" }, { v: "cerrar", t: "Cerrarlo" }] }],
    boton: "Guardar", enviar: async (v, k) => { await comando("advance_visit", { p_lead_id: id, p_status: "no_show", p_notes: v.m + (v.n ? ": " + v.n : ".") }, k); return "Registrado."; },
    despues: (v) => v.sigue === "agendar" ? ACCIONES.agendar(id) : v.sigue === "cerrar" ? ACCIONES.cerrar_int(id) : ACCIONES.sig_paso(id, { dataset: { ent: "interesado" } }) }),
  cerrar_int: (id) => { const v = deLead(id), of = ((ultimo.datos.ofertas) || []).filter((o) => o.lead_id === id && (["received", "countered"].includes(o.estado) || (o.estado === "accepted" && !o.operacion_id)));
    return hoja({ titulo: "Cerrar a este interesado", nota: `<b>${esc(quienEs(v))}</b>${v.nombre_unidad ? ", " + esc(v.nombre_unidad) : ""}. Sale de la lista y de los pendientes; su historial queda y se puede retomar.${of.length ? ` También se retira su oferta de <b>${mxn(of[0].monto)}</b>.` : ""}`,
      campos: [{ nombre: "p_motivo", etiqueta: "¿Por qué?", tipo: "opciones", corta: 1, requerido: true, opciones: opciones(MOT_CIERRE) }, { nombre: "p_nota", etiqueta: "Nota", tipo: "texto_largo" }],
      boton: "Cerrar", enviar: async (x, k) => { await comando("interesado_estado", { p_lead_id: id, p_accion: "cerrar", ...x, p_firma: firma() }, k); return "Cerrado. Está en Interesados, en «Cerrados»."; },
      // Si la grúa no le sirvió, lo que sí busca vale: queda registrado para avisarle.
      despues: (x) => { if (x.p_motivo === "no_cumple") hojaBusqueda({ p_nombre: quienEs(v), p_telefono: v.telefono, p_empresa: v.empresa, p_canal: v.canal, p_nota: `No le sirvió la ${v.nombre_unidad || "grúa"}. ${x.p_nota || ""}`.trim() }); } }); },
  retomar_int: (id) => { const v = ((ultimo.datos.cerrados) || []).find((x) => x.id === id) || deLead(id);
    return hoja({ titulo: "Retomar a este cliente", nota: `<b>${esc(quienEs(v))}</b>${v.nombre_unidad ? ", " + esc(v.nombre_unidad) : ""}. Vuelve a Interesados.`, campos: [{ nombre: "p_nota", etiqueta: "Por qué regresa", tipo: "texto_largo" }], boton: "Retomar",
      enviar: async (x, k) => { await comando("interesado_estado", { p_lead_id: id, p_accion: "retomar", ...x, p_firma: firma() }, k); return "Está otra vez en Interesados."; }, despues: () => { irA("interesados", id); ACCIONES.sig_paso(id, { dataset: { ent: "interesado" } }); } }); },
  int_datos: (id) => ACCIONES.int_corregir(id, { dataset: { modo: "datos" } }),
  int_corregir: (id, el) => { const v = deLead(id), falta = !v.unidad, sin = falta && !(el && el.dataset.modo === "datos");
    return hoja({ titulo: sin ? "¿Por cuál grúa pregunta?" : "Corregir sus datos", nota: `${sin ? "Elige la grúa para poder agendarle visita y registrar su oferta." : "Se corrige en todos lados: WhatsApp, visitas y ofertas."}${v.dijo ? ` Dijo: «${esc(v.dijo)}».` : ""}`,
      campos: [...(sin ? [{ nombre: "p_unidad_folio", etiqueta: "Grúa que le interesa", tipo: "select", requerido: true, vacio: "Elige la grúa", opciones: enVentaOp() }] : []),
        { nombre: "p_nombre", etiqueta: "Nombre", requerido: true, valor: v.contacto || v.cliente }, { nombre: "p_telefono", etiqueta: "Teléfono (10 dígitos)", tipo: "tel", requerido: true, valor: v.telefono, alEscribir: (t) => digitos(t) === digitos(v.telefono) ? "" : yaEsta(t) },
        ...(v.rfc ? [] : [{ nombre: "p_empresa", etiqueta: "Empresa", valor: v.empresa, requerido: !!v.empresa }]), ...(sin || v.ofertas || ["scheduled", "completed"].includes(v.estado) ? [] : [{ nombre: "p_unidad_folio", etiqueta: "Grúa que le interesa", tipo: "select", ...(falta ? { vacio: "Todavía no sabe cuál" } : { valor: v.unidad }), opciones: enVentaOp().concat(falta || enVentaOp().some((o) => o.v === v.unidad) ? [] : [{ v: v.unidad, t: v.nombre_unidad }]) }])],
      boton: "Guardar", enviar: async (x, k) => { const r = await comando("interesado_corregir", { p_lead_id: id, ...x, p_unidad_folio: x.p_unidad_folio === v.unidad ? null : x.p_unidad_folio || null, p_firma: firma(), p_antes: { nombre: v.contacto || null, telefono: v.telefono || null, unidad: v.unidad || null } }, k); return r.cambios ? "Datos corregidos." : "No había nada que cambiar."; } }); },
  nota_int: (id) => ACCIONES.nota(id, { dataset: { ent: "interesado" } }),
  oferta: (id) => { const v0 = deLead(id); const u = ((ultimo.datos.unidades) || []).find((x) => x.folio === v0.unidad) || {}, p = u.precio_lista;
    if (!["published", "reserved"].includes(v0.publicacion_estado)) return sinPublicar(v0, u);
    return hoja({ titulo: "Registrar oferta", nota: `<b>${esc(quienEs(v0))}</b>, ${esc(v0.nombre_unidad || "")}${p ? ". Precio " + mxn(p) : ""}.${v0.publicacion_estado === "reserved" ? " La tiene apartada otro comprador: ésta queda de respaldo por si se cae." : ""}`,
      campos: [{ nombre: "p_amount", etiqueta: "Cuánto ofrece, sin IVA", tipo: "dinero", requerido: true, atajos: p ? [{ t: `Da el precio, ${mxn(p)}`, v: conComas(p) }] : null, valida: (x) => p && x < p * 0.2 ? `¿${mxn(x)}? Revisa los ceros: la grúa cuesta ${mxn(p)}.` : p && x > p * 3 ? `¿${mxn(x)}? Revisa los ceros: la grúa cuesta ${mxn(p)}.` : "" },
        { nombre: "p_conditions", etiqueta: "Condiciones", tipo: "texto_largo", pista: "Forma de pago, plazo, lo que pidió" }, { nombre: "p_valid_until", etiqueta: "Vigente hasta, si lo dijo", tipo: "fecha" }],
      boton: "Registrar oferta", enviar: async (v, k) => { const r = await comando("record_offer", { p_publication_id: v0.publicacion_id, p_lead_id: id, ...v }, k); vista.pestana = "ofertas"; vista.abierto = r.offer_id; return "Oferta registrada. Falta contestarla."; } }); },
  facturacion: (id) => hoja({ titulo: "Datos de facturación del comprador", nota: "Sin razón social y RFC no se abre la venta. Vienen en su constancia de situación fiscal.",
    campos: [{ nombre: "p_razon_social", etiqueta: "Razón social", requerido: true }, { nombre: "p_rfc", etiqueta: "RFC", requerido: true, valida: (x) => /^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/i.test(x.replace(/\s/g, "")) ? "" : "Ese RFC no está completo: son 12 caracteres si es empresa y 13 si es persona." },
      { nombre: "p_ciudad", etiqueta: "Ciudad" }, { nombre: "p_estado", etiqueta: "Estado", tipo: "select", vacio: "Elige el estado", opciones: ESTADOS_MX.map((e) => ({ v: e, t: e })) }],
    boton: "Guardar", enviar: async (v, k) => { const r = await comando("datos_comprador", { p_lead_id: id, ...v }, k); return r && r.empresa_existente ? `Ese RFC ya estaba registrado: se ligó a ${r.razon_social}.` : "Datos guardados."; },
    despues: () => { const o = ((ultimo.datos.ofertas) || []).find((x) => x.lead_id === id && x.estado === "accepted" && !x.operacion_id); if (o) ACCIONES.abrir(o.id); } }),
  aceptar: (id) => { const o = buscar("ofertas", id), c = o.estado === "countered", m = c && ultimo.datos.precio_firme ? o.precio_lista : o.monto;
    return hoja({ titulo: c ? "Aceptó el precio" : "Aceptar oferta", nota: `${esc(o.nombre_unidad)}, <b>${mxn(m)}</b>, ${esc(o.comprador || "comprador")}. ${ultimo.datos.precio_firme ? "La oferta queda aceptada al precio de lista." : "La base revisa que cumpla el mínimo de Dirección."}`,
      campos: [{ nombre: "p_note", etiqueta: "Nota", tipo: "texto_largo" }], boton: c ? "Sí, aceptó" : "Aceptar oferta",
      enviar: async (v, k) => { await comando("respond_offer", { p_offer_id: id, p_action: "accept", ...v }, k); return "Oferta aceptada."; },
      despues: () => { const x = buscar("ofertas", id); ventanaAcciones("Oferta aceptada", `<p class="nota">${esc(x.nombre_unidad)}, ${mxn(x.monto)}. Faltan dos cosas.</p><div class="accs"><button type="button" class="p" data-va="${x.rfc ? "abrir" : "facturacion"}" data-dia="${x.rfc ? id : x.lead_id}"><span class="ti"><svg><use href="#i-recibo"/></svg></span><span><b>${x.rfc ? "Abrir la venta" : "Datos de facturación"}</b><small>${x.rfc ? "Apartado, papeles, pago y entrega" : "Razón social y RFC; después se abre la venta"}</small></span></button>
        <button type="button" data-va="of_aceptada" data-dia="${id}"><span class="ti"><svg><use href="#i-wa"/></svg></span><span><b>Avisarle por WhatsApp</b><small>Con lo que tiene que mandar</small></span></button></div>`); } }); },
  of_aceptada: (id) => avisoOferta(id, "aceptada"), of_contra: (id) => avisoOferta(id, "contra"),
  rechazar: (id) => hoja({ titulo: "Rechazar oferta", nota: `${esc(buscar("ofertas", id).nombre_unidad)}, ${mxn(buscar("ofertas", id).monto)}, ${esc(buscar("ofertas", id).comprador || "comprador")}.`, campos: [{ nombre: "p_reject_reason", etiqueta: "Motivo", tipo: "select", requerido: true, vacio: "Elige el motivo", opciones: opciones(MOTIVOS) },
      { nombre: "p_note", etiqueta: "Nota", tipo: "texto_largo" }], boton: "Rechazar",
    enviar: async (v, k) => { await comando("respond_offer", { p_offer_id: id, p_action: "reject", ...v }, k); return "Oferta rechazada."; }, despues: () => avisoOferta(id, "rechazada") }),
  contraoferta: (id) => { const o = buscar("ofertas", id), firme = Boolean(ultimo.datos.precio_firme);
    return hoja({ titulo: firme ? "Contestar con el precio" : "Contraoferta",
      nota: firme ? `Precio firme: se le contesta con el precio de lista, <b>${mxn(o.precio_lista)}</b>. Ofreció ${mxn(o.monto)}.` : "",
      campos: [...(firme ? [] : [{ nombre: "p_counter_amount", etiqueta: "Monto de la contraoferta", tipo: "dinero", requerido: true, valor: o.precio_lista }]),
        { nombre: "p_note", etiqueta: "Nota", tipo: "texto_largo" }], boton: firme ? "Contestar" : "Enviar contraoferta",
      enviar: async (v, k) => { await comando("respond_offer", { p_offer_id: id, p_action: "counter", ...v, ...(firme ? { p_counter_amount: o.precio_lista } : {}) }, k);
        return "Registrado. Falta mandárselo."; }, despues: (v) => avisoOferta(id, "contra", firme ? 0 : v.p_counter_amount) }); },
  abrir: (id) => { const o = buscar("ofertas", id);
    return hoja({ titulo: "Abrir operación", nota: `${esc(o.nombre_unidad)} para ${esc(o.comprador || "")} por <b>${mxn(o.monto)}</b>. Lo siguiente es el apartado.`,
      campos: [], boton: "Abrir operación", enviar: async (v, k) => { const r = await comando("abrir_operacion", { p_offer_id: id }, k); vista.expediente = r.deal_id; return "Operación abierta."; } }); },
  precio: (id) => hoja({ titulo: "Autorizar precio", nota: (rcDe(id).precio
      ? `Neto ${mxn(rcDe(id).precio.neto)}; mínimo ${mxn(rcDe(id).precio.minimo)}. Te proponemos el sugerido de ${rcDe(id).origen === "renueva" ? "Renueva (15 %)" : "mercado abierto (25 %)"}.`
      : "Si lo dejas vacío, la base usa el neto × 1.25.") + " Nunca acepta un precio debajo del mínimo de Dirección.",
    campos: [{ nombre: "p_list_price", etiqueta: "Precio de lista, sin IVA", tipo: "dinero", valor: (rcDe(id).precio || {}).sugerido }], boton: "Autorizar",
    enviar: async (v, k) => { const r = await comando("autorizar_precio_lista", { p_asset_id: id, p_list_price: v.p_list_price }, k);
      return `Precio autorizado: ${mxn(r.list_price)}.`; } }),
  // Si no abre (sin señal, por ejemplo) se dice y se queda donde estaba
  expediente: async (id) => { try { await abrirExpediente(id); } catch (e) { vista.expediente = null; avisar(e.red ? "Sin señal: no se pudo abrir la venta." : e.message); } },
  // Corregir una grúa ya recibida. A la venta no: su página quedó sellada con esos datos.
  corregir_unidad: (id) => { const u = unidadV(id), r = rcDe(id), x = { ...u, ...(r.asset_id ? { marca: r.marca, modelo: r.modelo, anio: r.anio, ciudad: r.ciudad || u.ciudad, edo: r.estado_rep || u.estado, capacidad_t: r.capacidad_t ?? u.capacidad_t, horometro: r.horometro ?? u.horometro, familia: r.familia || u.familia } : {}) }, fija = !!r.en_sitio;
    if (["published", "reserved", "sold"].includes(u.publicacion)) return ventanaAcciones("Está a la venta", `<p class="nota">Lo que ve el comprador quedó sellado con estos datos. Para corregirla: quítala de la venta, corrígela y vuelve a pedir la publicación.</p>${u.publicacion === "published" ? `<div class="accs"><button type="button" class="p" data-va="pub_quitar" data-dia="${id}"><span class="ti"><svg><use href="#i-cerrar"/></svg></span><span><b>Quitar de la venta</b><small>Se vuelve a publicar cuando esté corregida</small></span></button></div>` : ""}`);
    if (!r.asset_id) return avisar("Esta grúa no trae recepción: no se puede corregir desde aquí.");
    return hoja({ titulo: "Corregir los datos de la grúa", nota: fija ? "Su página del sitio ya existe: tipo, marca, modelo y año no se cambian desde aquí, y lo que corrijas se pasa aparte a su página." : `${esc(u.nombre || r.nombre)}, ${esc(u.folio || r.folio)}. Conserva su folio, sus fotos y sus papeles.`,
      campos: [...(fija ? [] : [{ nombre: "p_familia", etiqueta: "Tipo de grúa", tipo: "select", requerido: true, valor: x.familia, opciones: Object.entries(FAMILIA).map(([v, t]) => ({ v, t })) }, { nombre: "p_marca", etiqueta: "Marca", requerido: true, valor: x.marca }, { nombre: "p_modelo", etiqueta: "Modelo", requerido: true, valor: x.modelo }, { nombre: "p_anio", etiqueta: "Año", tipo: "tel", requerido: true, valor: x.anio }]),
        { nombre: "p_capacidad_t", etiqueta: "Capacidad (toneladas)", tipo: "tel", valor: x.capacidad_t == null ? "" : +x.capacidad_t }, { nombre: "p_horometro", etiqueta: "Horómetro (horas)", tipo: "tel", valor: x.horometro },
        { nombre: "p_ciudad", etiqueta: "Ciudad donde está", requerido: true, valor: x.ciudad }, { nombre: "p_estado", etiqueta: "Estado", tipo: "select", requerido: true, vacio: "Elige el estado", valor: x.edo, opciones: ESTADOS_MX.map((e) => ({ v: e, t: e })) }],
      boton: "Guardar", enviar: async (v, k) => { const n = (t) => t == null ? null : numero(t), c = await comando("unidad_corregir", { p_asset_id: id, p_familia: v.p_familia || x.familia, p_marca: v.p_marca || x.marca, p_modelo: v.p_modelo || x.modelo, p_anio: v.p_anio ? numero(v.p_anio) : x.anio, p_capacidad_t: n(v.p_capacidad_t), p_horometro: n(v.p_horometro), p_ciudad: v.p_ciudad, p_estado: v.p_estado || null,
          p_antes: { tipo: r.familia, marca: r.marca, modelo: r.modelo, anio: r.anio, capacidad_t: r.capacidad_t, horometro: r.horometro, ciudad: r.ciudad, estado: r.estado_rep } }, k);
        return c.cambios ? `Corregida: ${pl(c.cambios, "dato")}.${c.en_sitio ? " Su página del sitio todavía trae el dato anterior." : ""}` : "No había nada que cambiar."; } }); },
  // Una nota se corrige, se mueve de día o se le pasa a otra persona. Lo que decía queda guardado.
  nota_editar: (id) => { const n = ((ultimo.datos.notas) || []).find((x) => x.id === id) || {};
    return hoja({ titulo: n.seguimiento ? "Mover o corregir el pendiente" : "Corregir la nota", nota: esc(nombreEntidad(n)), campos: [{ nombre: "p_texto", etiqueta: n.seguimiento ? "¿Qué hay que hacer?" : "Nota", tipo: "texto_largo", requerido: true, valor: n.texto },
        { nombre: "p_seguimiento", etiqueta: n.seguimiento ? "¿Para qué día?" : "Volver a contactar el", tipo: "fecha", requerido: !!n.seguimiento, valor: n.seguimiento || "", atajos: [{ t: "Mañana", v: hoyLocal(1) }, { t: "En 3 días", v: hoyLocal(3) }, { t: "En una semana", v: hoyLocal(7) }] },
        { nombre: "p_responsable", etiqueta: "¿Quién lo hace?", tipo: "select", requerido: true, valor: n.responsable || firma(), opciones: opcionesEquipo().concat(n.responsable && !opcionesEquipo().some((o) => o.v === n.responsable) ? [{ v: n.responsable, t: n.responsable }] : []) }],
      boton: "Guardar", enviar: async (v, k) => { await comando("nota_corregir", { p_nota_id: id, ...v, p_firma: firma(), p_antes: { texto: n.texto, seguimiento: n.seguimiento || null } }, k); return v.p_seguimiento ? `Listo. El ${fecha(v.p_seguimiento)} le aparece a ${v.p_responsable}.` : "Nota corregida."; } }); },
};


// ---- Recepción de unidades (0057) ---------------------------------
// Lo primero que pasa con la grúa de un vendedor: se da de alta, se revisa
// contra lo que pide GrúaXpert (los mismos puntos de la hoja «Vende tu
// grúa») y se decide. Aceptada, sigue el camino de siempre: precio,
// revisión en sitio y publicación. El piso y el sugerido salen de la base
// según el origen (Renueva o mercado abierto).
const ESTADO_RC = { recibida: ["Recibida", "yl"], en_revision: ["En revisión", "yl"], aceptada: ["Aceptada", "ok"], rechazada: ["No entró", ""] };
const CANAL_RC = { whatsapp: "WhatsApp", formulario: "Formulario del sitio", llamada: "Llamada", referido: "Recomendación", otro: "Otro" };
const ESTADOS_MX = ["Aguascalientes", "Baja California", "Baja California Sur", "Campeche", "Chiapas", "Chihuahua", "Ciudad de México", "Coahuila", "Colima",
  "Durango", "Estado de México", "Guanajuato", "Guerrero", "Hidalgo", "Jalisco", "Michoacán", "Morelos", "Nayarit", "Nuevo León", "Oaxaca", "Puebla",
  "Querétaro", "Quintana Roo", "San Luis Potosí", "Sinaloa", "Sonora", "Tabasco", "Tamaulipas", "Tlaxcala", "Veracruz", "Yucatán", "Zacatecas"];
const firmaRc = () => "\n\n" + firmaBloque();
function mensajeRc(r) {
  const n = primerNombre(r.vendedor), u = r.nombre;
  if (r.estado === "aceptada") return `Hola ${n} 👋 Tu ${u} pasó nuestra revisión de papeles.\n\nTu neto acordado: *${mxn(r.neto_acordado)}*, por escrito.\nEl siguiente paso es la revisión en sitio, que *pagamos nosotros*. ¿Qué día te acomoda?` + firmaRc(r);
  if (r.estado === "rechazada") return `Hola ${n}, gracias por pensar en nosotros para tu ${u}.\n\nPor ahora no la podemos tomar: ${r.motivo || ""}\n\nSi algo cambia, escríbenos y la volvemos a revisar.` + firmaRc(r);
  const faltan = (r.faltan || []).filter((k) => k === "fotos" || k === "factura");
  return `Hola ${n} 👋 Recibimos los datos de tu ${u}.\n\n` + (faltan.length
    ? `Para valuarla nos falta:\n${faltan.includes("fotos") ? "• Fotos de frente, costados, pluma, cabina, placa de serie y horómetro\n" : ""}${faltan.includes("factura") ? "• Foto de la factura (o la cadena de facturas)\n" : ""}\nCon eso te damos su valor de mercado y *tu neto por escrito*.`
    : `Ya la estamos revisando. En cuanto terminemos te damos su valor de mercado y *tu neto por escrito*.`) + firmaRc(r);
}
function tarjetaRecepcion(r, puntos) {
  const abierta = r.estado === "recibida" || r.estado === "en_revision";
  const ob = puntos.filter((p) => p.o), ok = ob.filter((p) => ((r.revision || {})[p.k] || {}).v === "si").length;
  const link = wa(r.telefono, mensajeRc(r));
  const docs = (r.documentos_pendientes || []).filter((x) => x.estado === "Falta").length;
  const pr = r.precio;
  // 28 dic 2026: lo que el dueño ya dijo en su registro en línea se enseña junto al
  // punto que le toca. Es su dicho, no una comprobación: no marca nada por sí solo.
  const de = r.declarado || null, nf = (r.fotos || []).length + (r.fotos_formulario || 0), dijo = {};
  if (nf) dijo.fotos = `Mandó ${nf} foto${nf === 1 ? "" : "s"}${de ? " en su registro " + de.folio : ""}.`;
  if (de) {
    if (de.factura) dijo.factura = `El dueño dijo: factura «${de.factura}»${de.origen ? ", origen " + de.origen.toLowerCase() : ""}.`;
    if (de.sin_adeudos) { dijo.gravamenes = "El dueño declaró: sin adeudos, embargos ni gravámenes."; dijo.repuve = "El dueño declaró: sin reporte de robo."; }
    if (de.trabajando) dijo.trabajando = `El dueño dijo: ${de.trabajando.charAt(0).toLowerCase() + de.trabajando.slice(1)}.`;
  }
  const fila = (p) => { const x = (r.revision || {})[p.k] || {}, v = x.v || "";
    const b = (val, cls, txt) => `<button type="button" class="${cls}" aria-pressed="${v === val}" data-accion="rc_punto" data-id="${r.asset_id}" data-p="${p.k}" data-v="${val}"${abierta ? "" : " disabled"}>${txt}</button>`;
    const dj = dijo[p.k];
    return `<div class="rc-punto"><div class="t"><b>${esc(p.t)}${p.o ? "" : " <small style='display:inline;font-weight:600'>(si aplica)</small>"}</b><small>${esc(p.d)}</small>${dj ? `<span class="dijo">${esc(dj)}</span>` : ""}${v === "no" && x.nota ? `<em>${esc(x.nota)}</em>` : ""}</div>
      <div class="rc-seg" role="group" aria-label="${esc(p.t)}">${b("si", "si", "Sí")}${b("no", "no", "No")}${p.o ? "" : b("no_aplica", "na", "N/A")}</div></div>`; };
  const acc = [];
  if (abierta) {
    acc.push(r.faltan && r.faltan.length ? "" : `<button class="btn btn-yl btn-sm" data-accion="rc_aceptar" data-id="${r.asset_id}">Aceptar unidad</button>`);
    acc.push(`<button type="button" class="btn ${r.faltan && r.faltan.length ? "btn-yl" : "btn-cl"} btn-sm verp" data-verp="${r.asset_id}">${(vista.rcVer || {})[r.asset_id] ? "Cerrar la revisión" : "Hacer la revisión"}</button>`);
    if (!r.telefono) acc.push(`<button class="btn btn-cl btn-sm" data-accion="vendedor" data-id="${r.asset_id}">Registrar vendedor</button>`);
    acc.push(`<button class="btn btn-cl btn-sm" data-accion="rc_fotos" data-id="${r.asset_id}">Subir fotos</button>`);
    if (puedeDocs()) acc.push(`<button class="btn btn-cl btn-sm" data-accion="rc_doc" data-id="${r.asset_id}">Subir documento</button>`);
    if (r.origen === "renueva") acc.push(`<button class="btn btn-cl btn-sm" data-accion="rc_historial" data-id="${r.asset_id}">${r.historial ? "Editar historial" : "Historial de trabajo"}</button>`);
    acc.push(`<button class="btn btn-cl btn-sm" data-accion="rc_rechazar" data-id="${r.asset_id}">No la tomamos</button>`);
  } else if (r.estado === "aceptada") {
    const u = ((ultimo.datos || {}).unidades || []).find((x) => x.id === r.asset_id) || {};
    if (!u.precio_lista && !sinVendedor(r)) acc.push(`<button class="btn btn-yl btn-sm" data-accion="rc_precio" data-id="${r.asset_id}">Autorizar precio</button>`);
    if (!sinVendedor(r) && r.telefono) acc.push(`<button class="btn btn-cl btn-sm" data-accion="vendedor" data-id="${r.asset_id}">Editar vendedor</button>`);
    if (u.puede_programar) acc.push(`<button class="btn ${u.precio_lista ? "btn-yl" : "btn-cl"} btn-sm" data-accion="programar" data-id="${r.asset_id}">Programar revisión en sitio</button>`);
    if (r.origen === "renueva") acc.push(`<button class="btn btn-cl btn-sm" data-accion="rc_historial" data-id="${r.asset_id}">${r.historial ? "Editar historial" : "Historial de trabajo"}</button>`);
    acc.push(`<button class="btn btn-cl btn-sm" data-accion="rc_fotos" data-id="${r.asset_id}">Subir fotos</button>`);
    if (puedeDocs()) acc.push(`<button class="btn btn-cl btn-sm" data-accion="rc_doc" data-id="${r.asset_id}">Subir documento</button>`);
  } else if (r.estado === "rechazada" && (ultimo.roles || []).includes("direction")) {
    acc.push(`<button class="btn btn-cl btn-sm" data-accion="rc_reabrir" data-id="${r.asset_id}">Reabrir</button>`);
  }
  if (r.estado !== "rechazada") acc.push(`<button class="btn btn-cl btn-sm" data-accion="corregir_unidad" data-id="${r.asset_id}">Corregir datos</button>`);
  if (r.estado !== "rechazada") acc.push(btnNota("unidad", r.asset_id));
  if (r.telefono && r.estado !== "rechazada") acc.push(`<button class="btn btn-cl btn-sm" data-accion="escribir" data-ctx="vendedor" data-id="${r.asset_id}">Escribirle</button>`);
  const verFotos = (r.fotos || []).length + (r.fotos_formulario || 0);
  if (verFotos) acc.push(`<button class="btn btn-cl btn-sm" data-accion="rc_ver_fotos" data-id="${r.asset_id}">Ver fotos (${verFotos})</button>`);
  const nombresFaltan = (r.faltan || []).map((k) => (puntos.find((p) => p.k === k) || {}).t).filter(Boolean);
  const docsHtml = r.estado === "rechazada" ? "" : bloqueDocsRc(r);
  return `<article class="tarjeta rc aparece${abierta ? "" : " rc-cerrada"}${r.estado === "rechazada" ? " apagada" : ""}${(vista.rcVer || {})[r.asset_id] ? " ver" : ""}" data-key="${r.asset_id}" data-f="${abierta ? "pend" : r.estado === "aceptada" ? "acep" : "rech"}${r.estado !== "rechazada" && docs ? " docs" : ""}${sinVendedor(r) ? " sinv" : ""}">
    ${datosX([["Vendedor", sinVendedor(r) ? est("Por registrar", "a") : esc(r.vendedor)], ["WhatsApp", tel2(r.telefono)], ["Empresa", esc(r.empresa || "")], ["Llegó", `${hace(r.recibida)}${r.recibio ? ", la recibió " + esc(primerNombre(r.recibio)) : ""}`], ["Origen", `${r.origen === "renueva" ? "Programa Renueva" : "Mercado abierto"}, ${esc(CANAL_RC[r.canal] || r.canal)}`], [abierta ? "" : "La aceptó", r.estado === "aceptada" && r.decidido_por && r.decidido ? `${esc(primerNombre(r.decidido_por))}, ${hace(r.decidido)}` : ""]])}
    ${pr && r.estado !== "rechazada" ? `<details class="rc-pre"><summary><span><small>${r.neto_acordado ? "Neto acordado" : "Neto que pide"}</small><b>${mxn(pr.neto)}</b></span><span><small>Mínimo</small><b>${mxn(pr.minimo)}</b></span><span class="fuerte"><small>Sugerido</small><b>${mxn(pr.sugerido)}</b></span><svg><use href="#i-chev"/></svg></summary>
      <p class="rc-nota">Sugerido con ${pr.margen_ref_pct} % de margen de referencia. El mínimo cubre ${mxn(r.costos)} de costos, ${esc(String(+r.cargo_pct))} % de ${r.origen === "renueva" ? "reserva" : "reserva y captación"} y el piso de 10 % y $150,000.</p></details>` :
      r.estado === "rechazada" || sinVendedor(r) ? "" : `<p class="rc-nota">Falta el neto del vendedor; con él salen el mínimo y el precio sugerido.</p>`}
    ${r.nota ? `<p class="msg">${esc(r.nota)}</p>` : ""}
    ${abierta ? `<div class="rc-prog"><div class="t"><span>Revisión previa</span><b>${ok} de ${ob.length}</b></div><div class="rc-barra${ok === ob.length ? " listo" : ""}"><i style="width:${ob.length ? Math.round(ok / ob.length * 100) : 0}%"></i></div></div>
      <div class="rc-puntos">${puntos.map(fila).join("")}</div>
      ${nombresFaltan.length ? `<div class="rc-falta">Para aceptarla falta «sí» en: ${esc(nombresFaltan.join(", "))}.</div>` : ""}` : ""}
    ${docsHtml}
    ${r.origen === "renueva" ? (r.historial ? `<div class="rc-hist"><b>Historial de trabajo:</b> ${esc(r.historial.servicios)} servicios en ${esc(r.historial.periodo)} · desde ${esc(r.historial.desde)} · último mantenimiento ${esc(r.historial.ultimo_mant)}${(r.historial.registro || []).length ? ` · ${(r.historial.registro || []).length} registro${(r.historial.registro || []).length > 1 ? "s" : ""} de mantenimiento` : ""}.</div>`
      : `<div class="rc-hist">Falta el <b>historial de trabajo</b>: se muestra en su ficha. Pídelo a la operación de Marín Grúas, sin datos de clientes.</div>`) : ""}
    ${r.estado === "rechazada" && r.motivo ? `<div class="rc-motivo"><b>No entró:</b> ${esc(r.motivo)}${r.decidido_por ? ` · ${esc(primerNombre(r.decidido_por))}, ${hace(r.decidido)}` : ""}</div>` : ""}
    ${notaLinea(r.asset_id)}
    <div class="acciones">${acc.filter(Boolean).join("")}</div></article>`;
}
const puedeDocs = () => { const ro = (ultimo && ultimo.roles) || []; return ro.includes("documentary") || ro.includes("direction"); };
const ESTADO_DOC_RC = { missing: ["Falta", ""], received: ["Por revisar", "rev"], under_review: ["Por revisar", "rev"],
  approved: ["Aceptado", "ok"], rejected: ["Rechazado", "mal"], expired: ["Venció: pide uno nuevo", "mal"] };
function filaDocRc(r, x) {
  const [t, c] = ESTADO_DOC_RC[x.estado] || [x.estado, ""], b = [], p = puedeDocs();
  if (x.archivo_id && x.archivo_estado !== "rechazado") b.push(`<button class="btn btn-cl" data-accion="ver_archivo" data-id="${x.archivo_id}">Ver</button>`);
  if (p && x.archivo_id && x.archivo_estado === "recibido") b.push(`<button class="btn btn-yl" data-accion="archivo_ok" data-id="${x.archivo_id}">Aceptar</button>`,
    `<button class="btn btn-cl" data-accion="archivo_no" data-id="${x.archivo_id}">Rechazar</button>`);
  if (p && (x.estado === "missing" || x.estado === "rejected" || x.estado === "expired"))
    b.push(`<button class="btn btn-cl" data-accion="rc_doc" data-id="${r.asset_id}" data-clase="${x.clave}">Subir</button>`);
  const det = x.estado === "rejected" && x.motivo ? `${t}: ${esc(x.motivo)}` : x.subido && x.estado !== "missing" ? `${t} · ${hace(x.subido)}` : t;
  return `<div class="rc-doc"><div class="t"><b>${esc(x.documento)}</b><small class="${c}">${det}</small></div>${b.length ? `<div class="b">${b.join("")}</div>` : ""}</div>`;
}
function bloqueDocsRc(r) {
  const ds = r.documentos || []; if (!ds.length) return "";
  const base = ds.filter((x) => x.core), extra = ds.filter((x) => !x.core);
  const ok = base.filter((x) => x.estado === "approved").length, conArchivo = extra.filter((x) => x.archivo_id).length;
  return `<details class="rc-docs"><summary class="rc-docs-t"><b>Documentos del vendedor</b><span>${ok} de ${base.length} aceptados</span><svg><use href="#i-chev"/></svg></summary>
    ${base.map((x) => filaDocRc(r, x)).join("")}
    ${extra.length ? `<details${extra.some((x) => x.archivo_estado === "recibido") ? " open" : ""}><summary>Otros documentos${conArchivo ? ` (${conArchivo} recibido${conArchivo > 1 ? "s" : ""})` : ""}</summary>${extra.map((x) => filaDocRc(r, x)).join("")}</details>` : ""}</details>`;
}
const rcDe = (id) => ((ultimo.datos || {}).recepcion || []).find((r) => r.asset_id === id) || {};
async function galeriaRc(id) {
  const r = rcDe(id);
  const fondo = document.createElement("div"); fondo.className = "hoja-fondo";
  fondo.innerHTML = `<div class="hoja aparece"><h3>Fotos · ${esc(r.nombre || "")}</h3><p class="nota">Las ligas vencen en 10 minutos.</p><div class="galeria"><div class="vacio" style="grid-column:1/-1">Cargando fotos…</div></div>
    <div class="pie"><button type="button" class="btn btn-cl" data-cerrar>Cerrar</button></div></div>`;
  document.body.appendChild(fondo);
  const cerrar = () => fondo.remove();
  fondo.addEventListener("click", (e) => { if (e.target === fondo || e.target.hasAttribute("data-cerrar")) cerrar(); });
  const urls = [];
  try {
    if (r.fotos_formulario && r.submission_id) urls.push(...((await comando("fotos_solicitud", { submission_id: r.submission_id })).urls || []));
    for (const f of (r.fotos || [])) { try { urls.push((await comando("ver_archivo", { archivo_id: f.id })).url); } catch (e) { /* una que falle no tumba las demás */ } }
  } catch (e) { avisar(e.message); }
  fondo.querySelector(".galeria").innerHTML = urls.length ? urls.map((u) => `<a href="${esc(u)}" target="_blank" rel="noopener"><img src="${esc(u)}" alt="" loading="lazy"></a>`).join("")
    : `<div class="vacio" style="grid-column:1/-1">No se pudieron abrir las fotos.</div>`;
}
Object.assign(ACCIONES, {
  recibir: (subId) => {
    const s = subId ? ((ultimo.datos.bandeja) || []).find((x) => x.id === subId) || {} : {};
    hoja({ titulo: "Recibir unidad", borrador: subId ? "" : "recibir", despues: (v, r) => abrirUnidad(r.id), nota: subId ? `Llegó por el formulario del sitio${s.mensaje ? ": «" + esc(s.mensaje) + "»" : "."}` : "La grúa que te mandó un vendedor por WhatsApp, llamada o recomendación. Entra como «Recibida» y se revisa antes de decidir.",
      campos: [{ nombre: "p_origen", etiqueta: "Origen", tipo: "opciones", requerido: true, opciones: [
          { v: "abierto", t: "Mercado abierto", d: "Un vendedor que ya la tenía a la venta. Margen de referencia 25 %." },
          { v: "renueva", t: "Programa Renueva", d: "Un aliado de Marín Grúas. Margen de referencia 15 %, sin captación." }] },
        { nombre: "p_canal", etiqueta: "Llegó por", tipo: "select", requerido: true, valor: subId ? "formulario" : "whatsapp", opciones: Object.entries(CANAL_RC).map(([v, t]) => ({ v, t })) },
        { nombre: "p_familia", etiqueta: "Tipo de grúa", tipo: "select", requerido: true, vacio: "Elige el tipo", opciones: Object.entries(FAMILIA).map(([v, t]) => ({ v, t })) },
        { nombre: "p_marca", etiqueta: "Marca", requerido: true }, { nombre: "p_modelo", etiqueta: "Modelo", requerido: true },
        { nombre: "p_anio", etiqueta: "Año", tipo: "tel", requerido: true }, { nombre: "p_capacidad_t", etiqueta: "Capacidad (toneladas)", tipo: "tel" },
        { nombre: "p_horometro", etiqueta: "Horómetro (horas)", tipo: "tel" },
        { nombre: "p_ciudad", etiqueta: "Ciudad donde está", requerido: true },
        { nombre: "p_estado", etiqueta: "Estado", tipo: "select", requerido: true, vacio: "Elige el estado", opciones: ESTADOS_MX.map((e) => ({ v: e, t: e })) },
        { nombre: "p_vendedor_nombre", etiqueta: "Quién vende", requerido: true, valor: s.nombre || "" },
        { nombre: "p_vendedor_telefono", etiqueta: "Su WhatsApp (10 dígitos)", tipo: "tel", requerido: true, valor: s.telefono || "" },
        { nombre: "p_vendedor_empresa", etiqueta: "Empresa", valor: s.empresa || "" },
        { nombre: "p_neto_pedido", etiqueta: "Neto que pide, sin IVA", tipo: "dinero" },
        { nombre: "p_nota", etiqueta: "Nota", tipo: "texto_largo", valor: subId ? (s.mensaje || "") : "" }],
      boton: "Recibir unidad", enviar: async (v, k) => {
        const r = await comando("recibir_unidad", { ...v, p_estado: v.p_estado || null, p_submission_id: subId || null,
          p_anio: numero(v.p_anio), p_capacidad_t: v.p_capacidad_t == null ? null : numero(v.p_capacidad_t), p_horometro: v.p_horometro == null ? null : numero(v.p_horometro) }, k);
        vista.pestana = "recepcion"; vista.elegida = true;
        return { msg: `Recibida como ${r.folio}. Ahora revísala punto por punto.`, id: r.asset_id }; } }); },
  rc_punto: async (id, el) => {
    const p = el.dataset.p, v = el.dataset.v, actual = el.getAttribute("aria-pressed") === "true";
    const valor = actual ? "pendiente" : v;
    if (valor === "no") {
      const pt = ((ultimo.datos.puntos_recepcion) || []).find((x) => x.k === p) || {};
      return hoja({ titulo: pt.t || "Punto de revisión", nota: "Anota qué falta o qué está mal: se usa para pedírselo al vendedor.",
        campos: [{ nombre: "p_nota", etiqueta: "Qué falta o qué está mal", tipo: "texto_largo", requerido: true }], boton: "Guardar «no»",
        enviar: async (x, k) => { await comando("revisar_recepcion", { p_asset_id: id, p_punto: p, p_valor: "no", p_nota: x.p_nota }, k); return "Guardado."; } });
    }
    el.closest(".rc-seg").querySelectorAll("button").forEach((b) => b.disabled = true);
    try { await comando("revisar_recepcion", { p_asset_id: id, p_punto: p, p_valor: valor }, crypto.randomUUID ? crypto.randomUUID() : String(Date.now())); await cargar(); }
    catch (e) { avisar(e.message); el.closest(".rc-seg").querySelectorAll("button").forEach((b) => b.disabled = false); }
  },
  rc_aceptar: (id) => { const r = rcDe(id);
    hoja({ titulo: "Aceptar unidad", nota: `${esc(r.nombre)}. Pasó la revisión previa. El neto queda como el del vendedor hasta que se firme el acuerdo, y con él se calculan el mínimo y el precio.`,
      campos: [{ nombre: "p_neto", etiqueta: "Neto acordado con el vendedor, sin IVA", tipo: "dinero", requerido: true, valor: r.neto_pedido },
        { nombre: "p_motivo", etiqueta: "Nota", tipo: "texto_largo" }],
      boton: "Aceptar", enviar: async (v, k) => { const x = await comando("decidir_recepcion", { p_asset_id: id, p_decision: "aceptar", ...v }, k);
        return `Aceptada con neto de ${mxn(x.neto)}. Sigue autorizar el precio.`; } }); },
  rc_rechazar: (id) => { const r = rcDe(id);
    hoja({ titulo: "No la tomamos", nota: `${esc(r.nombre)}. El motivo se guarda y va en el mensaje al vendedor.`, peligro: true,
      campos: [{ nombre: "p_motivo", etiqueta: "Motivo", tipo: "texto_largo", requerido: true,
        valor: (r.con_no || []).map((k) => (((r.revision || {})[k] || {}).nota) || "").filter(Boolean).join(". ") }],
      boton: "Guardar", enviar: async (v, k) => { await comando("decidir_recepcion", { p_asset_id: id, p_decision: "rechazar", ...v }, k);
        return "Guardada. Avísale al vendedor con «Escribirle»."; } }); },
  rc_reabrir: (id) => hoja({ titulo: "Reabrir la recepción", nota: esc(rcDe(id).nombre || ""), campos: [], boton: "Reabrir",
    enviar: async (v, k) => { await comando("decidir_recepcion", { p_asset_id: id, p_decision: "reabrir" }, k); return "Reabierta."; } }),
  rc_precio: (id) => { const r = rcDe(id), pr = r.precio || {};
    hoja({ titulo: "Autorizar precio", nota: `${esc(r.nombre)}. Neto ${mxn(pr.neto)}; mínimo ${mxn(pr.minimo)}. La base no acepta un precio debajo del mínimo.`,
      campos: [{ nombre: "p_list_price", etiqueta: "Precio de lista, sin IVA", tipo: "dinero", requerido: true, valor: pr.sugerido }], boton: "Autorizar",
      enviar: async (v, k) => { const x = await comando("autorizar_precio_lista", { p_asset_id: id, p_list_price: v.p_list_price }, k);
        return `Precio autorizado: ${mxn(x.list_price)}.`; } }); },
  rc_fotos: (id) => { const r = rcDe(id);
    hoja({ titulo: "Subir fotos", nota: `${esc(r.nombre)}. Las que mandó por WhatsApp: frente, costados, pluma, cabina, placa de serie y horómetro.`,
      campos: [{ nombre: "fotos", etiqueta: "Fotos", tipo: "archivo", requerido: true, max: 12, acepta: "image/*", ayuda: "Hasta 12 a la vez. Se reducen solas para subir rápido." }],
      boton: "Subir", enviar: async (v) => { let n = 0;
        for (const f of v.fotos) { await subir("foto_recepcion", id, f, null, (crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + n))); n++; }
        return `${n} foto${n > 1 ? "s" : ""} guardada${n > 1 ? "s" : ""}.`; } }); },
  rc_ver_fotos: (id) => galeriaRc(id),
  rc_doc: (id, el) => { const r = rcDe(id), clase = el && el.dataset.clase, ds = r.documentos || [];
    const x = ds.find((d) => d.clave === clase);
    hoja({ titulo: x ? `Subir: ${x.documento}` : "Subir documento", nota: `${esc(r.nombre)}. El que te mandó el vendedor por WhatsApp o correo. Queda «Por revisar» hasta que Documental o Dirección lo acepte.`,
      campos: (x ? [] : [{ nombre: "clase", etiqueta: "Documento", tipo: "select", requerido: true, vacio: "Elige el documento",
          opciones: ds.filter((d) => d.estado !== "approved").map((d) => ({ v: d.clave, t: d.documento + (d.core ? "" : " (si aplica)") })) }])
        .concat([{ nombre: "f", etiqueta: "Archivo", tipo: "archivo", requerido: true, acepta: "image/*,application/pdf", ayuda: "Foto o PDF de hasta 8 MB." }]),
      boton: "Subir", enviar: async (v, k) => { const f = Array.isArray(v.f) ? v.f[0] : v.f;
        const res = await subir("documento_unidad", id, f, { clase: x ? clase : v.clase }, k);
        return res && res.duplicado ? "Ese archivo ya estaba guardado." : "Guardado. Queda por revisar."; } }); },
  rc_historial: (id) => { const r = rcDe(id), h = r.historial || {};
    hoja({ titulo: "Historial de trabajo", nota: `${esc(r.nombre)}. Sale en su ficha como «Trabaja hoy en una flotilla en operación». Sólo datos reales de la operación, sin clientes ni lugares de obra.`,
      campos: [{ nombre: "servicios", etiqueta: "Servicios en los últimos 12 meses", tipo: "tel", requerido: true, valor: h.servicios },
        { nombre: "desde", etiqueta: "Trabaja en la flotilla desde (año)", tipo: "tel", requerido: true, valor: h.desde },
        { nombre: "ultimo_mant", etiqueta: "Último mantenimiento (ej. Ago 2026)", requerido: true, valor: h.ultimo_mant },
        { nombre: "trabajos", etiqueta: "Trabajos que ha hecho (uno por renglón)", tipo: "texto_largo", valor: (h.trabajos || []).join("\n") },
        { nombre: "registro", etiqueta: "Mantenimientos y reparaciones (uno por renglón: fecha | qué se hizo | estado)", tipo: "texto_largo",
          valor: (h.registro || []).map((x) => [x.fecha, x.que, x.estado].filter(Boolean).join(" | ")).join("\n") }],
      boton: "Guardar historial", enviar: async (v, k) => {
        const lineas = (t) => String(t || "").split(/\n+/).map((x) => x.trim()).filter(Boolean);
        await comando("guardar_historial", { p_asset_id: id, p_historial: { servicios: v.servicios, desde: v.desde, ultimo_mant: v.ultimo_mant,
          trabajos: lineas(v.trabajos), registro: lineas(v.registro).map((x) => { const [fecha, que, estado] = x.split("|").map((y) => (y || "").trim()); return que ? { fecha, que, estado } : { fecha: "", que: fecha, estado: "" }; }) } }, k);
        return "Historial guardado."; } }); },
});

// ---- Archivos: se preparan en el teléfono y viajan a la función ------
// Las fotos se reducen a 2000 px en JPEG (un comprobante legible pesa
// menos de 1 MB); los PDF viajan tal cual, hasta 8 MB.
async function aDataUrl(f) {
  if (f.type === "application/pdf") {
    if (f.size > 8 * 1024 * 1024) throw new Error("El PDF pesa más de 8 MB. Mándalo por WhatsApp.");
    return await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(new Error("No se pudo leer el archivo.")); r.readAsDataURL(f); });
  }
  if (!/^image\//.test(f.type)) throw new Error("Manda una foto o un PDF.");
  let img;
  try { img = await createImageBitmap(f); }
  catch { throw new Error("No se pudo leer la foto. Intenta con otra o mándala en PDF."); }
  const k = Math.min(1, 2000 / Math.max(img.width, img.height));
  const c = document.createElement("canvas"); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.82);
}
async function subir(tipo, ref, archivo, extra, llave) {
  return comando("subir_archivo", { tipo, ref, archivo: await aDataUrl(archivo), nombre: archivo.name, ...(extra || {}) }, llave);
}
async function abrirArchivo(id) {
  // La ventana se abre en el toque (si no, el teléfono la bloquea) y luego
  // recibe la liga firmada, que vence en 10 minutos.
  const w = window.open("", "_blank");
  try {
    const r = await comando("ver_archivo", { archivo_id: id });
    if (w) w.location.href = r.url; else location.href = r.url;
  } catch (e) { if (w) w.close(); avisar(e.message); }
}

const USOS_CLIENTE = [
  { v: "production", t: "En la producción de mi empresa", d: "La operamos nosotros en nuestras obras o planta." },
  { v: "rental_to_third_parties", t: "La rentaré a terceros", d: "Mi empresa renta equipo." },
  { v: "services_to_third_parties", t: "Daré servicios con ella", d: "Maniobras o izajes para clientes." },
  { v: "commercialization", t: "La revenderé", d: "Compro para vender." },
  { v: "final_use", t: "Uso personal, no empresarial", d: "Aplica la protección al consumidor; la aprueba Dirección." },
];
const TIPO_FALLA = {
  visible_quality: { t: "Algo que se ve", d: "Golpe, faltante o daño a la vista. Es el de plazo más corto: avísanos en cuanto lo veas." },
  condition_correspondence: { t: "No es lo que se describió", d: "Algo distinto a la ficha o al reporte de revisión." },
  internal_defect: { t: "Falla interna", d: "Motor, hidráulico, eléctrico o algo que no se veía al entregar." },
  warranty_component: { t: "Pieza en garantía", d: "Una pieza que cubre la garantía de la compra." },
  title_import: { t: "Papeles, propiedad o importación", d: "Factura, pedimento, gravamen o propiedad." },
};
const compra = (id) => (((ultimo && ultimo.datos && ultimo.datos.compras) || []).find((c) => c.id === id)) || {};
const unidadV = (id) => (((ultimo && ultimo.datos && ultimo.datos.unidades) || []).find((u) => u.id === id)) || {};

Object.assign(ACCIONES, {
  // --- Bandeja de avisos ---
  filtro_avisos: (id) => { vista.filtroAvisos = id; vista.pestana = "avisos"; vista.elegida = true; pintar(ultimo); },
  ver_aviso: (id) => { const m = ((ultimo.datos.avisos) || []).find((x) => x.id === id); if (!m) return;
    const f = document.createElement("div"); f.className = "hoja-fondo";
    f.innerHTML = `<div class="hoja aparece"><p class="pre">${esc(m.canal === "whatsapp" ? "WhatsApp" : "Correo")} para ${esc(ROL_AVISO[m.rol] || m.rol)}</p>
      <h3 style="margin-top:4px">${esc(m.nombre || "Sin nombre")}</h3>
      <p class="nota">${esc(m.para || "Sin correo ni teléfono: hay que contactarlo a mano.")} · ${esc(ESTADO_AVISO[m.estado] ? ESTADO_AVISO[m.estado][0] : m.estado)}${m.error ? " · " + esc(m.error) : ""}</p>
      <div style="margin-top:14px">${vistaAviso(m)}</div>
      <div class="pie">${m.estado === "fallido" || m.estado === "sin_canal" ? `<button class="btn btn-yl" data-reintentar>Reintentar</button>` : ""}
        <button class="btn btn-cl" data-cerrar>Cerrar</button></div></div>`;
    document.body.appendChild(f);
    f.addEventListener("click", async (e) => {
      if (e.target === f || e.target.hasAttribute("data-cerrar")) f.remove();
      if (e.target.hasAttribute("data-reintentar")) {
        try { await comando("reintentar_mensaje", { p_id: id }, crypto.randomUUID()); f.remove(); avisar("Listo: se vuelve a intentar."); await cargar(); }
        catch (err) { avisar(err.message); }
      }
    }); },
  // --- Revisión en sitio ---
  programar: (id) => programarRev(id),
  ver_revision: async (id) => { try { await abrirRevision(id); } catch (e) { vista.revision = null; avisar(e.red ? "Sin señal: no se pudo abrir la revisión." : e.message); } },
  // Si el inspector no puede ir: otra persona, o se cancela. Al que tenía la revisión se le avisa.
  mover_revision: (id) => { const u = ((ultimo.datos.unidades) || []).find((x) => x.id === id) || {}, ins = ultimo.datos.inspectores || [];
    hoja({ titulo: "Mover o cancelar la revisión", nota: `${esc(u.nombre || "")} · ${fol(u.revision.folio)} con ${esc(u.revision.inspector || "")}. Se le avisa a quien la tenía.`,
      campos: [{ nombre: "p_inspector_id", etiqueta: "Quién la hace ahora", tipo: "select", valor: "", requerido: true,
          opciones: [{ v: "", t: "Elige…" }].concat(ins.filter((x) => x.id !== u.revision.inspector_id).map((x) => ({ v: x.id, t: `${x.nombre} · ${x.rol}` })),
            [{ v: "cancelar", t: "Nadie: cancelar la revisión" }]) },
        { nombre: "p_motivo", etiqueta: "Motivo", tipo: "texto_largo", requerido: true }],
      boton: "Guardar", enviar: async (v, k) => { const r = await comando("reasignar_revision",
        { p_folio: u.revision.folio, p_inspector_id: v.p_inspector_id === "cancelar" ? null : v.p_inspector_id, p_motivo: v.p_motivo }, k);
        return r.estado === "cancelada" ? "Revisión cancelada." : "Revisión reasignada."; } }); },
  // --- Publicar: el equipo pide, Dirección aprueba (quien pide no aprueba) ---
  pub_pedir: (id) => { const u = buscar("unidades", id);
    hoja({ titulo: "Pedir publicación", nota: `${esc(u.nombre)}. Dirección la aprueba; al aprobar, la base revisa que todo esté completo.`,
      campos: [{ nombre: "p_nivel", etiqueta: "Cómo sale", tipo: "opciones", requerido: true, valor: "vitrina", opciones: [
        { v: "vitrina", t: "En vitrina", d: "Con precio; la revisión en sitio se hace antes de cualquier pago del comprador." },
        { v: "revisada", t: "Revisada en sitio", d: "Con su revisión aprobada y el expediente completo." }] }],
      boton: "Pedir", enviar: async (v, k) => { const r = await comando("solicitar_publicacion", { p_asset_id: id, p_nivel: v.p_nivel }, k);
        return r.falta ? `Pedida. Falta: ${r.falta}` : "Pedida: lista para que Dirección la apruebe."; } }); },
  pub_aprobar: (id) => { const u = buscar("unidades", id);
    hoja({ titulo: "Aprobar y publicar", nota: `${esc(u.nombre)} sale ${u.solicitud.nivel === "revisada" ? "<b>revisada en sitio</b>" : "<b>en vitrina</b>"} a ${mxn(u.precio_lista)}. Entra a la página en la siguiente actualización del sitio.`,
      campos: [], boton: "Aprobar y publicar", enviar: async (v, k) => { await comando("aprobar_publicacion", { p_publication_id: u.publicacion_id }, k); return "Publicada."; } }); },
  // Sin exclusividad el dueño puede venderla por su lado: se quita del sitio en un paso.
  pub_quitar: (id) => { const u = buscar("unidades", id);
    hoja({ titulo: "Quitar de la venta", nota: `${esc(u.nombre)} deja de verse en la página. Se puede volver a publicar después con «Pedir publicación».`,
      campos: [{ nombre: "p_reason", etiqueta: "Por qué", tipo: "opciones", requerido: true, valor: "vendida_dueno", opciones: [
        { v: "vendida_dueno", t: "El dueño la vendió por su lado" }, { v: "retirada_dueno", t: "El dueño ya no la quiere vender" },
        { v: "pausa", t: "Pausa (fotos, precio o revisión)" }, { v: "otro", t: "Otro motivo" }] },
        { nombre: "nota", etiqueta: "Nota", tipo: "texto_largo" }],
      boton: "Quitar de la venta", peligro: true, enviar: async (v, k) => {
        const mot = { vendida_dueno: "El dueño la vendió por su lado", retirada_dueno: "El dueño ya no la quiere vender", pausa: "Pausa", otro: "Otro" }[v.p_reason] || v.p_reason;
        await comando("unpublish", { p_publication_id: u.publicacion_id, p_reason: mot + (v.nota ? ": " + v.nota : "") }, k);
        return "Quitada de la venta. Sale del sitio en unos minutos."; } }); },
  pub_rechazar: (id) => { const u = buscar("unidades", id);
    hoja({ titulo: "Rechazar publicación", nota: esc(u.nombre), campos: [{ nombre: "p_motivo", etiqueta: "Motivo", tipo: "texto_largo", requerido: true }],
      boton: "Rechazar", peligro: true, enviar: async (v, k) => { await comando("rechazar_publicacion", { p_publication_id: u.publicacion_id, p_motivo: v.p_motivo }, k); return "Solicitud rechazada."; } }); },
  rev_pedir: (id) => { const u = buscar("unidades", id);
    hoja({ titulo: "Pedir pasar a revisada", nota: `${esc(u.nombre)}. La aprueba otra persona de Dirección; con eso la ficha muestra la revisión en sitio.`,
      campos: [], boton: "Pedir", enviar: async (v, k) => { const r = await comando("pedir_revisada", { p_publication_id: u.publicacion_id }, k);
        return r && r.falta ? `Pedida. Antes de aprobarla falta: ${r.falta}` : "Pedida: falta la firma de Dirección."; } }); },
  rev_rechazar: (id) => { const u = buscar("unidades", id);
    hoja({ titulo: "Rechazar revisada", nota: esc(u.nombre), campos: [{ nombre: "p_motivo", etiqueta: "Motivo", tipo: "texto_largo", requerido: true }],
      boton: "Rechazar", peligro: true, enviar: async (v, k) => { await comando("rechazar_revisada", { p_publication_id: u.publicacion_id, p_motivo: v.p_motivo }, k); return "Solicitud rechazada."; } }); },
  excepcion: (id) => { const u = buscar("unidades", id);
    hoja({ titulo: "Excepción al mínimo", nota: `${esc(u.nombre)}. Sólo para esta grúa: queda registrada con tu motivo, el piso es el precio mismo (sin descuento) y no admite comisiones que rompan el mínimo.`,
      campos: [{ nombre: "p_list_price", etiqueta: "Precio de lista, sin IVA", tipo: "dinero", requerido: true, valor: u.precio_lista },
        { nombre: "p_motivo", etiqueta: "Por qué conviene venderla así", tipo: "texto_largo", requerido: true }],
      boton: "Autorizar excepción", enviar: async (v, k) => { const r = await comando("autorizar_excepcion_minimo", { p_asset_id: id, ...v }, k);
        return `Autorizada a ${mxn(r.list_price)}: ${mxn(r.debajo)} debajo del mínimo.`; } }); },
  pub_revisada: (id) => { const u = buscar("unidades", id);
    hoja({ titulo: "Aprobar revisada", nota: `${esc(u.nombre)}. La pidió ${esc((u.revisada_pedida || {}).por || "el equipo")}. La ficha mostrará la fecha de la revisión en sitio, los puntos revisados y el expediente verificado.`,
      campos: [], boton: "Aprobar revisada", enviar: async (v, k) => { await comando("pasar_a_revisada", { p_publication_id: u.publicacion_id }, k); return "Ficha revisada."; } }); },
  resolver: (id) => hoja({ titulo: "Resolver hallazgo", nota: "Cómo se resolvió queda en el expediente de la grúa y lo ve el comprador.",
      campos: [{ nombre: "p_note", etiqueta: "Cómo se resolvió", tipo: "texto_largo", requerido: true }], boton: "Resolver",
      enviar: async (v, k) => { await comando("resolve_finding", { p_finding_id: id, p_note: v.p_note }, k); return "Hallazgo resuelto."; } }),
  ver_foto: async (id) => { const w = window.open("", "_blank");
    try { const r = await comando("ver_foto_inspeccion", { media_id: id }); if (w) w.location.href = r.url; else location.href = r.url; }
    catch (e) { if (w) w.close(); avisar(e.message); } },
  // --- Vendedor ---
  v_doc: (id, el) => { const u = unidadV(id), x = (u.documentos || []).find((d) => d.clave === el.dataset.clase) || {};
    hoja({ titulo: `Subir: ${x.documento || "documento"}`, nota: esc(u.nombre || ""),
      campos: [{ nombre: "f", etiqueta: "Archivo", tipo: "archivo", requerido: true }], boton: "Subir",
      enviar: async (v, k) => { const r = await subir("documento_unidad", id, v.f, { clase: el.dataset.clase }, k);
        return r.duplicado ? "Ese archivo ya lo teníamos." : "Recibido. Lo revisamos y aquí verás si quedó."; } }); },
  v_confirmar: (id) => { const u = unidadV(id);
    hoja({ titulo: "¿Sigue disponible?", nota: `${esc(u.nombre || "")}. Confírmanoslo para no ofrecer algo que ya no está.`,
      campos: [{ nombre: "p_estado", etiqueta: "Tu grúa", tipo: "opciones", requerido: true, valor: "disponible", opciones: [
          { v: "disponible", t: "Sigue disponible y sin cambios", d: "Igual que cuando la revisamos." },
          { v: "con_cambios", t: "Sigue disponible, pero con cambios", d: "Una reparación, un golpe, más horas o una pieza distinta." },
          { v: "no_disponible", t: "Ya no está disponible", d: "La quitamos de la venta en este momento." }] },
        { nombre: "p_nota", etiqueta: "Qué cambió o qué pasó", tipo: "texto_largo", ayuda: "Necesario si tiene cambios o ya no está disponible." }],
      boton: "Enviar", enviar: async (v, k) => { const r = await comando("confirmar_unidad", { p_asset_id: id, ...v }, k);
        return r.pausada ? "Listo: la quitamos de la venta. Te llamamos." : v.p_estado === "disponible" ? "Gracias, quedó confirmada." : "Gracias, ya le avisamos al equipo."; } }); },
  v_horario: (id) => { const vl = unidadV(id).visitas_lugar || {};
    hoja({ titulo: "Lugar y horario para visitas", nota: "Sólo lo ve nuestro equipo, para coordinar a los interesados.",
      campos: [{ nombre: "p_lugar", etiqueta: "Dónde está la grúa", requerido: true, valor: vl.lugar, ayuda: "Patio, ciudad o colonia." },
        { nombre: "p_horario", etiqueta: "Días y horas para mostrarla", requerido: true, valor: vl.horario },
        { nombre: "p_contacto", etiqueta: "Quién la muestra", valor: vl.contacto },
        { nombre: "p_telefono", etiqueta: "Teléfono de esa persona", tipo: "tel", valor: vl.telefono }],
      boton: "Guardar", enviar: async (v, k) => { await comando("horario_visitas", { p_asset_id: id, ...v }, k); return "Guardado."; } }); },
  // --- Comprador ---
  c_uso: (id) => { const c = compra(id);
    hoja({ titulo: "¿Qué uso le darás a la grúa?", nota: `Operación ${esc(c.folio || "")}. Es un dato que la ley nos pide; queda con tu nombre y la fecha.`,
      campos: [{ nombre: "p_uso", etiqueta: "Uso", tipo: "opciones", requerido: true, valor: c.uso && c.uso.valor, opciones: USOS_CLIENTE },
        { nombre: "p_confirmo", etiqueta: "Declaro, bajo mi responsabilidad, que este es el uso que le daré.", tipo: "acepto", requerido: true,
          falta: "Marca la casilla para confirmar tu declaración." }],
      boton: "Declarar", enviar: async (v, k) => { const r = await comando("declarar_uso", { p_deal_id: id, ...v }, k);
        return r.requiere_aprobacion ? "Declarado. Dirección lo revisa y te confirmamos." : "Declarado. Gracias."; } }); },
  c_pago: (id) => { const c = compra(id);
    hoja({ titulo: "Mandar comprobante de pago", nota: "Lo confirmamos en el banco y lo verás reflejado en tu compra.",
      campos: [{ nombre: "concepto", etiqueta: "¿Qué pagaste?", tipo: "opciones", requerido: true, valor: c.apartado > 0 ? "precio" : "apartado", opciones: [
          { v: "apartado", t: "El apartado", d: "Para apartar la grúa. Se devuelve según el contrato." },
          { v: "precio", t: "El precio", d: "Total o parcial, contra tu factura de anticipo." }] },
        { nombre: "monto", etiqueta: "Monto que pagaste", tipo: "dinero", requerido: true },
        { nombre: "referencia", etiqueta: "Referencia o clave de rastreo" },
        { nombre: "f", etiqueta: "Comprobante", tipo: "archivo", requerido: true }],
      boton: "Enviar comprobante", enviar: async (v, k) => {
        const r = await subir("comprobante_pago", id, v.f, { datos: { concepto: v.concepto, monto: v.monto, referencia: v.referencia } }, k);
        return r.duplicado ? "Ese comprobante ya lo teníamos." : "Recibido. Lo confirmamos en el banco."; } }); },
  c_constancia: (id) => hoja({ titulo: "Constancia de situación fiscal", nota: "Para facturar a tu nombre sin errores. Que no tenga más de 3 meses.",
      campos: [{ nombre: "f", etiqueta: "Constancia", tipo: "archivo", requerido: true, acepta: "application/pdf,image/*" }], boton: "Enviar",
      enviar: async (v, k) => { await subir("constancia_fiscal", id, v.f, null, k); return "Recibida. Gracias."; } }),
  c_falla: (id) => { const c = compra(id);
    hoja({ titulo: "Reportar una falla", nota: `${esc(c.nombre_unidad || "")}. Tu reporte queda como aviso por escrito con fecha y hora; te contestamos hoy.`,
      campos: [{ nombre: "p_tipo", etiqueta: "¿Qué tipo de problema es?", tipo: "opciones", requerido: true,
          opciones: Object.entries(TIPO_FALLA).map(([v, o]) => ({ v, t: o.t, d: o.d })) },
        { nombre: "p_descripcion", etiqueta: "Qué pasa, cuándo y dónde", tipo: "texto_largo", requerido: true },
        { nombre: "p_horometro", etiqueta: "Horómetro de hoy", tipo: "dinero" },
        { nombre: "fotos", etiqueta: "Fotos o video corto en foto", tipo: "archivo", max: 8, acepta: "image/*", ayuda: "Hasta 8 fotos." }],
      boton: "Enviar reporte", enviar: async (v, k) => {
        const r = await comando("reportar_falla", { p_deal_id: id, p_tipo: v.p_tipo, p_descripcion: v.p_descripcion, p_horometro: v.p_horometro }, k);
        const fotos = v.fotos || []; let fallo = 0;
        for (let i = 0; i < fotos.length; i++) { try { await subir("evidencia_falla", r.claim_id, fotos[i], null, `${k}:foto${i}`); } catch { fallo++; } }
        return `Reporte ${r.folio} recibido el ${fecha(r.recibido, true)}.` + (fallo ? ` ${fallo} foto${fallo > 1 ? "s" : ""} no se pudieron subir: agrégalas desde el reporte.` : ""); } }); },
  c_fotos: (id) => hoja({ titulo: "Agregar fotos al reporte", campos: [{ nombre: "fotos", etiqueta: "Fotos", tipo: "archivo", max: 8, requerido: true, acepta: "image/*" }],
      boton: "Subir", enviar: async (v, k) => { for (let i = 0; i < v.fotos.length; i++) await subir("evidencia_falla", id, v.fotos[i], null, `${k}:${i}`); return "Fotos agregadas."; } }),
  c_visita_si: (id) => hoja({ titulo: "Confirmo mi visita", campos: [], boton: "Confirmar",
      enviar: async (v, k) => { await comando("responder_visita", { p_lead_id: id, p_respuesta: "confirmo" }, k); return "Confirmada. Te esperamos."; } }),
  c_visita_otra: (id) => hoja({ titulo: "Necesito otra fecha", campos: [{ nombre: "p_nota", etiqueta: "¿Qué día y hora te quedan?", tipo: "texto_largo", requerido: true }],
      boton: "Enviar", enviar: async (v, k) => { await comando("responder_visita", { p_lead_id: id, p_respuesta: "otra_fecha", p_nota: v.p_nota }, k); return "Recibido. Te confirmamos la nueva fecha."; } }),
  // --- Equipo: lo que mandan los clientes ---
  ver_archivo: (id) => abrirArchivo(id),
  archivo_ok: (id) => hoja({ titulo: "Aceptar", nota: "El cliente lo verá como aceptado.", campos: [], boton: "Aceptar",
      enviar: async (v, k) => { await comando("revisar_archivo", { p_archivo_id: id, p_aprobado: true }, k); return "Aceptado."; } }),
  pago_visto: (id, el) => hoja({ titulo: "Ya lo vi en el banco",
      nota: "Esto sólo confirma el comprobante. Para que cuente en el saldo, regístralo después en la operación (pago del comprador o apartado).",
      campos: [], boton: "Confirmar y abrir la operación",
      enviar: async (v, k) => { await comando("revisar_archivo", { p_archivo_id: id, p_aprobado: true }, k);
        if (el.dataset.op) vista.expediente = el.dataset.op;
        return "Confirmado. Regístralo en la operación."; } }),
  archivo_no: (id) => hoja({ titulo: "Rechazar", nota: "Escribe el motivo como se lo dirías al cliente: lo verá tal cual.",
      campos: [{ nombre: "p_motivo", etiqueta: "Motivo", tipo: "texto_largo", requerido: true }], boton: "Rechazar", peligro: true,
      enviar: async (v, k) => { await comando("revisar_archivo", { p_archivo_id: id, p_aprobado: false, p_motivo: v.p_motivo }, k); return "Rechazado; el cliente ve el motivo."; } }),
  atendido: (id) => hoja({ titulo: "Marcar como atendido", campos: [{ nombre: "p_nota", etiqueta: "Qué se hizo", tipo: "texto_largo" }], boton: "Atendido",
      enviar: async (v, k) => { await comando("atender_aviso", { p_aviso_id: id, p_nota: v.p_nota }, k); return "Atendido."; } }),
});
// ===== Deploy 100: panel resolutivo =====================================
// Menú por secciones (lateral en computadora, barra abajo en el teléfono),
// pantalla «Hoy» con lo pendiente en orden, expediente de cada grúa con su
// siguiente paso, tablero del inventario, buscador de todo el panel,
// filtros por estado, mensajes de WhatsApp listos y bitácora con
// seguimientos. El equipo entra con una sola cuenta: cada nota lleva el
// nombre de quien la escribió (se elige en «Atiende», en este dispositivo).
const SECCIONES = {
  hoy:          { g: "hoy",        t: "Hoy",          d: "Lo que toca atender, en orden.",                                  ic: "i-reloj" },
  atender:      { g: "entradas",   t: "Por atender",  d: "Lo que mandaron vendedores y compradores desde su panel.",       ic: "i-campana" },
  bandeja:      { g: "entradas",   t: "Solicitudes",  d: "Lo que llega por el sitio y lo que registras de WhatsApp.",      ic: "i-bandeja" },
  recepcion:    { g: "entradas",   t: "Recepción",    d: "Grúas que mandan los vendedores, antes de publicarlas.",         ic: "i-carpeta" },
  unidades:     { g: "inventario", t: "Unidades",     d: "Cada grúa con su siguiente paso. Tócala para ver su expediente.", ic: "i-escudo" },
  tablero:      { g: "inventario", t: "Tablero",      d: "Dónde está cada grúa, de la recepción a la venta.",              ic: "i-grafica" },
  interesados:  { g: "ventas",     t: "Interesados",  d: "Quién preguntó por cuál grúa y en qué va.",                      ic: "i-persona" },
  ofertas:      { g: "ventas",     t: "Ofertas",      d: "Lo que ofrecen los compradores.",                                ic: "i-etiqueta" },
  operaciones:  { g: "ventas",     t: "Operaciones",  d: "Cada venta, del apartado a la garantía.",                        ic: "i-recibo" },
  resultados:   { g: "mas",        t: "Resultados",   d: "Cómo convierte cada paso, de dónde llegan y qué grúa no se mueve.", ic: "i-tendencia" },
  avisos:       { g: "mas",        t: "Avisos",       d: "Lo que el sistema le dice a cada quien.",                        ic: "i-correo" },
  herramientas: { g: "mas",        t: "Herramientas", d: "Las cuentas y apps del equipo.",                                 ic: "i-codigo" },
};
const GRUPOS = [["hoy", "Hoy", "b-hoy"], ["entradas", "Entradas", "b-ent"], ["inventario", "Inventario", "b-inv"], ["ventas", "Ventas", "b-ven"], ["mas", "Más", "b-mas"]];
const EQUIPO = ["Marin", "Magdely", "Katia", "Diego", "Brandon"];
const datosP = () => (ultimo && ultimo.datos) || {};
const firma = () => {
  let f = null; try { f = localStorage.getItem("gx_firma"); } catch (e) { f = null; }
  const n = (ultimo && ultimo.nombre) || "";
  return f || (/Mar[ií]n/.test(n) ? "Marin" : primerNombre(n)) || "Equipo";
};
// Firma de los mensajes a aliados y vendedores: quien escribe y las dos marcas con la razón social,
// para que pese Marín Grúas (a quien ya conocen) y GrúaXpert (quien vende).
const NOMBRE_FIRMA = { Marin: "Benjamín Marín", Magdely: "Magdely Zayas", Katia: "Katia Blancas", Diego: "Diego Valencia", Brandon: "Brandon Vera" };
const firmaBloque = () => `*${NOMBRE_FIRMA[firma()] || firma()}*\n*Marín Grúas* · *GrúaXpert*\nMarin Crane Xperts S.A. de C.V.`;
const saludoHora = () => { const h = new Date().getHours(); return h < 5 ? "Buenas noches" : h < 12 ? "Buenos días" : h < 19 ? "Buenas tardes" : "Buenas noches"; };
const llaveNueva = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random());
const btnNota = (ent, id) => `<button class="btn btn-cl btn-sm" data-accion="nota" data-ent="${ent}" data-id="${id}">Nota</button>`;
const notasDe = (id) => (datosP().notas || []).filter((n) => n.entidad_id === id);
function segChip(id) {
  const hoy = hoyLocal(), p = notasDe(id).filter((n) => n.seguimiento && !n.hecho).map((n) => n.seguimiento).sort()[0];
  return p ? `<span class="chip seg${p < hoy ? " venc" : ""}">Seguimiento ${p === hoy ? "hoy" : p < hoy ? "vencido (" + fecha(p) + ")" : "el " + fecha(p)}</span>` : "";
}
function notaLinea(id) {
  // Primero lo que está pendiente; si no hay, lo último que se anotó.
  const xs = notasDe(id), pend = xs.filter((n) => n.seguimiento && !n.hecho).sort((a, b) => a.seguimiento < b.seguimiento ? -1 : 1)[0], n = pend || xs[0], hoy = hoyLocal(); if (!n) return "";
  return `<div class="nota-l"><div><b>${esc(n.firma || "")}:</b> ${esc(n.texto.length > 150 ? n.texto.slice(0, 150) + "…" : n.texto)} <small>${hace(n.creada)}</small></div>${pend ? `<div class="nota-b"><span class="chip seg${pend.seguimiento < hoy ? " venc" : ""}">${pend.seguimiento === hoy ? "Es hoy" : pend.seguimiento < hoy ? "Era el " + fecha(pend.seguimiento) : "El " + fecha(pend.seguimiento)}${pend.responsable ? ", " + esc(pend.responsable) : ""}</span><button type="button" class="lnk" data-accion="seg_hecho" data-id="${pend.id}">Hecho</button><button type="button" class="lnk" data-accion="nota_editar" data-id="${pend.id}">Mover</button></div>` : n.hecho ? "" : `<div class="nota-b"><button type="button" class="lnk" data-accion="nota_editar" data-id="${n.id}">Corregir</button></div>`}</div>`;
}
const notaItem = (n) => `<div class="bita-i"><p>${esc(n.texto)}</p><small>${esc(n.firma || "")} · ${fecha(n.creada, true)}${n.seguimiento ? ` · ${n.hecho ? "seguimiento hecho" : "seguimiento el " + fecha(n.seguimiento) + (n.responsable ? ", le toca a " + esc(n.responsable) : "")}` : ""}</small>
  ${n.antes ? `<small class="antes">Antes decía: ${esc(n.antes)}</small>` : ""}${n.hecho ? "" : `<div class="acciones">${n.seguimiento ? `<button class="btn btn-cl btn-sm" data-accion="seg_hecho" data-id="${n.id}">Hecho</button>` : ""}<button class="btn btn-cl btn-sm" data-accion="nota_editar" data-id="${n.id}">${n.seguimiento ? "Mover o corregir" : "Corregir"}</button></div>`}</div>`;
function nombreEntidad(n) {
  const D = datosP();
  if (n.entidad === "unidad") { const u = (D.unidades || []).find((x) => x.id === n.entidad_id); return u ? u.nombre : (rcDe(n.entidad_id).nombre || "Grúa"); }
  if (n.entidad === "solicitud") { const x = (D.bandeja || []).find((b) => b.id === n.entidad_id) || {}; return x.nombre || "Solicitud"; }
  if (n.entidad === "interesado") { const v = (D.visitas || []).find((b) => b.id === n.entidad_id) || {}; return [v.cliente || v.contacto, v.nombre_unidad].filter(Boolean).join(" · ") || "Interesado"; }
  if (n.entidad === "cotizacion") { const c = (D.cotizaciones || []).find((b) => b.id === n.entidad_id) || {}; return [(c.cliente || {}).nombre, c.folio].filter(Boolean).join(", ") || "Cotización"; }
  if (n.entidad === "operacion") { const o = (D.operaciones || []).find((b) => b.id === n.entidad_id) || {}; return o.folio ? `${o.folio} · ${o.nombre_unidad}` : "Operación"; }
  return "";
}
// ---- La grúa: etapa y siguiente paso --------------------------------
const ETAPAS_U = ["Recibida", "Revisión previa", "Aceptada", "Precio", "Revisión en sitio", "A la venta", "Apartada", "Vendida"];
function etapaUnidad(u, r) {
  if (u && u.publicacion === "sold") return 7;
  if (u && u.publicacion === "reserved") return 6;
  if (u && u.publicacion === "published") return 5;
  if (u && (u.inspeccion_vigente_hasta || (u.revision && u.revision.estado === "approved"))) return 4;
  if (u && u.precio_lista) return 3;
  if (r && r.estado === "en_revision") return 1;
  if (r && r.estado === "recibida") return 0;
  return 2;
}
const sinVendedor = (r) => !!(r && r.asset_id && r.estado !== "rechazada" && (!r.telefono || r.vendedor === "Por registrar"));
function siguientePaso(u, r) {
  const id = (u && u.id) || (r && r.asset_id), D = datosP();
  const B = (acc, t, yl) => `<button class="btn ${yl ? "btn-yl" : "btn-cl"} btn-sm" data-accion="${acc}" data-id="${id}">${t}</button>`;
  if (r && (r.estado === "recibida" || r.estado === "en_revision")) {
    const f = (r.faltan || []).length;
    return f ? ["Terminar la revisión previa", `Falta «sí» en ${f} punto${f > 1 ? "s" : ""} para poder aceptarla.`, B("unidad", "Abrir la revisión", true)]
             : ["Aceptarla o no tomarla", "Ya pasó la revisión previa.", B("rc_aceptar", "Aceptar unidad", true) + B("rc_rechazar", "No la tomamos")];
  }
  if (r && r.estado === "rechazada") return ["No se tomó", r.motivo || "", ""];
  if (sinVendedor(r)) return ["Registrar al vendedor", "Sin su nombre, WhatsApp y neto no se puede fijar el precio ni registrar ofertas.", B("vendedor", "Registrar vendedor", true)];
  if (!u) return null;
  if (u.solicitud && u.solicitud.puedo_aprobar) return ["Aprobar la publicación", u.solicitud.falta ? "Falta: " + u.solicitud.falta : "Todo listo para publicar.", B("pub_aprobar", "Aprobar y publicar", true) + B("pub_rechazar", "Rechazar")];
  if (u.revisada_pedida && u.revisada_pedida.puedo_aprobar) return ["Aprobar que pase a revisada", "La ficha mostrará la revisión en sitio.", B("pub_revisada", "Aprobar revisada", true) + B("rev_rechazar", "Rechazar")];
  if (!u.precio_lista && u.publicacion !== "sold" && D.soy_direccion !== false) return ["Autorizar el precio", "El mínimo ya está calculado con el neto y los costos.", r && r.asset_id ? B("rc_precio", "Autorizar precio", true) : B("precio", "Autorizar precio", true)];
  if (u.revision && !u.revision.enviada && !u.revision.cancelada && ["scheduled", "in_progress", "draft"].includes(u.revision.estado))
    return ["Revisión en sitio " + estadoRevision(u.revision), "Cuando el inspector la mande, aquí ves el resultado.", B("mover_revision", "Mover o cancelar")];
  if (u.puede_programar && !u.revision) return ["Programar la revisión en sitio", "Le aparece al inspector en su app con el protocolo de la grúa.", B("programar", "Programar revisión", true)];
  if (u.puede_pedir) return ["Pedir la publicación", "Dirección la aprueba y la grúa entra a la página.", B("pub_pedir", "Pedir publicación", true)];
  if (u.solicitud) return ["Publicación pedida", u.solicitud.falta ? "Falta: " + u.solicitud.falta : "Esperando la aprobación de Dirección.", ""];
  if (u.publicacion === "published" && u.puede_revisada && !u.revisada_pedida) return ["A la venta", "Con su revisión aprobada ya puede pasar a revisada.", B("rev_pedir", "Pedir pasar a revisada")];
  if (u.publicacion === "published") return ["A la venta", `${u.interesados || 0} interesado${u.interesados === 1 ? "" : "s"} · ${u.ofertas || 0} oferta${u.ofertas === 1 ? "" : "s"}.`, ""];
  if (u.publicacion === "reserved") return ["Apartada", "Sigue la operación de venta.", ""];
  if (u.publicacion === "sold") return ["Vendida", "", ""];
  return null;
}
const estadoU = (u, r) => r && r.en_sitio && !u.publicacion ? "En el sitio" : estadoPub(u);
// ---- Expediente de la grúa (cajón) ----------------------------------
function escCajon(e) { if (e.key === "Escape" && !document.querySelector(".hoja-fondo")) cerrarUnidad(); }
function cerrarUnidad() {
  vista.unidad = null;
  const f = document.querySelector(".cajon-fondo"); if (f) f.remove();
  document.removeEventListener("keydown", escCajon); document.body.style.overflow = "";
}
function abrirUnidad(id) {
  const D = datosP(), u = (D.unidades || []).find((x) => x.id === id), r = rcDe(id), rr = r.asset_id ? r : null;
  if (!u && !rr) return cerrarUnidad();
  vista.unidad = id;
  const nombre = (u && u.nombre) || r.nombre, folio = (u && u.folio) || r.folio, fam = (u && u.familia) || r.familia, ciudad = (u && u.ciudad) || r.ciudad;
  const sp = siguientePaso(u, rr), et = etapaUnidad(u, rr), pub = u && u.publicacion;
  // Cada etapa se marca por lo que de verdad pasó: una grúa en vitrina puede estar a la venta sin su revisión en sitio.
  const hechas = [true, !rr || !["recibida", "en_revision"].includes(rr.estado), !rr || rr.estado === "aceptada", !!(u && precioU(u)),
    !!(u && (u.inspeccion_vigente_hasta || (u.revision && u.revision.estado === "approved"))), ["published", "reserved", "sold"].includes(pub) || !!(rr && rr.en_sitio), ["reserved", "sold"].includes(pub), pub === "sold"];
  const mismo = (x) => x.unidad === folio || (!x.unidad && x.nombre_unidad === nombre);
  const vis = (D.visitas || []).filter(mismo), ofs = (D.ofertas || []).filter(mismo), ops = (D.operaciones || []).filter(mismo), ns = notasDe(id);
  let h = `<div class="cajon-cab">${fam ? `${gi(fam)}` : ""}<div class="t"><h3>${esc(nombre)}</h3>
      <small>${fol(folio)}${fam ? " · " + esc(FAMILIA[fam] || "") : ""}${ciudad ? " · " + esc(ciudad) : ""}</small></div>
      <button class="rd" type="button" data-cerrar aria-label="Cerrar"><svg><use href="#i-cerrar"/></svg></button></div>
    ${cabezaExp(u, rr, sp, vis, ofs)}${rutaN(ETAPAS_U.map((t) => ({ "Revisión previa": "Previa", "Revisión en sitio": "En sitio" }[t] || t)), et, hechas)}`;
  const viva = rr && rr.estado !== "rechazada", abierta = rr && ["recibida", "en_revision"].includes(rr.estado), H = (a, t, y) => `<button class="btn ${y ? "btn-yl" : "btn-cl"} btn-sm" data-accion="${a}" data-id="${id}">${t}</button>`, bl = (t, x) => x ? `<div class="blq"><h4>${t}</h4>${x}</div>` : "", hr = (t, xs) => bl(t, xs.filter(Boolean).length ? `<div class="herr-u">${xs.filter(Boolean).join("")}</div>` : "");
  if (abierta && (vista.rcVer = vista.rcVer || {})[id] == null) vista.rcVer[id] = true;
  const enS = rr && rr.en_sitio && rr.en_sitio.ruta, vivo = u && ["published", "reserved"].includes(pub) && (rr || {}).marca;
  h += partesExp(id, [
    ["vend", abierta ? "Revisión previa" : "Vendedor", rr ? bl("", tarjetaRecepcion(rr, D.puntos_recepcion || [])).replace("<h4></h4>", "") + hr("Con el vendedor", [viva && rr.telefono ? H("neto_escrito", "Su neto por escrito") : "", viva ? H("c_promesa", "Contrato de promesa") : "", viva && rr.telefono && puedeDir() ? H("acceso_vendedor", "Darle acceso a su panel") : ""]) : "", abierta || sinVendedor(rr)],
    ["pub", "Publicación", u ? listaPublicar(u, rr, id) + `<div class="blq">${detalleUnidad(u, D)}</div>` + hr("Para anunciarla", [viva && !["published", "reserved", "sold"].includes(pub) ? H("corregir_unidad", "Corregir sus datos") : "", H("fotos_ficha", `Fotos de la ficha (${(u.fotos_ficha || []).length})`), H("textos", "Textos para Marketplace y Mercado Libre"), enS || vivo ? `<a class="btn btn-cl btn-sm" href="${enS ? esc(rr.en_sitio.ruta) : "/gruas/" + slugSitio(rr.marca, rr.modelo, rr.anio, folio) + "/"}" target="_blank" rel="noopener">Ver en el sitio</a>` : ""]) : "", u && !["reserved", "sold"].includes(pub) && !(pub === "published" && vis.length)],
    ["prec", "Precio", cajaReferencias(u, id), false],
    ["cli", `Clientes${vis.length ? ` ${vis.length}` : ""}`, u ? (enVentaU(u) ? hr("Buscar comprador", [H("ofrecer", "¿A quién se la ofrezco?", true)]) : "") + bl("Interesados", vis.length ? `<div class="mini-l">${vis.map((v) => fila(esc(v.cliente || v.contacto || "Cliente"), lin([esc(v.estado ? estadoVisita(v.estado) : "Preguntó"), v.agendada ? fecha(v.agendada, true) : "", tel2(v.telefono)]), `<button class="btn btn-wa btn-ic" data-accion="escribir" data-ctx="interesado" data-id="${v.id}" aria-label="Escribirle"><svg><use href="#i-wa"/></svg></button>`)).join("")}</div>` : `<p class="sin">Nadie ha preguntado por esta grúa todavía.</p>`)
      + (ofs.length ? bl("Ofertas", `<div class="mini-l">${ofs.map((o) => fila(mxn(o.monto), `${esc(o.comprador || "Comprador")}, ${esc(estadoOferta(o)).toLowerCase()}`, ["received", "countered"].includes(o.estado) ? `<button class="btn btn-yl btn-sm" data-tab="ofertas">Responder</button>` : "")).join("")}</div>`) : "")
      + (ops.length ? bl("Operación", `<div class="mini-l">${ops.map((o) => fila(esc(estadoOp(o.estado)), `${fol(o.folio)}, ${esc(o.comprador || "")}, ${mxn(o.monto)}`, `<button class="btn btn-cl btn-sm" data-accion="expediente" data-id="${o.id}">Abrir</button>`)).join("")}</div>`) : "") : "", true],
    ["hist", `Notas${ns.length ? ` ${ns.length}` : ""}`, bl("Notas", `<div class="bita">${ns.map(notaItem).join("") || `<p class="sin">Anota cada llamada, acuerdo o pendiente con el vendedor.</p>`}<div class="acciones" style="margin-top:10px"><button class="btn btn-yl btn-sm" data-accion="nota" data-ent="unidad" data-id="${id}">Agregar nota</button></div></div>`)
      + bl("Historial", `<div class="bita"><div class="hist-u"></div><div class="acciones"><button class="btn btn-cl btn-sm" data-accion="historial" data-id="${id}">Ver historial completo</button></div></div>`), false]]);
  let f = document.querySelector(".cajon-fondo");
  if (!f) {
    f = document.createElement("div"); f.className = "cajon-fondo";
    f.innerHTML = `<div class="cajon" role="dialog" aria-modal="true" aria-label="Expediente de la grúa"></div>`;
    document.body.appendChild(f);
    f.addEventListener("click", (e) => {
      if (e.target === f || e.target.closest("[data-cerrar]")) return cerrarUnidad();
      const t = e.target.closest("[data-accion]");
      if (t && f.contains(t)) { const fn = ACCIONES[t.dataset.accion]; if (fn) { e.preventDefault(); fn(t.dataset.id, t); } return; }
      const tb = e.target.closest("[data-tab]");
      if (tb) { cerrarUnidad(); irA(tb.dataset.tab); }
    });
    document.addEventListener("keydown", escCajon); document.body.style.overflow = "hidden";
  }
  const c = f.querySelector(".cajon"), y = c.scrollTop;
  c.innerHTML = h; c.scrollTop = y;
}

// ---- Tablero del inventario -----------------------------------------
function colsTablero(d) {
  const cols = [["Aceptadas", []], ["Revisión en sitio", []], ["A la venta", []], ["Apartadas", []], ["Vendidas", []]];
  (d.unidades || []).filter((u) => !u.recepcion || u.recepcion === "aceptada").forEach((u) => {
    const r = rcDe(u.id), e = etapaUnidad(u, r.asset_id ? r : null);
    const enRev = u.revision && !u.revision.enviada && !u.revision.cancelada && ["scheduled", "in_progress", "draft"].includes(u.revision.estado);
    const c = e === 7 ? 4 : e === 6 ? 3 : e === 5 || r.en_sitio ? 2 : e === 4 || enRev ? 1 : 0;
    cols[c][1].push({ id: u.id, n: u.nombre, s: `${u.folio}${u.ciudad ? " · " + u.ciudad : ""}`, m: mxn(u.precio_lista || (r.en_sitio && r.en_sitio.precio)) });
  });
  return cols;
}
// ---- Hoy ------------------------------------------------------------
// ===== La única lista de pendientes (30 dic 2026) =====
// Antes «Hoy toca», Alertas y el resumen del día decían lo mismo tres veces. Ahora hay una: por tema y por causa,
// y el porqué se dice una sola vez, en el encabezado. La campana, el ícono de la app y «Una por una» salen de aquí.
const AREAS_H = [["*", "Todo"], ["c", "Clientes"], ["g", "Grúas"], ["v", "Ventas"], ["s", "Sistema"]];
const CAUSAS = {
  "Avisos desde su panel": ["c", "Lo mandaron vendedores o compradores."], "Solicitudes por contestar": ["c", ""], "Seguimientos": ["c", ""], "Visitas": ["c", ""],
  "Interesados sin siguiente paso": ["c", "Ponle a cada uno qué sigue y cuándo."], "Volver a escribirles": ["c", "Llevan días sin contestar. El mensaje ya va escrito."], "Gente para estas grúas": ["c", "Buscaban o preguntaron por una parecida."],
  "Cotizaciones contestadas": ["v", "El cliente ya eligió una."], "Ofertas por responder": ["v", ""], "Ventas por abrir": ["v", "La oferta ya se aceptó."], "Apartados por devolver": ["v", ""], "Ventas en curso": ["v", "Lo que sigue en cada una."], "Esperan su respuesta": ["v", "Ya les contestaste con el precio."], "Cotizaciones por vencer": ["v", ""], "Antilavado": ["v", "Confírmalo con la contadora."],
  "Registros por recibir": ["g", "El dueño ya mandó fotos, papeles y precio."], "Revisión previa": ["g", "Se decide si entra al inventario."], "Registrar al vendedor": ["g", "Sin su nombre, WhatsApp y neto no se puede fijar el precio."],
  "Autorizar el precio": ["g", "El mínimo ya está calculado."], "Aprobar la publicación": ["g", ""], "Aprobar que pase a revisada": ["g", ""], "Documentos por revisar": ["g", ""],
  "Confirmar que sigue disponible": ["g", "Cada 30 días, con el vendedor."], "Revisión en sitio vencida": ["g", ""], "Sin interesados": ["g", ""], "Registros a medias": ["g", "Se quedaron en un paso en las últimas 48 horas."],
  "Avisos que no salieron": ["s", ""], "Avisos del sistema": ["s", ""] };
const ORD_C = Object.keys(CAUSAS);
const irEnt = (n) => n.entidad === "unidad" ? `data-accion="unidad" data-id="${n.entidad_id}"` : n.entidad === "operacion" ? `data-accion="expediente" data-id="${n.entidad_id}"` : `data-ir="${{ solicitud: "bandeja", cotizacion: "cotizaciones" }[n.entidad] || "interesados"}" data-key="${n.entidad_id}"`;
const irU = (id) => `data-accion="unidad" data-id="${id}"`;
const irK = (k, id) => `data-ir="${k}" data-key="${id}"`;
let tareasReg = () => [];
function alertasDe(d) {
  const A = [], hoy = hoyLocal(), man = hoyLocal(1), ahora = Date.now(), lim = +((d.ajustes || {}).dias_sin_movimiento || 30), un = d.unidades || [];
  const famN = (n) => (un.find((u) => n && (u.nombre === n || String(u.folio || "").endsWith(n))) || {}).familia;
  // k causa · u urgente · t quién o qué · s de qué se trata · v el dato que importa, con su nota · r botones · ir a dónde lleva el renglón
  const add = (k, u, o) => A.push(Object.assign({ n: u ? "c" : "a", k, s: "", v: "", vs: "", r: "" }, o));
  const un2 = un.filter((u) => !u.recepcion || u.recepcion === "aceptada"), rcSubs = new Set((d.recepcion || []).map((r) => r.submission_id).filter(Boolean));
  const regSubs = new Set((d.registros || []).filter((r) => r.estado === "enviado").map((r) => r.submission_id).filter(Boolean));
  // Clientes
  (d.por_atender || []).forEach((a) => add("Avisos desde su panel", a.urgente, { id: a.id, ic: "i-campana", t: TIPO_AVISO[a.tipo] || "Aviso de un cliente", s: [a.quien, a.nombre_unidad].filter(Boolean).join(", "), v: hace(a.creado), ir: irK("bandeja", a.id), r: IR3("bandeja", "Atender", a.id, true) }));
  (d.bandeja || []).filter((x) => !x.atendida && !x.spam && !(regSubs.has(x.id) && !rcSubs.has(x.id))).forEach((x) => { const rg = deRegistro(x.mensaje), rec = x.tipo === "sell_crane" && !rcSubs.has(x.id), u = un.find((y) => x.unidad && String(y.folio || "").endsWith(x.unidad));
    add("Solicitudes por contestar", ahora - new Date(x.recibida) > 4 * 36e5, { id: x.id, ic: "i-bandeja", fam: rg.fam || (u || {}).familia, t: x.nombre || "Sin nombre", s: !rg.g && !u && !(x.busca || {}).capacidad && x.mensaje ? String(x.mensaje).replace(/\s+/g, " ").slice(0, 90) : `${{ sell_crane: "Vende", looking_for: "Busca", configuration: "Busca" }[x.tipo] || "Pregunta por"} ${sinTipo(rg.g) || (u || {}).nombre || (x.busca || {}).capacidad && `una de ${String(x.busca.capacidad).replace(/\s*t$/i, "")} t` || "una grúa"}`,
      v: rg.p || (u && precioU(u) ? mxn(precioU(u)) : hace(x.recibida)), vs: rg.p || (u && precioU(u)) ? hace(x.recibida) : "", ir: irK("bandeja", x.id), r: B3("escribir", x.id, "Contestar", !rec, ` data-ctx="solicitud"`) + (rec ? B3("recibir", x.id, "Recibir grúa", true) : "") }); });
  (d.notas || []).filter((n) => n.seguimiento && !n.hecho && n.seguimiento <= hoy).forEach((n) => add("Seguimientos", n.seguimiento < hoy, { id: n.id, ic: "i-reloj", t: n.texto.length > 90 ? n.texto.slice(0, 90) + "…" : n.texto, s: nombreEntidad(n),
    v: n.seguimiento < hoy ? "Era el " + fecha(n.seguimiento) : "Hoy", vs: n.responsable || n.firma || "", nota: n.id, ir: irEnt(n), r: B3("seg_hecho", n.id, "Hecho", true) + B3("nota_editar", n.id, "Mover o pasarlo") }));
  (d.visitas || []).filter((v) => v.estado === "scheduled" && v.agendada).forEach((v) => { const dia = hoyLocalDe(new Date(v.agendada)), pas = new Date(v.agendada) < new Date(); if (!pas && dia !== hoy && dia !== man) return;
    add("Visitas", pas, { id: v.id, ic: "i-cal", fam: famN(v.nombre_unidad), t: v.cliente || v.contacto || "Cliente", s: v.nombre_unidad || "", v: pas ? "¿Cómo le fue?" : dia === hoy ? "Hoy" : "Mañana", vs: fecha(v.agendada, true), ir: irK("interesados", v.id),
      r: pas ? B3("realizada", v.id, "¿Cómo le fue?", true) + B3("no_llego", v.id, "No llegó") : B3("escribir", v.id, dia === man ? "Mandar ubicación" : "Escribirle", true, ` data-ctx="interesado"`) + (regCompleto(v) ? "" : B3("reg_visita", v.id, "Registro")) }); });
  const enVis = new Set(A.filter((a) => a.k === "Visitas").map((a) => a.id)), sinPaso = (d.visitas || []).filter((v) => sinSiguientePaso(v) && !enVis.has(v.id));
  if (sinPaso.length > 4) add("Interesados sin siguiente paso", 0, { id: "sinpaso", ic: "i-persona", t: `${sinPaso.length} interesados`, s: sinPaso.slice(0, 3).map((v) => v.cliente || v.contacto).filter(Boolean).join(", ") + "…", ir: `data-accion="ver_sinpaso" data-id="x"`, r: B3("ver_sinpaso", "x", "Verlos", true) });
  else sinPaso.forEach((v) => add("Interesados sin siguiente paso", 0, { id: v.id, ic: "i-persona", fam: famN(v.nombre_unidad), t: v.cliente || v.contacto || "Interesado", s: v.nombre_unidad || "Falta saber qué grúa quiere", v: v.estado ? estadoVisita(v.estado) : "Preguntó", ir: irK("interesados", v.id), r: B3("sig_paso", v.id, "Poner paso", true, ` data-ent="interesado"`) }));
  const enc = (id) => new Set(sinPaso.map((v) => v.id)).has(id);
  seguimientosDe(d).hoy.filter((s) => !enc(s.id)).forEach((s) => add("Volver a escribirles", 0, { id: s.id, ic: "i-wa", fam: famN(s.grua), t: s.nombre || s.tel, s: s.grua || "Su búsqueda", v: `${Math.floor(s.dias)} días`, vs: `Mensaje ${Math.min(3, s.paso)} de 3`, ir: irK(s.ent === "solicitud" ? "bandeja" : "interesados", s.id),
    r: `<a class="btn btn-yl btn-sm" data-seg="${s.id}" data-ent="${s.ent}" data-paso="${Math.min(3, s.paso)}" href="${esc(wa(s.tel, msjSeg(s)))}" target="_blank" rel="noopener">Mandar</a><button class="btn btn-cl btn-sm" data-segno="${s.id}" data-ent="${s.ent}">Ya no le interesa</button>` }));
  const ofr = new Set(); porOfrecer(d).forEach((x) => { ofr.add(x.u.id); add("Gente para estas grúas", 0, { id: "of" + x.u.id, ic: "i-persona", fam: x.u.familia, t: x.u.nombre, s: x.cs.slice(0, 3).map((c) => primerNombre(c.nombre) || c.tel).join(", ") + (x.cs.length > 3 ? "…" : ""), v: pl(x.cs.length, "persona"), vs: "a quién ofrecerla", ir: `data-accion="ofrecer" data-id="${x.u.id}"`, r: B3("ofrecer", x.u.id, "Ofrecer", true) }); });
  un2.filter((u) => !["sold", "reserved"].includes(u.publicacion) && !ofr.has(u.id) && !yaAvisado(u.id)).forEach((u) => { const xs = buscabanAsi(u, d); if (xs.length) add("Gente para estas grúas", 0, { id: "bu" + u.id, ic: "i-persona", fam: u.familia, t: u.nombre, s: xs.map((x) => x.nombre).filter(Boolean).slice(0, 3).join(", "), v: pl(xs.length, "persona"), vs: "buscaban una así", ir: irU(u.id), r: B3("avisar_busqueda", u.id, "Avisarles", true) }); });
  // Grúas
  tareasReg(d).forEach((o) => add(o.k, 0, o));
  (d.recepcion || []).forEach((r) => {
    if (r.estado === "recibida" || r.estado === "en_revision") { const f = (r.faltan || []).length; add("Revisión previa", diasEnteros(r.recibida) >= 3, { id: r.asset_id, ic: "i-escudo", fam: r.familia, t: r.nombre, s: [r.vendedor, r.ciudad].filter(Boolean).join(", "), v: f ? `Faltan ${pl(f, "punto")}` : "Lista para aceptar", vs: `Llegó ${hace(r.recibida)}`, ir: irU(r.asset_id), r: f ? B3("unidad", r.asset_id, "Revisar", true) : B3("rc_aceptar", r.asset_id, "Aceptar", true) }); }
    (r.documentos || []).filter((x) => x.archivo_estado === "recibido").forEach((x) => add("Documentos por revisar", 0, { id: x.archivo_id, ic: "i-carpeta", fam: r.familia, t: r.nombre, s: x.documento, v: hace(x.subido), ir: irU(r.asset_id), r: B3("unidad", r.asset_id, "Revisar", true) }));
  });
  un2.forEach((u) => { const r = rcDe(u.id), rr = r.asset_id ? r : null, sp = siguientePaso(u, rr), dd = diasEnteros(r.recibida), b = { id: u.id, ic: "i-escudo", fam: u.familia, t: u.nombre, s: [u.folio, u.ciudad].filter(Boolean).join(", "), ir: irU(u.id) };
    if (sp && ["Registrar al vendedor", "Autorizar el precio", "Aprobar la publicación", "Aprobar que pase a revisada"].includes(sp[0])) add(sp[0], 0, Object.assign({}, b, { v: precioU(u) ? mxn(precioU(u)) : "Sin precio", vs: dd != null ? `Llegó hace ${pl(dd, "día")}` : "", r: sp[2], s: sp[0].startsWith("Aprobar") && /^Falta/.test(sp[1]) ? sp[1] : b.s }));
    if (u.publicacion !== "published") return;
    const conf = u.confirmacion && u.confirmacion.fecha;
    const dv = diasEnteros(u.publicada_desde || r.recibida); // cuenta desde que salió a la venta, no desde que llegó
    if (!(u.interesados || 0) && dv != null && dv >= lim) add("Sin interesados", 0, Object.assign({}, b, { ic: "i-tendencia", v: pl(dv, "día"), vs: "a la venta", r: B3("textos", u.id, "Textos", true) + B3("fotos_ficha", u.id, "Fotos") }));
    if ((!conf || diasEnteros(conf) > 30) && r.telefono) add("Confirmar que sigue disponible", 0, Object.assign({}, b, { ic: "i-wa", s: r.vendedor || b.s, v: conf ? hace(conf) : "Nunca", vs: conf ? "última vez" : "lo ha confirmado", r: B3("escribir", u.id, "Escribirle", true, ` data-ctx="vendedor"`) }));
    if (u.inspeccion_vigente_hasta && u.inspeccion_vigente_hasta < hoy) add("Revisión en sitio vencida", 0, Object.assign({}, b, { v: fecha(u.inspeccion_vigente_hasta), vs: "venció", r: B3("unidad", u.id, "Abrir", true) }));
  });
  // Ventas
  (d.cotizaciones || []).filter((c) => c.estado === "vigente").forEach((c) => { const k = c.cliente || {}, o = (c.opciones || [])[c.elegida == null ? 0 : c.elegida] || {}, dv = c.vence ? Math.round((new Date(String(c.vence).slice(0, 10) + "T12:00:00") - new Date(hoy + "T12:00:00")) / 864e5) : 99, x = { id: c.id, ic: "i-recibo", fam: ((un.find((u) => u.folio === o.folio_unidad)) || {}).familia, t: k.nombre || c.folio, ir: irK("cotizaciones", c.id) };
    const vista1 = (desde) => notasDe(c.id).some((n) => new Date(n.creada) >= new Date(desde) && (n.seguimiento || /^Se le escribió por WhatsApp/.test(n.texto))); // ya se le escribió o ya tiene día; una nota suelta no cuenta
    if (c.elegida != null && !vista1(c.elegida_at || c.creada)) add("Cotizaciones contestadas", 1, Object.assign(x, { s: `Eligió ${o.titulo || "una opción"}`, v: mxn(o.precio), vs: hace(c.elegida_at || c.ultima_vista || c.creada), r: B3("cot_sigue", c.id, "Ver qué sigue", true) + B3("cot_escribir", c.id, "Escribirle") }));
    else if (c.elegida == null && dv >= 0 && dv <= 2 && !vista1(Date.now() - 2 * 864e5)) add("Cotizaciones por vencer", 0, Object.assign(x, { s: o.titulo || c.folio, v: dv ? `Vence en ${pl(dv, "día")}` : "Vence hoy", vs: c.vistas ? `la abrió ${pl(c.vistas, "vez", "veces")}` : "no la ha abierto", r: B3("cot_escribir", c.id, "Escribirle", true) })); });
  (d.ofertas || []).filter((o) => o.estado === "countered").forEach((o) => add("Esperan su respuesta", 0, { id: o.id, ic: "i-etiqueta", fam: famN(o.nombre_unidad), t: o.nombre_unidad, s: o.comprador || "Comprador", v: mxn(o.precio_lista || o.monto), vs: "ofreció " + mxn(o.monto), ir: irK("ofertas", o.id), r: B3("aceptar", o.id, "Aceptó el precio", true) + B3("of_contra", o.id, "Mandarle la respuesta") }));
  (d.ofertas || []).filter((o) => o.estado === "accepted" && !o.operacion_id).forEach((o) => add("Ventas por abrir", 1, { id: o.id, ic: "i-recibo", fam: famN(o.nombre_unidad), t: o.nombre_unidad, s: o.comprador || "Comprador", v: mxn(o.monto), vs: o.rfc ? "lista para abrirse" : "falta su RFC", ir: irK("ofertas", o.id), r: o.rfc ? B3("abrir", o.id, "Abrir operación", true) : B3("facturacion", o.lead_id, "Datos de facturación", true) }));
  (d.ofertas || []).filter((o) => o.estado === "received").forEach((o) => { const v = o.vigente_hasta; add("Ofertas por responder", v && v <= man, { id: o.id, ic: "i-etiqueta", fam: famN(o.nombre_unidad), t: o.nombre_unidad, s: o.comprador || "Comprador", v: mxn(o.monto), vs: v ? (v < hoy ? "Venció el " : "Vence el ") + fecha(v) : fecha(o.recibida), ir: irK("ofertas", o.id), r: IR3("ofertas", "Responder", o.id, true) }); });
  (d.operaciones || []).forEach((o) => { const cae = ["cancelled", "lost"].includes(o.estado), b = { id: o.id, ic: "i-recibo", fam: famN(o.nombre_unidad), t: o.nombre_unidad || o.folio, s: [o.folio, o.comprador].filter(Boolean).join(", "), ir: `data-accion="expediente" data-id="${o.id}"` };
    const dev = cae ? +o.dinero_en_resguardo || 0 : o.entregada ? +o.apartado_por_liquidar || 0 : 0;
    if (dev > 0) add("Apartados por devolver", 1, Object.assign({}, b, { v: mxn(dev), vs: cae ? "Venta cancelada" : `A más tardar el ${fecha(hoyLocalDe(new Date(new Date(o.entregada).getTime() + 7 * 864e5)))}`, r: B3("expediente", o.id, "Abrir", true) }));
    // El siguiente paso de la venta, el mismo que marca su expediente. La retención sólo cuando ya se puede liberar.
    const ps = !cae && (d.pasos_venta || {})[o.id], lib = ps && /a partir del (\d\d)\/(\d\d)\/(\d{4})/.exec(ps.detalle || "");
    if (ps && !(ps.clave === "devolucion_apartado" && dev > 0) && !(lib && `${lib[3]}-${lib[2]}-${lib[1]}` > hoy)) add("Ventas en curso", ps.clave === "siniestro", Object.assign({}, b, { id: "pv" + o.id, v: ps.titulo, vs: ps.detalle && ps.detalle.length < 46 ? ps.detalle : ps.quien ? "Le toca a " + ps.quien : "", r: B3("expediente", o.id, "Abrir", true) }));
    if (cae) return; const ven = venceAviso(o), grande = (+o.monto || 0) >= umbralAviso();
    if (grande && o.cerrada && ven && !(o.pld && o.pld.aviso_folio)) add("Antilavado", ven <= hoyLocal(10), Object.assign({}, b, { ic: "i-escudo", id: "sat" + o.id, v: "Aviso al SAT", vs: (ven < hoy ? "Venció el " : "Vence el ") + fecha(ven), r: B3("pld", o.id, "Presentar", true) }));
    else if (!o.cerrada && pldFaltan(o)) add("Antilavado", 0, Object.assign({}, b, { ic: "i-escudo", id: "pld" + o.id, v: `Faltan ${pl(pldFaltan(o), "dato")}`, vs: "antes de cobrar", r: B3("pld", o.id, "Completar", true) })); });
  // Sistema
  const fall = (d.avisos || []).filter((m) => m.estado === "fallido" || m.estado === "sin_contacto");
  if (fall.length) add("Avisos que no salieron", 0, { id: "fall", ic: "i-correo", t: pl(fall.length, "aviso"), s: "Revisa el teléfono o el correo y reintenta", ir: `data-tab="avisos"`, r: IR3("avisos", "Ver", null, true) });
  const refs = new Set((d.bandeja || []).filter((x) => !x.atendida && !x.spam).map((x) => String(x.id).slice(0, 8)));
  (d.alertas || []).filter((a) => !refs.has(a.ref) && !(d.visitas || []).some((v) => v.id === a.ref)).forEach((a) => add("Avisos del sistema", a.nivel === "alta", { ic: "i-campana", t: a.texto }));
  return conPosp(A.map((a, i) => [a, i]).sort((x, y) => ORD_C.indexOf(x[0].k) - ORD_C.indexOf(y[0].k) || (y[0].n === "c") - (x[0].n === "c") || x[1] - y[1]).map((x) => x[0]));
}
const areaH = (a) => (CAUSAS[a.k] || ["s"])[0];
function conteos(d) {
  return { hoy: 0, bandeja: (d.bandeja || []).filter((x) => !x.atendida && !x.spam).length + (d.por_atender || []).length,
    recepcion: (d.recepcion || []).filter((r) => r.estado === "recibida" || r.estado === "en_revision").length + tareasReg(d).filter((x) => x.k === "Registros por recibir").length,
    unidades: deInv(d).filter((u) => u.publicacion !== "sold").length, interesados: (d.visitas || []).filter((v) => v.estado_interesado !== "converted" && v.publicacion_estado !== "sold").length,
    ofertas: (d.ofertas || []).filter((o) => o.estado === "received" || (o.estado === "accepted" && !o.operacion_id)).length, operaciones: (d.operaciones || []).filter((o) => !["post_sale", "cancelled", "lost"].includes(o.estado)).length };
}
// ===== Un solo lugar para cada dato (30 dic 2026) =====
// Lo que antes era pantalla aparte vive dentro de otra; las ligas y avisos viejos siguen llegando a su lugar.
const ALIAS = { alertas: ["hoy"], registros: ["recepcion"], atender: ["bandeja"], app: ["ajustes", "app"], avisos: ["ajustes", "avisos"], herramientas: ["ajustes", "cuentas"] };
const real = (k) => { const a = ALIAS[k]; if (a && a[1]) vista.ajT = a[1]; return a ? a[0] : k; };
let filasReg = () => "";

// ---- El renglón: el mismo formato en todas las listas. Al tocarlo se abre el detalle o su expediente ----
const cel = (t, v, s, cl) => `<div class="c-x${cl ? " " + cl : ""}"><b>${v}</b>${s ? `<small>${s}</small>` : ""}</div>`;
const botones = (h) => String(h || "").match(/<(button|a)\b[\s\S]*?<\/\1>/g) || [];
const esWa = (b) => /data-accion="(escribir|rg_escribir|of_contra|of_aceptada|cot_escribir)"|wa\.me|data-seg=/.test(b);
const textoB = (b) => b.replace(/<svg[\s\S]*?<\/svg>/g, "").replace(/<[^>]+>/g, "").trim();
const conClase = (b, cl, ex) => b.replace(/class="btn[^"]*"/, `class="btn ${cl}"${ex || ""}`);
const iconoWa = (b, con) => { const t0 = textoB(b), t = CORTO[t0] || t0, tag = /^<a/.test(b) ? "a" : "button", ab = b.slice(0, b.indexOf(">") + 1); return `${conClase(ab, "lr-w" + (con ? " con" : ""), ` title="${t}" aria-label="${t}"`)}<svg><use href="#i-wa"/></svg>${con ? `<span>${t}</span>` : ""}</${tag}>`; };
// En el renglón sólo va lo que toca y WhatsApp; el resto está al abrirlo
const accR = (h) => { const bs = botones(h), w = bs.find(esWa), wp = w && /btn-yl/.test(w), p = wp ? null : bs.find((b) => b !== w && /btn-yl/.test(b)); return `${p ? cortoB(conClase(p, "lr-p")) : ""}${w ? iconoWa(w, wp) : ""}`; };
const accD = (h) => { const bs = botones(h); return bs.length ? `<div class="acciones">${bs.map((b) => esWa(b) ? conClase(b, "btn-wa btn-sm") : b).sort((a, b) => /btn-yl|btn-wa/.test(b) - /btn-yl|btn-wa/.test(a)).join("")}</div>` : ""; };
const renglon = (o) => `<article class="lr${o.off ? " apagada" : ""}${vista.abierto === o.k ? " abierta" : ""}" data-key="${o.k}" data-f="${o.f || ""}"${o.at ? " " + o.at : ""}><div class="lr-r" tabindex="0" ${o.ir || `data-abre aria-expanded="${vista.abierto === o.k}"`}><span class="c-g">${o.g}</span>
    <div class="c-t"><b>${o.t}</b><small>${o.s || ""}</small>${o.n ? `<em>${o.n}</em>` : ""}</div>${o.c.join("")}${o.m ? `<div class="c-m"><b>${o.m[0]}</b><small>${o.m[1] || ""}</small></div>` : ""}<div class="c-a">${accR(o.acc)}<svg class="ch"><use href="#i-chev"/></svg></div></div>${o.ir ? "" : `<div class="lr-x">${o.x || ""}${accD(o.acc)}</div>`}</article>`;
// Una columna que empieza con «>» va alineada a la derecha, como sus cifras; con «-», sólo sale si la ventana es ancha
const cabC = (xs) => `<div class="lr-h" aria-hidden="true"><span></span>${xs.map((x) => x[0] === ">" ? `<span class="d">${x.slice(1)}</span>` : x[0] === "-" ? `<span class="c-l">${x.slice(1)}</span>` : `<span>${x}</span>`).join("")}<span></span></div>`;
const CORTO = { "¿Cómo le fue?": "¿Cómo fue?", "Volver a agendar": "Reagendar", "Aceptó el precio": "Aceptó", "Mandarle la respuesta": "Mandar", "Ver qué sigue": "Seguir",  "Registrar oferta": "Oferta", "Agendar visita": "Agendar", "Registrar vendedor": "Vendedor", "Autorizar precio": "Autorizar", "Programar revisión": "Programar", "Recibir grúa": "Recibir", "Contestar con el precio": "Contestar", "Datos de facturación": "Pedir datos", "Abrir operación": "Abrir venta", "Aprobar y publicar": "Aprobar", "Aprobar revisada": "Aprobar", "Pedir publicación": "Publicar", "Pedir pasar a revisada": "Revisada", "Ya lo vi en el banco": "Confirmar", "Mandar ubicación": "Ubicación", "Poner siguiente paso": "Poner paso", "Aceptar unidad": "Aceptar", "Ver expediente": "Abrir" };
const cortoB = (b) => { const t = textoB(b), c = CORTO[t]; return c ? b.replace(t + "<", c + "<") : b; };
const vacioL = (t, s, b) => `<div class="vac"><b>${t}</b>${s ? `<p>${s}</p>` : ""}${b || ""}</div>`;
const listaL = (cl, cols, filas, vac) => filas ? `<div class="rejilla tabla l-${cl}">${cabC(cols)}${filas}</div>` : vac;
// La familia ya se ve en el dibujo: del nombre sólo queda marca, modelo y año
const sinTipo = (g) => String(g || "").replace(/^(Todo terreno|Tit[áa]n|Articulada|Carry deck|Telesc[óo]pica( sobre cami[óo]n)?)\s+/i, "");
const segm = (i, n, t) => `<span class="sg" role="img" aria-label="${esc(t)}: paso ${i + 1} de ${n}">${[...Array(n)].map((_, k) => `<i class="${k < i ? "ok" : k === i ? "ya" : ""}"></i>`).join("")}</span>`;
const barrita = (p) => `<span class="ba"><i style="width:${Math.max(0, Math.min(100, p))}%"></i></span>`;
const alternaR = (r) => { const a = r.closest(".lr"), ab = !a.classList.contains("abierta"); a.parentNode.querySelectorAll(".lr.abierta").forEach((x) => { x.classList.remove("abierta"); x.firstElementChild.setAttribute("aria-expanded", "false"); }); a.classList.toggle("abierta", ab); r.setAttribute("aria-expanded", ab); vista.abierto = ab ? a.dataset.key : null; };
document.addEventListener("click", (e) => { const r = e.target.closest(".lr-r[data-abre]"); if (r && !e.target.closest("button,a")) alternaR(r); });
document.addEventListener("keydown", (e) => { if ((e.key === "Enter" || e.key === " ") && e.target.matches && e.target.matches(".lr-r")) { e.preventDefault(); e.target.matches("[data-abre]") ? alternaR(e.target) : e.target.click(); } });

// Filtros: los estados primero y, aparte, lo que falta resolver (tercer dato). Lo que está en cero no se enseña.
const FILTROS = {
  bandeja: [["pend", "Por contestar"], ["hechas", "Contestadas"], ["*", "Todas"]],
  recepcion: [["pend", "Por revisar"], ["medias", "A medias"], ["inv", "Invitaciones"], ["rech", "No tomadas"], ["*", "Todo"]],
  interesados: [["*", "Activos"], ["oferta", "Ya ofertaron"], ["realizada", "Ya la vieron"], ["agendada", "Con visita"], ["agendar", "Por agendar"], ["singrua", "Sin grúa elegida"], ["cerrada", "Se les fue la grúa"], ["cerrado", "Cerrados"], ["sinpaso", "Sin siguiente paso", 1]],
  unidades: [["*", "Todas"], ["venta", "A la venta"], ["apart", "Apartadas"], ["proceso", "En proceso"], ["cerrada", "Vendidas"], ["sinv", "Sin vendedor", 1], ["docs", "Faltan papeles", 1], ["sinint", "Sin interesados", 1]],
  ofertas: [["*", "Todas"], ["abiertas", "Por responder"], ["espera", "Esperan su respuesta"], ["acep", "Aceptadas"], ["rech", "Rechazadas"], ["cerradas", "Cerradas"]],
  operaciones: [["activas", "En curso"], ["vend", "Vendidas"], ["canc", "Canceladas"], ["*", "Todas"], ["pld", "Falta antilavado", 1]],
  cotizaciones: [["*", "Todas"], ["vig", "Vigentes"], ["acep", "Aceptadas"], ["venc", "Vencidas"], ["canc", "Canceladas"]],
};
// Cómo se clasifica cada lista: un encabezado por grupo, en este orden
const GRUPOS_L = { bandeja: [["pv", "Quieren vender"], ["pc", "Quieren comprar"], ["pb", "Buscan una grúa"]], recepcion: [["reg", "Registros en línea por recibir"], ["rev", "En revisión previa"], ["medias", "Registros a medias"], ["inv", "Invitaciones a aliados"], ["rech", "No tomadas"]] };
["interesados", "unidades", "ofertas", "operaciones", "cotizaciones"].forEach((s) => { GRUPOS_L[s] = FILTROS[s].filter((o) => o[0] !== "*" && !o[2]); });
const grupoL = (sec, c) => { const f = (c.dataset.f || "").split(" "), i = (GRUPOS_L[sec] || []).findIndex((g) => f.includes(g[0])); return i < 0 ? 9 : i; };
const LIMITE = 40;
function aplicarFiltros() {
  Object.entries(FILTROS).forEach(([sec, ops]) => {
    const panel = document.querySelector(`[data-panel="${sec}"]`); if (!panel) return;
    const cards = [...panel.querySelectorAll(".rejilla > [data-f]")], box = panel.querySelector("[data-filtros]"), rej = panel.querySelector(".rejilla");
    const tiene = (c, f) => f === "*" ? c.dataset.f !== "cerrado" : (c.dataset.f || "").split(" ").includes(f), cu = (f) => cards.filter((c) => tiene(c, f)).length;
    const sel = (vista.filtros || {})[sec] || (ops[0][0] !== "*" && cards.length && !cu(ops[0][0]) ? "*" : ops[0][0]); // sin nada por atender, se enseña todo
    if (box) {
      const est = ops.filter((o) => !o[2] && o[0] !== "*" && cu(o[0])), uno = est.length < 2;
      const ver = ops.filter((o, i) => o[0] === sel || (o[2] ? cu(o[0]) : i === 0 || ((!uno || o[0] === "cerrado") && (o[0] === "*" || cu(o[0])))));
      box.innerHTML = cards.length && ver.length > 1 ? ver.map((o, i) => (o[2] && i && !ver[i - 1][2] ? `<i class="fl-s"></i>` : "") + filT(o[1], cu(o[0]), o[0] === sel, `data-filtro="${o[0]}" data-sec="${sec}"`, o[2])).join("") : "";
      box.parentNode.classList.toggle("pocos", cards.length < 3);
    }
    let n = 0; const todos = (vista.todos || {})[sec];
    cards.forEach((c) => { const ok = tiene(c, sel); if (ok) n++; c.classList.toggle("oculto", !ok || (!todos && n > LIMITE)); });
    panel.querySelectorAll("[data-mas],[data-vacio],.rejilla>.gr").forEach((x) => x.remove());
    if (!rej || !cards.length) return;
    if (!todos && n > LIMITE) rej.insertAdjacentHTML("beforeend", `<button class="ver-t" type="button" data-mas data-todos="${sec}">Ver los ${n}<svg><use href="#i-chev"/></svg></button>`);
    if (!n) rej.insertAdjacentHTML("beforeend", `<div class="vac" data-vacio><b>Nada en «${esc((ops.find((o) => o[0] === sel) || [, ""])[1])}»</b></div>`);
    const gs = {}; cards.filter((c) => tiene(c, sel)).forEach((c) => { const g = grupoL(sec, c); gs[g] = (gs[g] || 0) + 1; });
    Object.keys(gs).map(Number).sort((a, b) => a - b).forEach((g) => { const c = [...rej.children].find((x) => x.matches("[data-f]:not(.oculto)") && grupoL(sec, x) === g); if (c) c.insertAdjacentHTML("beforebegin", `<h3 class="gr">${(GRUPOS_L[sec][g] || [, "Otras"])[1]}<span>${gs[g]}</span></h3>`); });
  });
}
let appLista = false, buscaCierre = false;
function activarApp() {
  aplicarOrden(); aplicarFiltros(); acomodaAcc(); ponTitulo();
  const inp = $("#busca-global"); if (inp) armarBuscador(inp);
  if (appLista) return; appLista = true;
  $("#contenido").addEventListener("click", (e) => {
    const t = e.target.closest("[data-tab],[data-grupo],[data-filtro],[data-todos],[data-ir]");
    if (!t || t.closest("[data-accion]") && !t.matches("[data-tab],[data-ir]")) return;
    const q = e.target.closest("a,button"); if (q && q !== t && t.contains(q)) return;
    if (t.dataset.tab) return irA(t.dataset.tab);
    if (t.dataset.ir) return irA(t.dataset.ir, t.dataset.key);
    if (t.dataset.grupo) { const gg = t.dataset.grupo, ks = Object.keys(SECCIONES).filter((x) => SECCIONES[x].g === gg), c = conteos(datosP());
      return irA((vista.ultimoDe || {})[gg] || ks.find((x) => c[x]) || ks[0]); }
    if (t.dataset.filtro) { const era = t.closest(".kp") && t.getAttribute("aria-pressed") === "true"; (vista.filtros = vista.filtros || {})[t.dataset.sec] = era ? FILTROS[t.dataset.sec][0][0] : t.dataset.filtro; (vista.todos = vista.todos || {})[t.dataset.sec] = false; return aplicarFiltros(); }
    if (t.dataset.todos) { (vista.todos = vista.todos || {})[t.dataset.todos] = true; return aplicarFiltros(); }
  });
}
const normal = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

// ---- Mensajes de WhatsApp listos ------------------------------------
const MSJ = {
  visita: "📅 *Agenda para verla*\nPuedes verla trabajando en persona o por videollamada en vivo con alguien junto a la grúa. *Sin costo y sin apartado.*\n\n¿Qué día y horario te acomodan? Para la visita en persona te pido un registro rápido, y la ubicación exacta te la mando un día antes.",
  registro: "Con gusto te agendo la visita 🙌 Para hacerlo seguro para todos, mándame por aquí:\n\n1️⃣ Nombre completo\n2️⃣ Empresa y ciudad\n3️⃣ Foto de una identificación oficial\n4️⃣ Quién te acompaña (operador o técnico)\n5️⃣ Día y hora que prefieres\n\nY respóndeme *Acepto* a esto: _cualquier trato sobre esta grúa lo hago con GrúaXpert._\n\nLa ubicación exacta te la mando un día antes. Tus datos sólo se usan para la visita.",
  apartado: "🔒 *Apartado opcional*\nSi te preocupa que te la ganen mientras vienes a verla, la puedes apartar con el 2 % (mínimo $30,000).\n\nNo es obligatorio. Si al verla no te convence, te lo devolvemos completo en 5 días hábiles. Si la compras, se te devuelve al entregarte la grúa.\n\nTodo va por contrato, a cuentas de Marin Crane Xperts S.A. de C.V.",
  fraude: "Preguntas bien. Por eso no te pedimos nada antes de que la veas: la puedes ver trabajando en persona o por videollamada en vivo, sin costo.\n\nFacturamos como Marin Crane Xperts S.A. de C.V., todo va por contrato y pagas la grúa sólo después de verla y de que pase la inspección.",
  descuento: "El precio es firme porque ya incluye la revisión en sitio, la inspección antes de pagar y la garantía de 30 días. Donde sí te puedo ayudar es con el traslado: te lo cotizamos sin compromiso.",
  identificacion: "Es por seguridad de todos: la grúa está en un patio que sigue trabajando, y sólo damos la ubicación a personas registradas. Tus datos sólo se usan para la visita, conforme a nuestro aviso de privacidad: gruaxpert.com.mx/aviso-de-privacidad/",
  renueva: "Hola, [nombre] 👋 Te escribimos de *Marín Grúas*.\nGracias por todo lo que hemos sacado juntos este año.\n\nEste es el WhatsApp de *GrúaXpert*, nuestra empresa de compraventa de grúas; guárdalo. Con ella arrancamos *Renueva*, el programa para que nuestros aliados *renueven su flotilla*.\n\nSi tienes alguna grúa que ya estés pensando cambiar, regístrala aquí en unos minutos desde tu celular, con fotos y el precio que quieres recibir:\n👉 gruaxpert.com.mx/registra-tu-grua\n\nNosotros la promovemos con los clientes de GrúaXpert y de Marín Grúas. *Sin costo y sin exclusividad*, y sigues siendo aliado igual que siempre.\n\n*[Nombre]*\n*Marín Grúas* · *GrúaXpert*\nMarin Crane Xperts S.A. de C.V.",
  renueva2: "Va, te explico rápido 👇\n\n1️⃣ Registras tu grúa en la liga: fotos, cómo está y cuánto quieres recibir.\n2️⃣ Revisamos tu precio contra el mercado y te confirmamos *tu neto por escrito*.\n3️⃣ La publicamos y la promovemos con los clientes de GrúaXpert y de Marín Grúas. Te avisamos de cada interesado.\n4️⃣ Cuando hay un comprador real, la revisamos en tu patio (*la revisión la pagamos nosotros*) antes de que él pague.\n5️⃣ Al cerrar la venta te pagamos *completo, por transferencia y el mismo día*.\n\nNo hay exclusividad: la puedes seguir ofreciendo por tu lado. Si cambias de opinión antes de que haya comprador, la retiras sin pagar nada.\n👉 gruaxpert.com.mx/registra-tu-grua",
};
function msjComprador(nombre, unidad, x, v) {
  const n = primerNombre(nombre), l = [];
  const co = (x && x.coincidencias) || [];
  l.push(["Primer contacto", co.length
    ? `Hola ${n} 👋 Te escribimos de *GrúaXpert* por tu búsqueda. Tenemos ${co.length === 1 ? "una que te puede servir" : "estas que te pueden servir"}:\n${co.slice(0, 3).map((c) => `${c.nombre}${c.ciudad ? " en " + c.ciudad : ""}: ${c.url}`).join("\n")}`
    : `Hola ${n} 👋 Te escribimos de *GrúaXpert*${unidad ? ` por la *${unidad}*` : " por tu solicitud"}. ¿En qué te podemos ayudar?`]);
  if (v && v.publicacion_estado === "sold") l.push(["Ya se vendió", `Hola ${n}, te escribimos de *GrúaXpert*. La ${unidad} ya se vendió; tenemos otras parecidas que te pueden servir. ¿Te mando opciones?`]);
  if (v && v.estado === "scheduled" && v.agendada) l.push(["Mandar la ubicación (un día antes)", `Hola ${n} 👋 Mañana es tu visita para ver la *${unidad}*, ${fecha(v.agendada, true)}.\n\n📍 Ubicación exacta: ${v.visitas_lugar && v.visitas_lugar.lugar ? v.visitas_lugar.lugar : "[ubicación]"}\n\nAl llegar, pregunta por ${v.visitas_lugar && v.visitas_lugar.contacto ? v.visitas_lugar.contacto : "[quien recibe]"}. Lleva tu identificación. ¡Te esperamos!`]);
  if (v && v.estado === "scheduled" && v.agendada) l.push(["Confirmar la visita", `Hola ${n} 👋 Te confirmo tu visita para ver la *${unidad}* el *${fecha(v.agendada, true)}*. Un día antes te mando la ubicación exacta. ¿Sigue en pie?`]);
  return l.concat([["Agendar visita", MSJ.visita], ["Registro para la visita", MSJ.registro], ["Apartado opcional", MSJ.apartado],
    ["Si pregunta si es fraude", MSJ.fraude], ["Si pide descuento", MSJ.descuento], ["Por qué pedimos identificación", MSJ.identificacion]]);
}
function msjVendedor(nombre, r) {
  const n = primerNombre(nombre), f = firma(), l = [];
  if (r && r.asset_id) l.push(["Lo que falta para valuarla", mensajeRc(r)]);
  else l.push(["Primer contacto", `Hola ${n} 👋 Te escribimos de *GrúaXpert* por la grúa que quieres vender.\n\nPara valuarla mándanos fotos de frente, costados, pluma, cabina, placa de serie y horómetro, y la factura. Con eso te damos su valor de mercado y *tu neto por escrito*.`]);
  if (r && r.origen === "renueva") l.push(["Renueva: invitación", MSJ.renueva.replace("[nombre]", n).replace("[Nombre]", f)], ["Renueva: cómo funciona", MSJ.renueva2]);
  return l;
}
function mensajes(nombre, tel, lista, op) {
  op = op || {};
  const okT = (t) => String(t || "").replace(/\D/g, "").length >= 10, ok = okT(tel) || lista.some((m) => okT(m[2]));
  const fondo = document.createElement("div"); fondo.className = "hoja-fondo";
  fondo.innerHTML = `<div class="hoja aparece"><h3>${esc(op.titulo || "Escribirle" + (nombre ? " a " + primerNombre(nombre) : ""))}</h3>
    <p class="nota">${esc(op.nota || (ok ? "Elige el mensaje: se abre WhatsApp con el texto listo para revisarlo y mandarlo." : "No tenemos su WhatsApp: copia el mensaje y mándalo a mano."))}</p>
    ${lista.map((m, i) => `<div class="msj"><b>${esc(m[0])}</b><pre>${esc(m[1])}</pre><div class="acciones">
      ${okT(m[2] || tel) ? `<a class="btn btn-yl btn-sm" href="${esc(wa(m[2] || tel, m[1]))}" target="_blank" rel="noopener"><svg><use href="#i-wa"/></svg>Mandar</a>` : ""}
      <button type="button" class="btn btn-cl btn-sm" data-copiar="${i}">Copiar</button></div></div>`).join("")}
    <div class="pie"><button type="button" class="btn btn-cl" data-cerrar>Cerrar</button>${op.listo ? `<button type="button" class="btn btn-yl" data-listo>${op.boton || "Ya les avisé"}</button>` : ""}</div></div>`;
  document.body.appendChild(fondo);
  const tecla = (e) => { if (e.key === "Escape") cerrar(); };
  const cerrar = () => { fondo.remove(); document.removeEventListener("keydown", tecla); };
  document.addEventListener("keydown", tecla);
  fondo.addEventListener("click", async (e) => {
    if (e.target === fondo || e.target.closest("[data-cerrar]")) return cerrar();
    if (e.target.closest("[data-listo]")) { cerrar(); return op.listo(); }
    const c = e.target.closest("[data-copiar]");
    if (c) { try { await navigator.clipboard.writeText(lista[+c.dataset.copiar][1]); avisar("Mensaje copiado."); } catch (err) { avisar("No se pudo copiar: selecciónalo a mano."); } }
    const pre = e.target.closest(".msj pre"); if (pre) pre.parentElement.classList.toggle("abierto");
  });
}

Object.assign(ACCIONES, {
  unidad: (id) => abrirUnidad(id),
  escribir: (id, el) => {
    const D = datosP(), ctx = el.dataset.ctx;
    if (ctx === "solicitud") { const x = (D.bandeja || []).find((b) => b.id === id) || {};
      return mensajes(x.nombre, x.telefono, x.tipo === "sell_crane" ? msjVendedor(x.nombre, null) : msjComprador(x.nombre, x.unidad, x, null)); }
    if (ctx === "interesado") { const v = (D.visitas || []).find((b) => b.id === id) || {};
      return mensajes(v.contacto || v.cliente, v.telefono, msjComprador(v.contacto || v.cliente, v.nombre_unidad, null, v)); }
    const r = rcDe(id); return mensajes(r.vendedor, r.telefono, msjVendedor(r.vendedor, r));
  },
  nota: (id, el) => hoja({ titulo: "Agregar nota", nota: `Qué se habló, qué se acordó o qué falta. Queda en la bitácora a nombre de <b>${esc(firma())}</b>.`,
    campos: [{ nombre: "texto", etiqueta: "Nota", tipo: "texto_largo", requerido: true },
      { nombre: "cuando", etiqueta: "Volver a contactar", tipo: "select", valor: "", opciones: [{ v: "", t: "Sin seguimiento" }, { v: "1", t: "Mañana" },
        { v: "3", t: "En 3 días" }, { v: "7", t: "En una semana" }, { v: "15", t: "En 15 días" }, { v: "f", t: "Otra fecha" }] },
      { nombre: "fecha", etiqueta: "Fecha, si elegiste otra", tipo: "fecha" }],
    boton: "Guardar nota", enviar: async (v, k) => {
      if (v.cuando === "f" && !v.fecha) throw new Error("Elige la fecha del seguimiento.");
      const seg = v.cuando === "f" ? v.fecha : v.cuando ? hoyLocal(+v.cuando) : null;
      await comando("nota_agregar", { p_entidad: el.dataset.ent, p_entidad_id: id, p_texto: v.texto, p_firma: firma(), p_seguimiento: seg }, k);
      return seg ? `Nota guardada. El ${fecha(seg)} aparece en Hoy.` : "Nota guardada."; } }),
  seg_hecho: async (id, el) => {
    if (el) el.disabled = true;
    try { await comando("seguimiento_hecho", { p_nota_id: id }, llaveNueva()); avisar("Seguimiento hecho."); await cargar(); }
    catch (e) { avisar(e.message); if (el) el.disabled = false; }
  },
  firma: () => hoja({ titulo: "¿Quién está usando el panel?", nota: "El equipo entra con la misma cuenta: tu nombre va en cada nota y en la firma de los mensajes de Renueva. Se guarda en este dispositivo.",
    campos: [{ nombre: "q", etiqueta: "Soy", tipo: "opciones", requerido: true, valor: EQUIPO.includes(firma()) ? firma() : "_otro",
      opciones: EQUIPO.map((t) => ({ v: t, t })).concat([{ v: "_otro", t: "Otra persona" }]) },
      { nombre: "otro", etiqueta: "Nombre, si es otra persona", valor: EQUIPO.includes(firma()) ? "" : firma() }],
    boton: "Listo", enviar: async (v) => { const n = v.q === "_otro" ? String(v.otro || "").trim() : v.q;
      if (!n) throw new Error("Escribe tu nombre."); try { localStorage.setItem("gx_firma", n); } catch (e) {} return `Listo, ${n}.`; } }),
  vendedor: (id) => { const r = rcDe(id);
    hoja({ titulo: "Registrar vendedor", nota: `${esc(r.nombre || "")}. Con su nombre, WhatsApp y el neto se calcula el mínimo y se puede fijar el precio.`,
      campos: [{ nombre: "p_vendedor_nombre", etiqueta: "Quién vende", requerido: true, valor: r.vendedor && r.vendedor !== "Por registrar" ? r.vendedor : "" },
        { nombre: "p_vendedor_telefono", etiqueta: "Su WhatsApp (10 dígitos)", tipo: "tel", requerido: true, valor: r.telefono || "" },
        { nombre: "p_vendedor_empresa", etiqueta: "Empresa", valor: r.empresa || "" },
        { nombre: "p_neto", etiqueta: r.estado === "aceptada" ? "Neto acordado, sin IVA" : "Neto que pide, sin IVA", tipo: "dinero", valor: r.neto_acordado || r.neto_pedido }],
      boton: "Guardar", enviar: async (v, k) => { await comando("completar_vendedor", { p_asset_id: id, ...v }, k); return "Vendedor registrado."; } }); },
});
$("#btn-firma").addEventListener("click", () => ACCIONES.firma());

// ===== Deploy 102: herramientas («Aplica a todo», 30 nov 2026) ==========
const puedeDir = () => (((ultimo && ultimo.roles) || []).includes("direction"));
// ---- Documento imprimible (se guarda como PDF desde el navegador) -----
function documento(titulo, html) {
  const f = document.createElement("div"); f.className = "doc-fondo";
  f.innerHTML = `<div class="doc-acc"><b>${esc(titulo)}</b><span><button type="button" class="btn btn-yl btn-sm" data-imprimir>Guardar PDF o imprimir</button>
    <button type="button" class="btn btn-cl btn-sm" data-cerrar>Cerrar</button></span></div><div class="doc">${html}</div>`;
  document.body.appendChild(f); document.body.classList.add("con-doc");
  const cerrar = () => { f.remove(); document.body.classList.remove("con-doc"); };
  f.addEventListener("click", (e) => { if (e.target.closest("[data-cerrar]")) cerrar(); if (e.target.closest("[data-imprimir]")) window.print(); });
}
const fechaLarga = (f) => new Date(f + "T12:00:00").toLocaleDateString("es-MX", { day: "numeric", month: "long", year: "numeric" });
const docCab = (titulo, sub) => `<div class="doc-cab"><img src="/assets/img/logo-240.webp" alt="GrúaXpert" width="96" height="37"><div><small>${esc(sub)}</small></div></div><h1>${esc(titulo)}</h1>`;
const docPie = `<div class="doc-pie"><b>Marin Crane Xperts S.A. de C.V.</b><span>WhatsApp 56 5900 2924 · gruaxpert.com.mx</span></div>`;
function netoPorEscrito(id) {
  const r = rcDe(id), u = unidadV(id), neto = r.neto_acordado || r.neto_pedido;
  hoja({ titulo: "Tu neto por escrito", nota: `${esc(r.nombre || u.nombre || "")} para ${esc(r.vendedor || "el vendedor")}. Se arma el documento para guardarlo en PDF y mandárselo por WhatsApp.`,
    campos: [{ nombre: "neto", etiqueta: "Neto que recibe, sin IVA", tipo: "dinero", requerido: true, valor: neto },
      { nombre: "dias", etiqueta: "Vigencia", tipo: "select", valor: "30", opciones: [{ v: "15", t: "15 días" }, { v: "30", t: "30 días" }, { v: "60", t: "60 días" }, { v: "90", t: "90 días" }] }],
    boton: "Armar documento", enviar: async (v) => {
      const hoy = new Date(), vence = hoyLocal(+v.dias);
      const dato = (k, x) => x ? `<div><small>${k}</small><b>${esc(String(x))}</b></div>` : "";
      setTimeout(() => documento("Tu neto por escrito", `${docCab("Tu neto por escrito", `Folio ${r.folio || u.folio} · ${fechaLarga(hoyLocal())}`)}
        <p class="doc-lead">Para <b>${esc(r.vendedor || "")}</b>${r.empresa ? ` · ${esc(r.empresa)}` : ""}</p>
        <div class="doc-caja"><h2>${esc(r.nombre || u.nombre || "")}</h2><div class="doc-datos">${dato("Año", r.anio)}${dato("Capacidad", r.capacidad_t ? +r.capacidad_t + " t" : "")}
          ${dato("Horómetro", r.horometro ? new Intl.NumberFormat("es-MX").format(r.horometro) + " h" : "")}${dato("Está en", [r.ciudad, r.estado_rep].filter(Boolean).join(", "))}</div></div>
        <div class="doc-neto"><small>Lo que recibes por tu grúa</small><b>${mxn(v.neto)}</b><span>Sin IVA. Este neto no baja sin tu firma.</span></div>
        <h3>Cómo sigue</h3><ol class="doc-pasos"><li><b>La revisamos en sitio</b>, sin costo para ti.</li><li><b>Firmamos el convenio</b> con este neto.</li>
          <li><b>La publicamos y atendemos a los interesados</b>; cada visita la coordinamos contigo.</li><li><b>Cuando se vende, te pagamos tu neto completo</b> por transferencia el día del cierre.</li></ol>
        <p class="doc-nota">Vigente hasta el ${fechaLarga(vence)}. Cualquier duda, escríbenos por WhatsApp.</p>${docPie}`), 50);
      return "Documento listo."; } });
}
// ---- Registro de visita ----------------------------------------------
function regVisita(id) {
  const v = buscar("visitas", id), r = v.registro || {};
  hoja({ titulo: "Registro de visita", nota: `${esc(v.nombre_unidad || "")}. Lo que pide el registro antes de dar la ubicación exacta.`,
    campos: [{ nombre: "p_nombre", etiqueta: "Nombre completo", requerido: true, valor: r.nombre || v.contacto || "" },
      { nombre: "p_empresa", etiqueta: "Empresa", valor: r.empresa || v.empresa || "" }, { nombre: "p_ciudad", etiqueta: "Ciudad", valor: r.ciudad || "" },
      { nombre: "p_acompanantes", etiqueta: "Quién lo acompaña (operador o técnico)", valor: r.acompanantes || "" },
      { nombre: "f", etiqueta: r.identificacion_id ? "Identificación (ya está; sube otra sólo si cambia)" : "Foto de su identificación oficial", tipo: "archivo", acepta: "image/*,application/pdf" },
      { nombre: "p_acepto", etiqueta: "Respondió «Acepto»: cualquier trato sobre esta grúa lo hace con GrúaXpert.", tipo: "acepto" }],
    boton: "Guardar registro", enviar: async (x, k) => { let ide = null;
      if (x.f) ide = (await subir("identificacion_visita", id, x.f, null, k + ":id")).archivo_id;
      await comando("registrar_visita", { p_lead_id: id, p_nombre: x.p_nombre, p_empresa: x.p_empresa, p_ciudad: x.p_ciudad, p_acompanantes: x.p_acompanantes,
        p_acepto: !!x.p_acepto || !!r.acepto_at, p_identificacion_id: ide }, k);
      return "Registro guardado."; } });
}
const regCompleto = (v) => !!(v.registro && v.registro.identificacion_id && v.registro.acepto_at);
// ---- Antilavado por operación ---------------------------------------
const umbralAviso = () => { const p = datosP().pld || {}; return (p.uma || 117.31) * (p.aviso_uma || 6420); };
const pldFaltan = (o) => { const p = o.pld || {}; return ["identificacion", "constancia", "domicilio"].filter((k) => !p[k]).length + (p.beneficiario ? 0 : 1); };
function venceAviso(o) { if (!o.cerrada) return null; const d = new Date(o.cerrada); return hoyLocalDe(new Date(d.getFullYear(), d.getMonth() + 1, 17)); }
const hoyLocalDe = (d) => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
function pld(id) {
  const o = buscar("operaciones", id), p = o.pld || {}, aviso = (o.monto || 0) >= umbralAviso();
  hoja({ titulo: "Antilavado de la operación", nota: `${fol(o.folio)} · ${esc(o.comprador || "")} · ${mxn(o.monto)}. ${aviso ? `Rebasa el umbral de aviso (${mxn(umbralAviso())} en 2026): se presenta el aviso al SAT a más tardar el día 17 del mes siguiente a la operación.` : "No llega al umbral de aviso; el expediente de identificación sí se integra."} Confírmalo con la contadora.`,
    campos: [{ nombre: "p_identificacion", etiqueta: "Identificación oficial del comprador o su representante", tipo: "sino", valor: !!p.identificacion },
      { nombre: "p_constancia", etiqueta: "Constancia de situación fiscal", tipo: "sino", valor: !!p.constancia },
      { nombre: "p_domicilio", etiqueta: "Comprobante de domicilio", tipo: "sino", valor: !!p.domicilio },
      { nombre: "p_beneficiario", etiqueta: "Beneficiario controlador (quién es el dueño real)", valor: p.beneficiario || "" },
      { nombre: "p_actividad", etiqueta: "Actividad del comprador", valor: p.actividad || "" },
      { nombre: "p_aviso_folio", etiqueta: "Folio del aviso al SAT", valor: p.aviso_folio || "" },
      { nombre: "p_aviso_fecha", etiqueta: "Fecha en que se presentó", tipo: "fecha", valor: p.aviso_fecha || "" },
      { nombre: "p_nota", etiqueta: "Nota", tipo: "texto_largo", valor: p.nota || "" }],
    boton: "Guardar", enviar: async (v, k) => { await comando("pld_guardar", { p_deal_id: id, ...v }, k); return "Antilavado guardado."; } });
}
// ---- Textos para Marketplace y Mercado Libre ------------------------
function textosVenta(id) {
  const u = unidadV(id), r = rcDe(id), nombre = u.nombre || r.nombre, folio = u.folio || r.folio, fam = u.familia || r.familia;
  const tipo = fam === "articulated_hiab" ? "Articulada tipo HIAB" : (FAMILIA[fam] || "Grúa"), cap = u.capacidad_t || r.capacidad_t;
  const precio = u.precio_lista || (r.en_sitio && r.en_sitio.precio), ruta = r.en_sitio && r.en_sitio.ruta;
  const ciudad = [u.ciudad || r.ciudad, r.estado_rep && r.estado_rep !== (u.ciudad || r.ciudad) ? r.estado_rep : ""].filter(Boolean).join(", ");
  const base = `Grúa ${tipo.toLowerCase().replace(" tipo hiab", "")} ${nombre}`.replace(/\s+/g, " ").trim();
  const lista = [`Grúa ${tipo.toLowerCase()} ${nombre}.`, "", `- Tipo: ${tipo}`, `- Año: ${r.anio || ""}`, cap ? `- Capacidad máxima: ${+cap} t` : "",
    (u.horometro || r.horometro) ? `- Horómetro: ${new Intl.NumberFormat("es-MX").format(u.horometro || r.horometro)} h` : "", ciudad ? `- Ubicación: ${ciudad}` : "", "",
    precio ? `Precio: ${mxn(precio)} más IVA. El traslado se cotiza aparte.` : "El precio te lo damos por WhatsApp. El traslado se cotiza aparte.", "",
    "Antes de la entrega la revisamos en sitio, punto por punto, y la entregamos con 30 días de garantía."].filter((x, i, a) => x !== "" || a[i - 1] !== "").join("\n");
  const url = ruta ? `https://gruaxpert.com.mx${ruta}?utm_source=facebook&utm_medium=marketplace&utm_campaign=${folio}` : "";
  const ml = (base + (cap ? ` ${+cap} Ton` : "")).slice(0, 60);
  const t = [["Título Mercado Libre (" + ml.length + " de 60)", ml], ["Título Marketplace", base + (cap ? ` · ${+cap} t` : "")],
    ["Descripción Marketplace", lista + (url ? `\n\nFotos, ficha técnica completa y otras unidades: ${url}` : "") + "\n\nTe contesta una persona por WhatsApp: 56 5900 2924."],
    ["Descripción Mercado Libre", lista + "\n\nPregúntanos por aquí y te contesta una persona del equipo."]];
  mensajes("", "", t, { titulo: "Textos para publicar", nota: "Mercado Libre no permite teléfonos ni ligas: usa su versión. El precio es el mismo del sitio." });
}
// ---- Coincidencias al revés: quién buscaba algo así ------------------
function buscabanAsi(u, d) {
  // Sólo grúas que entraron en los últimos 45 días: el aviso es «nos llegó una».
  const r = rcDe(u.id); if (!r.recibida || Date.now() - new Date(r.recibida) > 45 * 864e5) return [];
  const cap = +(u.capacidad_t || 0), lim = Date.now() - 180 * 864e5;
  return (d.bandeja || []).filter((x) => x.tipo === "looking_for" && !x.spam && x.telefono && new Date(x.recibida) > lim && x.busca).filter((x) => {
    const fam = x.busca.familia, pide = parseFloat(String(x.busca.capacidad || "").replace(",", "."));
    if (fam && fam !== u.familia) return false;
    if (pide && cap && (pide > cap || pide < cap * 0.5)) return false;
    return !!(fam || pide) && !((x.coincidencias || []).some((c) => c.folio === u.folio));
  });
}
const avisadoKey = (id) => "gx_avisado_" + id;
function avisarBusqueda(id) {
  const u = unidadV(id), xs = buscabanAsi(u, datosP());
  const lista = xs.map((x) => [`${x.nombre || "Sin nombre"} · buscaba ${[FAMILIA[x.busca.familia] || "", x.busca.capacidad ? x.busca.capacidad + " t" : "", x.busca.ciudad || ""].filter(Boolean).join(", ")}`,
    `Hola ${primerNombre(x.nombre)} 👋 Te escribimos de *GrúaXpert*. Nos llegó una *${u.nombre}*${u.ciudad ? " en " + u.ciudad : ""} que puede servirte para lo que buscabas. ¿Te mando fotos y precio?`, x.telefono]);
  mensajes("", "", lista, { titulo: `Buscaban algo como la ${u.nombre}`, nota: "Cada mensaje va a su WhatsApp. Al terminar toca «Ya les avisé» para quitarlo de Hoy.", listo: () => { try { localStorage.setItem(avisadoKey(id), "1"); } catch (e) {} pintar(ultimo); } });
}
// ---- Historial de la grúa ---------------------------------------------
const EVENTO = { asset_registered: "Se dio de alta", seller_completed: "Se registró al vendedor", agreement_created: "Se creó el convenio", agreement_signed: "Se firmó el convenio",
  document_approved: "Documento aceptado", document_rejected: "Documento rechazado", price_authorized: "Precio autorizado", inspection_scheduled: "Revisión en sitio programada",
  inspection_submitted: "Revisión en sitio enviada", published: "Publicada", unpublished: "Se quitó de la venta", reserved: "Apartada", sold: "Vendida" };
async function historial(id, el) {
  const box = el.closest(".blq").querySelector(".hist-u"); el.disabled = true; el.textContent = "Cargando…";
  try { const ev = await comando("historial_unidad", { p_asset_id: id }), ns = notasDe(id);
    const todo = ev.map((e) => ({ f: e.fecha, t: EVENTO[e.tipo] || mayus(String(e.tipo).replace(/_/g, " ")), q: e.quien }))
      .concat(ns.map((n) => ({ f: n.creada, t: "Nota: " + n.texto, q: n.firma }))).sort((a, b) => a.f < b.f ? 1 : -1);
    box.innerHTML = todo.map((x) => `<div class="bita-i"><p>${esc(x.t)}</p><small>${fecha(x.f, true)}${x.q ? " · " + esc(x.q) : ""}</small></div>`).join("") || `<p class="sin">Sin movimientos.</p>`;
    el.remove(); }
  catch (e) { avisar(e.message); el.disabled = false; el.textContent = "Ver historial"; }
}
// ---- Fotos de la ficha ------------------------------------------------
async function fotosFicha(id) {
  const u = unidadV(id), fotos = (u.fotos_ficha || []).map((x) => x.id);
  const f = document.createElement("div"); f.className = "hoja-fondo";
  const pinta = (urls) => `<div class="hoja aparece"><h3>Fotos de la ficha</h3><p class="nota">${esc(u.nombre || "")}. La primera es la portada. Ordénalas con las flechas; se guardan al tocar «Guardar orden».</p>
    <div class="ff">${fotos.map((fid, i) => `<div class="ff-i"><img src="${esc(urls[fid] || "")}" alt="" loading="lazy">${i === 0 ? `<span class="ff-p">Portada</span>` : ""}
      <div class="ff-b"><button type="button" class="btn btn-cl btn-sm" data-mv="${i}" data-d="-1" ${i === 0 ? "disabled" : ""} aria-label="Antes">←</button>
      <button type="button" class="btn btn-cl btn-sm" data-mv="${i}" data-d="1" ${i === fotos.length - 1 ? "disabled" : ""} aria-label="Después">→</button>
      <button type="button" class="btn btn-cl btn-sm" data-quitar="${fid}">Quitar</button></div></div>`).join("") || `<div class="vacio" style="grid-column:1/-1">Todavía no hay fotos de la ficha.</div>`}</div>
    <div class="pie"><button type="button" class="btn btn-cl" data-cerrar>Cerrar</button><button type="button" class="btn btn-cl" data-subir>Subir fotos</button>${fotos.length > 1 ? `<button type="button" class="btn btn-yl" data-orden>Guardar orden</button>` : ""}</div></div>`;
  const urls = {}; f.innerHTML = pinta(urls); document.body.appendChild(f);
  for (const fid of fotos) { try { urls[fid] = (await comando("ver_archivo", { archivo_id: fid })).url; } catch (e) { /* sigue */ } }
  f.innerHTML = pinta(urls);
  f.addEventListener("click", async (e) => {
    if (e.target === f || e.target.closest("[data-cerrar]")) return f.remove();
    const mv = e.target.closest("[data-mv]");
    if (mv) { const i = +mv.dataset.mv, j = i + +mv.dataset.d; [fotos[i], fotos[j]] = [fotos[j], fotos[i]]; f.innerHTML = pinta(urls); return; }
    const q = e.target.closest("[data-quitar]");
    if (q) { try { await comando("ficha_foto_quitar", { p_archivo_id: q.dataset.quitar }, llaveNueva()); fotos.splice(fotos.indexOf(q.dataset.quitar), 1); f.innerHTML = pinta(urls); avisar("Foto quitada."); } catch (err) { avisar(err.message); } return; }
    if (e.target.closest("[data-orden]")) { try { await comando("ficha_fotos_orden", { p_asset_id: id, p_ids: fotos }, llaveNueva()); f.remove(); avisar("Orden guardado."); await cargar(); } catch (err) { avisar(err.message); } return; }
    if (e.target.closest("[data-subir]")) { f.remove();
      hoja({ titulo: "Subir fotos de la ficha", nota: `${esc(u.nombre || "")}. Las que se ven en el sitio: completas, con luz de día y sin marcas de agua.`,
        campos: [{ nombre: "fotos", etiqueta: "Fotos", tipo: "archivo", requerido: true, max: 12, acepta: "image/*", ayuda: "Hasta 12 a la vez; 24 en total." }],
        boton: "Subir", enviar: async (v) => { let n = 0; const av = []; for (const x of v.fotos) { const pr = await revisarFoto(x); if (pr) av.push(pr); await subir("foto_ficha", id, x, null, llaveNueva()); n++; } return `${n} foto${n > 1 ? "s" : ""} en la ficha.${av.length ? " Ojo: " + av.join("; ") + "; conviene cambiarla" + (av.length > 1 ? "s" : "") + "." : ""}`; } }); }
  });
}
// ---- Acceso al portal -------------------------------------------------
function darAcceso(tipo, ref, nombre) {
  hoja({ titulo: tipo === "vendedor" ? "Dar acceso al vendedor" : "Dar acceso al comprador",
    nota: `Le llega un correo para poner su contraseña. En su panel ve ${tipo === "vendedor" ? "su neto, el avance y lo que falta de documentos, y los puede subir" : "el avance de su compra, sus pagos y sus documentos"}. Nunca ve datos de la otra parte.`,
    campos: [{ nombre: "p_nombre", etiqueta: "Nombre", requerido: true, valor: nombre || "" }, { nombre: "p_correo", etiqueta: "Su correo", requerido: true }],
    boton: "Mandar acceso", enviar: async (v, k) => { const r = await comando("dar_acceso", { p_tipo: tipo, p_ref: ref, ...v }, k);
      return r.enviado ? `Listo: le llegó el acceso a ${r.correo}.` : `Acceso creado para ${r.correo}, pero el correo no salió: que entre a gruaxpert.com.mx/panel/ y use «¿Olvidaste tu contraseña?».`; } });
}
// ---- Resultados ---------------------------------------------------------
function seccionResultados(d, oc) {
  const dias = 90, desde = Date.now() - dias * 864e5, en = (f) => f && new Date(f) > desde;
  const b = (d.bandeja || []).filter((x) => !x.spam && en(x.recibida)), vis = (d.visitas || []).filter((v) => en(v.creado));
  const of = (d.ofertas || []).filter((o) => en(o.recibida)), op = d.operaciones || [];
  const pasos = [["Solicitudes", b.length], ["Contestadas", b.filter((x) => x.atendida).length], ["Interesados", vis.length],
    ["Visitas agendadas", vis.filter((v) => ["scheduled", "completed"].includes(v.estado)).length], ["Visitas realizadas", vis.filter((v) => v.estado === "completed").length],
    ["Ofertas", of.length], ["Operaciones", op.filter((o) => en(o.abierta)).length], ["Vendidas", op.filter((o) => o.estado === "post_sale").length]];
  return sec1("resultados", oc, panResultados(d, pasos), "");
}
Object.assign(ACCIONES, {
  neto_escrito: (id) => netoPorEscrito(id),
  reg_visita: (id) => regVisita(id),
  pld: (id) => pld(id),
  textos: (id) => textosVenta(id),
  avisar_busqueda: (id) => avisarBusqueda(id),
  historial: (id, el) => historial(id, el),
  fotos_ficha: (id) => fotosFicha(id),
  acceso_vendedor: (id) => darAcceso("vendedor", id, rcDe(id).vendedor),
  acceso_comprador: (id) => darAcceso("comprador", id, buscar("operaciones", id).comprador),
});

// ===== Deploy 103: rediseño claro y herramientas (30 nov 2026) =========
// Riel de iconos con su nombre, lienzo blanco con barra superior (buscador
// con ⌘K, aprobaciones, «Recibir grúa», alertas y quién atiende), Hoy con
// cifras, la grúa que sigue, resumen del día y movimiento de 14 días;
// centro de alertas, agenda de 7 días, ajustes con actividad del equipo,
// hallazgos y calculadora de precio.
Object.assign(SECCIONES, {
  alertas: { g: "hoy", t: "Alertas", d: "Lo que se está atrasando o necesita una decisión.", ic: "i-campana" },
  agenda:  { g: "hoy", t: "Agenda",  d: "Visitas, seguimientos y vencimientos, día por día.", ic: "i-cal" },
  ajustes: { g: "mas", t: "Ajustes", d: "Quién atiende, avisos, reglas del negocio y lo que hizo el equipo.", ic: "i-ajustes" },
});
// 4.º elemento: pestañas visibles; 5.º: secciones que viven ahí sin pestaña propia.
const RIEL = [["hoy", "Hoy", "b-hoy", ["hoy"]], ["agenda", "Agenda", "b-age", ["agenda"]],
  ["entradas", "Entradas", "b-ent", ["bandeja", "recepcion"], ["atender"]], ["inventario", "Inventario", "b-inv", ["unidades", "tablero"]],
  ["ventas", "Ventas", "b-ven", ["interesados", "ofertas", "operaciones"]], ["dinero", "Dinero", "b-din", ["dinero"]],
  ["resultados", "Resultados", "b-res", ["resultados"]], ["ajustes", "Ajustes", "b-aju", ["ajustes"], ["avisos", "herramientas"]]];
const GRUPOS_M = [["hoy", "Hoy", "b-hoy", ["hoy", "agenda"]], ["entradas", "Entradas", "b-ent", ["bandeja", "recepcion"], ["atender"]],
  ["inventario", "Inventario", "b-inv", ["unidades", "tablero"]], ["ventas", "Ventas", "b-ven", ["interesados", "ofertas", "operaciones"]],
  ["mas", "Más", "b-mas", ["dinero", "resultados", "ajustes"], ["avisos", "herramientas"]]];
const MENU = [["Operación", [["hoy", "b-hoy"], ["alertas", "b-ale"], ["agenda", "b-age"]]],
  ["Entradas", [["bandeja", "b-ent"], ["registros", "i-camara"], ["recepcion", "i-escudo"], ["conversaciones", "i-wa"]]],
  ["Inventario", [["unidades", "b-inv"], ["tablero", "b-mas"], ["mercado", "i-tendencia"]]],
  ["Ventas", [["interesados", "i-persona"], ["cotizaciones", "i-recibo"], ["ofertas", "b-ven"], ["operaciones", "i-carpeta"]]],
  ["Finanzas", [["dinero", "b-din"], ["resultados", "b-res"]]], ["Sistema", [["ajustes", "b-aju"], ["app", "i-app"]]]];
const dentro = (x, k) => x[3].includes(k) || (x[4] || []).includes(k);
const rielDe = (k) => RIEL.find((x) => dentro(x, k)) || RIEL[0];
const grupoMDe = (k) => GRUPOS_M.find((x) => dentro(x, k)) || GRUPOS_M[0];
const mxnCorto = (n) => { n = +n || 0; return n >= 1e6 ? "$" + (Math.round(n / 1e5) / 10).toLocaleString("es-MX") + " M" : n >= 1e3 ? "$" + Math.round(n / 1e3).toLocaleString("es-MX") + " mil" : mxn(n); };
const diasEnteros = (f) => f ? Math.floor((Date.now() - new Date(f)) / 864e5) : null;
const yaAvisado = (id) => { try { return !!localStorage.getItem(avisadoKey(id)); } catch (e) { return false; } };
const fechaHoyLarga = () => { const t = new Date().toLocaleDateString("es-MX", { weekday: "long", day: "numeric", month: "long" }); return t.charAt(0).toUpperCase() + t.slice(1); };
const B3 = (acc, id, t, yl, extra) => `<button class="btn ${yl ? "btn-yl" : "btn-cl"} btn-sm" data-accion="${acc}" data-id="${id}"${extra || ""}>${t}</button>`;
const IR3 = (k, t, key, yl) => `<button class="btn ${yl ? "btn-yl" : "btn-cl"} btn-sm" data-ir="${k}"${key ? ` data-key="${key}"` : ""}>${t}</button>`;
const fila3 = (o) => `<div class="fila3${o.hz ? " hz" : ""}"><span class="tl ${o.n || ""}"><svg><use href="#${o.ic}"/></svg></span>
  <div class="t"><b>${esc(o.t)}</b>${o.s ? `<small>${esc(o.s)}</small>` : ""}</div><div class="r">${o.r || ""}</div></div>`;

function conteos3(d) {
  const c = conteos(d), al = alertasDe(d);
  c.alertas = al.filter((a) => a.n !== "i").length; c.alertasC = al.filter((a) => a.n === "c").length;
  c.agenda = agendaDe(d, hoyLocal(), 1).reduce((a, x) => a + x.ev.length, 0);
  c._al = al;
  return c;
}

// ---- Agenda -----------------------------------------------------------
function eventosDe(d) {
  const E = [], hoy = hoyLocal();
  (d.visitas || []).filter((v) => v.estado === "scheduled" && v.agendada).forEach((v) => { const f = new Date(v.agendada);
    E.push({ dia: hoyLocalDe(f), h: f.toLocaleTimeString("es-MX", { hour: "numeric", minute: "2-digit" }), cl: "vis", t: `Visita: ${v.cliente || v.contacto || "cliente"}`, s: v.nombre_unidad || "",
      a: f < new Date() ? `data-accion="realizada" data-id="${v.id}"` : `data-accion="escribir" data-ctx="interesado" data-id="${v.id}"` }); });
  (d.notas || []).filter((n) => n.seguimiento && !n.hecho && (!vista.agMios || (n.responsable || n.firma) === firma())).forEach((n) => E.push({ dia: n.seguimiento, cl: "", t: n.texto.length > 70 ? n.texto.slice(0, 70) + "…" : n.texto,
    s: `${nombreEntidad(n)}${n.responsable ? " · le toca a " + n.responsable : n.firma ? " · " + n.firma : ""}`, a: n.entidad === "unidad" ? `data-accion="unidad" data-id="${n.entidad_id}"` : n.entidad === "operacion" ? `data-accion="expediente" data-id="${n.entidad_id}"` : `data-ir="${n.entidad === "solicitud" ? "bandeja" : "interesados"}" data-key="${n.entidad_id}"` }));
  (d.ofertas || []).filter((o) => (o.estado === "received" || o.estado === "countered") && o.vigente_hasta).forEach((o) =>
    E.push({ dia: o.vigente_hasta, cl: "ven", t: `Vence oferta de ${mxnCorto(o.monto)}`, s: o.nombre_unidad, a: `data-ir="ofertas" data-key="${o.id}"` }));
  (d.unidades || []).filter((u) => u.inspeccion_vigente_hasta && u.publicacion !== "sold").forEach((u) =>
    E.push({ dia: u.inspeccion_vigente_hasta, cl: "ven", t: "Vence la revisión en sitio", s: u.nombre, a: `data-accion="unidad" data-id="${u.id}"` }));
  (d.operaciones || []).forEach((o) => {
    if (o.garantia_hasta) E.push({ dia: String(o.garantia_hasta).slice(0, 10), cl: "ven", t: "Termina la garantía", s: `${o.folio} · ${o.nombre_unidad}`, a: `data-accion="expediente" data-id="${o.id}"` });
    if (o.cerrada && (o.monto || 0) >= umbralAviso() && !(o.pld && o.pld.aviso_folio)) E.push({ dia: venceAviso(o), cl: "ven", t: "Último día del aviso antilavado", s: o.folio, a: `data-accion="pld" data-id="${o.id}"` });
  });
  E.forEach((e) => { e.atr = e.dia < hoy && e.cl !== "ven"; });
  return E.sort((a, b) => (a.dia + (a.h || "")) < (b.dia + (b.h || "")) ? -1 : 1);
}
function agendaDe(d, desde, n) {
  const E = eventosDe(d), out = [];
  for (let i = 0; i < n; i++) { const f = new Date(desde + "T12:00:00"); f.setDate(f.getDate() + i); const k = hoyLocalDe(f);
    out.push({ k, f, ev: E.filter((e) => e.dia === k) }); }
  return out;
}
// ---- Alertas ------------------------------------------------------------
// ---- Ajustes ------------------------------------------------------------
const COMANDO = { interesado_estado: "Cerró o retomó a un interesado", interesado_corregir: "Corrigió los datos de un interesado", unidad_corregir: "Corrigió los datos de una grúa", nota_corregir: "Corrigió una nota", cotizacion_guardar: "Guardó una cotización", cotizacion_estado: "Cambió el estado de una cotización", seguimiento_auto_marcar: "Mandó un seguimiento", record_due_diligence: "Registró papeles de cierre", record_buyer_advance: "Registró un pago del comprador", nota_agregar: "Escribió una nota", seguimiento_hecho: "Marcó un seguimiento hecho", completar_vendedor: "Registró a un vendedor", registrar_visita: "Guardó un registro de visita",
  pld_guardar: "Actualizó el antilavado", ficha_fotos_orden: "Ordenó las fotos de una ficha", ficha_foto_quitar: "Quitó una foto de una ficha", dar_acceso: "Dio acceso al portal",
  ajuste_guardar: "Cambió un ajuste", recibir_unidad: "Recibió una grúa", revisar_recepcion: "Avanzó una revisión previa", decidir_recepcion: "Decidió sobre una grúa recibida",
  guardar_historial: "Guardó el historial de una grúa", registrar_contacto: "Registró un contacto", marcar_atendida: "Marcó una solicitud como atendida", registrar_busqueda: "Registró una búsqueda",
  solicitar_publicacion: "Pidió publicar una grúa", aprobar_publicacion: "Aprobó una publicación", rechazar_publicacion: "Rechazó una publicación", pasar_a_revisada: "Pasó una ficha a revisada",
  authorize_price: "Autorizó un precio", autorizar_precio_lista: "Autorizó un precio", record_offer: "Registró una oferta", respond_offer: "Respondió una oferta", abrir_operacion: "Abrió una operación",
  open_deal: "Abrió una operación", registrar_apartado: "Registró un apartado", record_payment: "Registró un pago", subir_archivo: "Subió un archivo", revisar_archivo: "Revisó un archivo",
  approve_document: "Aprobó un documento", schedule_inspection: "Programó una revisión en sitio", advance_visit: "Avanzó una visita", unpublish: "Quitó una publicación",
  datos_comprador: "Guardó datos de un comprador", registrar_devolucion: "Registró una devolución", liquidar_apartado: "Liquidó un apartado", cancelar_operacion: "Canceló una operación",
  registrar_archivo: "Guardó un archivo", reintentar_mensaje: "Reintentó un aviso", atender_aviso: "Atendió un aviso", record_delivery: "Registró una entrega", close_deal: "Cerró una operación", renegociar_precio: "Renegoció un precio" };
const LECTURAS = new Set(["ver_archivo", "historial_unidad", "expediente_operacion", "fotos_solicitud", "ver_foto_inspeccion", "revision_unidad", "mi_panel", "mi_cola"]);
// ---- Ajustes: el índice a la izquierda y un tema a la vez. Aquí viven también la app, los avisos y las cuentas ----
const AJ_T = [["precios", "Precios y comisiones", "b-din"], ["equipo", "Equipo y metas", "i-persona"], ["app", "App y avisos", "i-app"], ["mensajes", "Mensajes de WhatsApp", "i-wa"], ["contratos", "Contratos", "i-carpeta"], ["avisos", "Avisos enviados", "i-correo"], ["datos", "Excel y actividad", "i-reloj"], ["cuentas", "Cuentas y paneles", "i-externo"]];
function seccionAjustes(d, oc) {
  const aj = d.ajustes || {}, po = d.politica || {}, dir = puedeDir(), on = aj.resumen_diario !== "no", pld = d.pld || {}, act = (d.actividad || []).filter((a) => !LECTURAS.has(a.comando)).slice(0, 30);
  const reg = (t, s, v) => `<div class="aj-f"><div class="t"><b>${t}</b>${s ? `<small>${s}</small>` : ""}</div><span class="v">${v}</span></div>`, caja = (h, x) => `<div class="caja"><h3>${h}</h3>${x}</div>`;
  const T = {
    precios: () => caja("Con qué se calcula cada precio", reg("Ganancia mínima por grúa", "Se respeta la mayor de las dos.", `${mxn(po.min_mxn || 150000)} o ${po.min_pct || 10} %`) + reg("Costos por venta", "Revisión, traslado y trámites.", mxn(po.costos || 20000)) + reg("Cargo de venta", "Reserva y captación.", `${po.cargo_abierto || 5} %, Renueva ${po.cargo_renueva || 1.5} %`)
      + reg("Margen de referencia", "Para el precio sugerido.", `${po.ref_abierto || 25} %, Renueva ${po.ref_renueva || 15} %`) + reg("Aviso antilavado", `Desde ${pld.aviso_uma || 6420} UMA. Confírmalo con la contadora.`, mxn(umbralAviso())) + `<div class="acciones">${bM("calculadora", "b-din", "Abrir la calculadora", 1, "x")}</div>`),
    equipo: () => caja("Quién atiende y qué se vigila", reg("Atiende en este equipo", "Firma las notas y los mensajes.", `<button class="btn btn-cl btn-sm" data-accion="firma" data-id="x">${esc(firma())}</button>`)
      + reg("Meta del mes", "Grúas vendidas y ganancia; se ve en Hoy.", `<button class="btn btn-cl btn-sm" data-accion="metas" data-id="x">${+aj.meta_ventas || +aj.meta_ganancia ? "Cambiar" : "Poner"}</button>`)
      + reg("Avisar de grúas sin interesados", "Días a la venta sin un solo interesado.", `<button class="btn btn-cl btn-sm" data-accion="ajuste_dias" data-id="x"${dir ? "" : " disabled"}>${esc(aj.dias_sin_movimiento || 30)} días</button>`)
      + reg("Resumen diario por correo", `A las 8, a ventas@ con copia a sistemas@, sólo cuando hay pendientes.${dir ? "" : " Lo cambia Dirección."}`, `<button class="switch" role="switch" aria-checked="${on}" aria-label="Resumen diario por correo" data-accion="ajuste" data-id="resumen_diario" data-v="${on ? "no" : "si"}"${dir ? "" : " disabled"}></button>`)),
    app: () => `<div data-app-int>${interiorApp()}</div>`,
    mensajes: () => cajaPlantillas(d) + (ESTADO_FN["gx-whatsapp"] ? "" : caja("Conversaciones dentro del panel", `<p class="sub3">La pantalla ya está lista. Falta conectar el número de GrúaXpert en 360dialog; desde ese día cada chat entra solo a Contactos.</p>`)),
    contratos: () => caja("Salen llenos con los datos del panel", reg("Promesa con el vendedor", "Se saca del expediente de la grúa.", "Versión 1.1") + reg("Convenio de depósito", "Se saca del interesado o de la operación.", "Versión 1.2") + reg("Registro de visita", "Se saca del interesado con visita.", "Versión 1.0") + reg("Anexo Común", "Va al final de la promesa y del convenio.", `<button class="btn btn-cl btn-sm" data-accion="c_anexo" data-id="">Ver el anexo</button>`)),
    avisos: () => secAvisos(d), cuentas: () => secCuentas(),
    datos: () => caja("Pasar a Excel", ["inventario", "interesados", "operaciones", "solicitudes"].map((q) => reg(mayus(q), { inventario: "Cada grúa con su precio, vendedor y estado.", interesados: "Quién preguntó, por cuál y en qué va.", operaciones: "Precio, cobros, ganancia y antilavado.", solicitudes: "Todo lo que han escrito por el sitio." }[q], `<button class="btn btn-cl btn-sm" data-accion="exportar" data-id="${q}">Excel</button>`)).join(""))
      + `<div class="caja act3"><h3>Lo último que se hizo</h3>${act.length ? act.map((a) => `<div class="act-f"><b>${esc(COMANDO[a.comando] || "Hizo: " + a.comando.replace(/_/g, " "))}</b><span>${esc(a.quien || "Equipo")}</span><span>${hace(a.fecha)}</span></div>`).join("") : `<p class="sub3">Cada cambio que se haga aparece aquí.</p>`}</div>`,
  };
  const s = T[vista.ajT] ? vista.ajT : "precios";
  return `<section class="sec${oc}" data-panel="ajustes"><div class="aj-g${vista.ajT ? " tema" : ""}"><nav class="aj-n" aria-label="Temas de ajustes">${AJ_T.map(([k, t, ic]) => `<button type="button" data-accion="aj_tema" data-id="${k}"${k === s ? ' aria-current="true"' : ""}><svg><use href="#${ic}"/></svg>${t}<svg class="ch"><use href="#i-chev"/></svg></button>`).join("")}</nav>
    <div class="aj-c"><button type="button" class="aj-v" data-accion="aj_tema" data-id=""><svg><use href="#i-chev"/></svg>Ajustes</button><h2>${AJ_T.find((x) => x[0] === s)[1]}</h2>${T[s]()}</div></div></section>`;
}

// ---- Calculadora de precio ---------------------------------------------
function calculadora(id) {
  const po = datosP().politica || {}, r = id ? rcDe(id) : {}, neto0 = r.neto_acordado || r.neto_pedido || "";
  const f = document.createElement("div"); f.className = "hoja-fondo";
  f.innerHTML = `<form class="hoja aparece" novalidate><h3>Calculadora de precio</h3><p class="nota">${r.nombre ? esc(r.nombre) + ". " : ""}Con el neto del vendedor da el mínimo y un precio sugerido. Si escribes un precio, te dice cuánto queda.</p>
    <label class="campo"><span>Neto del vendedor, sin IVA</span><input name="n" inputmode="numeric" autocomplete="off" value="${neto0 ? new Intl.NumberFormat("es-MX").format(neto0) : ""}"></label>
    <div class="campo"><span>Origen</span><div class="seg"><label><input type="radio" name="o" value="abierto"${r.origen === "renueva" ? "" : " checked"}>Abierto</label><label><input type="radio" name="o" value="renueva"${r.origen === "renueva" ? " checked" : ""}>Renueva</label></div></div>
    <label class="campo"><span>Precio de lista que piensas (opcional)</span><input name="p" inputmode="numeric" autocomplete="off"></label>
    <div class="calc-r" data-res></div><div class="pie"><button type="button" class="btn btn-cl" data-cerrar>Cerrar</button></div></form>`;
  document.body.appendChild(f);
  const form = f.querySelector("form"), res = f.querySelector("[data-res]"), num = (s) => +String(s || "").replace(/[^\d]/g, "") || 0;
  const calc = () => {
    const n = num(form.n.value), o = form.querySelector("[name=o]:checked").value, p = num(form.p.value);
    const c = po.costos || 20000, rr = (o === "renueva" ? (po.cargo_renueva || 1.5) : (po.cargo_abierto || 5)) / 100, m = (po.min_pct || 10) / 100, g = po.min_mxn || 150000, ref = (o === "renueva" ? (po.ref_renueva || 15) : (po.ref_abierto || 25)) / 100;
    if (!n) { res.innerHTML = `<p class="vacio3">Escribe el neto para calcular.</p>`; return; }
    const min = Math.ceil(Math.max((n + c) / (1 - rr - m), (n + c + g) / (1 - rr))), sug = Math.max(Math.ceil(n * (1 + ref) / 1000) * 1000, Math.ceil(min / 1000) * 1000);
    let h = fila("Precio mínimo", `Deja ${po.min_pct || 10} % y al menos ${mxn(g)} de ganancia`, `<span class="gr">${mxn(min)}</span>`)
      + fila("Precio sugerido", `Neto más ${Math.round(ref * 100)} %, redondeado`, `<span class="gr">${mxn(sug)}</span>`);
    if (p) { const cargo = Math.round(p * rr), gan = p - n - c - cargo;
      h += fila("Con tu precio", `Cargo ${mxn(cargo)} · costos ${mxn(c)}`, `<span class="gr">${mxn(gan)}</span>`)
        + `<div class="calc-v ${p >= min ? "ok" : "no"}">${p >= min ? `Pasa el mínimo: queda ${Math.round(gan / p * 1000) / 10} % de ganancia.` : `Queda ${mxn(min - p)} abajo del mínimo. Sólo Dirección autoriza una excepción.`}</div>`; }
    res.innerHTML = h;
  };
  form.addEventListener("input", calc); form.addEventListener("submit", (e) => e.preventDefault()); calc();
  const tecla = (e) => { if (e.key === "Escape") cerrar(); }, cerrar = () => { f.remove(); document.removeEventListener("keydown", tecla); };
  document.addEventListener("keydown", tecla);
  f.addEventListener("click", (e) => { if (e.target === f || e.target.hasAttribute("data-cerrar")) cerrar(); });
  if (matchMedia("(pointer:fine)").matches) form.n.focus();
}

// ---- Hoy ----------------------------------------------------------------
// ===== Marina v1 (dic 2026): héroe de Hoy, fotos con vidrio, tarjetas de exhibición =====
const FAM_G = { articulada: 1, titan: 1, telescopica: 1, todo_terreno: 1, carry_deck: 1 };
const silueta = (fam) => { const f = ILU_TIPO[fam] || fam; return `<svg aria-hidden="true"><use href="#g-${FAM_G[f] ? f : "telescopica"}"/></svg>`; };
const gi = (fam) => `<span class="gi">${silueta(fam)}</span>`;
// Lo que un registro en línea dice de la grúa viene dentro del mensaje de la solicitud.
const deRegistro = (m) => { const g = (/Grúa: ([^\n]+)/.exec(m || "") || [])[1] || "", p = (/Precio que quiere recibir: (\$[\d,]+)/.exec(m || "") || [])[1] || "";
  return { g, p, fam: !g ? "" : /^Todo terreno/i.test(g) ? "rough_terrain" : /^Tit[áa]n/i.test(g) ? "titan" : /^(Articulada|Hiab)/i.test(g) ? "articulated_hiab" : /^Carry/i.test(g) ? "carry_deck" : "telescopic" }; };
// ---- Ventanas «Nuevo» y «Más» ----
function ventanaAcciones(titulo, cuerpo) {
  const f = document.createElement("div"); f.className = "hoja-fondo";
  f.innerHTML = `<div class="hoja aparece" role="dialog" aria-label="${esc(titulo)}"><h3>${esc(titulo)}</h3>${cuerpo}<div class="pie"><button type="button" class="btn btn-cl" data-cerrar>Cerrar</button></div></div>`;
  const tecla = (e) => { if (e.key === "Escape") cerrar(); }, cerrar = () => { f.remove(); document.removeEventListener("keydown", tecla); };
  f.addEventListener("click", (e) => {
    if (e.target === f || e.target.closest("[data-cerrar]")) return cerrar();
    const b = e.target.closest("[data-va]"); if (!b) return; e.stopPropagation(); cerrar();
    const v = b.dataset.va; v[0] === "#" ? irA(v.slice(1)) : v[0] === "." ? document.getElementById(v.slice(1)).click() : ACCIONES[v](b.dataset.dia || "");
  });
  document.addEventListener("keydown", tecla); document.body.appendChild(f); f.querySelector("[data-va]").focus({ preventScroll: true });
}
const vaT = (va, ic, t, s) => `<button type="button" data-va="${va}"><span class="ti"><svg><use href="#${ic}"/></svg></span><span><b>${t}</b><small>${s}</small></span></button>`;
Object.assign(ACCIONES, {
  nuevo: () => ventanaAcciones("Nuevo", `<div class="accs"><button type="button" class="p" data-va="recibir">${gi("telescopic")}<span><b>Recibir grúa</b><small>Alta de una unidad con sus datos, fotos y vendedor</small></span></button>
    ${vaT("cotizar", "i-recibo", "Cotización", "Formal, en PDF")}${vaT("contacto", "i-persona", "Contacto", "Quien llamó o escribió")}${vaT("busqueda", "i-lupa", "Búsqueda", "Quien busca una grúa")}${vaT("calculadora", "b-din", "Calculadora", "Precio mínimo y sugerido")}</div>`),
  mas: () => ventanaAcciones("Más", `<div class="accs">${vaT("#dinero", "b-din", "Dinero", "Cobros, pagos y resguardos")}${vaT("#resultados", "b-res", "Resultados", "Del mensaje a la venta")}${vaT("#ajustes", "b-aju", "Ajustes", "Reglas, equipo y mensajes")}${vaT("#app", "i-app", "App y avisos", "Instalar y recibir avisos")}</div>
    <div class="accs-l"><button type="button" data-va="firma"><svg><use href="#i-persona"/></svg>Quién atiende<span>${esc(firma())}</span></button><button type="button" data-va=".btn-recargar"><svg><use href="#i-recargar"/></svg>Actualizar</button><button type="button" data-va=".btn-salir"><svg><use href="#i-salir"/></svg>Salir</button></div>`),
});
const fotoU = (u, r) => { const m = /(\d+)$/.exec((u && u.folio) || ""); const pub = u && (["published", "reserved", "sold"].includes(u.publicacion) || (r && r.en_sitio)); return m && pub ? `/assets/fotos/u${+m[1]}-1-w800.webp` : ""; };
// 28 dic 2026: una grúa que llegó por el registro en línea trae sus fotos en la
// solicitud, no en el archivo de la unidad; sin esto su tarjeta salía con dibujo.
const fotoMarco = (u, r, fam, cls) => { const f = fotoU(u, r), a = !f && r && (r.fotos || [])[0] && r.fotos[0].id,
    sol = !f && !a && r && r.fotos_formulario && r.submission_id;
  return `<figure class="${cls}${f ? "" : " sin"}"${f ? ` style="--f:url('${f}')"` : ""}>${f ? `<img src="${f}" alt="" loading="lazy" decoding="async" onerror="this.parentNode.classList.add('sin');this.remove()">` : a ? `<img data-archivo="${esc(a)}" alt="" decoding="async" hidden>` : sol ? `<img data-solicitud="${esc(sol)}" alt="" decoding="async" hidden>` : ""}<span class="plano">${silueta(fam || (u && u.familia) || "telescopic")}</span></figure>`; };
const FOTO_FIRMADA = new Map();
async function fotosArchivo() {
  for (const im of document.querySelectorAll("img[data-archivo]:not([src])")) {
    const id = im.dataset.archivo, c = FOTO_FIRMADA.get(id);
    try { const url = c && c.t > Date.now() ? c.url : (await comando("ver_archivo", { archivo_id: id })).url;
      if (!url) continue; FOTO_FIRMADA.set(id, { url, t: Date.now() + 54e4 });
      im.onload = () => { im.hidden = false; im.parentNode.classList.remove("sin"); im.parentNode.style.setProperty("--f", `url("${url}")`); }; im.src = url; } catch (e) { /* sin foto: se queda el dibujo */ }
  }
  for (const im of document.querySelectorAll("img[data-solicitud]:not([src])")) {
    const id = "s:" + im.dataset.solicitud, c = FOTO_FIRMADA.get(id);
    try { const url = c && c.t > Date.now() ? c.url : ((await comando("fotos_solicitud", { submission_id: im.dataset.solicitud })).urls || [])[0];
      if (!url) continue; FOTO_FIRMADA.set(id, { url, t: Date.now() + 54e4 });
      if (!im.isConnected) continue;
      im.onload = () => { im.hidden = false; im.parentNode.classList.remove("sin"); im.parentNode.style.setProperty("--f", `url("${url}")`); }; im.src = url; } catch (e) { /* sin foto: se queda el dibujo */ }
  }
}
// ---- Hoy: la lista a la izquierda; la semana y la meta a la derecha ----
const cuaB = (a) => a.nota ? `<button type="button" class="lr-q" data-accion="nota_editar" data-id="${a.nota}" title="Mover o pasárselo a otra persona" aria-label="Mover o pasárselo a otra persona"><svg><use href="#i-reloj"/></svg></button>` : NO_POSP.has(a.k) ? "" : `<button type="button" class="lr-q" data-accion="al_man" data-id="${esc(idAl(a))}" title="Dejar para mañana" aria-label="Dejar para mañana"><svg><use href="#i-reloj"/></svg></button>`;
const tareaF = (a) => `<div class="lr${a.n === "c" ? " urge" : ""}"><div class="lr-r" ${a.ir ? `tabindex="0" ${a.ir}` : ""}><span class="c-g">${icAl(a)}</span><div class="c-t"><b>${nomG(a.t)}</b>${a.s ? `<small>${esc(a.s)}</small>` : ""}</div>${cel("", nomG(a.v), esc(a.vs), "c-v")}<div class="c-a">${accR(a.r)}${cuaB(a)}</div></div></div>`;
function seccionHoy(d, p, oc) {
  const al = alertasDe(d), n = (k) => al.filter((a) => areaH(a) === k).length, ar = vista.hoyArea && n(vista.hoyArea) ? vista.hoyArea : "*", ver = ar === "*" ? al : al.filter((a) => areaH(a) === ar), urg = al.filter((a) => a.n === "c").length, hoy = hoyLocal();
  const G = new Map(); ver.forEach((a) => { G.has(a.k) || G.set(a.k, []); G.get(a.k).push(a); });
  const gs = [...G.entries()].sort((x, y) => y[1].some((a) => a.n === "c") - x[1].some((a) => a.n === "c")), tope = gs.length > 2 ? 4 : 12;
  const un = (d.unidades || []).filter(enVentaU), val = un.reduce((a, u) => a + precioU(u), 0), int = (d.visitas || []).filter((v) => v.estado_interesado !== "converted" && v.publicacion_estado !== "sold"), ops = (d.operaciones || []).filter((o) => !["post_sale", "cancelled", "lost"].includes(o.estado));
  const dias = agendaDe(d, hoy, 7), ev = dias.slice(1).flatMap((x) => x.ev.map((e) => Object.assign({ f: x.f }, e))), t = (k, l, q) => ({ a: `data-tab="${k}"`, l, n: q });
  const banda = tabM({ id: "hoy", l: "Por hacer", n: al.length || "Al día", em: al.length ? `${urg ? pl(urg, "urgente") : "Nada urgente"}${al.posp ? `, ${al.posp} para mañana` : ""}` : al.posp ? `${al.posp} para mañana` : "No hay pendientes",
    acc: al.length > 1 ? bM("al_ruta", "i-escudo", "Resolver una por una", 0, "x") : "", t: [t("unidades", "A la venta", val ? mxnCorto(val) : un.length), t("interesados", "Interesados", int.length), t("ofertas", "Ofertas", (d.ofertas || []).filter((o) => ["received", "countered"].includes(o.estado)).length), t("operaciones", "Ventas", ops.length)],
    fil: al.length ? AREAS_H.map(([k, x]) => [k, x, k === "*" ? al.length : n(k)]).filter((x) => x[2]).map(([k, x, q]) => filT(x, q, k === ar, `data-accion="hoy_area" data-id="${k}"`)).join("") : "" });
  return `<section class="sec${oc}" data-panel="hoy">${banda}<div class="hoy-g"><div>${gs.length ? `<div class="tabla l-hoy">${gs.map(([k, xs]) => { const ab = (vista.hoyVer || {})[k] || xs.length <= tope + 1; return `<h3 class="gr">${esc(k)}<span class="${xs.some((a) => a.n === "c") ? "c" : ""}">${xs.length}</span>${(CAUSAS[k] || [])[1] ? `<small>${k === "Sin interesados" ? "" : CAUSAS[k][1]}</small>` : ""}</h3>${(ab ? xs : xs.slice(0, tope)).map(tareaF).join("")}${ab ? "" : `<button type="button" class="ver-t" data-accion="hoy_todo" data-id="${esc(k)}">Ver los ${xs.length}<svg><use href="#i-chev"/></svg></button>`}`; }).join("")}</div>`
      : vacioL("Todo al día", "Lo que llegue o se atrase aparece aquí, con su botón para resolverlo.", bM("recibir", "g-mas", "Recibir una grúa", 1))}</div>
    <div class="hoy-d"><div class="caja sem"><div class="caja-cab"><h3>Esta semana</h3><button class="lnk" data-tab="agenda">Agenda</button></div><div class="sem-d">${dias.map((x) => `<button type="button" data-accion="sem_dia" data-id="${x.k}" class="${x.k === hoy ? "h" : ""}${x.ev.length ? " con" : ""}" aria-label="${x.f.toLocaleDateString("es-MX", { weekday: "long", day: "numeric" })}: ${pl(x.ev.length, "pendiente")}"><small>${x.f.toLocaleDateString("es-MX", { weekday: "short" }).slice(0, 2)}</small><b>${x.f.getDate()}</b></button>`).join("")}</div>
        ${ev.length ? ev.slice(0, 5).map((e) => `<button type="button" class="sem-e" ${e.a}><b>${e.f.toLocaleDateString("es-MX", { weekday: "short" }).replace(".", "") + " " + e.f.getDate()}</b><span>${esc(e.t)}<small>${[e.h, e.s].filter(Boolean).map(esc).join(", ")}</small></span></button>`).join("") + (ev.length > 5 ? `<button type="button" class="ver-t" data-tab="agenda">Ver los ${ev.length}<svg><use href="#i-chev"/></svg></button>` : "") : `<p class="sem-v">Sin visitas ni vencimientos en los días que siguen.</p><button type="button" class="btn btn-cl btn-sm" data-accion="ag_nuevo" data-id="">Agendar</button>`}</div>
      ${cajaMeta(d)}</div></div></section>`;
}

// ---- Armado: riel, barra superior y pestañas ----------------------------
function armarApp(h, n0) {
  const d = datosP(); aplicarPlantillas(d); const n = conteos3(d), k = vista.pestana, s = SECCIONES[k] || SECCIONES.hoy, rl = rielDe(k), gm = grupoMDe(k);
  h = ganchosH.reduce((x, f) => f(x, d), h);
  const URG = { bandeja: 1, recepcion: 1, ofertas: 1 };
  h += seccionDinero(d, k === "dinero" ? "" : " oculto");
  h += seccionAgenda(d, k === "agenda" ? "" : " oculto") + seccionAjustes(d, k === "ajustes" ? "" : " oculto");
  const tot = (ks) => ks.reduce((a, kk) => a + (URG[kk] ? (n[kk] || 0) : 0), 0);
  const enMenu = MENU.some((g) => g[1].some((x) => x[0] === k)) ? k : rl[3][0], kTab = k === "tablero" ? "unidades" : k, area = (MENU.find((g) => g[1].some((x) => x[0] === enMenu)) || MENU[0])[0];
  const cuantos = (kk) => kk === "hoy" ? n.alertas : n[kk] || 0;
  const rs2 = MENU[MENU.length - 1][1].map(([kk, ic]) => `<button type="button" data-tab="${kk}"${kk === enMenu ? ' aria-current="true"' : ""}><svg><use href="#${ic}"/></svg>${esc(SECCIONES[kk].t)}</button>`).join("");
  const riel = MENU.slice(0, -1).map(([g, ks], i) => `${i ? `<p>${g}</p>` : ""}${ks.filter(([kk]) => SECCIONES[kk]).map(([kk, ic]) => { const x = cuantos(kk);
    return `<button type="button" data-tab="${kk}"${kk === enMenu ? ' aria-current="true"' : ""}><span class="tile"><svg><use href="#${ic}"/></svg></span>${esc(SECCIONES[kk].t)}${x ? `<span class="n${URG[kk] || kk === "hoy" ? " u" : ""}">${x > 99 ? "99+" : x}</span>` : ""}</button>`; }).join("")}`).join("");
  const inf0 = GRUPOS_M.filter((x) => x[0] !== "mas").map(([gg, t, ic, ks]) => { const x = gg === "hoy" ? n.alertas : tot(ks);
    return `<button type="button" data-grupo3="${gg}" aria-current="${gg === gm[0]}"><span class="tile"><svg><use href="#${ic}"/></svg></span>${t}${x ? `<span class="pt">${x > 99 ? "99+" : x}</span>` : ""}</button>`; }); inf0.splice(2, 0, `<button type="button" class="fab" data-accion="nuevo" data-id="" aria-label="Nuevo"><svg><use href="#g-mas"/></svg></button>`); const inf = inf0.join("");
  const tabs = (ks0, cls) => { const ks = ks0.includes(kTab) || !rielDe(k)[3].includes(ks0[0]) && !grupoMDe(k)[3].includes(ks0[0]) ? ks0 : ks0.concat([k]); return tabs0(ks, cls); };
  const tabs0 = (ks, cls) => ks.length > 1 ? `<nav class="subt ${cls}">${ks.map((kk) => { const x = kk === "hoy" ? n.alertas : kk === "agenda" ? n.agenda : ["bandeja", "recepcion", "ofertas"].includes(kk) ? n[kk] : 0;
    return `<button type="button" data-tab="${kk}" aria-current="${kk === kTab}">${esc(SECCIONES[kk].t)}${x ? `<span class="n">${x}</span>` : ""}</button>`; }).join("")}</nav>` : "";
  const esHoy = k === "hoy";
  document.title = (n.alertasC ? `(${n.alertasC}) ` : "") + "GrúaXpert";
  return `<div class="ap3"><aside class="riel" aria-label="Secciones"><div class="logo3"><img src="/assets/img/logo-blanco-480.webp" alt="GrúaXpert" width="126" height="48"></div>
      <nav class="rs">${riel}</nav><div class="rs2">${rs2}</div>
      <button type="button" class="yo3" data-accion="firma" data-id="x"><i>${esc(firma().charAt(0).toUpperCase())}</i><span><b>${esc(firma())}</b><small>Atiende ahora</small></span><svg><use href="#i-chev"/></svg></button></aside>
    <div class="lienzo"><div class="tope"><div class="tit"><small>${esc(esHoy ? fechaHoyLarga() : area)}</small><h1>${esHoy ? `${saludoHora()}, ${esc(firma())}` : esc(SECCIONES[kTab].t)}</h1></div>
      <div class="buscador"><svg><use href="#i-lupa"/></svg><input type="search" id="busca-global" placeholder="Buscar o hacer algo" autocomplete="off" aria-label="Buscar en el panel o elegir una acción"><kbd>⌘K</kbd><div class="busca-res oculto" id="busca-res"></div></div>
      <button type="button" class="btn btn-yl btn-sm os-mas" data-accion="nuevo" data-id=""><svg><use href="#g-mas"/></svg><span>Nuevo</span></button>
      <div class="os-bar">
        <button type="button" data-clic="btn-recargar" title="Actualizar" aria-label="Actualizar"><svg><use href="#i-recargar"/></svg></button><button type="button" data-clic="btn-salir" title="Salir" aria-label="Salir"><svg><use href="#i-salir"/></svg></button></div></div>
      ${esHoy ? "" : `<p class="os-des">${esc(s.d)}</p>`}${tabs(gm[3], "sub-m")}${h}</div></div><nav class="barra-inf" aria-label="Secciones">${inf}</nav>`;
}
let riel3 = false;
function activarRiel() {
  if (riel3) return; riel3 = true;
  $("#contenido").addEventListener("click", (e) => {
    const t = e.target.closest("[data-riel],[data-grupo3],[data-clic]"); if (!t) return;
    if (t.dataset.clic) { const b = document.getElementById(t.dataset.clic); if (b) b.click(); return; }
    const ul = (vista.ultimoRiel = vista.ultimoRiel || {});
    if (t.dataset.riel) { const r = RIEL.find((x) => x[0] === t.dataset.riel), c = conteos(datosP()); return irA(ul[r[0]] || r[3].find((x) => c[x]) || r[3][0]); }
    const g = GRUPOS_M.find((x) => x[0] === t.dataset.grupo3), c = conteos(datosP()); return irA(ul["m" + g[0]] || g[3].find((x) => c[x]) || g[3][0]);
  });
  document.addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k" && document.body.classList.contains("app-interno")) { const i = $("#busca-global"); if (i) { e.preventDefault(); i.focus(); i.select(); } }
  });
}
function irA(k, key) {
  if (k === "ajustes") vista.ajT = "";
  k = real(k); if (key) vista.abierto = key; else vista.abierto = null;
  if (k === "atender") k = "bandeja";
  if (!SECCIONES[k]) return;
  document.body.classList.add("navegando"); vista.expediente = null; vista.revision = null;
  vista.pestana = k; vista.elegida = true; (vista.ultimoDe = vista.ultimoDe || {})[SECCIONES[k].g] = k;
  const ul = (vista.ultimoRiel = vista.ultimoRiel || {}); ul[rielDe(k)[0]] = k; ul["m" + grupoMDe(k)[0]] = k;
  if (key) { (vista.filtros = vista.filtros || {})[k] = "*"; (vista.todos = vista.todos || {})[k] = true; }
  pintar(ultimo); window.scrollTo({ top: 0 });
  if (key) { const el = document.querySelector(`[data-panel="${k}"] [data-key="${key}"]`);
    if (el) { el.scrollIntoView({ block: "center" }); el.classList.add("marcada"); setTimeout(() => el.classList.remove("marcada"), 2400); } }
}

// ---- Buscador con acciones (⌘K) -----------------------------------------
const ACC_PALETA = [["Recibir grúa", "recibir"], ["Registrar contacto de WhatsApp o llamada", "contacto"], ["Registrar búsqueda de una grúa", "busqueda"],
  ["Calculadora de precio", "calculadora"], ["Cambiar quién atiende", "firma"], ["Ver alertas", "#alertas"], ["Ver agenda", "#agenda"], ["Ver el tablero del inventario", "#tablero"],
  ["Ver resultados", "#resultados"], ["Ajustes", "#ajustes"]];
function armarBuscador(inp) {
  const res = $("#busca-res"), D = datosP(), idx = [], P = Object.values(personas(D)), con = new Set(P.map((p) => p.tel));
  const rcPor = Object.fromEntries((D.recepcion || []).map((r) => [r.asset_id, r]));
  const acciones = ACC_PALETA.map(([t, a]) => ({ t, s: "", k: "Acción", acc: true, x: t, go: () => a[0] === "#" ? irA(a.slice(1)) : ACCIONES[a]() }));
  // Primero la persona, con todo lo suyo en una hoja: es lo que se busca cuando llaman
  P.forEach((p) => { const g = [...new Set(p.vis.map((v) => v.nombre_unidad).filter(Boolean))]; idx.push({ t: [...p.nombres][0] || tel2(p.tel), s: [tel2(p.tel), g.length ? g.slice(0, 2).join(" y ") : p.sol.length ? pl(p.sol.length, "solicitud", "solicitudes") : p.cot.length ? pl(p.cot.length, "cotización", "cotizaciones") : ""].filter(Boolean).join(", "), k: "Cliente",
    x: [...p.nombres, ...p.empresas, p.tel, p.rfc, ...g].join(" "), go: () => fichaCliente(p.tel) }); });
  (D.unidades || []).forEach((u) => { const r = rcPor[u.id] || {};
    idx.push({ t: u.nombre, s: `${u.folio}${u.ciudad ? ", " + u.ciudad : ""}`, k: "Grúa", x: [u.nombre, u.folio, u.ciudad, r.vendedor, r.telefono, r.empresa].join(" "), go: () => abrirUnidad(u.id) }); });
  (D.recepcion || []).filter((r) => !(D.unidades || []).some((u) => u.id === r.asset_id)).forEach((r) =>
    idx.push({ t: r.nombre, s: `${r.folio}, ${r.vendedor || ""}`, k: "Recepción", x: [r.nombre, r.folio, r.vendedor, r.telefono, r.empresa, r.ciudad].join(" "), go: () => abrirUnidad(r.asset_id) }));
  (D.registros || []).forEach((r) => idx.push({ t: [r.marca, r.modelo, r.anio].filter(Boolean).join(" ") || "Registro sin grúa", s: `${r.folio}, ${r.nombre || "sin nombre"}`, k: "Registro", x: [r.folio, r.nombre, r.telefono, r.empresa, r.marca, r.modelo, r.ciudad].join(" "), go: () => ACCIONES.rg_ver(r.folio) }));
  (D.bandeja || []).filter((x) => !x.spam && !con.has(digitos(x.telefono))).forEach((x) => idx.push({ t: x.nombre || "Sin nombre", s: `${TIPO[x.tipo] || ""}, ${hace(x.recibida)}`, k: "Solicitud",
    x: [x.nombre, x.telefono, x.empresa, x.mensaje].join(" "), go: () => irA("bandeja", x.id) }));
  (D.visitas || []).filter((v) => !con.has(digitos(v.telefono))).forEach((v) => idx.push({ t: v.cliente || v.contacto || "Cliente", s: v.nombre_unidad || "", k: "Interesado",
    x: [v.cliente, v.contacto, v.empresa, v.telefono, v.nombre_unidad, v.rfc].join(" "), go: () => irA("interesados", v.id) }));
  (D.cotizaciones || []).forEach((c) => { const k = c.cliente || {}; idx.push({ t: `${c.folio}, ${k.nombre || ""}`, s: ((c.opciones || [])[0] || {}).titulo || "", k: "Cotización", x: [c.folio, k.nombre, k.empresa, k.telefono, ...(c.opciones || []).map((o) => o.titulo)].join(" "), go: () => irA("cotizaciones", c.id) }); });
  (D.ofertas || []).forEach((o) => idx.push({ t: `${mxn(o.monto)}, ${o.nombre_unidad}`, s: o.comprador || "", k: "Oferta", x: [o.comprador, o.nombre_unidad, o.unidad].join(" "), go: () => irA("ofertas", o.id) }));
  (D.operaciones || []).forEach((o) => idx.push({ t: o.nombre_unidad, s: `${o.folio}, ${o.comprador || ""}`, k: "Venta", x: [o.folio, o.comprador, o.nombre_unidad].join(" "), go: () => ACCIONES.expediente(o.id) }));
  acciones.concat(idx).forEach((i) => { i.n = normal(i.x); i.d = i.acc ? "" : i.x.replace(/\D/g, ""); });
  // Si nadie coincide, el siguiente paso es registrarlo con lo que ya se escribió
  const nuevoDe = (t) => { const d1 = digitos(t), tel = t.replace(/[\d\s()+-]/g, "") === "" && d1.length === 10; return { t: tel ? `Registrar el ${tel2(d1)}` : `Registrar a «${t}»`, s: "No está en el panel", k: "Acción", acc: true, go: () => hojaContacto(tel ? { p_telefono: d1 } : { p_nombre: t }) }; };
  let hits = [], sel = 0;
  const marca = () => res.querySelectorAll("[data-i]").forEach((b) => b.classList.toggle("sel", +b.dataset.i === sel));
  const pinta = () => {
    const q = normal(inp.value.trim()); sel = 0;
    if (q.length < 2) { hits = acciones;
      res.innerHTML = `<div class="grupo3">Acciones</div>` + hits.map((x, i) => `<button type="button" data-i="${i}"><span><b>${esc(x.t)}</b></span><span class="tipo acc">Acción</span></button>`).join("")
        + `<div class="grupo3">Escribe un folio, nombre, teléfono o grúa para buscar</div>`;
      res.classList.remove("oculto"); marca(); return; }
    const qd = q.replace(/\D/g, ""), ws = q.split(/\s+/);
    hits = acciones.filter((i) => ws.every((w) => i.n.includes(w))).concat(idx.filter((i) => ws.every((w) => i.n.includes(w)) || (qd.length >= 4 && qd.length === q.replace(/\s/g, "").length && i.d.includes(qd)))).slice(0, 12); if (!hits.length) hits = [nuevoDe(inp.value.trim())];
    res.innerHTML = hits.length ? hits.map((x, i) => `<button type="button" data-i="${i}"><span><b>${esc(x.t)}</b><small>${esc(x.s || "")}</small></span><span class="tipo${x.acc ? " acc" : ""}">${x.k}</span></button>`).join("")
      : `<div class="vacio">Sin resultados para «${esc(inp.value.trim())}».</div>`;
    res.classList.remove("oculto"); marca();
  };
  const ir = (x) => { res.classList.add("oculto"); inp.value = ""; inp.blur(); x.go(); };
  inp.addEventListener("input", pinta); inp.addEventListener("focus", pinta);
  inp.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); if (!hits.length) return; sel = (sel + (e.key === "ArrowDown" ? 1 : -1) + hits.length) % hits.length; marca();
      const b = res.querySelector(`[data-i="${sel}"]`); if (b) b.scrollIntoView({ block: "nearest" }); }
    if (e.key === "Enter" && hits[sel]) { e.preventDefault(); ir(hits[sel]); }
    if (e.key === "Escape") { inp.value = ""; res.classList.add("oculto"); inp.blur(); }
  });
  res.addEventListener("click", (e) => { const b = e.target.closest("[data-i]"); if (!b) return; e.stopPropagation(); ir(hits[+b.dataset.i]); });
  if (!buscaCierre) { buscaCierre = true; document.addEventListener("click", (e) => { if (!e.target.closest(".buscador")) { const r = $("#busca-res"); if (r) r.classList.add("oculto"); } }); }
  activarRiel();
}

Object.assign(ACCIONES, {
  calculadora: (id) => calculadora(id && id !== "x" ? id : null),
  hoy_todo: (k) => { (vista.hoyVer = vista.hoyVer || {})[k] = 1; document.body.classList.add("navegando"); pintar(ultimo); },
  agenda_mover: (id) => { vista.agendaOff = id === "0" ? 0 : (vista.agendaOff || 0) + (+id); vista.agDia = ""; document.body.classList.add("navegando"); pintar(ultimo); },
  ajuste: async (id, el) => { if (el) el.disabled = true;
    try { await comando("ajuste_guardar", { p_clave: id, p_valor: el.dataset.v }, llaveNueva()); avisar(el.dataset.v === "si" ? "Resumen diario prendido." : "Resumen diario apagado."); await cargar(); }
    catch (e) { avisar(e.message); if (el) el.disabled = false; } },
  ajuste_dias: () => hoja({ titulo: "Grúas sin interesados", nota: "Después de cuántos días a la venta sin un solo interesado sale la alerta.",
    campos: [{ nombre: "v", etiqueta: "Días", tipo: "tel", requerido: true, valor: (datosP().ajustes || {}).dias_sin_movimiento || 30 }],
    boton: "Guardar", enviar: async (v, k) => { await comando("ajuste_guardar", { p_clave: "dias_sin_movimiento", p_valor: String(v.v || "").replace(/\D/g, "") }, k); return "Ajuste guardado."; } }),
});

// ===== Deploy 104: contratos llenos desde el panel (30 nov 2026) ===========
// Promesa con el vendedor (01, con Anexo Renueva si aplica), convenio de
// depósito con el comprador (02), registro de visita (06) y Anexo Común 1.1.
// Lo que el panel sabe ya va escrito; lo que falta queda resaltado para
// llenarlo en la misma hoja antes de guardar el PDF. La escritura del poder
// y la cuenta de GrúaXpert se recuerdan en este dispositivo.
const slugSitio = (m, mo, a, f) => [m, mo, a].filter(Boolean).join(" ").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") + "-" + String(f || "").slice(-6);
const GX = { razon: "Marin Crane Xperts S.A. de C.V.", rep: "Benjamín Hernández Marín", rfc: "MCX250604CV3",
  dom: "Calle Maestro Rural No. 23 Int. C, Col. Cooperativo, Texcoco de Mora, Estado de México, C.P. 56227" };
const recuerdaDoc = (k) => { try { return localStorage.getItem("gx_doc_" + k) || ""; } catch (e) { return ""; } };
// Dato del contrato: escrito si el panel lo sabe; si no, un espacio para llenarlo aquí.
const LL = (v, ph, k) => { const val = v != null && String(v).trim() !== "" ? String(v) : k ? recuerdaDoc(k) : "";
  return `<span class="llenar${val ? " lleno" : ""}" contenteditable="true" spellcheck="false" data-ph="${esc(ph)}"${k ? ` data-k="${k}"` : ""}>${esc(val)}</span>`; };
const CAS = (on) => `<span class="cas${on ? " si" : ""}" role="checkbox" aria-checked="${!!on}" tabindex="0"></span>`;
function enLetras(n) {
  n = Math.round(+n || 0);
  const U = ["", "uno", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve", "diez", "once", "doce", "trece", "catorce", "quince", "dieciséis", "diecisiete", "dieciocho", "diecinueve",
    "veinte", "veintiuno", "veintidós", "veintitrés", "veinticuatro", "veinticinco", "veintiséis", "veintisiete", "veintiocho", "veintinueve"];
  const T = ["", "", "", "treinta", "cuarenta", "cincuenta", "sesenta", "setenta", "ochenta", "noventa"];
  const C = ["", "ciento", "doscientos", "trescientos", "cuatrocientos", "quinientos", "seiscientos", "setecientos", "ochocientos", "novecientos"];
  const d99 = (x) => x < 30 ? U[x] : T[Math.floor(x / 10)] + (x % 10 ? " y " + U[x % 10] : "");
  const d999 = (x) => x === 100 ? "cien" : [C[Math.floor(x / 100)], d99(x % 100)].filter(Boolean).join(" ");
  const ap = (s) => s.replace(/veintiuno$/, "veintiún").replace(/uno$/, "un");
  const d6 = (x) => { const k = Math.floor(x / 1000), r = x % 1000; return [k ? (k === 1 ? "mil" : ap(d999(k)) + " mil") : "", d999(r)].filter(Boolean).join(" "); };
  if (!n) return "cero pesos 00/100 M.N.";
  const m = Math.floor(n / 1e6), r = n % 1e6;
  const t = [m ? (m === 1 ? "un millón" : ap(d6(m)) + " millones") + (r ? "" : " de") : "", d6(r)].filter(Boolean).join(" ");
  return `${t} pesos 00/100 M.N.`;
}
const montoL = (n, ph) => n ? `<b>${mxn(n)}</b> (${esc(enLetras(n).toUpperCase())})` : LL("", ph || "monto");
const fechaFirma = () => `Texcoco de Mora, Estado de México, a ${fechaLarga(hoyLocal())}`;
const K = (n, t) => `<p class="cl"><b>${n}. ${t}</b> `;
const firmas = (a, b) => `<div class="firmas">${[a, b].map(([q, n]) => `<div><i></i><b>${q}</b><span>${n}</span></div>`).join("")}</div>`;
function cabContrato(nombre, sub, folio, version) {
  return `<div class="doc-cab"><img src="/assets/img/logo-240.webp" alt="GrúaXpert" width="96" height="37"><div class="dc-d"><small>${esc(version)}</small>${folio ? `<b>${esc(folio)}</b>` : ""}</div></div>
    <h1 class="ct-h">${esc(nombre)}</h1>${sub ? `<p class="doc-lead">${esc(sub)}</p>` : ""}`;
}
const partes = (izq, der) => `<div class="partes"><div><small>${izq[0]}</small><b>${izq[1]}</b><span>${izq[2]}</span></div><div><small>${der[0]}</small><b>${der[1]}</b><span>${der[2]}</span></div></div>`;
function documentoC(titulo, html) {
  documento(titulo, `<div class="ct">${html}</div>`);
  const f = [...document.querySelectorAll(".doc-fondo")].pop(); if (!f) return;
  const falta = () => f.querySelectorAll(".llenar:not(.lleno)").length;
  const acc = f.querySelector(".doc-acc b");
  const pinta = () => { const n = falta(); acc.innerHTML = `${esc(titulo)}<small class="ct-falta">${n ? `Faltan ${n} dato${n > 1 ? "s" : ""}: se llenan aquí, en amarillo` : "Todo lleno. Listo para firmar"}</small>`; };
  f.addEventListener("input", (e) => { const s = e.target.closest(".llenar"); if (!s) return;
    s.classList.toggle("lleno", !!s.textContent.trim());
    if (s.dataset.k) { try { localStorage.setItem("gx_doc_" + s.dataset.k, s.textContent.trim()); } catch (x) {} f.querySelectorAll(`.llenar[data-k="${s.dataset.k}"]`).forEach((o) => { if (o !== s) { o.textContent = s.textContent; o.classList.toggle("lleno", !!s.textContent.trim()); } }); }
    pinta(); });
  f.addEventListener("keydown", (e) => { if (e.target.closest(".llenar") && e.key === "Enter") e.preventDefault();
    if (e.target.matches(".cas") && (e.key === " " || e.key === "Enter")) { e.preventDefault(); e.target.click(); } });
  f.addEventListener("click", (e) => { const c = e.target.closest(".cas"); if (c) { c.classList.toggle("si"); c.setAttribute("aria-checked", c.classList.contains("si")); } });
  pinta();
}

// ---- Anexo Común GrúaXpert 1.1 -------------------------------------------
const DEFS = [["Activo", "la grúa identificada en el Expediente, con todos sus componentes. En grúas montadas sobre camión, el Activo comprende el chasis (identificado por su NIV) y la superestructura de grúa (identificada por su número de serie), que se documentan por separado."],
  ["Vendedor", "la persona física o moral propietaria del Activo que celebra la Promesa con GrúaXpert."],
  ["Comprador", "quien adquiere el Activo de GrúaXpert. Cuando la compra se financia con arrendamiento financiero, el Comprador es la arrendadora."],
  ["Usuario", "quien operará el Activo. Normalmente es el Comprador; en arrendamiento financiero es el arrendatario. La Garantía Limitada y la capacitación se extienden al Usuario."],
  ["Promesa", "el contrato de promesa unilateral de compraventa con exclusividad celebrado entre el Vendedor y GrúaXpert."],
  ["Exclusividad", "el periodo de 30 días naturales desde la firma de la Promesa, renovable por escrito, durante el cual el Vendedor no puede vender, prometer, gravar ni apartar el Activo a favor de terceros. La Promesa se firma cuando existe un interesado real; antes de eso sólo rige la Autorización de Publicación, que no es exclusiva."],
  ["Precio Base", "el precio neto que GrúaXpert pagará al Vendedor si ejerce la Promesa, más el IVA que corresponda. Solo se modifica por acuerdo escrito de ambas partes."],
  ["Precio de Venta", "el precio neto que el Comprador pagará a GrúaXpert, más IVA."],
  ["Diligencia Documental", "la revisión de propiedad, facturas, gravámenes, REPUVE e importación descrita en la sección 5."],
  ["Revisión de Campo", "la revisión física y mecánica del Activo, de hasta 62 puntos, con evidencia fechada, realizada por un verificador cuando existe un interesado real y antes de que el Comprador pague. Vigencia: 90 días."],
  ["Inspección Especializada", "la inspección detallada (estructura, pluma, sistemas y pruebas de carga, fugas y uso) que se realiza después de que el Comprador entrega el Depósito de Seriedad y la solicita por escrito."],
  ["Expediente", "el conjunto de documentos, fotografías, reportes de Revisión de Campo e Inspección Especializada, hallazgos y observaciones del Activo, identificado con folio, fecha y huella digital. Es el mismo para el Vendedor, el verificador y el Comprador."],
  ["Hallazgo Material", "cualquiera de los siguientes, no declarado en el Expediente al momento del Depósito de Seriedad: a. un daño o defecto de estructura o seguridad (pluma, chasis, estabilizadores, gancho, sistemas de seguridad); b. un problema de título, gravamen, reporte de robo o importación; c. una diferencia material entre el Activo y lo documentado en el Expediente; d. una reparación necesaria cuyo costo estimado supere el 3 % del Precio de Venta sin IVA."],
  ["Correspondencia de Condición", "la obligación de GrúaXpert de entregar el Activo en la condición material documentada en el Expediente aceptado por el Comprador."],
  ["Componentes Cubiertos", "los componentes listados para cada familia en la sección 3."],
  ["Garantía Limitada", "la garantía descrita en la sección 2."],
  ["Depósito de Seriedad", "la cantidad que el Comprador entrega para apartar el Activo: 2 % del Precio de Venta sin IVA, con un mínimo de $30,000 M.N. No es arras, no es pago a cuenta del precio y no se aplica al Precio de Venta. Puede entregarse antes o después de visitar el Activo."],
  ["Anticipo", "el pago del Precio de Venta completo, más IVA, que el Comprador hace a GrúaXpert después de aprobada la Inspección Especializada y antes de que GrúaXpert adquiera el Activo. Se documenta con factura de anticipo."],
  ["Fecha de Adquisición", "el momento en que la propiedad del Activo pasa del Vendedor a GrúaXpert, registrado con fecha y hora."],
  ["Fecha de Entrega", "el momento en que GrúaXpert entrega el Activo al Comprador, registrado en el acta de entrega. Desde ese momento corren la Garantía Limitada y los plazos de reclamación."],
  ["Cambio de Condición", "cualquier accidente, falla, reparación, modificación, aumento relevante de horas o kilómetros, gravamen o uso distinto que afecte al Activo después de la Revisión de Campo."],
  ["Retención", "la parte del Precio Base que GrúaXpert conserva temporalmente al pagar a un Vendedor sin operaciones previas con GrúaXpert: 5 % durante 60 días desde la Fecha de Entrega, salvo que un anexo firmado por el Vendedor disponga otra cosa."],
  ["Día hábil", "de lunes a viernes, excepto días festivos oficiales en México."],
  ["Registro de Visita", "el documento que firman el interesado y quienes lo acompañan antes de ver el Activo en el lugar donde opera, con sus datos, la identificación revisada, las reglas de seguridad y el compromiso de tratar sobre el Activo sólo con GrúaXpert. Junto con los mensajes de GrúaXpert, sirve como constancia de que el interesado conoció el Activo por medio de GrúaXpert."],
  ["Autorización de Publicación", "el documento, aceptado en línea con folio o firmado, con el que el Vendedor autoriza a GrúaXpert a publicar y promover el Activo sin exclusividad, declara que puede venderlo y acepta la no elusión respecto de los interesados que lleguen por GrúaXpert o Marín Grúas."]];
const tablaC = (cab, filas) => `<table class="ct-t"><thead><tr>${cab.map((c) => `<th>${c}</th>`).join("")}</tr></thead><tbody>${filas.map((f) => `<tr>${f.map((c, i) => i ? `<td>${c}</td>` : `<td><b>${c}</b></td>`).join("")}</tr>`).join("")}</tbody></table>`;
function anexoComun() {
  const mi = "Motor del camión: partes internas lubricadas", ca = "Caja de velocidades y toma de fuerza";
  return `<section class="ct-anexo"><div class="doc-cab"><img src="/assets/img/logo-240.webp" alt="GrúaXpert" width="96" height="37"><div class="dc-d"><small>Versión 1.2 · 2 de diciembre de 2026</small></div></div>
    <h1 class="ct-h">Anexo Común GrúaXpert</h1><p class="doc-lead">${GX.razon} (en adelante, «GrúaXpert»)</p>
    <p>Este anexo forma parte de todos los contratos de GrúaXpert: la promesa con el vendedor, el convenio de depósito con el comprador, la compraventa definitiva y el contrato con el verificador. Cada contrato lo cita por su número de versión. Si un contrato y este anexo se contradicen, prevalece este anexo, salvo que el contrato diga expresamente lo contrario para un caso concreto.</p>
    <h2>1. Definiciones</h2><p>Las palabras con mayúscula inicial tienen el mismo significado en todos los contratos:</p>
    <ol class="ct-def">${DEFS.map(([t, d]) => `<li><b>${t}:</b> ${d}</li>`).join("")}</ol>
    <h2>2. Garantía Limitada y Correspondencia de Condición</h2>
    <h3>2.1 Correspondencia de Condición</h3><p>GrúaXpert entrega el Activo en la condición material documentada en el Expediente. Si en la entrega o dentro de los 5 días siguientes el Comprador demuestra una diferencia material con el Expediente que no fue revelada, GrúaXpert la corrige, ajusta el precio de común acuerdo o, si la diferencia constituye un Hallazgo Material, permite la rescisión con devolución de lo pagado.</p>
    <h3>2.2 Garantía Limitada de 30 días</h3><ol class="ct-def">
      <li><b>Qué cubre:</b> fallas de los Componentes Cubiertos que se manifiesten dentro de los 30 días naturales siguientes a la Fecha de Entrega, aunque no existieran al momento de la venta.</li>
      <li><b>Tope:</b> la responsabilidad total de GrúaXpert bajo esta garantía no excede el 5 % del Precio de Venta sin IVA.</li>
      <li><b>Remedio:</b> reparación o reposición de la pieza o del componente afectado, a elección de GrúaXpert, en el lugar que GrúaXpert designe o en el sitio del Usuario.</li>
      <li><b>Procedimiento:</b> el Usuario debe avisar por escrito (correo o WhatsApp registrado) dentro de la vigencia y a más tardar 5 días hábiles después de detectar la falla; detener la operación del componente afectado para no agravar el daño; y dar acceso al Activo para diagnóstico.</li>
      <li><b>Exclusiones:</b> desgaste normal; elementos de consumo y desgaste (llantas, frenos, embrague, mangueras, sellos y retenes, filtros, baterías, cable de acero, poleas, focos, vidrios); mal uso; sobrecarga o uso fuera de la tabla de carga; falta de mantenimiento; contaminación de combustible o aceite; accidentes; modificaciones o reparaciones hechas por terceros sin autorización; daños consecuenciales, lucro cesante y paros de obra.</li>
      <li><b>Lo que la garantía no limita:</b> los derechos del Comprador por dolo, mala fe, problemas de título o de importación, que se rigen por la ley y por la Correspondencia de Condición.</li>
      <li><b>Plazos legales:</b> conforme al artículo 383 del Código de Comercio, las faltas de calidad visibles se reclaman por escrito dentro de 5 días desde la recepción, y los vicios internos dentro de 30 días.</li></ol>
    <h2>3. Matriz de Componentes Cubiertos</h2>
    ${tablaC(["Familia", "Motor", "Transmisión", "Hidráulico principal"], [
      ["Telescópica sobre camión", "Motor del camión: bloque, cabeza, cigüeñal, árbol de levas y partes internas lubricadas", "Caja de velocidades del camión y toma de fuerza", "Bomba principal, válvula de control principal, malacate principal (motor y reductor), motor y reductor de giro, cilindro de elevación y cilindros de telescopiado (cuerpo y vástago)"],
      ["Todo terreno (RT)", "Motor del equipo: bloque, cabeza, cigüeñal, árbol de levas y partes internas lubricadas", "Transmisión, convertidor de par y ejes motrices (partes internas)", "Bomba principal, válvula de control principal, malacate principal, motor y reductor de giro, cilindros de elevación y telescopiado, cilindros de estabilizadores"],
      ["Titán", mi, ca, "Bomba principal, válvula de control principal, malacate, mecanismo de giro, cilindros de elevación y extensión de pluma"],
      ["Articulada tipo HIAB", mi, ca, "Bomba principal, válvula de control principal, cilindros de elevación, articulación y extensión (cuerpo y vástago), mecanismo de giro (cremallera o corona)"],
      ["Carry deck", "Motor del equipo: partes internas lubricadas", "Transmisión o sistema hidrostático de tracción", "Bomba principal, válvula de control principal, malacate, mecanismo de giro, cilindros de elevación y telescopiado"]])}
    <p>El limitador de momento de carga y los sistemas de seguridad no forman parte de la Garantía Limitada; su funcionamiento se verifica y documenta en la Inspección Especializada y en el acta de entrega, y queda cubierto por la Correspondencia de Condición.</p>
    <h2>4. Calendario de la operación</h2><p>Los contratos, el motor y la contabilidad siguen el mismo orden. Ningún paso ocurre antes que el anterior, salvo el Depósito de Seriedad, que el Comprador puede entregar antes de la visita si quiere asegurar el Activo.</p>
    ${tablaC(["Paso", "Quién", "Documento", "Dinero"], [
      ["1. Registro de la grúa y Autorización de Publicación (sin exclusividad)", "Vendedor", "Autorización de Publicación, aceptada en línea con folio o firmada", "—"],
      ["2. Revisión de escritorio del precio y Diligencia Documental de publicación", "GrúaXpert", "Registro de consultas y propuesta de neto por escrito", "—"], ["3. Publicación", "GrúaXpert", "Ficha pública", "—"],
      ["4. Visita (en persona o por videollamada)", "Interesado, GrúaXpert y operador del Vendedor", "Registro de Visita, si es en persona", "Sin costo para el interesado"],
      ["5. Promesa con Exclusividad, cuando hay un interesado real", "Vendedor y GrúaXpert", "Promesa", "—"], ["6. Revisión de Campo de hasta 62 puntos", "Verificador", "Reporte en el Expediente", "Pago fijo al verificador"],
      ["7. Depósito de Seriedad", "Comprador", "Convenio de depósito, con identificación del Comprador", "Entra el Depósito (pasivo, no es ingreso)"],
      ["8. Inspección Especializada, a solicitud escrita del Comprador", "Especialista", "Reporte en el Expediente", "Pago al especialista"],
      ["9. Anticipo", "Comprador", "Factura de anticipo", "Entra el Precio de Venta completo más IVA"],
      ["10. Diligencia Documental de cierre (consultas de las últimas 72 horas)", "GrúaXpert", "Registro de consultas", "—"],
      ["11. Ejercicio de la Promesa y compra", "GrúaXpert y Vendedor", "Compraventa Vendedor a GrúaXpert y factura del Vendedor", "Sale el Precio Base más IVA, menos la Retención si aplica"],
      ["12. Venta al Comprador", "GrúaXpert y Comprador", "Compraventa definitiva y factura final que aplica el Anticipo", "—"],
      ["13. Entrega", "GrúaXpert, Comprador y Usuario", "Acta de entrega", "Se devuelve el Depósito de Seriedad (máximo 5 días hábiles)"],
      ["14. Garantía y retenciones", "GrúaXpert", "—", "A los 60 días se libera la Retención; a los 90, la ganancia retenida"]])}
    <p><b>Regla de oro:</b> los pasos 11, 12 y 13 ocurren el mismo día. Si la entrega no puede ser el mismo día, GrúaXpert contrata un seguro para el Activo por el intervalo.</p>
    <h2>5. Diligencia Documental</h2>
    ${tablaC(["Revisión", "Al publicar", "Antes de cerrar"], [
      ["Identidad y facultades del Vendedor (identificación, RFC, constancia fiscal, acta y poderes si es persona moral)", "Obligatoria", "Confirmar"],
      ["Factura de origen y cadena de transmisiones, validada ante el SAT", "Obligatoria", "Confirmar"], ["Capacidad del Vendedor de emitir factura", "Obligatoria", "Obligatoria"],
      ["RUG (garantías mobiliarias)", "Obligatoria", "Repetir"], ["REPUVE (si el Activo tiene NIV vehicular)", "Obligatoria", "Repetir"],
      ["Chasis y grúa con serie y origen propios", "Obligatoria", "Confirmar"], ["Pedimento e importación (si es importada)", "Obligatoria", "Confirmar"],
      ["Declaración de no gravamen y, si hubo crédito o arrendamiento, carta de liberación", "Obligatoria", "Confirmar"],
      ["Declaración de no Cambio de Condición", "—", "Obligatoria"], ["Identidad del Comprador (identificación, RFC y constancia fiscal; acta y poderes si es persona moral)", "—", "Obligatoria desde el Depósito"]])}
    <p>Las consultas de cierre deben tener menos de 72 horas al momento del paso 11.</p>
    <h2>6. Clasificación del Comprador</h2><p>Antes del convenio de depósito, el Comprador declara el uso del Activo: producción, renta, servicios a terceros o comercialización. Si declara uso final personal (consumidor final), la operación se detiene y requiere aprobación de la dirección, porque aplica la Ley Federal de Protección al Consumidor con garantía mínima de 90 días.</p>
    <h2>7. Marín Grúas</h2><p>La compra incluye la posibilidad de solicitar la incorporación del Activo a la operación de renta de Marín Grúas. La incorporación es opcional y no implica prioridad, volumen mínimo, ingresos, rentabilidad ni plazo para recibir oportunidades. Las asignaciones siguen criterios operativos de capacidad, zona, disponibilidad, documentación y desempeño.</p>
    <h2>8. Servicios posteriores a la venta</h2><p>Traslado, capacitación del operador y reventa se contratan con GrúaXpert. Los accesorios Elevant y el mantenimiento están disponibles, sujetos a compatibilidad, ubicación y alcance, y se cotizan por separado. La capacitación se imparte por un agente capacitador externo registrado ante la STPS, que emite la constancia de habilidades; GrúaXpert no certifica operadores.</p>
    <h2>9. Pagos e identificación</h2><ol class="ct-def">
      <li>Todos los pagos entre las partes se hacen por transferencia, desde y hacia cuentas a nombre de las partes. GrúaXpert no recibe ni paga en efectivo, ni acepta pagos de terceros sin acuerdo escrito.</li>
      <li>GrúaXpert integra y conserva un expediente de identificación del Comprador y del Vendedor, y presenta los avisos que la ley le exija, conforme a la Ley Federal para la Prevención e Identificación de Operaciones con Recursos de Procedencia Ilícita y a su reglamento. Las partes entregarán la información y los documentos que esa ley requiera.</li>
      <li>Ningún empleado, verificador, operador o Vendedor está autorizado para recibir dinero del Comprador por cuenta de GrúaXpert.</li></ol>
    ${docPie}</section>`;
}

// ---- 01 · Promesa con el vendedor ----------------------------------------
function datosActivo(id) {
  const r = rcDe(id), u = unidadV(id) || {}, fam = r.familia || u.familia;
  return { r, u, folio: r.folio || u.folio, nombre: r.nombre || u.nombre, fam: FAMILIA[fam] || "", marca: r.marca, modelo: r.modelo, anio: r.anio,
    cap: r.capacidad_t || u.capacidad_t, hor: r.horometro || u.horometro, ciudad: r.ciudad || u.ciudad, edo: r.estado_rep || u.estado };
}
const fichaA = (a, conSerie) => `<div class="ct-ficha">${[["Folio", a.folio], ["Familia", a.fam], ["Marca", a.marca], ["Modelo", a.modelo], ["Año", a.anio],
    ["Capacidad", a.cap ? +a.cap + " t" : ""], ["Horómetro", a.hor ? new Intl.NumberFormat("es-MX").format(a.hor) + " h" : ""], ["Ubicación", [a.ciudad, a.edo].filter(Boolean).join(", ")]]
    .map(([k, v]) => `<div><small>${k}</small>${LL(v, k.toLowerCase())}</div>`).join("")}
  ${conSerie ? `<div><small>Número de serie de la grúa</small>${LL("", "serie de la grúa")}</div><div><small>NIV del chasis</small>${LL("", "NIV, si va sobre camión")}</div><div class="ancho"><small>Configuración</small>${LL("", "pluma, plumín, contrapeso, accesorios")}</div>` : ""}</div>`;
function contratoPromesa(id) {
  const a = datosActivo(id), r = a.r, neto = r.neto_acordado || r.neto_pedido, ren = r.origen === "renueva";
  const vend = r.vendedor && r.vendedor !== "Por registrar" ? r.vendedor : "", quien = r.empresa || vend;
  const html = `${cabContrato("Promesa de compraventa y exclusividad", "Opción de Compra GrúaXpert: promesa unilateral de compraventa, exclusividad y autorización de evaluación de activo industrial.", a.folio, "Versión 1.2 · Rige con el Anexo Común 1.2")}
    ${partes(["GrúaXpert", GX.razon, `Representada por ${GX.rep} · RFC ${GX.rfc}`], ["El Vendedor", LL(quien, "nombre o razón social del Vendedor"), `Representado por ${LL(r.empresa ? vend : quien, "nombre de quien firma")}`])}
    <div class="ct-monto"><small>Precio Base</small><b>${neto ? mxn(neto) : LL("", "Precio Base")}</b><span>${neto ? esc(enLetras(neto).toUpperCase()) + ", " : ""}más IVA. Sólo cambia por acuerdo escrito de ambas partes.</span></div>
    <p>Contrato que celebran, por una parte, <b>${GX.razon}</b>, que opera comercialmente como GrúaXpert («GrúaXpert»), representada por ${GX.rep}, y por la otra ${LL(quien, "nombre o razón social del Vendedor")} («el Vendedor»), representado por ${LL(r.empresa ? vend : quien, "nombre de quien firma")}, conforme a las siguientes declaraciones y cláusulas.</p>
    <h2>Declaraciones</h2>
    <p><b>I. GrúaXpert declara</b> ser una sociedad mexicana con RFC ${GX.rfc} y domicilio en ${GX.dom}, y que su representante cuenta con facultades para obligarla, según ${LL("", "escritura del poder: número, fecha y notario", "poder")}.</p>
    <p><b>II. El Vendedor declara, bajo protesta de decir verdad:</b></p><ol class="ct-def">
      <li>Ser el único propietario del Activo y tener plena facultad para venderlo.</li>
      <li>Que el Activo está libre de gravámenes, reserva de dominio, arrendamiento financiero, fideicomiso, embargo o cualquier derecho de tercero, o que los existentes están descritos en el Anexo B junto con su carta de liberación.</li>
      <li>Que el Activo fue legalmente importado, en su caso, y que los números de serie y NIV corresponden a sus documentos.</li>
      <li>Que ha revelado todos los defectos, reparaciones mayores y accidentes que conoce, listados en el Anexo C.</li>
      <li>Que puede emitir factura (CFDI) válida por la venta.</li><li>Que la información y los documentos entregados son auténticos.</li></ol>
    <h2>Cláusulas</h2>
    ${K("PRIMERA", "Objeto.")}El Vendedor se obliga a celebrar con GrúaXpert la compraventa definitiva del Activo descrito en el Anexo A, si GrúaXpert ejerce por escrito su derecho dentro de la Exclusividad. GrúaXpert no queda obligada a comprar mientras no ejerza.</p>
    ${K("SEGUNDA", "Precio Base.")}El Precio Base es de ${montoL(neto, "Precio Base")} más IVA. Solo puede modificarse por acuerdo escrito de ambas partes. Ninguna parte puede fijarlo o cambiarlo unilateralmente.</p>
    ${K("TERCERA", "Exclusividad.")}Durante 30 días naturales desde la firma, renovables por escrito, el Vendedor no puede vender, prometer, apartar, gravar ni ofrecer el Activo a terceros, ni retirarlo de su ubicación sin aviso.</p>
    ${K("CUARTA", "Autorización de evaluación y visitas.")}El Vendedor autoriza la Diligencia Documental, la Revisión de Campo, la toma de fotografías y video, las visitas de interesados con Registro de Visita, coordinadas por GrúaXpert en los horarios que el Vendedor indique, y la Inspección Especializada cuando exista un Comprador con Depósito de Seriedad. Las pruebas funcionales las realiza un operador autorizado del Vendedor; el verificador observa y documenta. Si las condiciones no son seguras, la prueba no se realiza. El Vendedor atenderá a los interesados sólo por medio de GrúaXpert y no les dará precio ni condiciones de venta.</p>
    ${K("QUINTA", "Hallazgo Material.")}Si la Inspección Especializada revela un Hallazgo Material no declarado, GrúaXpert podrá: (i) ejercer la Promesa al Precio Base; (ii) proponer por escrito un precio ajustado, que solo aplica si el Vendedor lo acepta por escrito; o (iii) no ejercer la Promesa, sin responsabilidad para ninguna de las partes.</p>
    ${K("SEXTA", "Cambio de Condición.")}El Vendedor avisará por escrito a GrúaXpert, dentro de las 24 horas siguientes, cualquier Cambio de Condición. GrúaXpert podrá suspender la publicación y repetir la Revisión de Campo. Antes del cierre, el Vendedor firmará una declaración de no Cambio de Condición.</p>
    ${K("SÉPTIMA", "No elusión.")}Durante la Exclusividad y los 12 meses siguientes, el Vendedor no venderá el Activo, directa o indirectamente, a ninguna persona que GrúaXpert le haya presentado o que haya conocido el Activo por medio de GrúaXpert. Si lo hace, pagará a GrúaXpert, como pena convencional, el 10 % del Precio Base. Se acredita que una persona conoció el Activo por medio de GrúaXpert, entre otros medios, con su Registro de Visita, con los mensajes que GrúaXpert le envió sobre el Activo o con un convenio de depósito.</p>
    ${K("OCTAVA", "Condiciones para ejercer.")}GrúaXpert solo ejercerá la Promesa cuando estén aprobadas la Diligencia Documental de cierre y la Inspección Especializada, y el Comprador haya pagado el Anticipo.</p>
    ${K("NOVENA", "Compraventa y pago.")}Al ejercer, las partes firmarán la compraventa definitiva. El Vendedor emitirá su factura por el Precio Base más IVA y GrúaXpert pagará el mismo día por transferencia a una cuenta a nombre del Vendedor, menos la Retención cuando aplique. La propiedad pasa a GrúaXpert en la Fecha de Adquisición registrada en el acta.</p>
    ${K("DÉCIMA", "Entrega por cuenta de GrúaXpert.")}Si el Activo no cambia de ubicación, el Vendedor lo conservará y entregará al Comprador por cuenta y orden de GrúaXpert, sin poder disponer de él, conforme a la instrucción escrita de GrúaXpert.</p>
    ${K("DÉCIMA PRIMERA", "Retención.")}Si el Vendedor no tiene operaciones previas con GrúaXpert, esta retendrá el 5 % del Precio Base durante 60 días desde la Fecha de Entrega. La Retención se libera sin intereses al vencer el plazo, descontando lo que corresponda por la cláusula siguiente.</p>
    ${K("DÉCIMA SEGUNDA", "Responsabilidad del Vendedor frente a GrúaXpert.")}El Vendedor responde e indemnizará a GrúaXpert por: (1) problemas de título, gravámenes, importación o identidad del Activo, sin límite de tiempo; (2) falsedad en sus declaraciones o documentos, sin límite de tiempo; (3) defectos que conocía y no reveló; (4) fallas de los Componentes Cubiertos que GrúaXpert deba atender bajo la Garantía Limitada y cuya causa existía antes de la venta, durante los 60 días siguientes a la Fecha de Entrega. GrúaXpert podrá aplicar la Retención a estos conceptos, con aviso y evidencia.</p>
    ${K("DÉCIMA TERCERA", "Confidencialidad y datos personales.")}Las partes usarán la información recibida solo para este contrato y conforme al aviso de privacidad de GrúaXpert. GrúaXpert no publicará datos del Vendedor; solo la ciudad y el estado del Activo.</p>
    ${K("DÉCIMA CUARTA", "Terminación.")}La Promesa termina si vence la Exclusividad sin renovación, si GrúaXpert renuncia por escrito o si se celebra la compraventa definitiva. La cláusula séptima sigue vigente después de la terminación, por el plazo que ella misma señala.</p>
    ${K("DÉCIMA QUINTA", "Firma electrónica.")}Las partes aceptan firmar por medios electrónicos que identifiquen al firmante y conserven el documento íntegro, conforme al artículo 1834 Bis del Código Civil Federal y a los artículos 89 y siguientes del Código de Comercio.</p>
    ${K("DÉCIMA SEXTA", "Ley y jurisdicción.")}Este contrato es mercantil. Se rige por el Código de Comercio y, de forma supletoria, por el Código Civil Federal. Las partes se someten a los tribunales competentes de Texcoco, Estado de México, y renuncian a cualquier otro fuero que pudiera corresponderles por su domicilio presente o futuro.</p>
    <p class="ct-lugar">${fechaFirma()}.</p>
    ${firmas(["GrúaXpert", GX.rep], ["El Vendedor", LL(r.empresa ? vend : quien, "nombre de quien firma")])}
    <section class="ct-sigue"><h2>Anexo A · Identificación del Activo</h2>${fichaA(a, true)}<p class="ct-nota">Las fotografías del Activo forman parte del Expediente con folio ${esc(a.folio || "")}.</p>
      <h2>Anexo B · Gravámenes existentes y cartas de liberación</h2><div class="ct-lineas">${LL("", "Ninguno, o descríbelos con su carta de liberación")}</div>
      <h2>Anexo C · Defectos, reparaciones y accidentes declarados</h2><div class="ct-lineas">${LL("", "Lo que el Vendedor declara; si no hay, escribe «Ninguno»")}</div>
      ${firmas(["GrúaXpert", GX.rep], ["El Vendedor", LL(r.empresa ? vend : quien, "nombre de quien firma")])}</section>
    ${ren ? `<section class="ct-sigue"><h2>Anexo Renueva</h2><p class="doc-lead">Forma parte de esta Promesa y rige con el Anexo Común 1.1. En lo que se oponga, este anexo prevalece sobre la Promesa y sobre el Anexo Común, como caso concreto pactado expresamente.</p>
      <ol class="ct-def"><li><b>Precio mínimo.</b> El Precio Base es el neto del Vendedor y no podrá reducirse sin su firma.</li>
      <li><b>Salida sin penalidad.</b> Mientras no exista un comprador con Depósito de Seriedad pagado, el Vendedor podrá terminar la Exclusividad por escrito, sin pena ni costo alguno. El costo de la Revisión de Campo lo absorbe GrúaXpert. La terminación no extingue la cláusula séptima de la Promesa (no elusión) respecto de las personas que, hasta ese día, hayan conocido el Activo por medio de GrúaXpert; GrúaXpert entregará al Vendedor, con su aviso de terminación, la lista de esas personas.</li>
      <li><b>Historial de trabajo.</b> El Vendedor autoriza a GrúaXpert a mostrar al comprador el historial de servicios del Activo realizados con Marín Grúas, sin datos de clientes y sin decir en público de qué empresa provienen.</li>
      <li><b>Sin retención y descuento sobre servicios.</b> La Retención de la cláusula décima primera de la Promesa no aplica al Vendedor. Si procede un reclamo por la cláusula décima segunda, GrúaXpert avisará al Vendedor por escrito con la evidencia y el monto; el Vendedor podrá objetarlo dentro de 5 días hábiles. El monto no objetado, o el que resulte de resolver la objeción, se descontará de los pagos que ${GX.razon} le deba por servicios de Marín Grúas, para lo cual el Vendedor autoriza expresamente la compensación. Si esos pagos no alcanzan, el Vendedor pagará la diferencia por transferencia dentro de 10 días hábiles.</li></ol>
      ${firmas(["GrúaXpert", GX.rep], ["El Vendedor", LL(r.empresa ? vend : quien, "nombre de quien firma")])}</section>` : ""}
    ${docPie}${anexoComun()}`;
  documentoC("Promesa con el vendedor", html);
}

// ---- 02 · Convenio de depósito con el comprador --------------------------
function contratoDeposito(id, deLead) {
  const D = datosP(); let o = {}, v = {};
  if (deLead) v = Object.assign({}, buscar("visitas", id)); else { o = buscar("operaciones", id) || {}; const of = (D.ofertas || []).find((x) => x.operacion_id === o.id) || {}; v = Object.assign({}, (D.visitas || []).find((x) => x.id === of.lead_id)); v.rfc = v.rfc || of.rfc; }
  const folio = o.unidad || v.unidad, u = (D.unidades || []).find((x) => x.folio === folio) || {}, a = u.id ? datosActivo(u.id) : { folio, nombre: o.nombre_unidad || v.nombre_unidad };
  const precio = o.monto || u.precio_lista || (rcDe(u.id).en_sitio || {}).precio, dep = o.apartado || (precio ? Math.max(30000, Math.ceil(precio * 0.02 / 100) * 100) : 0);
  const comp = o.comprador || v.empresa || v.cliente || "", rep = v.contacto && v.contacto !== comp ? v.contacto : "";
  const html = `${cabContrato("Convenio de depósito de seriedad", "Etapa 1 del comprador: depósito de seriedad y promesa condicionada de compraventa.", o.folio || a.folio, "Versión 1.2 · Rige con el Anexo Común 1.2")}
    ${partes(["GrúaXpert", GX.razon, `Representada por ${GX.rep} · RFC ${GX.rfc}`], ["El Comprador", LL(comp, "nombre o razón social del Comprador"), `RFC ${LL(v.rfc, "RFC")} · representado por ${LL(rep, "nombre de quien firma")}`])}
    <div class="ct-dos"><div class="ct-monto"><small>Precio de Venta</small><b>${precio ? mxn(precio) : LL("", "Precio de Venta")}</b><span>más IVA · ${esc(a.nombre || "")}</span></div>
      <div class="ct-monto cl2"><small>Depósito de Seriedad</small><b>${dep ? mxn(dep) : LL("", "Depósito")}</b><span>2 % del precio, mínimo $30,000. No se aplica al precio y se devuelve.</span></div></div>
    <p>Convenio que celebran <b>${GX.razon}</b>, que opera comercialmente como GrúaXpert («GrúaXpert»), representada por ${GX.rep}, con domicilio en ${GX.dom}, y ${LL(comp, "nombre o razón social del Comprador")} («el Comprador»), con RFC ${LL(v.rfc, "RFC")}, representado por ${LL(rep, "nombre de quien firma")}.</p>
    <h2>Declaraciones del Comprador</h2><ol class="ct-def">
      <li>Conoce el Expediente del Activo descrito en el Anexo A, en la versión con folio ${LL(a.folio, "folio")} y huella ${LL("", "huella del expediente")}, y recibió copia.</li>
      <li>Adquirirá el Activo para: ${CAS()} renta a terceros ${CAS()} servicios de maniobra ${CAS()} uso en su propia actividad productiva ${CAS()} comercialización ${CAS()} otro: ${LL("", "especificar, si aplica")}.</li>
      <li>Si la compra se financiará con arrendamiento financiero, la arrendadora es ${LL("", "arrendadora o «no aplica»")} y el Usuario será ${LL("", "Usuario o «no aplica»")}.</li>
      <li>Entregó su identificación oficial y su constancia de situación fiscal (y, si es persona moral, el acta constitutiva y el poder de su representante), y que los recursos con que pagará son de procedencia lícita.</li>
      <li>${CAS(v.estado === "completed")} Ya vio el Activo (en persona o por videollamada) ${CAS(v.id && v.estado !== "completed")} Aún no lo ve y entrega el Depósito para asegurarlo.</li></ol>
    <h2>Cláusulas</h2>
    ${K("PRIMERA", "Naturaleza.")}Este convenio no transmite la propiedad del Activo ni es la compraventa definitiva. GrúaXpert celebrará la compraventa con el Comprador solo después de adquirir el Activo.</p>
    ${K("SEGUNDA", "Depósito de Seriedad.")}El Comprador entrega ${montoL(dep, "Depósito")}, equivalente al 2 % del Precio de Venta sin IVA (mínimo $30,000 M.N.), como garantía de su interés, por transferencia desde una cuenta a su nombre a la cuenta de GrúaXpert que aparece en el Anexo B. <b>No es arras ni pago a cuenta del precio, y no se aplica al Precio de Venta.</b> Las partes excluyen expresamente la presunción del artículo 381 del Código de Comercio. Mientras el Depósito esté vigente, GrúaXpert no ofrecerá el Activo a otro comprador.</p>
    ${K("TERCERA", "Precio de Venta.")}${montoL(precio, "Precio de Venta")} más IVA, con las condiciones de entrega del Anexo B.</p>
    ${K("CUARTA", "Inspección Especializada.")}GrúaXpert ordena la Inspección Especializada a su costo cuando el Comprador lo solicite por escrito, después de haber visto el Activo o de haber renunciado a verlo. El Comprador o su representante pueden presenciarla. El reporte se incorpora al Expediente.</p>
    ${K("QUINTA", "Resultado de la inspección.")}(1) <b>Sin Hallazgo Material:</b> el Comprador paga el Anticipo dentro de 5 días hábiles. (2) <b>Con Hallazgo Material:</b> el Comprador elige entre continuar con el Expediente actualizado, continuar con el precio ajustado que se acuerde, o retirarse con devolución del 100 % del Depósito.</p>
    ${K("SEXTA", "Anticipo.")}El Comprador paga el Precio de Venta completo más IVA como anticipo, por transferencia desde una cuenta a su nombre. GrúaXpert emite factura de anticipo. Con el Anticipo, GrúaXpert ejerce su derecho de compra sobre el Activo, lo adquiere y celebra la compraventa definitiva con el Comprador, de preferencia el mismo día.</p>
    ${K("SÉPTIMA", "Devolución del Depósito.")}GrúaXpert devuelve el 100 % del Depósito dentro de 5 días hábiles, a la misma cuenta de la que se recibió, en cualquiera de estos casos: (i) se celebra la compraventa definitiva y se entrega el Activo; (ii) hay un Hallazgo Material y el Comprador se retira; (iii) GrúaXpert no puede adquirir el Activo; (iv) el Vendedor incumple; (v) el Comprador se retira por escrito antes de que se realice la Inspección Especializada, por cualquier causa, incluida que al ver el Activo no le convenga.</p>
    ${K("OCTAVA", "Retiro sin causa.")}Si el Comprador se retira sin causa después de realizada la Inspección Especializada, GrúaXpert conserva del Depósito el costo documentado de esa inspección, IVA incluido, como pago por el servicio de inspección que el Comprador solicitó, emite el CFDI correspondiente a nombre del Comprador y devuelve el resto dentro de 5 días hábiles.</p>
    ${K("NOVENA", "Anticipo pagado sin adquisición.")}Si el Anticipo ya fue pagado y GrúaXpert no puede adquirir el Activo, devuelve el Anticipo completo y el Depósito dentro de 5 días hábiles, y cancela la factura de anticipo conforme a las reglas del SAT.</p>
    ${K("DÉCIMA", "Vigencia.")}Este convenio vence a los 30 días naturales si no se ha pagado el Anticipo por causa del Comprador, aplicando la cláusula octava si la inspección ya se realizó, o la séptima (v) si no se realizó.</p>
    ${K("DÉCIMA PRIMERA", "Trato directo con GrúaXpert.")}Todo lo relativo al Activo (precio, condiciones, pagos y entrega) lo trata el Comprador sólo con GrúaXpert y por escrito. Ningún empleado, verificador, operador o vendedor está autorizado para recibir dinero por cuenta de GrúaXpert; un pago hecho a otra cuenta no libera al Comprador frente a GrúaXpert.</p>
    ${K("DÉCIMA SEGUNDA", "Datos personales, firma electrónica y jurisdicción.")}Los datos se tratan conforme al aviso de privacidad de GrúaXpert. Las partes aceptan firmar por medios electrónicos conforme al artículo 1834 Bis del Código Civil Federal y a los artículos 89 y siguientes del Código de Comercio. Este convenio es mercantil y las partes se someten a los tribunales competentes de Texcoco, Estado de México, renunciando a cualquier otro fuero.</p>
    <p class="ct-lugar">${fechaFirma()}.</p>
    ${firmas(["GrúaXpert", GX.rep], ["El Comprador", LL(rep || comp, "nombre de quien firma")])}
    <section class="ct-sigue"><h2>Anexo A · Expediente del Activo</h2>${fichaA(a, false)}<p class="ct-nota">Huella del expediente: ${LL("", "huella")}.</p>
      <h2>Anexo B · Entrega y cuenta para los pagos</h2>
      <div class="ct-ficha"><div class="ancho"><small>Lugar de entrega</small>${LL([a.ciudad, a.edo].filter(Boolean).join(", "), "ciudad y estado donde se entrega")}</div>
        <div class="ancho"><small>Traslado</small><b>Se cotiza aparte.</b></div>
        <div class="ancho"><small>Cuenta de GrúaXpert para el Depósito y el Anticipo</small>${LL("", "banco, CLABE y titular Marin Crane Xperts S.A. de C.V.", "cuenta")}</div></div>
      <p class="ct-nota">Sólo se paga por transferencia a esta cuenta, a nombre de ${GX.razon}. Nunca en efectivo ni a cuentas de personas.</p></section>
    ${docPie}${anexoComun()}`;
  documentoC("Convenio de depósito", html);
}

// ---- 06 · Registro de visita ---------------------------------------------
function hojaRegistro(id) {
  const v = buscar("visitas", id) || {}, r = v.registro || {}, D = datosP(), u = (D.unidades || []).find((x) => x.folio === v.unidad) || {}, a = u.id ? datosActivo(u.id) : { folio: v.unidad, nombre: v.nombre_unidad };
  const acom = String(r.acompanantes || "").split(/[,;\n]| y /).map((s) => s.trim()).filter(Boolean);
  const cuando = v.agendada ? fecha(v.agendada, true) : "";
  const reg = (t) => `<li>${t}</li>`;
  const html = `${cabContrato("Registro de visita", "Para ver la grúa en el lugar donde opera. Sin costo y sin apartado.", a.folio, "Versión 1.0")}
    <div class="ct-ficha"><div class="ancho"><small>Grúa</small>${LL(a.nombre, "marca, modelo y año")}</div><div><small>Ciudad</small>${LL(a.ciudad, "ciudad")}</div><div><small>Fecha y hora</small>${LL(cuando, "fecha y hora")}</div><div><small>Folio</small>${LL(a.folio, "folio")}</div></div>
    <h2>Quién visita</h2><div class="ct-ficha"><div class="ancho"><small>Nombre</small>${LL(r.nombre || v.contacto || v.cliente, "nombre completo")}</div><div><small>Empresa</small>${LL(r.empresa || v.empresa, "empresa")}</div><div><small>Ciudad</small>${LL(r.ciudad, "ciudad")}</div>
      <div><small>WhatsApp</small>${LL(v.telefono, "WhatsApp")}</div><div><small>Correo</small>${LL("", "correo")}</div><div class="ancho"><small>Identificación vista</small>${CAS()} INE ${CAS()} Pasaporte ${CAS()} Otra: ${LL("", "cuál")}</div></div>
    <h2>Quién te acompaña</h2><table class="ct-t ct-acom"><thead><tr><th>Nombre</th><th>Función</th><th>Identificación vista</th><th>Firma</th></tr></thead><tbody>
      ${[0, 1, 2].map((i) => `<tr><td>${LL(acom[i] || "", "nombre")}</td><td>${LL("", "operador, técnico…")}</td><td>${CAS()} Sí</td><td></td></tr>`).join("")}</tbody></table>
    <h2>Reglas de la visita</h2><ul class="ct-reglas">${[
      "Casco, chaleco y calzado de seguridad.", "Fuera del radio de giro y de la carga.", "La grúa la opera el operador del lugar. Probarla uno mismo, sólo con su autorización y la del coordinador.",
      "Fotos y video de la grúa, sí; de otras unidades, personas o instalaciones, no.", "La ubicación es confidencial.", "Sólo entran las personas de este registro."].map(reg).join("")}</ul>
    <div class="ct-compromiso"><small>Compromiso</small><p>Cualquier trato, oferta o pago sobre esta grúa lo hago sólo con GrúaXpert y por escrito. En el lugar no se paga nada, y nunca a cuentas que no sean de ${GX.razon}.</p>
      <span>${CAS(!!r.acepto_at)} Acepto${r.acepto_at ? ` · respondió «Acepto» por WhatsApp el ${fecha(r.acepto_at)}` : ""}</span></div>
    <p class="ct-nota">Tus datos se usan sólo para organizar y dar seguridad a esta visita, conforme al aviso de privacidad de GrúaXpert: gruaxpert.com.mx/aviso-de-privacidad/</p>
    ${firmas(["Quien visita", LL(r.nombre || v.contacto || v.cliente, "nombre")], ["Coordinador de GrúaXpert", LL(firma(), "nombre")])}${docPie}`;
  documentoC("Registro de visita", html);
}
Object.assign(ACCIONES, {
  c_promesa: (id) => contratoPromesa(id),
  c_deposito: (id) => contratoDeposito(id, false),
  c_deposito_lead: (id) => contratoDeposito(id, true),
  c_registro: (id) => hojaRegistro(id),
  c_anexo: () => documentoC("Anexo Común", anexoComun()),
});
ACC_PALETA.splice(4, 0, ["Anexo Común de los contratos", "c_anexo"]);

// ===== Deploy 106: expedientes dentro del lienzo y panel que se actualiza solo ==
// El expediente de una operación y la revisión de una grúa se abrían como página
// aparte, sin menú ni buscador; ahora se ven dentro del lienzo, con el riel.
// El panel se refresca cada 90 s (y al volver a la pestaña) sin perder lo que
// estás haciendo, y avisa cuando llegan solicitudes nuevas.
function enLienzo(h, tab, titulo, sub) {
  if (!ultimo || ultimo.perfil !== "interno" || !SECCIONES[tab]) { $("#contenido").innerHTML = h; return; }
  vista.pestana = tab; vista.elegida = true; document.body.classList.add("navegando", "app-interno");
  $("#contenido").innerHTML = armarApp(`<section class="sec exp3" data-panel="${tab}">${h}</section>`, conteos(datosP()));
  const t = document.querySelector(".tope .tit"); if (t) t.innerHTML = `<h1>${esc(titulo)}</h1>${sub ? `<p>${esc(sub)}</p>` : ""}`;
  document.querySelectorAll(".lienzo .subt [aria-current]").forEach((b) => b.setAttribute("aria-current", "false"));
  activarApp(); window.scrollTo({ top: 0 });
}
const ocupado = () => !!document.querySelector(".hoja-fondo,.doc-fondo,.cajon-fondo") || vista.expediente || vista.revision
  || (document.activeElement && document.activeElement.matches("input,textarea,select,[contenteditable]"));
let refrescando = false;
async function refrescoSilencioso() {
  if (refrescando || document.hidden || !sesion || demo || !ultimo || ultimo.perfil !== "interno" || ocupado()) return;
  refrescando = true;
  try {
    const p = await comando("mi_panel");
    if (ocupado() || JSON.stringify(p.datos) === JSON.stringify(ultimo.datos)) return;
    const antes = conteos(ultimo.datos || {}), despues = conteos(p.datos || {}), y = window.scrollY;
    ultimo = p; document.body.classList.add("navegando"); pintar(ultimo); window.scrollTo(0, y);
    const nb = despues.bandeja - antes.bandeja, nr = despues.recepcion - antes.recepcion;
    const t = [nb > 0 ? `${nb} solicitud${nb > 1 ? "es nuevas" : " nueva"}` : "", nr > 0 ? `${nr} grúa${nr > 1 ? "s" : ""} por revisar` : ""].filter(Boolean);
    if (t.length) avisar("Llegó: " + t.join(", ") + ".");
  } catch (e) { /* sin red: se reintenta en la siguiente vuelta */ }
  finally { refrescando = false; }
}
setInterval(refrescoSilencioso, 90000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) setTimeout(refrescoSilencioso, 400); });

// ===== Deploy 107: «Aplica todas» (30 nov 2026) ============================
// Propuesta para el comprador, siguiente paso obligatorio por interesado,
// mensajes de WhatsApp editables, lista para publicar, revisión de fotos al
// subirlas, sección Dinero, seguimientos con responsable y panel más ordenado
// (una sola bandeja; avisos y cuentas dentro de Ajustes).
Object.assign(SECCIONES, {
  dinero: { g: "mas", t: "Dinero", d: "Lo que entra, lo que sale y lo que hay que liberar, por operación.", ic: "i-recibo" },
});
SECCIONES.bandeja.t = "Bandeja";
SECCIONES.bandeja.d = "Lo que escriben compradores y vendedores: por el sitio, por WhatsApp o desde su panel.";
const MSJ_ORIG = Object.assign({}, MSJ);
const MSJ_NOMBRE = { visita: "Agendar visita", registro: "Registro para la visita", apartado: "Apartado opcional", fraude: "Si pregunta si es fraude",
  descuento: "Si pide descuento", identificacion: "Por qué pedimos identificación", renueva: "Renueva: primer mensaje al aliado", renueva2: "Renueva: segundo mensaje" };
function aplicarPlantillas(d) { Object.keys(MSJ_ORIG).forEach((k) => { MSJ[k] = MSJ_ORIG[k]; }); Object.entries((d && d.plantillas) || {}).forEach(([k, t]) => { if (k in MSJ_ORIG) MSJ[k] = t; }); }

// ---- Siguiente paso por interesado -----------------------------------------
function sinSiguientePaso(v) {
  if (!v || v.estado_interesado === "converted" || ["sold"].includes(v.publicacion_estado) || ["cancelled", "lost"].includes(v.estado)) return false;
  if (v.estado === "scheduled" && v.agendada && new Date(v.agendada) > new Date()) return false;
  return !notasDe(v.id).some((n) => n.seguimiento && !n.hecho);
}
const opcionesEquipo = () => EQUIPO.concat(EQUIPO.includes(firma()) ? [] : [firma()]).map((t) => ({ v: t, t }));
function hojaSeguimiento(ent, id, titulo, nota, obligatorio) {
  hoja({ titulo, nota,
    campos: [{ nombre: "texto", etiqueta: obligatorio ? "¿Qué sigue?" : "Nota", tipo: "texto_largo", requerido: true },
      { nombre: "cuando", etiqueta: obligatorio ? "¿Cuándo?" : "Volver a contactar", tipo: "select", requerido: obligatorio, valor: obligatorio ? "1" : "", opciones: (obligatorio ? [] : [{ v: "", t: "Sin seguimiento" }]).concat([{ v: "0", t: "Hoy" }, { v: "1", t: "Mañana" },
        { v: "3", t: "En 3 días" }, { v: "7", t: "En una semana" }, { v: "15", t: "En 15 días" }, { v: "f", t: "Otra fecha" }]) },
      { nombre: "fecha", etiqueta: "Fecha, si elegiste otra", tipo: "fecha" },
      { nombre: "resp", etiqueta: "¿Quién lo hace?", tipo: "select", requerido: true, valor: firma(), opciones: opcionesEquipo() }],
    boton: obligatorio ? "Guardar siguiente paso" : "Guardar nota", enviar: async (v, k) => {
      if (v.cuando === "f" && !v.fecha) throw new Error("Elige la fecha.");
      const seg = v.cuando === "f" ? v.fecha : v.cuando !== "" && v.cuando != null ? hoyLocal(+v.cuando) : null;
      await comando("nota_agregar", { p_entidad: ent, p_entidad_id: id, p_texto: v.texto, p_firma: firma(), p_seguimiento: seg, p_responsable: seg ? v.resp : null }, k);
      return seg ? `Listo. El ${fecha(seg)} le aparece a ${v.resp} en Hoy y en la Agenda.` : "Nota guardada."; } });
}

const enVentaFolio = (folio) => { const u = (datosP().unidades || []).find((x) => x.folio === folio); return !!(u && (u.publicacion === "published" || rcDe(u.id).en_sitio)); };
// Tarjetas con muchas acciones: las 3 primeras y WhatsApp a la vista, el resto en «Más».
// ---- Propuesta para el comprador -------------------------------------------
let fotosSitio = null;
async function fotoPublica(folio) {
  try {
    if (!fotosSitio) { fotosSitio = {};
      const a = await fetch("/feeds/inventario.json", { cache: "no-store" }).then((r) => r.ok ? r.json() : {}).catch(() => ({}));
      (a.unidades || []).forEach((u) => { if (u.fotos && u.fotos[0]) fotosSitio[u.folio] = u.fotos[0]; });
      const b = await fetch("https://ybnkmqvrawbgpimtsese.supabase.co/functions/v1/gx-sitio").then((r) => r.ok ? r.json() : {}).catch(() => ({}));
      (b.unidades || []).forEach((u) => { if (u.fotos && u.fotos[0] && !fotosSitio[u.folio]) fotosSitio[u.folio] = u.fotos[0]; }); }
    return fotosSitio[folio] || "";
  } catch (e) { return ""; }
}
async function propuesta(leadId) {
  const v = buscar("visitas", leadId) || {}, D = datosP(), u = (D.unidades || []).find((x) => x.folio === v.unidad) || {}, r = u.id ? rcDe(u.id) : {};
  const precio = u.precio_lista || (r.en_sitio || {}).precio, foto = await fotoPublica(u.folio), po = D.politica || {};
  const fam = FAMILIA[u.familia] || "", puntos = { telescopic: 62, rough_terrain: 62, titan: 62, articulated_hiab: 61, carry_deck: 59 }[u.familia] || 62;
  const url = r.en_sitio && r.en_sitio.ruta ? "gruaxpert.com.mx" + r.en_sitio.ruta : u.folio && r.marca ? `gruaxpert.com.mx/gruas/${slugSitio(r.marca, r.modelo, r.anio, u.folio)}/` : "gruaxpert.com.mx/gruas/";
  const dato = (k, x) => x ? `<div><small>${k}</small><b>${esc(String(x))}</b></div>` : "";
  const quien = v.contacto || v.cliente || "", vence = hoyLocal(15);
  const html = `${docCab("Propuesta", `Folio ${u.folio || v.unidad || ""} · ${fecha(hoyLocal())}`)}
    <p class="doc-lead">Para <b>${esc(quien)}</b>${v.empresa && v.empresa !== quien ? ` · ${esc(v.empresa)}` : ""}</p>
    ${foto ? `<img class="pr-foto" src="${esc(foto)}" alt="${esc(u.nombre || "")}">` : ""}
    <div class="doc-caja"><h2>${esc(u.nombre || v.nombre_unidad || "")}</h2><div class="doc-datos">${dato("Tipo", fam)}${dato("Año", r.anio)}${dato("Capacidad", (r.capacidad_t || u.capacidad_t) ? +(r.capacidad_t || u.capacidad_t) + " t" : "")}
      ${dato("Horómetro", (r.horometro || u.horometro) ? new Intl.NumberFormat("es-MX").format(r.horometro || u.horometro) + " h" : "")}${dato("Está en", u.ciudad || r.ciudad)}</div></div>
    <div class="doc-neto"><small>Precio</small><b>${precio ? mxn(precio) : "Por confirmar"}</b><span>Más IVA si requieres factura. El traslado se cotiza aparte.</span></div>
    <h3>El precio incluye</h3><ul class="doc-pasos"><li><b>Revisión en sitio de ${puntos} puntos</b>, con reporte por escrito, fotos y video.</li><li><b>Papeles en regla:</b> factura, número de serie cotejado y sin gravámenes.</li>
      <li><b>30 días de garantía</b> en motor, transmisión e hidráulico principal.</li><li><b>Entrega con expediente:</b> contrato, factura a tu nombre y el historial de la unidad.</li></ul>
    <h3>Cómo sigue</h3><ol class="doc-pasos"><li><b>Mírala trabajar</b>, en persona con tu operador o por videollamada en vivo. Sin costo.</li>
      <li><b>Apártala si quieres</b> con el 2 % (mínimo $30,000). Es opcional y se devuelve completo.</li><li><b>Inspección especializada</b> antes de pagar, a nuestro costo.</li>
      <li><b>Pagas y la recibes</b> el mismo día, todo por contrato y transferencia a cuentas de Marin Crane Xperts S.A. de C.V.</li></ol>
    <p class="doc-nota">Precio vigente hasta el ${fecha(vence)}, salvo venta previa. Ficha completa: ${esc(url)}</p>${docPie}`;
  documento("Propuesta", html);
}

// ---- Lista para publicar ------------------------------------------------------
function listaPublicar(u, rr, id) {
  if (!u || ["published", "reserved", "sold"].includes(u.publicacion) || (rr && rr.estado !== "aceptada") || (rr && rr.en_sitio)) return "";
  const fotos = (u.fotos_ficha || []).length, rev = !!(u.inspeccion_vigente_hasta || (u.revision && u.revision.estado === "approved"));
  const B = (acc, t) => `<button class="btn btn-cl btn-sm" data-accion="${acc}" data-id="${id}">${t}</button>`;
  const it = [
    [!rr || !sinVendedor(rr), "Vendedor registrado", "Nombre, WhatsApp y empresa.", rr ? B("vendedor", "Registrar") : ""],
    [!rr || !!(rr.neto_acordado || rr.neto_pedido), "Neto del vendedor", "Lo que recibe, sin IVA.", rr ? B("vendedor", "Escribir") : ""],
    [!!u.precio_lista, "Precio autorizado", "Arriba del mínimo, o con excepción de Dirección.", B(rr ? "rc_precio" : "precio", "Autorizar")],
    [fotos >= 6, `Fotos de la ficha (${fotos} de 6)`, "Frente, costados, pluma, cabina y placa de serie; la primera es la portada.", B("fotos_ficha", fotos ? "Agregar" : "Subir")],
    [!u.documentos_pendientes, "Documentos", u.documentos_pendientes ? `Faltan ${u.documentos_pendientes}; se revisan abajo.` : "Completos.", ""],
    [rev, "Revisión en sitio", rev ? "Aprobada." : "Con el protocolo de su tipo.", u.puede_programar && !u.revision ? B("programar", "Programar") : ""],
    [!!u.solicitud, "Pedir la publicación", u.solicitud ? "Pedida; la aprueba Dirección." : "Cuando lo de arriba esté listo.", u.puede_pedir ? B("pub_pedir", "Pedir") : ""]];
  const ok = it.filter((x) => x[0]).length;
  return `<div class="blq"><h4>Lista para publicar <span class="lp-n">${ok} de ${it.length}</span></h4><div class="lp">${it.map(([si, t, s, b]) =>
    `<div class="lp-i${si ? " si" : ""}"><span class="lp-c" aria-label="${si ? "Listo" : "Falta"}"></span><div class="t"><b>${t}</b><small>${esc(s)}</small></div>${si ? "" : b}</div>`).join("")}</div></div>`;
}

// ---- Fotos: tamaño y luz al subirlas -----------------------------------------
async function revisarFoto(f) {
  try {
    if (!/^image\//.test(f.type)) return "";
    const img = await createImageBitmap(f), lado = Math.max(img.width, img.height);
    const c = document.createElement("canvas"); c.width = 48; c.height = 48; const x = c.getContext("2d"); x.drawImage(img, 0, 0, 48, 48);
    const px = x.getImageData(0, 0, 48, 48).data; let s = 0; for (let i = 0; i < px.length; i += 4) s += 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
    const luz = s / (px.length / 4), p = [];
    if (lado < 1200) p.push("es chica"); if (luz < 55) p.push("está muy oscura"); else if (luz > 230) p.push("está muy clara");
    return p.length ? `«${f.name}» ${p.join(" y ")}` : "";
  } catch (e) { return ""; }
}

// ---- Dinero -----------------------------------------------------------------
function seccionDinero(d, oc) {
  const ops = d.operaciones || [], viva = (o) => !["post_sale", "cancelled", "lost"].includes(o.estado), mes = hoyLocal().slice(0, 7), act = ops.filter(viva), suma = (xs, f) => xs.reduce((a, o) => a + (+f(o) || 0), 0), falta = (o) => Math.max(0, (+o.monto || 0) - (+o.recibido || 0));
  const resg = suma(ops, (o) => o.dinero_en_resguardo), PR = Object.fromEntries(pronosticoDe(d).filter((x) => x.op).map((x) => [x.id, x])), sale = [];
  // Lo que hay que regresar o soltar, por fecha. Lo que falta por cobrar ya está en la lista.
  ops.forEach((o) => { const dev = +o.apartado_por_liquidar || 0;
    if (dev && (o.entregada || ["cancelled", "lost"].includes(o.estado))) { const f = o.entregada ? hoyLocalDe(new Date(new Date(o.entregada).getTime() + 7 * 864e5)) : hoyLocal(); sale.push({ f, t: "Devolver el apartado", s: `${o.folio}, ${o.comprador || ""}`, m: mxn(dev), id: o.id }); }
    if (o.estado === "post_sale" && o.entregada) { const f = hoyLocalDe(new Date(new Date(o.entregada).getTime() + 60 * 864e5)); if (f >= hoyLocal(-30)) sale.push({ f, t: "Liberar la retención del vendedor", s: `${o.folio}, si se le retuvo`, m: "", id: o.id }); } });
  sale.sort((a, b) => a.f < b.f ? -1 : 1);
  const fs = ops.filter((o) => !["cancelled", "lost"].includes(o.estado)).sort((a, b) => viva(b) - viva(a)).map((o) => { const real = o.margen != null, g = real ? +o.margen : +o.margen_esperado || 0, dif = real && o.margen_esperado != null ? +o.margen - +o.margen_esperado : 0, p = PR[o.id], co = o.monto ? Math.min(100, Math.round((+o.recibido || 0) / o.monto * 100)) : 0;
    return renglon({ k: o.id, ir: `data-accion="expediente" data-id="${o.id}"`, g: gi(uDe(d, o).familia), t: nomG(o.nombre_unidad || o.folio), s: lin([fol(o.folio), esc(o.comprador || "")]), c: [cel("", barrita(co), `${mxnCorto(o.recibido || 0)} de ${mxnCorto(o.monto)}`), cel("", falta(o) ? mxn(falta(o)) : est("Cobrado", "v"), p ? `${p.prob} % seguro, ${fecha(p.fecha).replace(/ \d{4}$/, "")}` : ""), cel("", mxn(o.pagado_vendedor || 0), +o.dinero_en_resguardo ? `${mxnCorto(o.dinero_en_resguardo)} en resguardo` : "", "c-l"), cel("", mxn(g), real ? (Math.abs(dif) >= 1 ? `<span class="${dif < 0 ? "neg" : "pos"}">${mxnCorto(Math.abs(dif))} ${dif < 0 ? "abajo" : "arriba"}</span>` : "ya ganada") : "esperada", "c-p")],
      acc: viva(o) && p ? B3("pronostico", o.id, "Fecha", false).replace("btn-cl", "btn-yl") : "" }); }).join("");
  return sec1("dinero", oc, tabM({ id: "dinero", l: "Por cobrar", n: mxnCorto(suma(act, falta)), em: `en ${pl(act.length, "venta")}`, acc: bM("exportar", "i-recibo", "Excel", 0, "operaciones"), t: [{ l: "Cobrado", n: mxnCorto(suma(act, (o) => o.recibido)) }, { l: "En resguardo", n: mxnCorto(resg), s: "Es de los clientes hasta que se libera" }, { l: "Por ganar", n: mxnCorto(suma(act, (o) => o.margen_esperado)) }, { l: "Ganado este mes", n: mxnCorto(suma(ops.filter((o) => o.estado === "post_sale" && String(o.cerrada || "").slice(0, 7) === mes), (o) => o.margen)) }] }),
    fs ? `${listaL("din", ["Operación", "Cobro", "Falta por cobrar", "-Pagado al vendedor", ">Ganancia"], fs, "")}<div class="din-g">${cajaCobrar(d)}<div class="caja"><h3>Por devolver o liberar</h3>${sale.length ? sale.map((x) => `<button type="button" class="sem-e" data-accion="expediente" data-id="${x.id}"><b>${fecha(x.f).replace(/ \d{4}$/, "")}</b><span>${esc(x.t)}<small>${esc(x.s)}</small></span>${x.m ? `<em>${x.m}</em>` : ""}</button>`).join("") : `<p class="sub3">Nada pendiente. Todo pago entra y sale por transferencia, a nombre de las partes.</p>`}</div></div>`
      : vacioL("Sin dinero en movimiento", "Cuando se abra una venta, aquí ves cuánto falta por cobrar, qué está en resguardo y cuánto se gana."));
}

// ---- Mensajes de WhatsApp editables (Ajustes) --------------------------------
function cajaPlantillas(d) {
  const cam = d.plantillas || {};
  return `<div class="caja"><h3>Los textos que salen al tocar «WhatsApp»</h3>${Object.keys(MSJ_ORIG).map((k) => `<div class="aj-f"><div class="t"><b>${esc(MSJ_NOMBRE[k] || k)}${cam[k] ? ` ${est("Cambiado", "a")}` : ""}</b><small class="una">${esc(String(MSJ[k]).replace(/\s+/g, " "))}</small></div><button class="btn btn-cl btn-sm" data-accion="plantilla" data-id="${k}">Editar</button></div>`).join("")}</div>`;
}

Object.assign(ACCIONES, {
  nota: (id, el) => hojaSeguimiento(el.dataset.ent, id, "Agregar nota", `Qué se habló, qué se acordó o qué falta. Queda en la bitácora a nombre de <b>${esc(firma())}</b>.`, false),
  sig_paso: (id, el) => hojaSeguimiento(el.dataset.ent || "interesado", id, "Siguiente paso", "Qué sigue con este interesado, cuándo y quién lo hace. Le aparece en Hoy y en la Agenda ese día.", true),
  ver_sinpaso: () => { (vista.filtros = vista.filtros || {}).interesados = "sinpaso"; (vista.todos = vista.todos || {}).interesados = true; irA("interesados"); },
  propuesta: (id) => propuesta(id),
  ag_mios: (id) => { vista.agMios = id === "1"; document.body.classList.add("navegando"); pintar(ultimo); },
  plantilla: (k) => hoja({ titulo: MSJ_NOMBRE[k] || k, nota: "Usa *asteriscos* para negritas de WhatsApp. Si lo dejas vacío, regresa el texto original.",
    campos: [{ nombre: "t", etiqueta: "Mensaje", tipo: "texto_largo", valor: MSJ[k] }],
    boton: "Guardar", enviar: async (v, kk) => { const t = String(v.t || "").trim();
      await comando("plantilla_guardar", { p_clave: k, p_texto: t === MSJ_ORIG[k] ? "" : t }, kk); return t && t !== MSJ_ORIG[k] ? "Mensaje guardado." : "Regresó al original."; } }),
});
ACC_PALETA.splice(4, 0, ["Ver el dinero", "#dinero"]);

// ===== Deploy 108: otra ronda (30 nov 2026) ===============================
// ¿A quién se la ofrezco?, catálogo en PDF, contestar en un toque, pegar un
// chat de WhatsApp, ficha del cliente y duplicados, referencias de mercado,
// panel como app, exportar a Excel y meta del mes.
const digitos = (t) => String(t || "").replace(/\D/g, "").slice(-10);
const urlSitio = (u) => { const r = rcDe(u.id); return r.en_sitio && r.en_sitio.ruta ? "https://gruaxpert.com.mx" + r.en_sitio.ruta
  : r.marca ? `https://gruaxpert.com.mx/gruas/${slugSitio(r.marca, r.modelo, r.anio, u.folio)}/` : "https://gruaxpert.com.mx/gruas/"; };
const enVentaU = (u) => u && (u.publicacion === "published" || (rcDe(u.id).en_sitio && !u.publicacion));
const ganchosH = [];

// ---- 1. ¿A quién se la ofrezco? -------------------------------------------
function candidatos(u, d) {
  const cap = +(u.capacidad_t || 0), fam = (x) => ((d.unidades || []).find((y) => y.folio === x) || {}).familia, vistos = new Set(), out = [];
  const add = (nombre, tel, porque) => { const t = digitos(tel); if (t.length < 10 || vistos.has(t)) return; vistos.add(t); out.push({ nombre, tel: t, porque }); };
  (d.visitas || []).filter((v) => v.unidad !== u.folio && v.estado_interesado !== "converted" && v.telefono).forEach((v) => {
    const fu = (d.unidades || []).find((y) => y.folio === v.unidad) || {};
    if (fu.familia !== u.familia) return;
    if (cap && fu.capacidad_t && (+fu.capacidad_t < cap * 0.5 || +fu.capacidad_t > cap * 1.6)) return;
    add(v.contacto || v.cliente, v.telefono, `Preguntó por la ${v.nombre_unidad || "otra grúa"} ${hace(v.creado)}`); });
  buscabanAsi(u, d).forEach((x) => add(x.nombre, x.telefono, `Buscaba: ${[FAMILIA[(x.busca || {}).familia], (x.busca || {}).capacidad ? x.busca.capacidad + " t" : ""].filter(Boolean).join(" · ") || "una grúa"} · ${hace(x.recibida)}`));
  (d.bandeja || []).filter((x) => !x.spam && x.tipo !== "sell_crane" && x.telefono && fam(x.unidad) === u.familia).forEach((x) => add(x.nombre, x.telefono, `Escribió por otra ${FAMILIA[u.familia] || "grúa"} ${hace(x.recibida)}`));
  return out;
}
function ofrecer(id) {
  const d = datosP(), u = (d.unidades || []).find((x) => x.id === id) || {}, cs = candidatos(u, d), url = urlSitio(u);
  const precio = u.precio_lista || (rcDe(u.id).en_sitio || {}).precio, clave = (t) => `gx_ofrecido_${u.id}_${t}`;
  const ya = (t) => { try { return !!localStorage.getItem(clave(t)); } catch (e) { return false; } };
  const msj = (n) => `Hola ${primerNombre(n) || ""} 👋 Te escribimos de *GrúaXpert*. Acaba de entrar una *${u.nombre}*${u.ciudad ? ` en ${u.ciudad}` : ""}${precio ? `, a *${mxn(precio)}*` : ""}, con revisión en sitio y 30 días de garantía.\n\nPensamos en ti por lo que nos preguntaste. ¿Te mando fotos o agendamos para que la veas trabajar?\n\n${url}`;
  const f = document.createElement("div"); f.className = "hoja-fondo";
  f.innerHTML = `<div class="hoja aparece"><h3>¿A quién se la ofrezco?</h3><p class="nota">${esc(u.nombre || "")}. Gente que preguntó por una grúa de este tipo y capacidad, o que la buscaba. Toca «Mandar» y se abre WhatsApp con el mensaje listo; queda marcada en este dispositivo.</p>
    ${cs.length ? `<div class="lista3">${cs.map((c) => `<div class="fila3"><span class="tl i"><svg><use href="#i-persona"/></svg></span><div class="t"><b>${esc(c.nombre || c.tel)}</b><small>${esc(c.porque)}</small></div>
      <div class="r">${ya(c.tel) ? `<span class="chip ok">Ya se le mandó</span>` : ""}<a class="btn ${ya(c.tel) ? "btn-cl" : "btn-yl"} btn-sm" data-tel="${c.tel}" href="${esc(wa(c.tel, msj(c.nombre)))}" target="_blank" rel="noopener"><svg><use href="#i-wa"/></svg>Mandar</a></div></div>`).join("")}</div>`
      : `<div class="al-dia"><b>Todavía nadie</b>Cuando alguien pregunte por una grúa de este tipo o registres una búsqueda parecida, aparece aquí.</div>`}
    <div class="pie"><button type="button" class="btn btn-cl" data-cerrar>Cerrar</button></div></div>`;
  document.body.appendChild(f);
  f.addEventListener("click", (e) => { if (e.target === f || e.target.closest("[data-cerrar]")) return f.remove();
    const a = e.target.closest("[data-tel]"); if (a) { try { localStorage.setItem(clave(a.dataset.tel), "1"); } catch (x) {} a.classList.replace("btn-yl", "btn-cl"); } });
}

// ---- 2. Catálogo del mes en PDF -----------------------------------------------
async function catalogo() {
  const d = datosP(), us = (d.unidades || []).filter(enVentaU);
  if (!us.length) return avisar("No hay grúas a la venta todavía.");
  const fotos = await Promise.all(us.map((u) => fotoPublica(u.folio)));
  const mes = new Date().toLocaleDateString("es-MX", { month: "long", year: "numeric" });
  const html = `${docCab("Grúas a la venta", `Catálogo de ${mes}`)}<p class="doc-lead">Con revisión en sitio, papeles en regla y 30 días de garantía. Precio más IVA si requieres factura; el traslado se cotiza aparte.</p>
    <div class="cat-pdf">${us.map((u, i) => { const r = rcDe(u.id), precio = u.precio_lista || (r.en_sitio || {}).precio;
      return `<div class="cat-u">${fotos[i] ? `<img src="${esc(fotos[i])}" alt="">` : `<span class="cat-sin">${ilu(u.familia)}</span>`}<div class="cat-t"><small>${esc(FAMILIA[u.familia] || "")}${u.capacidad_t ? " · " + +u.capacidad_t + " t" : ""}${u.ciudad ? " · " + esc(u.ciudad) : ""}</small>
        <b>${esc(u.nombre)}</b><span class="cat-p">${precio ? mxn(precio) : ""}</span><span class="cat-l">${esc(urlSitio(u).replace("https://", ""))}</span></div></div>`; }).join("")}</div>
    <p class="doc-nota">Precios vigentes al ${fecha(hoyLocal())}, salvo venta previa. Pregunta por cualquiera por WhatsApp y te la mostramos trabajando.</p>${docPie}`;
  documento("Catálogo", html);
}

// ---- 3. Contestar en un toque ----------------------------------------------------
const escribir0 = ACCIONES.escribir;
ACCIONES.escribir = (id, el) => {
  escribir0(id, el);
  if (!el || el.dataset.ctx !== "solicitud") return;
  const x = (datosP().bandeja || []).find((b) => b.id === id) || {};
  if (x.atendida || x.tipo === "sell_crane") return;
  const f = [...document.querySelectorAll(".hoja-fondo")].pop(); if (!f) return;
  let hecho = false;
  const n = f.querySelector(".nota"); if (n) n.insertAdjacentHTML("beforeend", " Al mandarlo, la solicitud queda contestada.");
  f.addEventListener("click", (e) => {
    const a = e.target.closest('a[href*="wa.me"]'); if (!a || hecho) return; hecho = true;
    const t = (a.closest(".msj") && a.closest(".msj").querySelector("b") || {}).textContent || "mensaje";
    comando("marcar_atendida", { p_submission_id: id, p_nota: `Se le escribió por WhatsApp: ${t}.` }, llaveNueva())
      .then(() => { x.atendida = true; avisar("Contestada: salió de pendientes."); }).catch((err) => { hecho = false; avisar(err.message); });
  });
};

// ---- 4. Pegar un chat de WhatsApp -----------------------------------------------
const FAM_RE = [["titan", /tit[aá]n/i], ["articulated_hiab", /articulad|hiab|palfinger|fassi|effer|pk\s?\d/i], ["carry_deck", /carry\s?deck|broderson|shuttlelift/i],
  ["rough_terrain", /todo\s?terreno|\brt\s?\d|rough/i], ["telescopic", /telesc[oó]pic|sobre cami[oó]n|national crane|manitex|terex bt/i]];
function leerChat(t) {
  const lineas = String(t).split(/\n/), equipo = /gr[uú]axpert|mar[ií]n gr[uú]as|magdely|katia|diego|brandon/i, nombres = {};
  lineas.forEach((l) => { const m = l.match(/^\[?[\d/.,\s:apm]+\]?\s*-?\s*([^:]{2,40}):\s/i); if (m && !equipo.test(m[1])) nombres[m[1].trim()] = (nombres[m[1].trim()] || 0) + 1; });
  const nombre = Object.entries(nombres).sort((a, b) => b[1] - a[1]).map((x) => x[0]).find((x) => !/^\+?\d[\d\s]+$/.test(x)) || "";
  const tel = (String(t).match(/(?:\+?52\s?1?\s?)?\(?\d{2,3}\)?[\s.-]?\d{3,4}[\s.-]?\d{4}/) || [""])[0];
  const familia = (FAM_RE.find(([, re]) => re.test(t)) || [""])[0];
  const cap = (String(t).match(/(\d{1,3}(?:[.,]\d)?)\s*(?:t\b|ton\b|tons\b|toneladas)/i) || [])[1];
  const vende = /\b(vendo|la vendo|quiero vender|vender mi|se vende)\b/i.test(t), D = datosP();
  const unidad = (D.unidades || []).find((u) => enVentaU(u) && (String(t).includes(u.folio) || (u.nombre && String(t).toLowerCase().includes(u.nombre.split(" ").slice(0, 2).join(" ").toLowerCase()))));
  return { nombre, tel: digitos(tel), familia, cap: cap ? cap.replace(",", ".") : "", vende, unidad: unidad && unidad.folio, texto: String(t).trim().slice(0, 1800) };
}
function llenar(valores) { const f = ultimaHoja(), x = f && f.querySelector("form"); if (x) { ponForm(x, valores); const b = x.querySelector(".borr"); if (b) b.remove(); } }
function pegarChat() {
  hoja({ titulo: "Pegar un chat de WhatsApp", nota: "Pega el chat o el mensaje del cliente. Saco nombre, teléfono, tipo de grúa y capacidad, y abro el registro que toca ya lleno para que lo revises.",
    campos: [{ nombre: "t", etiqueta: "Chat o mensaje", tipo: "texto_largo", requerido: true }, { nombre: "tel", etiqueta: "Su WhatsApp, si no viene en el texto", tipo: "tel" }],
    boton: "Leer", enviar: async (v) => {
      const r = leerChat(v.t); r.tel = r.tel || digitos(v.tel);
      setTimeout(() => {
        if (r.vende) { ACCIONES.recibir(); llenar({ p_vendedor_nombre: r.nombre, p_vendedor_telefono: r.tel, p_familia: r.familia, p_capacidad_t: r.cap, p_nota: r.texto }); }
        else if (r.unidad) { ACCIONES.contacto(); llenar({ p_nombre: r.nombre, p_telefono: r.tel, p_unidad_folio: r.unidad, p_nota: r.texto }); }
        else { ACCIONES.busqueda(); llenar({ p_nombre: r.nombre, p_telefono: r.tel, p_familia: r.familia, p_capacidad: r.cap, p_nota: r.texto }); }
      }, 60);
      return r.vende ? "Quiere vender: revisa y completa la recepción." : r.unidad ? "Pregunta por una grúa nuestra: revisa el contacto." : "Busca una grúa: revisa la búsqueda.";
    } });
}

// ---- 5. Ficha del cliente y duplicados -------------------------------------------
function personas(d) {
  const P = {};
  const de = (tel, nombre, empresa) => { const t = digitos(tel); if (t.length < 10) return null; P[t] = P[t] || { tel: t, nombres: new Set(), empresas: new Set(), sol: [], vis: [], cer: [], of: [], op: [], cot: [], rfc: "" };
    if (nombre) P[t].nombres.add(nombre); if (empresa) P[t].empresas.add(empresa); return P[t]; };
  const suyas = (p, id) => (d.ofertas || []).filter((o) => o.lead_id === id).forEach((o) => { p.of.push(o); const op = (d.operaciones || []).find((x) => x.id === o.operacion_id); if (op && !p.op.includes(op)) p.op.push(op); });
  (d.visitas || []).forEach((v) => { const p = de(v.telefono, v.contacto || v.cliente, v.empresa || v.cliente); if (!p) return; p.vis.push(v); if (v.rfc) p.rfc = v.rfc; suyas(p, v.id); });
  (d.cerrados || []).forEach((v) => { const p = de(v.telefono, v.contacto || v.cliente, v.empresa); if (p) { p.cer.push(v); suyas(p, v.id); } });
  (d.bandeja || []).filter((x) => !x.spam).forEach((x) => { const p = de(x.telefono, x.nombre, x.empresa); if (p) p.sol.push(x); });
  (d.cotizaciones || []).forEach((c) => { const k = c.cliente || {}, p = de(k.telefono, k.nombre, k.empresa); if (p) p.cot.push(c); });
  return P;
}
// Todo lo de un cliente en una hoja, para cuando llama: cada renglón abre lo suyo
function fichaCliente(tel) {
  const d = datosP(), p = personas(d)[digitos(tel)];
  if (!p) return avisar("No encontré a nadie con ese teléfono.");
  const ids = new Set(p.sol.concat(p.vis, p.cer, p.cot).map((x) => x.id)), ns = (d.notas || []).filter((n) => ids.has(n.entidad_id)), v0 = p.vis.find((v) => v.estado_interesado !== "converted") || p.vis[0];
  const nom = [...p.nombres][0] || p.tel, emp = [...p.empresas].filter((e) => e !== nom)[0];
  const bloque = (t, xs, f) => xs.length ? `<h3 class="al3-h">${t}</h3><div class="lista3">${xs.map(f).join("")}</div>` : "", ir = (o, k, id) => `<button type="button" class="fila3 va" data-k="${k}" data-id="${esc(id)}"><span class="tl"><svg><use href="#${o.ic}"/></svg></span><span class="t"><b>${esc(o.t)}</b>${o.s ? `<small>${esc(o.s)}</small>` : ""}</span><svg class="ch"><use href="#i-chev"/></svg></button>`;
  const { h, cerrar } = hojaLibre(`<h3>${esc(nom)}</h3><p class="nota">${[emp, p.rfc ? "RFC " + p.rfc : "", tel2(p.tel)].filter(Boolean).map(esc).join(", ")}${p.nombres.size > 1 ? `. También como ${[...p.nombres].slice(1).map(esc).join(", ")}` : ""}</p>
    <div class="acciones" style="margin:12px 0 6px"><a class="btn btn-wa btn-sm" href="${esc(wa(p.tel, ""))}" target="_blank" rel="noopener"><svg><use href="#i-wa"/></svg>WhatsApp</a><a class="btn btn-cl btn-sm" href="tel:+52${p.tel}">Llamar</a>
      ${v0 ? `<button class="btn btn-cl btn-sm" data-h="sig_paso">Poner siguiente paso</button>` : ""}<button class="btn btn-cl btn-sm" data-h="otra">Pregunta por otra grúa</button>${v0 && v0.estado_interesado !== "converted" ? `<button class="btn btn-cl btn-sm" data-h="int_datos">Corregir datos</button>` : ""}</div>
    ${bloque("Grúas por las que preguntó", p.vis, (v) => ir({ ic: "i-persona", t: v.nombre_unidad || "Falta saber cuál grúa", s: [v.estado_interesado === "converted" ? "Compró" : v.estado ? estadoVisita(v.estado) : "Preguntó", v.agendada ? fecha(v.agendada, true) : "", hace(v.creado)].filter(Boolean).join(", ") }, v.estado_interesado === "converted" ? "" : "interesados", v.id))}
    ${bloque("Ventas", p.op, (o) => ir({ ic: "i-recibo", t: o.nombre_unidad, s: `${o.folio}, ${estadoOp(o.estado).toLowerCase()}, ${mxn(o.monto)}` }, "expediente", o.id))}
    ${bloque("Ofertas", p.of, (o) => ir({ ic: "i-etiqueta", t: `${mxn(o.monto)} por ${o.nombre_unidad}`, s: `${estadoOferta(o)}, ${fecha(o.recibida)}` }, "ofertas", o.id))}
    ${bloque("Cotizaciones", p.cot, (c) => ir({ ic: "i-recibo", t: `${c.folio}, ${((c.opciones || [])[0] || {}).titulo || ""}`, s: c.estado === "vigente" ? (c.vistas ? `La abrió ${pl(c.vistas, "vez", "veces")}` : "No la ha abierto") : mayus(c.estado) }, "cotizaciones", c.id))}
    ${bloque("Solicitudes", p.sol, (x) => ir({ ic: "i-bandeja", t: `${TIPO[x.tipo] || "Solicitud"}${x.atendida ? "" : ", sin contestar"}`, s: `${hace(x.recibida)}. ${String(x.mensaje || "").slice(0, 90)}` }, "bandeja", x.id))}
    ${bloque("Cerrados", p.cer, (v) => ir({ ic: "i-persona", t: v.nombre_unidad || "Sin grúa elegida", s: `${v.motivo}, ${hace(v.fecha)}` }, "interesados", v.id))}
    ${bloque("Notas", ns, (n) => fila3({ ic: "i-reloj", t: n.texto.slice(0, 120), s: `${n.firma || ""}, ${fecha(n.creada)}${n.seguimiento && !n.hecho ? ". Pendiente para el " + fecha(n.seguimiento) : ""}` }))}
    <div class="pie"><button type="button" class="btn btn-cl" data-cerrar>Cerrar</button></div>`, true);
  h.addEventListener("click", (e) => {
    const r = e.target.closest("[data-k]"), b = e.target.closest("[data-h]");
    if (r && r.dataset.k) { document.querySelectorAll(".hoja-fondo").forEach((x) => { if (!x.querySelector("form")) x.remove(); }); if (ultimaHoja()) return avisar("Primero termina o descarta lo que estás escribiendo."); return r.dataset.k === "expediente" ? ACCIONES.expediente(r.dataset.id) : irA(r.dataset.k, r.dataset.id); }
    if (!b) return; cerrar();
    if (b.dataset.h === "otra") return hojaContacto({ p_nombre: nom, p_telefono: p.tel, p_empresa: emp }); ACCIONES[b.dataset.h](v0.id, { dataset: { ent: "interesado" } }); });
}
// Después de pintar: «Ya escribió antes» y botón de ficha en solicitudes e interesados.
function marcarClientes() {
  const d = datosP(); if (!d.bandeja) return;
  const P = personas(d), veces = (t) => { const p = P[digitos(t)]; return p ? vecesDe(p) : 0; };
  document.querySelectorAll('[data-panel="bandeja"] article[data-key], [data-panel="interesados"] article[data-key]').forEach((a) => {
    if (a.dataset.cli) return; a.dataset.cli = "1";
    const x = (d.bandeja || []).find((b) => b.id === a.dataset.key) || (d.visitas || []).find((v) => v.id === a.dataset.key); if (!x || !x.telefono) return;
    const n = veces(x.telefono), ac = a.querySelector(".lr-x>.acciones"); if (ac) ac.insertAdjacentHTML("beforeend", `<button type="button" class="btn btn-cl btn-sm" data-cliente="${digitos(x.telefono)}">Su ficha${n > 1 ? `, escribió ${n} veces` : ""}</button>`);
  });
}
new MutationObserver(() => queueMicrotask(marcarClientes)).observe(document.getElementById("contenido"), { childList: true });
document.addEventListener("click", (e) => { const c = e.target.closest("[data-cliente]"), q = e.target.closest("a,button"); if (c && (!q || q === c || !c.contains(q))) { e.stopPropagation(); fichaCliente(c.dataset.cliente); } }, true);

// ---- 6. Referencias de mercado ------------------------------------------------------
function cajaReferencias(u, id) {
  if (!u || u.publicacion === "sold") return "";
  const rs = (datosP().referencias || []).filter((r) => r.asset_id === id), precio = u.precio_lista || (rcDe(id).en_sitio || {}).precio;
  const prom = rs.length ? rs.reduce((a, r) => a + +r.precio, 0) / rs.length : 0, dif = prom && precio ? (precio - prom) / prom * 100 : null;
  return `<div class="blq"><h4>Precio de mercado ${rs.length ? `<span class="lp-n">${rs.length} referencia${rs.length > 1 ? "s" : ""}</span>` : ""}</h4>
    ${rs.length ? `<div class="ref-res"><div><small>Promedio de lo visto</small><b>${mxn(prom)}</b></div><div><small>Nuestro precio</small><b>${precio ? mxn(precio) : "—"}</b></div>
      <div><small>Diferencia</small><b class="${dif > 0 ? "neg" : "pos"}">${dif == null ? "—" : (dif > 0 ? "+" : "") + Math.round(dif) + " %"}</b></div></div>
      <div class="lista3">${rs.map((r) => fila3({ ic: "i-etiqueta", t: `${mxn(r.precio)} · ${r.fuente}`, s: [r.descripcion, r.anio, r.horometro ? new Intl.NumberFormat("es-MX").format(r.horometro) + " h" : "", r.firma, fecha(r.fecha)].filter(Boolean).join(" · "),
        r: `${r.liga ? `<a class="btn btn-cl btn-sm" href="${esc(r.liga)}" target="_blank" rel="noopener">Ver</a>` : ""}<button class="btn btn-cl btn-sm" data-accion="ref_quitar" data-id="${r.id}">Quitar</button>` })).join("")}</div>`
      : `<p class="sin" style="margin-bottom:8px">Anota precios de grúas parecidas que veas en Marketplace, Mercado Libre u otros sitios: sirven para defender el precio con el vendedor y con el comprador.</p>`}
    <div class="acciones"><button class="btn btn-cl btn-sm" data-accion="ref_agregar" data-id="${id}">Agregar referencia</button></div></div>`;
}

// ---- 7. Panel como app (manifiesto e íconos) ---------------------------------------
(function () {
  const h = document.head, add = (tag, at) => { const e = document.createElement(tag); Object.entries(at).forEach(([k, v]) => e.setAttribute(k, v)); h.appendChild(e); };
  if (!h.querySelector('link[rel="manifest"]')) add("link", { rel: "manifest", href: "/panel/manifest.webmanifest" });
  add("meta", { name: "apple-mobile-web-app-capable", content: "yes" }); add("meta", { name: "mobile-web-app-capable", content: "yes" });
  add("meta", { name: "apple-mobile-web-app-title", content: "GrúaXpert" }); add("meta", { name: "apple-mobile-web-app-status-bar-style", content: "default" });
  if (!h.querySelector('link[rel="apple-touch-icon"]')) add("link", { rel: "apple-touch-icon", href: "/assets/img/icono-180.png" });
})();

// ---- 8. Exportar a Excel (CSV que abre Excel) ---------------------------------------
function exportar(que) {
  const d = datosP(), csv = (filas) => "﻿" + filas.map((f) => f.map((c) => { const s = c == null ? "" : String(c); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(",")).join("\r\n");
  const T = {
    inventario: ["inventario", [["Folio", "Grúa", "Tipo", "Capacidad (t)", "Ciudad", "Estado", "Precio de lista", "Neto del vendedor", "Vendedor", "Teléfono", "Origen", "Interesados", "Ofertas", "Documentos pendientes"]]
      .concat((d.unidades || []).map((u) => { const r = rcDe(u.id); return [u.folio, u.nombre, FAMILIA[u.familia] || "", u.capacidad_t, u.ciudad, estadoU(u, r.asset_id ? r : null), u.precio_lista || (r.en_sitio || {}).precio || "",
        r.neto_acordado || r.neto_pedido || "", r.vendedor || "", r.telefono || "", r.origen || "", u.interesados || 0, u.ofertas || 0, u.documentos_pendientes || 0]; }))],
    interesados: ["interesados", [["Cliente", "Contacto", "Empresa", "Teléfono", "RFC", "Grúa", "Folio", "Estado", "Visita", "Canal", "Ofertas", "Registrado"]]
      .concat((d.visitas || []).map((v) => [v.cliente, v.contacto, v.empresa, v.telefono, v.rfc, v.nombre_unidad, v.unidad, v.estado ? estadoVisita(v.estado) : "Interesado", v.agendada ? fecha(v.agendada, true) : "", v.canal, v.ofertas || 0, fecha(v.creado)]))],
    operaciones: ["operaciones", [["Folio", "Grúa", "Comprador", "Estado", "Precio", "Cobrado", "Pagado al vendedor", "En resguardo", "Apartado", "Ganancia esperada", "Ganancia real", "Abierta", "Cerrada", "Entregada", "Garantía hasta", "Antilavado: faltan", "Aviso SAT"]]
      .concat((d.operaciones || []).map((o) => [o.folio, o.nombre_unidad, o.comprador, estadoOp(o.estado), o.monto, o.recibido, o.pagado_vendedor, o.dinero_en_resguardo, o.apartado, o.margen_esperado, o.margen,
        o.abierta ? fecha(o.abierta) : "", o.cerrada ? fecha(o.cerrada) : "", o.entregada ? fecha(o.entregada) : "", o.garantia_hasta ? fecha(o.garantia_hasta) : "", pldFaltan(o), (o.pld || {}).aviso_folio || ""]))],
    solicitudes: ["solicitudes", [["Nombre", "Teléfono", "Tipo", "Mensaje", "Recibida", "Contestada"]]
      .concat((d.bandeja || []).filter((x) => !x.spam).map((x) => [x.nombre, x.telefono, TIPO[x.tipo] || x.tipo, x.mensaje, fecha(x.recibida, true), x.atendida ? "Sí" : "No"]))],
  };
  const [nombre, filas] = T[que], b = new Blob([csv(filas)], { type: "text/csv;charset=utf-8" }), a = document.createElement("a");
  // En la app del teléfono no hay carpeta de descargas a la vista: se comparte (Archivos, correo, WhatsApp).
  if (APP.movil && APP.dentro() && navigator.canShare) { const f = new File([b], `gruaxpert-${nombre}-${hoyLocal()}.csv`, { type: "text/csv" });
    if (navigator.canShare({ files: [f] })) return void navigator.share({ files: [f], title: "GrúaXpert · " + nombre }).catch(() => {}); }
  a.href = URL.createObjectURL(b); a.download = `gruaxpert-${nombre}-${hoyLocal()}.csv`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  avisar(`Listo: ${filas.length - 1} renglones. Se abre en Excel.`);
}

// ---- 9. Meta del mes ------------------------------------------------------------------
function cajaMeta(d) {
  const aj = d.ajustes || {}, mv = +aj.meta_ventas || 0, mg = +aj.meta_ganancia || 0, mes = hoyLocal().slice(0, 7);
  const vendidas = (d.operaciones || []).filter((o) => String(o.cerrada || "").slice(0, 7) === mes && o.estado === "post_sale"), gan = vendidas.reduce((a, o) => a + (+o.margen || 0), 0);
  const nombreMes = new Date().toLocaleDateString("es-MX", { month: "long" }), dia = new Date().getDate(), finMes = new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).getDate();
  if (!mv && !mg) return `<div class="caja"><div class="caja-cab"><div><h3>Meta de ${nombreMes}</h3><p class="sub3">Pon cuántas grúas y cuánta ganancia quieres este mes; aquí ves el avance.</p></div></div><div class="acciones"><button class="btn btn-cl btn-sm" data-accion="metas" data-id="x">Poner la meta</button></div></div>`;
  const barra = (t, v, m, f) => m ? `<div class="meta-f"><div class="meta-t"><span>${t}</span><b>${f(v)} de ${f(m)}</b></div><div class="meta-b"><i style="width:${Math.min(100, Math.round(v / m * 100))}%"></i><em style="left:${Math.round(dia / finMes * 100)}%"></em></div></div>` : "";
  return `<div class="caja"><div class="caja-cab"><div><h3>Meta de ${nombreMes}</h3><p class="sub3">La raya marca dónde deberías ir hoy (día ${dia} de ${finMes}).</p></div><button class="lnk" data-accion="metas" data-id="x">Cambiar</button></div>
    ${barra("Grúas vendidas", vendidas.length, mv, String)}${barra("Ganancia", gan, mg, mxnCorto)}</div>`;
}

// ---- Enganches en el armado y en el expediente ----------------------------------------
Object.assign(ACCIONES, {
  ofrecer: (id) => ofrecer(id),
  catalogo: () => catalogo(),
  pegar: () => pegarChat(),
  cliente: (tel) => fichaCliente(tel),
  exportar: (que) => exportar(que),
  ref_agregar: (id) => hoja({ titulo: "Referencia de mercado", nota: "Una grúa parecida que viste a la venta. Queda en el expediente para comparar el precio.",
    campos: [{ nombre: "p_fuente", etiqueta: "Dónde la viste", tipo: "select", requerido: true, valor: "Marketplace", opciones: ["Marketplace", "Mercado Libre", "Machinery Trader", "Otro sitio", "Un conocido"].map((t) => ({ v: t, t })) },
      { nombre: "p_precio", etiqueta: "Precio que pedían", tipo: "dinero", requerido: true }, { nombre: "p_descripcion", etiqueta: "Cuál era (marca, modelo, ciudad)" },
      { nombre: "p_anio", etiqueta: "Año", tipo: "tel" }, { nombre: "p_horometro", etiqueta: "Horómetro", tipo: "tel" }, { nombre: "p_liga", etiqueta: "Liga del anuncio" }],
    boton: "Guardar", enviar: async (v, k) => { await comando("referencia_agregar", { p_asset_id: id, ...v, p_anio: +v.p_anio || null, p_horometro: +String(v.p_horometro || "").replace(/\D/g, "") || null, p_firma: firma() }, k); return "Referencia guardada."; } }),
  ref_quitar: async (id, el) => { if (el) el.disabled = true; try { await comando("referencia_quitar", { p_referencia_id: id }, llaveNueva()); avisar("Referencia quitada."); await cargar(); } catch (e) { avisar(e.message); if (el) el.disabled = false; } },
  metas: () => { const aj = datosP().ajustes || {}; hoja({ titulo: "Meta del mes", nota: "Grúas vendidas y ganancia que quieres este mes. Pon 0 para no medir una de las dos.",
    campos: [{ nombre: "v", etiqueta: "Grúas vendidas", tipo: "tel", requerido: true, valor: aj.meta_ventas || "0" }, { nombre: "g", etiqueta: "Ganancia, en pesos", tipo: "dinero", valor: +aj.meta_ganancia || "" }],
    boton: "Guardar", enviar: async (v) => { await comando("ajuste_guardar", { p_clave: "meta_ventas", p_valor: String(v.v || "0").replace(/\D/g, "") || "0" }, llaveNueva());
      await comando("ajuste_guardar", { p_clave: "meta_ganancia", p_valor: String(v.g || "0").replace(/\D/g, "") || "0" }, llaveNueva()); return "Meta guardada."; } }); },
});
ACC_PALETA.splice(3, 0, ["Pegar un chat de WhatsApp", "pegar"], ["Catálogo en PDF", "catalogo"]);

// ===== Deploy 109: ventas inteligentes (30 nov 2026) ========================
// A quién ofrecer cada grúa (marcado para todo el equipo), seguimiento
// automático por etapas, lo que vas a cobrar en 60 días, precio sugerido con
// referencias, de qué anuncio llega cada cliente, asistente de IA para
// contestar y para la ficha, y el WhatsApp de GrúaXpert dentro del panel.
const diasDesdeF = (f) => f ? (Date.now() - new Date(f)) / 864e5 : 999;
const demoP = () => demo && !esSitio && window.GX_DEMO;
async function llamarFn(nombre, body) {
  if (demoP()) return demoFn(nombre, body || {});
  const r = await pedir(`${SB}/functions/v1/${nombre}`, { method: "POST",
    headers: { Authorization: "Bearer " + await token(), "Content-Type": "application/json" }, body: JSON.stringify(body || {}) });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401) { guardar(null); throw new Error("Tu sesión terminó. Vuelve a entrar."); }
  if (!r.ok) { const e = new Error(j.mensaje || j.error || "No respondió. Intenta de nuevo."); e.codigo = j.error; throw e; }
  return j.result;
}
// Vista previa: respuestas de ejemplo para mirar las pantallas.
function demoFn(nombre, b) {
  const D = window.GX_DEMO || {}, espera = (x) => new Promise((ok) => setTimeout(() => ok(x), 350));
  if (nombre === "gx-ia" && b.accion === "estado") return espera({ conectada: !!D.ia_conectada });
  if (nombre === "gx-whatsapp" && b.accion === "estado") return espera({ conectado: !!D.wa_conectado });
  if (nombre === "gx-ia" && b.accion === "responder" && D.ia_conectada) return espera({ respuesta: "Hola Roberto 👋 Sí, la *Fassi F515RA 2017* sigue disponible en Querétaro, a *$5,250,000*, con revisión en sitio, papeles en regla y 30 días de garantía.\n\n¿Te mando video trabajándola o agendamos para que la veas en persona o por videollamada?",
    corta: "Sí sigue: Fassi F515RA 2017, $5,250,000. ¿Te mando video o agendamos visita?", temperatura: "caliente", por_que: "Pregunta por una grúa concreta y dice que la necesita este mes.",
    siguiente_paso: "Mandar video y proponer visita esta semana.", grua_folio: "GX-PR-000002", cliente: { nombre: "Ing. Roberto Salas", ciudad: "Monterrey", quiere: "comprar", tipo: "articulada", capacidad_t: "15", para_cuando: "este mes" }, cuidado: ["Preguntó si hay descuento: el precio es firme."] });
  const e = new Error("falta_clave"); e.codigo = "falta_clave"; return Promise.reject(e);
}
const ESTADO_FN = {};
async function estadoFn(nombre) {
  if (ESTADO_FN[nombre] != null) return ESTADO_FN[nombre];
  try { const r = await llamarFn(nombre, { accion: "estado" }); ESTADO_FN[nombre] = !!(r.conectada || r.conectado); } catch (e) { ESTADO_FN[nombre] = false; }
  return ESTADO_FN[nombre];
}
function hojaLibre(html, ancha) {
  const f = document.createElement("div"); f.className = "hoja-fondo";
  f.innerHTML = `<div class="hoja aparece${ancha ? " hoja-ancha" : ""}">${html}</div>`;
  document.body.appendChild(f);
  const tecla = (e) => { if (e.key === "Escape") cerrar(); }, cerrar = () => { f.remove(); document.removeEventListener("keydown", tecla); };
  document.addEventListener("keydown", tecla);
  f.addEventListener("click", (e) => { if (e.target === f || e.target.closest("[data-cerrar]")) cerrar(); });
  return { f, h: f.querySelector(".hoja"), cerrar };
}
const copiar = async (t, el) => { try { await navigator.clipboard.writeText(t); avisar("Copiado."); if (el) { const a = el.textContent; el.textContent = "Copiado"; setTimeout(() => { el.textContent = a; }, 1600); } } catch (e) { avisar("No se pudo copiar."); } };

// ---- 1. A quién ofrecer: marcado para todo el equipo -------------------------
const marcaDe = (d, uid, tel) => (d.marcas || {})[`${uid}:${tel}`] || (() => { try { return localStorage.getItem(`gx_ofrecido_${uid}_${tel}`) ? "ofrecida" : null; } catch (e) { return null; } })();
function porOfrecer(d) {
  return (d.unidades || []).filter(enVentaU).map((u) => ({ u, cs: candidatos(u, d).filter((c) => !marcaDe(d, u.id, c.tel)) })).filter((x) => x.cs.length);
}
async function marcar(uid, tel, estado) {
  const d = datosP(), clave = `${uid}:${tel}`;
  await comando("coincidencia_marcar", { p_clave: clave, p_estado: estado, p_firma: firma() }, llaveNueva());
  d.marcas = Object.assign({}, d.marcas || {}); if (estado === "quitar") delete d.marcas[clave]; else d.marcas[clave] = estado;
}
function ofrecer(id) {
  const d = datosP(), u = (d.unidades || []).find((x) => x.id === id) || {}, cs = candidatos(u, d), url = urlSitio(u);
  const precio = u.precio_lista || (rcDe(u.id).en_sitio || {}).precio;
  const msj = (n) => `Hola ${primerNombre(n) || ""} 👋 Te escribimos de *GrúaXpert*. Tenemos una *${u.nombre}*${u.ciudad ? ` en ${u.ciudad}` : ""}${precio ? `, a *${mxn(precio)}*` : ""}, con revisión en sitio, papeles en regla y 30 días de garantía.\n\nPensamos en ti por lo que nos preguntaste. ¿Te mando fotos o agendamos para que la veas trabajar?\n\n${url}`;
  const fila = (c) => { const m = marcaDe(d, u.id, c.tel);
    return `<div class="fila3" data-fila="${c.tel}"><span class="tl i"><svg><use href="#i-persona"/></svg></span><div class="t"><b>${esc(c.nombre || c.tel)}</b><small>${esc(c.porque)}</small></div>
      <div class="r">${m === "ofrecida" ? `<span class="chip ok">Ya se le ofreció</span>` : m === "descartada" ? `<span class="chip">No le interesa</span>` : ""}
        ${m === "descartada" ? `<button class="btn btn-cl btn-sm" data-quitar="${c.tel}">Volver a mostrar</button>` : `<a class="btn ${m ? "btn-cl" : "btn-yl"} btn-sm" data-tel="${c.tel}" href="${esc(wa(c.tel, msj(c.nombre)))}" target="_blank" rel="noopener"><svg><use href="#i-wa"/></svg>Mandar</a>
        ${m ? "" : `<button class="btn btn-cl btn-sm" data-no="${c.tel}">No le interesa</button>`}`}</div></div>`; };
  const { h } = hojaLibre(`<h3>¿A quién se la ofrezco?</h3><p class="nota">${esc(u.nombre || "")}. Gente que preguntó por una grúa de este tipo y capacidad, o que la buscaba. Al tocar «Mandar» se abre WhatsApp con el mensaje listo y queda marcada para todo el equipo.</p>
    ${cs.length ? `<div class="lista3">${cs.map(fila).join("")}</div>` : `<div class="al-dia"><b>Todavía nadie</b>Cuando alguien pregunte por una grúa de este tipo o registres una búsqueda parecida, aparece aquí.</div>`}
    <div class="pie"><button type="button" class="btn btn-cl" data-cerrar>Cerrar</button></div>`);
  h.addEventListener("click", async (e) => {
    const a = e.target.closest("[data-tel]"), no = e.target.closest("[data-no]"), q = e.target.closest("[data-quitar]");
    const tel = a ? a.dataset.tel : no ? no.dataset.no : q ? q.dataset.quitar : null; if (!tel) return;
    try { await marcar(u.id, tel, a ? "ofrecida" : no ? "descartada" : "quitar"); const c = cs.find((x) => x.tel === tel); const vieja = h.querySelector(`[data-fila="${tel}"]`);
      if (vieja && c) vieja.outerHTML = fila(c); }
    catch (err) { avisar(err.message); }
  });
}

// ---- 2. Seguimiento automático ----------------------------------------------------
const SEG_DIAS = [2, 5, 10], SEG_DIAS_B = [7, 20, 45];
function seguimientosDe(d) {
  const sa = d.seguimientos_auto || {}, out = [], frios = [];
  const toque = (id, base) => Math.max(new Date(base).getTime() || 0, ...notasDe(id).map((n) => new Date(n.creada).getTime() || 0), ...Object.values(sa[id] || {}).map((t) => new Date(t).getTime() || 0));
  const hechos = (id) => Object.keys(sa[id] || {}).filter((k) => k !== "9").length;
  const negocia = (id) => (d.ofertas || []).some((o) => o.lead_id === id && ["received", "countered", "accepted"].includes(o.estado));
  (d.visitas || []).forEach((v) => {
    if (!v.telefono || ["converted", "lost", "disqualified"].includes(v.estado_interesado) || (sa[v.id] || {})[9] || negocia(v.id)) return;
    if (["cancelled"].includes(v.estado) || (v.estado === "scheduled" && v.agendada && new Date(v.agendada) > new Date())) return;
    const paso = hechos(v.id) + 1, dias = (Date.now() - toque(v.id, v.creado)) / 864e5;
    const x = { ent: "interesado", id: v.id, paso, dias, nombre: v.contacto || v.cliente, tel: v.telefono, grua: v.nombre_unidad, visitado: v.estado === "completed" };
    if (paso > 3 || (paso === 1 && dias > 60)) { if (dias >= 10) frios.push(x); return; }
    if (dias >= SEG_DIAS[paso - 1]) out.push(x);
  });
  (d.bandeja || []).filter((x) => x.tipo === "looking_for" && x.atendida && !x.spam && !x.lead_id && x.telefono && !(sa[x.id] || {})[9]).forEach((x) => {
    const paso = hechos(x.id) + 1, dias = (Date.now() - toque(x.id, x.recibida)) / 864e5;
    const y = { ent: "solicitud", id: x.id, paso, dias, nombre: x.nombre, tel: x.telefono, busca: x.busca || {} };
    if (paso > 3) { if (dias >= 30) frios.push(y); return; }
    if (dias >= SEG_DIAS_B[paso - 1]) out.push(y);
  });
  return { hoy: out.sort((a, b) => b.dias - a.dias), frios };
}
function msjSeg(s) {
  const n = primerNombre(s.nombre) || "", h = `Hola${n ? " " + n : ""} 👋 `;
  if (s.ent === "solicitud") {
    const f = FAMILIA[(s.busca || {}).familia] || (s.busca || {}).familia, cap = (s.busca || {}).capacidad;
    const que = f || cap ? `grúa${f ? " " + String(f).toLowerCase() : ""}${cap ? " de " + cap + " t" : ""}` : "grúa";
    return [`${h}Te escribo de *GrúaXpert*. ¿Sigues buscando ${que}? Si me confirmas la ciudad y para cuándo la necesitas, te aviso en cuanto tengamos una así.`,
      `${h}Seguimos atentos a tu búsqueda de ${que}. ¿Ya la conseguiste o te sigo avisando?`,
      `${h}Te escribo una última vez por tu búsqueda de ${que}. Si más adelante la necesitas, aquí estamos: gruaxpert.com.mx/gruas/`][s.paso - 1];
  }
  const g = s.grua ? `la *${s.grua}*` : "la grúa";
  if (s.visitado && s.paso === 1) return `${h}¿Qué te pareció ${g}? Si quieres revisar algo más o platicar una oferta, aquí estoy para ayudarte.`;
  return [`${h}¿Pudiste ver la información de ${g}? Si quieres te mando video trabajando o agendamos para que la veas en persona o por videollamada.`,
    `${h}Te escribo por ${g}. ¿Sigue en pie tu proyecto? Te puedo mandar el reporte de revisión con fotos para que la evalúes con calma.`,
    `${h}¿Sigues buscando grúa? Si ${g} no era lo que necesitabas, dime tipo, toneladas y ciudad, y te aviso en cuanto tengamos una así.`][s.paso - 1];
}
const filaSeg = (s) => `<div class="fila3" data-segf="${s.id}"><span class="tl ${s.paso >= 3 ? "a" : "i"}"><svg><use href="#i-reloj"/></svg></span>
  <div class="t"><b>${esc(s.nombre || s.tel)}</b><small>${s.paso <= 3 ? `Seguimiento ${s.paso} de 3 · ` : ""}${Math.floor(s.dias)} días sin movimiento${s.grua ? " · " + esc(s.grua) : s.ent === "solicitud" ? " · búsqueda" : ""}</small></div>
  <div class="r"><a class="btn btn-yl btn-sm" data-seg="${s.id}" data-ent="${s.ent}" data-paso="${s.paso > 3 ? 3 : s.paso}" href="${esc(wa(s.tel, msjSeg(s.paso > 3 ? Object.assign({}, s, { paso: 3 }) : s)))}" target="_blank" rel="noopener"><svg><use href="#i-wa"/></svg>Mandar</a>
    <button class="btn btn-cl btn-sm" data-segno="${s.id}" data-ent="${s.ent}">Ya no le interesa</button></div></div>`;
document.addEventListener("click", async (e) => {
  const a = e.target.closest("[data-seg]"), no = e.target.closest("[data-segno]"); if (!a && !no) return;
  if (no && no.dataset.ent === "interesado") return ACCIONES.cerrar_int(no.dataset.segno);
  const el = a || no, id = a ? a.dataset.seg : no.dataset.segno, paso = a ? +a.dataset.paso : 9;
  if (no) no.disabled = true;
  try { await comando("seguimiento_auto_marcar", { p_ref: id, p_entidad: el.dataset.ent, p_paso: paso, p_firma: firma() }, llaveNueva());
    const d = datosP(); d.seguimientos_auto = Object.assign({}, d.seguimientos_auto || {}); d.seguimientos_auto[id] = Object.assign({}, d.seguimientos_auto[id] || {}, { [paso]: new Date().toISOString() });
    document.querySelectorAll(`[data-segf="${id}"]`).forEach((f) => { f.classList.add("hecha3"); f.querySelector(".r").innerHTML = `<span class="chip ok">${paso === 9 ? "Fuera de la lista" : "Mandado"}</span>`; });
    if (["hoy", "interesados"].includes(vista.pestana) && !document.querySelector(".hoja-fondo:not(:has(.rutx))")) { document.body.classList.add("navegando"); pintar(ultimo); }
  } catch (err) { avisar(err.message); if (no) no.disabled = false; }
});
function verSeguimientos(cual) {
  const s = seguimientosDe(datosP()), xs = cual === "frios" ? s.frios : s.hoy;
  hojaLibre(`<h3>${cual === "frios" ? "Se enfriaron" : "Seguimientos de hoy"}</h3><p class="nota">${cual === "frios" ? "Ya se les mandaron los 3 seguimientos y no hubo movimiento. Un último intento o sácalos de la lista." : "Al tocar «Mandar» se abre WhatsApp con el mensaje de su etapa y queda anotado. Si contesta, anota en su bitácora y el conteo vuelve a empezar."}</p>
    ${xs.length ? `<div class="lista3">${xs.map(filaSeg).join("")}</div>` : `<div class="al-dia"><b>Nadie por ahora</b>Aquí aparecen solos cuando les toca.</div>`}
    <div class="pie"><button type="button" class="btn btn-cl" data-cerrar>Cerrar</button></div>`, true);
}

// ---- 3. Lo que vas a cobrar ----------------------------------------------------------
const PROB = { opened: 25, negotiation: 35, reserved: 60, due_diligence: 70, funding: 80, closing: 90, delivery: 95 };
function pronosticoDe(d) {
  const P = d.pronostico || {}, hoy = hoyLocal(), filas = [];
  (d.operaciones || []).filter((o) => !["post_sale", "lost", "cancelled"].includes(o.estado)).forEach((o) => {
    const falta = Math.max(0, (+o.monto || 0) - (+o.recibido || 0)); if (!falta) return;
    const p = P[o.id] || {}, prob = p.prob != null ? +p.prob : (PROB[o.estado] != null ? PROB[o.estado] : 30);
    let f = p.fecha || hoyLocalDe(new Date(new Date(o.abierta || Date.now()).getTime() + 30 * 864e5)); if (f < hoy) f = hoyLocal(7);
    filas.push({ id: o.id, t: o.nombre_unidad || o.folio, s: `${o.folio}${o.comprador ? " · " + o.comprador : ""}`, monto: falta, prob, fecha: f, gan: (+o.margen_esperado || 0) * prob / 100, propia: p.prob != null || !!p.fecha, op: true });
  });
  (d.ofertas || []).filter((o) => ["received", "countered"].includes(o.estado) && !o.operacion_id).forEach((o) =>
    filas.push({ id: o.id, t: o.nombre_unidad || o.unidad, s: `Oferta de ${o.comprador || o.nombre || "un cliente"}`, monto: +o.monto || 0, prob: 20, fecha: hoyLocal(30), gan: 0, op: false }));
  return filas.sort((a, b) => a.fecha < b.fecha ? -1 : 1);
}
function cajaCobrar(d) {
  const fs = pronosticoDe(d), lim = hoyLocal(60), en60 = fs.filter((x) => x.fecha <= lim);
  const pond = en60.reduce((a, x) => a + x.monto * x.prob / 100, 0), seguro = en60.filter((x) => x.prob >= 90).reduce((a, x) => a + x.monto, 0), gan = en60.reduce((a, x) => a + x.gan, 0);
  const sem = Array.from({ length: 9 }, (_, i) => ({ i, v: 0 }));
  en60.forEach((x) => { const i = Math.max(0, Math.min(8, Math.floor((new Date(x.fecha + "T12:00") - new Date(hoyLocal() + "T12:00")) / (7 * 864e5)))); sem[i].v += x.monto * x.prob / 100; });
  const mx = Math.max(1, ...sem.map((s) => s.v));
  return `<div class="caja cobrar3" data-cobrar><h3>Lo que entra en 60 días</h3><p class="sub3">Cada peso cuenta según qué tan seguro está.</p>
    <div class="cob-k"><div><small>Esperado</small><b>${mxnCorto(pond)}</b></div><div><small>Casi seguro</small><b>${mxnCorto(seguro)}</b></div><div><small>Ganancia esperada</small><b>${mxnCorto(gan)}</b></div></div>
    ${en60.length ? `<div class="cob-g" role="img" aria-label="Cobro esperado por semana">${sem.map((s) => `<div class="col" title="Semana ${s.i + 1}: ${mxn(s.v)}"><i style="height:${s.v ? Math.max(5, s.v / mx * 100) : 0}%"></i><span>${s.i === 0 ? "Esta sem." : new Date(Date.now() + s.i * 7 * 864e5).toLocaleDateString("es-MX", { day: "numeric", month: "short" })}</span></div>`).join("")}</div>` : ""}
    ${en60.length ? (en60.some((x) => !x.op) ? `<p class="sub3">Incluye ${pl(en60.filter((x) => !x.op).length, "oferta")} abierta${en60.filter((x) => !x.op).length > 1 ? "s" : ""}, al 20 %.</p>` : "") : `<p class="sub3">Nada por cobrar en 60 días.</p>`}</div>`;
}

// ---- 4. Precio sugerido ------------------------------------------------------------------
function mercadoDe(u, d) {
  const ua = +u.anio || +rcDe(u.id).anio || null, uh = +u.horometro || null, cap = +u.capacidad_t || 0;
  const comp = (d.referencias || []).filter((r) => { if (r.asset_id === u.id) return true; const o = (d.unidades || []).find((x) => x.id === r.asset_id);
    if (!o || o.familia !== u.familia) return false; return cap && +o.capacidad_t ? Math.abs(+o.capacidad_t - cap) / cap <= 0.35 : true; });
  const aj = comp.map((r) => { let p = +r.precio; if (ua && r.anio) p *= Math.pow(1.04, ua - +r.anio);
    if (uh && r.horometro) p *= 1 + Math.max(-0.2, Math.min(0.2, -(uh - +r.horometro) / 1000 * 0.015)); return p; }).filter((p) => p > 0).sort((a, b) => a - b);
  if (!aj.length) return null;
  const q = (x) => { const i = (aj.length - 1) * x, lo = Math.floor(i), hi = Math.ceil(i); return aj[lo] + (aj[hi] - aj[lo]) * (i - lo); };
  const med = q(0.5), p25 = q(0.25), p75 = q(0.75);
  let sug = med * 1.08; if (aj.length >= 3) sug = Math.min(sug, p75 * 1.05);
  return { n: aj.length, med, p25, p75, sug: Math.round(sug / 10000) * 10000, otras: comp.filter((r) => r.asset_id !== u.id).length };
}
function veredicto(u, d) {
  const m = mercadoDe(u, d), precio = +(u.precio_lista || (rcDe(u.id).en_sitio || {}).precio) || 0, lim = +((d.ajustes || {}).dias_sin_movimiento || 30);
  const dias = u.publicada_desde ? Math.floor(diasDesdeF(u.publicada_desde)) : null;
  const dif = m && precio ? precio / m.med - 1 : null;
  return { m, precio, dif, dias, cara: dif != null && dif > 0.15, barata: dif != null && dif < -0.1, quieta: dias != null && dias > lim && !(+u.ofertas) && enVentaU(u) };
}
function tiempoVenta(d) {
  const xs = (d.operaciones || []).filter((o) => o.estado === "post_sale" && o.cerrada).map((o) => { const u = (d.unidades || []).find((x) => x.folio === o.unidad);
    return u && u.publicada_desde ? (new Date(o.cerrada) - new Date(u.publicada_desde)) / 864e5 : null; }).filter((x) => x != null && x >= 0);
  return xs.length >= 3 ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null;
}
function cajaReferencias(u, id) {
  if (!u || u.publicacion === "sold") return "";
  const d = datosP(), rs = (d.referencias || []).filter((r) => r.asset_id === id), v = veredicto(u, d), m = v.m, tv = tiempoVenta(d);
  const chip = v.dif == null ? "" : v.cara ? `<span class="chip alta">Arriba del mercado</span>` : v.barata ? `<span class="chip yl">Abajo del mercado</span>` : `<span class="chip ok">En precio de mercado</span>`;
  return `<div class="blq"><h4>Precio de mercado ${rs.length ? `<span class="lp-n">${rs.length} referencia${rs.length > 1 ? "s" : ""}</span>` : ""}</h4>
    ${m ? `<div class="sug3"><div class="sug3-p"><small>Precio sugerido</small><b>${mxn(m.sug)}</b>${chip}</div>
      <p>Mediana del mercado ${mxn(m.med)}${m.n >= 3 ? ` (la mitad entre ${mxn(m.p25)} y ${mxn(m.p75)})` : ""}, con ${m.n} referencia${m.n > 1 ? "s" : ""}${m.otras ? `, ${m.otras} de grúas parecidas` : ""}, ajustadas por año y horómetro; más 8 % por revisión, papeles y garantía.${m.n < 3 ? " Con menos de 3 referencias es aproximado." : ""}</p>
      ${v.precio ? `<div class="ref-res"><div><small>Nuestro precio</small><b>${mxn(v.precio)}</b></div><div><small>Contra la mediana</small><b class="${v.dif > 0 ? "neg" : "pos"}">${(v.dif > 0 ? "+" : "") + Math.round(v.dif * 100)} %</b></div>
        <div><small>A la venta</small><b>${v.dias != null ? v.dias + " días" : "—"}</b></div></div>` : ""}</div>` : ""}
    ${v.quieta ? `<p class="aviso3">Lleva ${v.dias} días a la venta sin ofertas${v.cara ? " y está arriba del mercado: conviene hablar del precio con el vendedor" : ": conviene ofrecerla a quien buscaba algo así o revisar las fotos y el precio"}.</p>` : ""}
    <p class="sub3" style="margin:0 0 10px">${tv ? `Las grúas que has vendido tardaron ${tv} días en promedio desde que se publicaron.` : "Cuando haya 3 ventas cerradas, aquí verás cuánto tarda en venderse una grúa."}</p>
    ${rs.length ? `<div class="lista3">${rs.map((r) => fila3({ ic: "i-etiqueta", t: `${mxn(r.precio)} · ${r.fuente}`, s: [r.descripcion, r.anio, r.horometro ? new Intl.NumberFormat("es-MX").format(r.horometro) + " h" : "", r.firma, fecha(r.fecha)].filter(Boolean).join(" · "),
        r: `${r.liga ? `<a class="btn btn-cl btn-sm" href="${esc(r.liga)}" target="_blank" rel="noopener">Ver</a>` : ""}<button class="btn btn-cl btn-sm" data-accion="ref_quitar" data-id="${r.id}">Quitar</button>` })).join("")}</div>`
      : `<p class="sin" style="margin-bottom:8px">Anota precios de grúas parecidas que veas en Marketplace, Mercado Libre u otros sitios: con 3 o más, el panel te sugiere el precio.</p>`}
    <div class="acciones"><button class="btn btn-cl btn-sm" data-accion="ref_agregar" data-id="${id}">Agregar referencia</button>
      <button class="btn btn-cl btn-sm" data-accion="ia_ficha" data-id="${id}"><svg><use href="#i-chispa"/></svg>Ficha con IA</button></div></div>`;
}

// ---- 5. De dónde llegan los clientes ---------------------------------------------------
let ATR = null, ATR_cargando = false, ATR_per = "mes";
// Google Ads manda el número de campaña ({campaignid}); aquí su nombre.
const CAMP_GX = { "24439248394": "Compradores", "24428257128": "Vendedores" };
const campNom = (c) => !c ? "" : /^\d{6,}$/.test(c) ? CAMP_GX[c] || "Campaña " + c : c;
async function cargarAtr(forzar) {
  if (ATR_cargando || (ATR && !forzar)) return; ATR_cargando = true;
  try { ATR = demoP() ? ((window.GX_DEMO.lecturas || {})["atribucion:"] || { meses: [], codigos: [], refs: {} }) : await comando("atribucion", {}); }
  catch (e) { ATR = { meses: [], codigos: [], refs: {}, error: e.message }; }
  ATR_cargando = false; pintarAtr();
}
function atribucionDe(d, per) {
  const A = ATR || { meses: [], codigos: [], refs: {} }, mes = hoyLocal().slice(0, 7), pas = hoyLocalDe(new Date(new Date().getFullYear(), new Date().getMonth() - 1, 15)).slice(0, 7);
  const enPer = (m) => per === "mes" ? m === mes : per === "pasado" ? m === pas : true;
  const C = {}; (A.codigos || []).forEach((c) => { C[c.cod] = c; });
  const F = {}, fila = (fu, ca) => { const k = fu + "|" + (ca || ""); return F[k] = F[k] || { fuente: fu, campana: ca || "", vis: 0, wa: 0, tel: 0, form: 0, cli: [], ven: 0, enp: 0 }; };
  (A.meses || []).filter((x) => enPer(x.mes)).forEach((x) => { const f = fila(x.fuente, campNom(x.campana)); f.vis += +x.visitantes; f.wa += +x.whatsapp; f.tel += +x.llamadas; f.form += +x.formularios; });
  const ref = A.refs || {}, leadsRef = {};
  (d.bandeja || []).forEach((x) => { const cod = ref[x.id]; if (cod && x.lead_id) leadsRef[x.lead_id] = cod; });
  const clientes = [];
  (d.bandeja || []).filter((x) => ref[x.id] && !x.spam).forEach((x) => clientes.push({ id: x.id, lead: x.lead_id, cod: ref[x.id], nombre: x.nombre, f: x.recibida, que: TIPO[x.tipo] || "Solicitud" }));
  (d.visitas || []).filter((v) => (ref[v.id] || leadsRef[v.id]) && !clientes.some((c) => c.lead === v.id)).forEach((v) => clientes.push({ id: v.id, lead: v.id, cod: ref[v.id] || leadsRef[v.id], nombre: v.contacto || v.cliente, f: v.creado, que: v.nombre_unidad || "Interesado" }));
  clientes.forEach((c) => { const cc = C[c.cod]; c.fuente = cc ? cc.fuente : "Sin dato"; c.campana = cc ? campNom(cc.campana) : ""; c.termino = cc ? cc.termino || "" : "";
    const ofs = (d.ofertas || []).filter((o) => o.lead_id === c.lead), ops = ofs.map((o) => (d.operaciones || []).find((x) => x.id === o.operacion_id)).filter(Boolean);
    c.vendida = ops.some((o) => o.estado === "post_sale"); c.enproceso = !c.vendida && ops.some((o) => !["lost", "cancelled"].includes(o.estado)); });
  clientes.filter((c) => enPer(String(c.f || "").slice(0, 7))).forEach((c) => { const f = fila(c.fuente, c.campana); f.cli.push(c); if (c.vendida) f.ven++; if (c.enproceso) f.enp++; });
  const gasto = (() => { try { return JSON.parse((d.ajustes || {}).gasto_ads || "{}"); } catch (e) { return {}; } })();
  const g = per === "mes" ? +gasto[mes] || 0 : per === "pasado" ? +gasto[pas] || 0 : Object.entries(gasto).filter(([m]) => m >= hoyLocalDe(new Date(new Date().getFullYear(), new Date().getMonth() - 5, 1)).slice(0, 7)).reduce((a, [, v]) => a + +v, 0);
  return { filas: Object.values(F).sort((a, b) => (b.cli.length - a.cli.length) || (b.vis - a.vis)), clientes: clientes.sort((a, b) => (b.f || "") > (a.f || "") ? 1 : -1), gasto: g, mes, pas };
}
function cajaAtr(d) {
  if (!ATR) return `<div class="caja" data-atr><div class="caja-cab"><div><h3>De dónde llegan tus clientes</h3><p class="sub3">Cargando…</p></div></div></div>`;
  const a = atribucionDe(d, ATR_per), G = a.filas.filter((f) => f.fuente === "Google Ads"), gCli = G.reduce((x, f) => x + f.cli.length, 0), gVen = G.reduce((x, f) => x + f.ven, 0);
  const sinCamp = G.some((f) => !f.campana && f.vis);
  const por = (t, k) => `<button type="button" class="chip${ATR_per === k ? " az" : ""}" data-atrper="${k}">${t}</button>`;
  const tot = a.filas.reduce((x, f) => ({ vis: x.vis + f.vis, cli: x.cli + f.cli.length }), { vis: 0, cli: 0 });
  return `<div class="caja" data-atr><div class="caja-cab"><div><h3>De qué anuncio o buscador llegan</h3><p class="sub3">Cada cliente queda ligado al anuncio o buscador por el que entró al sitio.</p></div>
      <div class="per3">${por("Este mes", "mes")}${por("Mes pasado", "pasado")}${por("6 meses", "seis")}</div></div>
    ${ATR.error ? `<p class="aviso3">${esc(ATR.error)}</p>` : ""}
    <div class="cob-k"><div><small>Visitantes</small><b>${tot.vis}</b></div><div><small>Clientes registrados</small><b>${tot.cli}</b></div>
      <div><small>Gasto en Google Ads</small><b>${a.gasto ? mxn(a.gasto) : "—"}</b></div><div><small>Costo por cliente de Google</small><b>${a.gasto && gCli ? mxn(a.gasto / gCli) : "—"}</b></div>
      <div><small>Costo por grúa vendida</small><b>${a.gasto && gVen ? mxn(a.gasto / gVen) : "—"}</b></div></div>
    ${a.filas.length ? `<div class="din-t"><table><thead><tr><th>Fuente y campaña</th><th>Visitantes</th><th>WhatsApp</th><th>Llamadas</th><th>Formularios</th><th>Clientes</th><th>Ventas</th></tr></thead><tbody>
      ${a.filas.map((f) => `<tr><td><b>${esc(f.fuente)}</b>${f.campana ? `<small>${esc(f.campana)}</small>` : f.fuente === "Google Ads" ? `<small>Sin nombre de campaña</small>` : ""}</td><td>${f.vis}</td><td>${f.wa}</td><td>${f.tel}</td><td>${f.form}</td><td><b>${f.cli.length}</b></td><td>${f.ven}${f.enp ? `<small>${f.enp} en proceso</small>` : ""}</td></tr>`).join("")}</tbody></table></div>`
      : `<div class="al-dia"><b>Todavía sin datos</b>Desde hoy el sitio registra de dónde llega cada visita. En unos días aquí ves qué anuncio trae clientes.</div>`}
    ${a.clientes.length ? `<h3 class="al3-h">Clientes y su origen</h3><div class="lista3">${a.clientes.slice(0, 12).map((c) => fila3({ ic: c.fuente === "Google Ads" ? "i-tendencia" : "i-persona", n: c.vendida ? "" : "i", t: `${c.nombre || "Sin nombre"} · ${c.que}`,
        s: [c.fuente, c.campana, c.termino ? "buscó «" + c.termino + "»" : "", c.vendida ? "compró" : c.enproceso ? "en proceso" : "", fecha(c.f)].filter(Boolean).join(" · ") })).join("")}</div>` : ""}
    ${sinCamp ? `<p class="sub3" style="margin-top:10px">Las visitas de Google Ads sin campaña son anteriores al 30 de noviembre; desde entonces cada clic trae su campaña y la palabra que buscó.</p>` : ""}
    <div class="acciones" style="margin-top:12px"><button class="btn btn-cl btn-sm" data-accion="gasto_ads" data-id="x">Anotar gasto en anuncios</button><button class="btn btn-cl btn-sm" data-accion="atr_recargar" data-id="x">Actualizar</button></div></div>`;
}
function pintarAtr() { const c = document.querySelector("[data-atr]"); if (c) { c.outerHTML = cajaAtr(datosP()); activarAcciones(); } }
document.addEventListener("click", (e) => { const p = e.target.closest("[data-atrper]"); if (p) { ATR_per = p.dataset.atrper; pintarAtr(); } });

// ---- 6. Asistente de IA: contestar -------------------------------------------------------
const PASOS_IA = `<div class="ia-off"><b>Falta conectar la IA</b><p>El asistente ya está listo en el panel. Para encenderlo hace falta una clave de Anthropic guardada en Supabase (Edge Functions › Secrets) con el nombre <code>ANTHROPIC_API_KEY</code>. En cuanto esté, este botón contesta solo.</p></div>`;
function iaResponder(o) {
  o = o || {};
  const { h, cerrar } = hojaLibre(`<h3>Contestar con IA</h3><p class="nota">Pega el chat o el último mensaje del cliente. La IA redacta la respuesta con tu inventario, tus precios y tus reglas, y te dice qué tan interesado está. Tú la revisas antes de mandarla.</p>
    <label class="campo"><span>Chat o mensaje</span><textarea name="chat" rows="6">${esc(o.texto || "")}</textarea></label>
    <label class="campo"><span>Indicación para esta respuesta (opcional)</span><input name="ind" placeholder="Ej.: ofrécele la Fassi, pídele su ciudad" autocomplete="off"></label>
    <div class="ia-res"></div><div class="error oculto" role="alert"></div>
    <div class="pie"><button type="button" class="btn btn-cl" data-cerrar>Cerrar</button><button type="button" class="btn btn-yl" data-ia-ir><svg><use href="#i-chispa"/></svg>Redactar</button></div>`, true);
  const res = h.querySelector(".ia-res"), err = h.querySelector(".error"), btn = h.querySelector("[data-ia-ir]");
  h.addEventListener("click", async (e) => {
    if (e.target.closest("[data-ia-copiar]")) return copiar(h.querySelector("[name=resp]").value, e.target.closest("[data-ia-copiar]"));
    if (e.target.closest("[data-ia-registrar]")) { const r = h._r || {}, c = r.cliente || {}; cerrar();
      const fam = (FAM_RE.find(([, re]) => re.test(c.tipo || "")) || [""])[0], tel = digitos(c.telefono || o.tel || leerChat(h.querySelector("[name=chat]").value).tel || "");
      setTimeout(() => { if (c.quiere === "vender") { ACCIONES.recibir(); llenar({ p_vendedor_nombre: c.nombre, p_vendedor_telefono: tel, p_familia: fam, p_capacidad_t: c.capacidad_t }); }
        else if (r.grua_folio) { ACCIONES.contacto(); llenar({ p_nombre: c.nombre, p_telefono: tel, p_unidad_folio: r.grua_folio, p_nota: [c.ciudad, c.para_cuando].filter(Boolean).join(" · ") }); }
        else { ACCIONES.busqueda(); llenar({ p_nombre: c.nombre, p_telefono: tel, p_familia: fam, p_capacidad: c.capacidad_t, p_ciudad: c.ciudad }); } }, 60); return; }
    if (e.target.closest("[data-ia-wa]")) return;
    if (!e.target.closest("[data-ia-ir]")) return;
    const chat = h.querySelector("[name=chat]").value.trim(); if (chat.length < 2) { err.textContent = "Pega el mensaje del cliente."; err.classList.remove("oculto"); return; }
    err.classList.add("oculto"); btn.disabled = true; btn.innerHTML = "Redactando…"; res.innerHTML = `<div class="ia-carga"><i></i><i></i><i></i></div>`;
    try {
      const r = await llamarFn("gx-ia", { accion: "responder", chat, indicacion: h.querySelector("[name=ind]").value }); h._r = r;
      const c = r.cliente || {}, tel = digitos(c.telefono || o.tel || leerChat(chat).tel || ""), temp = { "caliente": "alta", "tibio": "yl", "frío": "" }[r.temperatura] || "";
      res.innerHTML = `<div class="ia-out"><div class="ia-cab"><span class="chip ${temp}">${esc(r.temperatura ? r.temperatura.charAt(0).toUpperCase() + r.temperatura.slice(1) : "")}</span><small>${esc(r.por_que || "")}</small></div>
        <label class="campo"><span>Respuesta (puedes editarla)</span><textarea name="resp" rows="7">${esc(r.respuesta || "")}</textarea></label>
        <p class="ia-sig"><b>Siguiente paso:</b> ${esc(r.siguiente_paso || "")}</p>
        ${(r.cuidado || []).length ? `<p class="aviso3">${r.cuidado.map(esc).join(" · ")}</p>` : ""}
        ${[c.nombre, c.ciudad, c.tipo, c.capacidad_t ? c.capacidad_t + " t" : "", c.para_cuando].filter(Boolean).length ? `<p class="sub3">Cliente: ${[c.nombre, c.empresa, c.ciudad, c.quiere, c.tipo, c.capacidad_t ? c.capacidad_t + " t" : "", c.para_cuando, c.presupuesto].filter(Boolean).map(esc).join(" · ")}</p>` : ""}
        <div class="acciones"><button type="button" class="btn btn-cl btn-sm" data-ia-copiar>Copiar</button>
          ${tel.length === 10 ? `<a class="btn btn-yl btn-sm" data-ia-wa href="#" target="_blank" rel="noopener"><svg><use href="#i-wa"/></svg>Abrir en WhatsApp</a>` : ""}
          ${o.registrado ? "" : `<button type="button" class="btn btn-cl btn-sm" data-ia-registrar>Registrar al cliente</button>`}</div></div>`;
      const a = res.querySelector("[data-ia-wa]"); if (a) { const act = () => { a.href = wa(tel, res.querySelector("[name=resp]").value); }; act(); res.querySelector("[name=resp]").addEventListener("input", act); }
      if (o.alListo) o.alListo(r, res);
    } catch (x) { res.innerHTML = x.codigo === "falta_clave" ? PASOS_IA : ""; if (x.codigo !== "falta_clave") { err.textContent = x.message; err.classList.remove("oculto"); } }
    btn.disabled = false; btn.innerHTML = `<svg><use href="#i-chispa"/></svg>Redactar de nuevo`;
  });
}
// En «Contestar» de una solicitud: botón para que la IA la redacte.
const escribir1 = ACCIONES.escribir;
ACCIONES.escribir = (id, el) => {
  escribir1(id, el);
  const d = datosP(), x = el && el.dataset.ctx === "solicitud" ? (d.bandeja || []).find((b) => b.id === id) : el && el.dataset.ctx === "interesado" ? (d.visitas || []).find((v) => v.id === id) : null;
  const f = [...document.querySelectorAll(".hoja-fondo")].pop(); if (!f || !x) return;
  const n = f.querySelector(".nota"); if (!n) return;
  n.insertAdjacentHTML("afterend", `<div class="acciones" style="margin:0 0 10px"><button type="button" class="btn btn-cl btn-sm" data-ia-aqui><svg><use href="#i-chispa"/></svg>Redactar con IA</button></div>`);
  f.querySelector("[data-ia-aqui]").addEventListener("click", () => { f.remove();
    const texto = x.mensaje ? `${x.nombre || "Cliente"}: ${x.mensaje}` : `${x.contacto || x.cliente || "Cliente"} preguntó por la ${x.nombre_unidad || "grúa"}.`;
    iaResponder({ texto, tel: x.telefono, registrado: true }); });
};

// ---- 7. Ficha a partir de las fotos ---------------------------------------------------------
function iaFicha(id) {
  const d = datosP(), u = (d.unidades || []).find((x) => x.id === id) || {}, n = (u.fotos_ficha || []).length;
  const { h } = hojaLibre(`<h3>Ficha con IA</h3><p class="nota">${esc(u.nombre || "")}. La IA revisa las ${n} foto${n === 1 ? "" : "s"} de la ficha: escribe el texto de venta, elige la portada y te dice qué fotos repetir y cuáles faltan.</p>
    <div class="ia-res"></div><div class="error oculto" role="alert"></div>
    <div class="pie"><button type="button" class="btn btn-cl" data-cerrar>Cerrar</button><button type="button" class="btn btn-yl" data-ia-ir${n < 2 ? " disabled" : ""}><svg><use href="#i-chispa"/></svg>Revisar fotos</button></div>`, true);
  const res = h.querySelector(".ia-res"), err = h.querySelector(".error"), btn = h.querySelector("[data-ia-ir]");
  if (n < 2) res.innerHTML = `<div class="al-dia"><b>Faltan fotos</b>Sube al menos 2 fotos en «Fotos de la ficha».</div>`;
  h.addEventListener("click", async (e) => {
    const cp = e.target.closest("[data-ia-copiar]"); if (cp) return copiar(h._texto || "", cp);
    const pt = e.target.closest("[data-portada]");
    if (pt) { const ids = (u.fotos_ficha || []).map((x) => x.id), i = +pt.dataset.portada - 1; if (!ids[i]) return;
      pt.disabled = true; try { await comando("ficha_fotos_orden", { p_asset_id: id, p_ids: [ids[i]].concat(ids.filter((_, k) => k !== i)) }, llaveNueva()); avisar("Portada cambiada."); pt.textContent = "Ya es la portada"; await cargar(); } catch (x) { avisar(x.message); pt.disabled = false; } return; }
    if (!e.target.closest("[data-ia-ir]")) return;
    btn.disabled = true; btn.textContent = "Revisando…"; err.classList.add("oculto"); res.innerHTML = `<div class="ia-carga"><i></i><i></i><i></i></div>`;
    try {
      const r = await llamarFn("gx-ia", { accion: "ficha", asset_id: id });
      h._texto = `${r.titulo}\n\n${r.resumen}\n\n${(r.puntos || []).map((p) => "• " + p).join("\n")}${(r.usos || []).length ? "\n\nIdeal para: " + r.usos.join(", ") + "." : ""}`;
      res.innerHTML = `<div class="ia-out"><h4 style="margin:0 0 6px">${esc(r.titulo || "")}</h4><p>${esc(r.resumen || "")}</p>
        <ul class="ia-l">${(r.puntos || []).map((p) => `<li>${esc(p)}</li>`).join("")}</ul>
        ${(r.usos || []).length ? `<p class="sub3">Ideal para: ${r.usos.map(esc).join(", ")}.</p>` : ""}
        <div class="acciones" style="margin:8px 0 14px"><button type="button" class="btn btn-cl btn-sm" data-ia-copiar>Copiar texto</button></div>
        <div class="lista3">${fila3({ ic: "i-camara", t: `Portada: foto ${r.portada}`, s: r.portada === 1 ? "Ya es la primera." : "Es la que mejor muestra la grúa completa.", r: r.portada > 1 ? `<button class="btn btn-yl btn-sm" data-portada="${r.portada}">Usar de portada</button>` : "" })}
          ${(r.repetir || []).map((x) => fila3({ ic: "i-camara", n: "a", t: `Repetir la foto ${x.foto}`, s: x.motivo })).join("")}
          ${(r.faltan || []).length ? fila3({ ic: "i-camara", n: "i", t: "Faltan tomas", s: r.faltan.join(", ") }) : ""}</div></div>`;
    } catch (x) { res.innerHTML = x.codigo === "falta_clave" ? PASOS_IA : ""; if (x.codigo !== "falta_clave") { err.textContent = x.message; err.classList.remove("oculto"); } }
    btn.disabled = false; btn.innerHTML = `<svg><use href="#i-chispa"/></svg>Revisar de nuevo`;
  });
}

// ---- 8. WhatsApp dentro del panel -----------------------------------------------------------
Object.assign(SECCIONES, { conversaciones: { g: "entradas", t: "WhatsApp", d: "Quién ha escrito, qué busca o qué vende, y su WhatsApp a un toque.", ic: "i-wa" } });
RIEL.find((x) => x[0] === "entradas")[3].push("conversaciones");
GRUPOS_M.find((x) => x[0] === "entradas")[3].push("conversaciones");
const WA3 = { hilos: null, tel: null, hilo: null, t: null, cargando: false };
async function waCargar() {
  if (WA3.cargando) return; WA3.cargando = true;
  try { WA3.hilos = demoP() ? ((window.GX_DEMO.lecturas || {})["wa_bandeja:"] || []) : await comando("wa_bandeja", {});
    if (WA3.tel) WA3.hilo = demoP() ? ((window.GX_DEMO.lecturas || {})["wa_hilo:"] || []) : await comando("wa_hilo", { p_tel: WA3.tel }); }
  catch (e) { WA3.error = e.message; }
  WA3.cargando = false; waPintar();
}
function waPintar() {
  const c = document.getElementById("wa3"); if (!c) return;
  const d = datosP(), P = personas(d), on = ESTADO_FN["gx-whatsapp"];
  if (on == null) estadoFn("gx-whatsapp").then(waPintar); // el directorio no espera a saber si el número está conectado
  const hs = WA3.hilos || [];
  if (!on && !hs.length) {
    const q = c.querySelector("[data-wdbusca]"), v = q && q.value; c.innerHTML = directorioWa(d, on); activarAcciones();
    if (v) { const i = c.querySelector("[data-wdbusca]"); if (i) { i.value = v; i.dispatchEvent(new Event("input", { bubbles: true })); } }
    return;
  }
  if (!WA3.hilos) { c.innerHTML = `<div class="ia-carga"><i></i><i></i><i></i></div>`; waCargar(); return; }
  const lista = hs.map((x) => { const p = P[digitos(x.tel)], nom = (p && [...p.nombres][0]) || x.nombre || "+" + x.tel;
    return `<button type="button" class="wa-h${WA3.tel === x.tel ? " on" : ""}" data-watel="${esc(x.tel)}"><b>${esc(nom)}${+x.sin_leer ? `<span class="n3">${x.sin_leer}</span>` : ""}</b>
      <small>${x.ultimo_de === "sale" ? "Tú: " : ""}${esc(String(x.texto || "").slice(0, 70))}</small><em>${hace(x.ultimo)}</em></button>`; }).join("");
  let der = `<div class="al-dia"><b>Elige una conversación</b>A la derecha ves el chat y quién es el cliente.</div>`;
  if (WA3.tel) {
    const x = hs.find((y) => y.tel === WA3.tel) || {}, p = P[digitos(WA3.tel)], ms = WA3.hilo || [];
    const ficha = p ? `<div class="wa-cli"><b>${esc([...p.nombres][0] || "")}</b><small>${[p.sol.length ? p.sol.length + " solicitud" + (p.sol.length > 1 ? "es" : "") : "", p.vis.map((v) => v.nombre_unidad).filter(Boolean).slice(0, 2).join(", "), p.op.length ? "con operación" : ""].filter(Boolean).map(esc).join(" · ")}</small>
        <button class="btn btn-cl btn-sm" data-cliente="${digitos(WA3.tel)}">Ver cliente</button></div>`
      : `<div class="wa-cli"><b>${esc(x.nombre || "Cliente nuevo")}</b><small>No está registrado todavía.</small><button class="btn btn-cl btn-sm" data-wareg>Registrar</button></div>`;
    der = `${ficha}<div class="wa-msgs">${ms.map((m) => `<div class="wa-m ${m.de}"><p>${m.texto ? esc(m.texto).replace(/\*([^*\n]+)\*/g, "<b>$1</b>").replace(/\n/g, "<br>") : `<i>[${esc(m.tipo)}]</i>`}</p>${m.media && m.media.id ? `<button class="lnk" data-wamedia="${esc(m.media.id)}">Ver archivo</button>` : ""}<small>${fecha(m.ts, true)}${m.de === "sale" && m.estado ? " · " + ({ sent: "enviado", delivered: "entregado", read: "leído", failed: "falló" }[m.estado] || m.estado) : ""}</small></div>`).join("")}</div>
      ${x.ventana ? "" : `<p class="aviso3">Pasaron más de 24 horas desde su último mensaje: WhatsApp sólo deja escribirle con una plantilla aprobada. Contéstale desde el teléfono o espera a que escriba.</p>`}
      <div class="wa-env"><textarea name="wa_txt" rows="2" placeholder="Escribe tu respuesta"></textarea><div class="acciones"><button type="button" class="btn btn-cl btn-sm" data-waia><svg><use href="#i-chispa"/></svg>Con IA</button><button type="button" class="btn btn-yl btn-sm" data-waenv${on ? "" : " disabled"}>Mandar</button></div></div>`;
  }
  c.innerHTML = `${WA3.error ? `<p class="aviso3">${esc(WA3.error)}</p>` : ""}<div class="wa3"><div class="wa-l">${lista || `<p class="vacio3">Sin conversaciones todavía.</p>`}</div><div class="wa-r">${der}</div></div>`;
  const ms = c.querySelector(".wa-msgs"); if (ms) ms.scrollTop = ms.scrollHeight;
}
document.addEventListener("click", async (e) => {
  const h = e.target.closest("[data-watel]"); if (h) { WA3.tel = h.dataset.watel; WA3.hilo = null; waPintar(); return waCargar(); }
  if (e.target.closest("[data-waia]")) { const ms = (WA3.hilo || []).slice(-30).map((m) => `${m.de === "entra" ? "Cliente" : "GrúaXpert"}: ${m.texto || "[" + m.tipo + "]"}`).join("\n");
    return iaResponder({ texto: ms, tel: WA3.tel.slice(-10), registrado: !!personas(datosP())[digitos(WA3.tel)], alListo: (r, res) => {
      const b = document.createElement("button"); b.type = "button"; b.className = "btn btn-yl btn-sm"; b.textContent = "Usar en el chat";
      b.addEventListener("click", () => { const t = document.querySelector("[name=wa_txt]"); if (t) t.value = res.querySelector("[name=resp]").value; [...document.querySelectorAll(".hoja-fondo")].pop().remove(); });
      res.querySelector(".acciones").prepend(b); } }); }
  if (e.target.closest("[data-wareg]")) { const t = (WA3.hilo || []).filter((m) => m.de === "entra").map((m) => m.texto || "").join("\n"); pegarChat(); setTimeout(() => llenar({ t, tel: WA3.tel.slice(-10) }), 60); return; }
  const md = e.target.closest("[data-wamedia]");
  if (md) { md.disabled = true; try { const r = await llamarFn("gx-whatsapp", { accion: "media", media_id: md.dataset.wamedia }); const w = window.open(); if (w) w.document.write(`<img src="${r.data}" style="max-width:100%">`); } catch (x) { avisar(x.message); } md.disabled = false; return; }
  const b = e.target.closest("[data-waenv]"); if (!b) return;
  const t = document.querySelector("[name=wa_txt]"), texto = t ? t.value.trim() : ""; if (!texto) return avisar("Escribe el mensaje.");
  b.disabled = true; try { await llamarFn("gx-whatsapp", { accion: "enviar", tel: WA3.tel, texto }); t.value = ""; await waCargar(); } catch (x) { avisar(x.message); } b.disabled = false;
});

// ---- Pegar un chat: también liga el código «Ref.» del sitio -----------------------------------
let REF_PEND = null;
function pegarChat() {
  hoja({ titulo: "Pegar un chat de WhatsApp", nota: "Pega el chat o el mensaje del cliente. Saco nombre, teléfono, tipo de grúa, capacidad y el código del anuncio, y abro el registro que toca ya lleno para que lo revises.",
    campos: [{ nombre: "t", etiqueta: "Chat o mensaje", tipo: "texto_largo", requerido: true }, { nombre: "tel", etiqueta: "Su WhatsApp, si no viene en el texto", tipo: "tel" }],
    boton: "Leer", enviar: async (v) => {
      const r = leerChat(v.t); r.tel = r.tel || digitos(v.tel);
      const m = String(v.t).match(/\bRef\.?\s*([A-HJ-NP-Z2-9]{4})\b/i); if (m && r.tel.length === 10) REF_PEND = { cod: m[1].toUpperCase(), tel: r.tel, t: Date.now() };
      setTimeout(() => {
        if (r.vende) { ACCIONES.recibir(); llenar({ p_vendedor_nombre: r.nombre, p_vendedor_telefono: r.tel, p_familia: r.familia, p_capacidad_t: r.cap, p_nota: r.texto }); }
        else if (r.unidad) { ACCIONES.contacto(); llenar({ p_nombre: r.nombre, p_telefono: r.tel, p_unidad_folio: r.unidad, p_nota: r.texto }); }
        else { ACCIONES.busqueda(); llenar({ p_nombre: r.nombre, p_telefono: r.tel, p_familia: r.familia, p_capacidad: r.cap, p_nota: r.texto }); }
      }, 60);
      return r.vende ? "Quiere vender: revisa y completa la recepción." : r.unidad ? "Pregunta por una grúa nuestra: revisa el contacto." : "Busca una grúa: revisa la búsqueda.";
    } });
}
async function ligarRefPendiente() {
  if (!REF_PEND || Date.now() - REF_PEND.t > 15 * 60e3) { REF_PEND = null; return; }
  const d = datosP(), p = REF_PEND, cand = [...(d.bandeja || []).map((x) => ({ id: x.id, tel: x.telefono, f: x.recibida })), ...(d.visitas || []).map((v) => ({ id: v.id, tel: v.telefono, f: v.creado }))]
    .filter((x) => digitos(x.tel) === p.tel && Date.now() - new Date(x.f) < 20 * 60e3).sort((a, b) => (b.f > a.f ? 1 : -1))[0];
  if (!cand) return; REF_PEND = null;
  try { await comando("ref_ligar", { p_entidad_id: cand.id, p_cod: p.cod, p_origen: "chat" }, llaveNueva()); if (ATR) cargarAtr(true); } catch (e) { /* el cliente ya quedó registrado; el código se puede ligar después */ }
}

// ===== Secciones: una sola banda, filtros y listas clasificadas (30 dic 2026) =====
// Banda: la cifra que importa, su acción y el resto en «Más»; abajo, los filtros. Las gráficas se abren con su botón.
const anchoM = matchMedia("(min-width:1080px)");
const grafAb = (id) => { if (!vista.graf) { try { vista.graf = JSON.parse(localStorage.getItem("gx_graf") || "{}"); } catch (e) { vista.graf = {}; } } const v = vista.graf[id]; return !!v; };
const mos = (x) => { const t = x.a ? "button" : "div"; return `<${t}${x.a ? ` type="button" ${x.a}` : ""} class="bd-m${x.toca ? " toca" : ""}"${x.s ? ` title="${esc(x.s)}"` : ""}><b>${x.n}</b><span>${x.l}</span></${t}>`; };
const filT = (t, n, on, attr, av) => `<button type="button" class="fl${av ? " av" : ""}" aria-pressed="${!!on}" ${attr}>${t}${n == null ? "" : `<span class="n">${n}</span>`}</button>`;
const menuM = (bs, cl) => `<details class="mas-acc${cl || ""}"><summary class="btn btn-ic ${/bd-mas/.test(cl || "") ? "btn-vi" : "btn-cl"}" aria-label="Más acciones" title="Más acciones"><svg><use href="#g-pts"/></svg></summary><div class="acciones">${bs.join("")}</div></details>`;
const tabM = (o) => { const id = o.id || o.sec || "x", ab = !!o.der && (o.fijo || grafAb(id)), bs = String(o.acc || "").match(/<button\b[\s\S]*?<\/button>/g) || [], p = bs.find((b) => b.includes("btn-yl")), r = bs.filter((b) => b !== p);
  return `<div class="kp bd${ab ? " abre" : ""}${o.cl ? " " + o.cl : ""}"><div class="bd-a">${o.lado || ""}<div class="bd-n"><small>${o.l}</small><b>${o.n}</b>${o.em ? `<em>${o.em}</em>` : ""}</div>${o.t && o.t.length ? `<div class="bd-t c${o.t.length}">${o.t.map(mos).join("")}</div>` : ""}
    <div class="bd-ac">${p || ""}${r[0] ? r[0].replace('class="btn', `class="bd-2${p ? "" : " ver"} btn`) : ""}${o.nav || ""}${o.der && !o.fijo ? `<button type="button" class="btn btn-vi btn-ic" data-kpab="${id}" aria-pressed="${ab}" aria-label="Gráficas" title="Gráficas"><svg><use href="#i-grafica"/></svg></button>` : ""}${p ? r.length ? menuM(r.map((b, i) => i ? b : b.replace('class="btn', 'class="bd-2 btn')), " bd-mas" + (r.length < 2 ? " solo-tel" : "")) : "" : r.length > 1 ? menuM(r.slice(1), " bd-mas") : ""}</div></div>${o.pie || ""}${o.sec || o.fil || o.vis ? `<div class="fls-r"><div class="fls"${o.sec ? " data-filtros" : ""}>${o.sec ? "" : o.fil || ""}</div>${o.vis || ""}${o.sec ? selOrden(o.sec) : ""}</div>` : ""}${o.der ? `<div class="bd-g">${o.der}</div>` : ""}</div>`; };
document.addEventListener("click", (e) => { const b = e.target.closest("[data-kpab]"); if (!b) return; const id = b.dataset.kpab, v = !grafAb(id); vista.graf[id] = v; try { localStorage.setItem("gx_graf", JSON.stringify(vista.graf)); } catch (x) { /* sin memoria en este equipo */ } b.closest(".kp").classList.toggle("abre", v); b.setAttribute("aria-pressed", v); });
const bM = (acc, ic, t, oro, id) => `<button type="button" class="btn ${oro ? "btn-yl" : "btn-vi"} btn-sm" data-accion="${acc}" data-id="${id || ""}">${ic ? `<svg><use href="#${ic}"/></svg>` : ""}${t}</button>`;
// Menús «Más»: uno abierto a la vez; se cierran al elegir, al tocar fuera o con Esc
const cierraMas = (menos) => document.querySelectorAll(".mas-acc[open]").forEach((d) => { if (d !== menos) d.open = false; });
document.addEventListener("click", (e) => { const s = e.target.closest("summary"), m = e.target.closest(".mas-acc"); if (s) { cierraMas(m); e.stopPropagation(); return; } if (!m) cierraMas(); else if (e.target.closest(".btn")) setTimeout(cierraMas, 0); }, true);
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && document.querySelector(".mas-acc[open]")) { e.stopPropagation(); cierraMas(); } }, true);
document.addEventListener("toggle", (e) => { const d = e.target; if (!d.matches || !d.matches(".mas-acc") || !d.open) return; const c = d.querySelector(".acciones"); d.classList.remove("arriba", "izq"); const r = c.getBoundingClientRect(); d.classList.toggle("arriba", r.bottom > innerHeight - (anchoM.matches ? 12 : 84) && r.top > r.height + 60); d.classList.toggle("izq", r.left < 8); }, true);
// Botones de cada tarjeta: la acción que toca, WhatsApp y «Más»; nada de cinco botones por tarjeta
function acomodaAcc() {
  const max = matchMedia("(min-width:1280px)").matches ? 2 : 1;
  document.querySelectorAll(".lienzo .tarjeta>.acciones,.lienzo .rg-acc,.lienzo .uc .mx-acc,.lienzo .fila3>.r,.lienzo .pend-i>.b,.lienzo .al-f>.b,.lienzo .mx-paso .mx-acc").forEach((c) => {
    if (c.dataset.ok) return; c.dataset.ok = 1; const esR = c.matches(".fila3>.r,.pend-i>.b,.al-f>.b");
    const m0 = c.querySelector(":scope>.mas-acc"); if (m0) { [...m0.querySelectorAll(".acciones>*")].forEach((b) => c.insertBefore(b, m0)); m0.remove(); }
    const bs = [...c.children].filter((x) => x.matches(".btn:not(.cua)")); if (!bs.length) return;
    const esWa = (b) => /^(escribir|rg_escribir)$/.test(b.dataset.accion || "") || !!b.dataset.seg || /wa\.me|whatsapp/.test(b.getAttribute("href") || "");
    const w = bs.find(esWa), wp = w && !bs.some((b) => b !== w && b.matches(".btn-yl")), r = bs.filter((b) => b !== w).sort((a, b) => b.matches(".btn-yl") - a.matches(".btn-yl"));
    if (w) { const t = w.textContent.trim(); w.innerHTML = `<svg><use href="#i-wa"/></svg><span>${esc(t)}</span>`; w.title = t; w.setAttribute("aria-label", t); w.classList.remove("btn-yl", "btn-cl"); w.classList.add("btn-wa"); if (esR) w.classList.add("wa-i"); else if (!wp) w.classList.add("solo-i"); }
    r.forEach((b, i) => { if (i && b.matches(".btn-yl")) { b.classList.remove("btn-yl"); b.classList.add("btn-cl"); } });
    const lim = esR ? 1 : max, ver = esR && w && !anchoM.matches && !(r[0] && r[0].matches(".btn-yl")) ? [] : r.length <= (esR ? (anchoM.matches ? 2 : 1) : lim + (w ? 0 : 1)) ? r : r.slice(0, lim), mas = r.slice(ver.length), cola = c.querySelector(".cua");
    (wp ? [w].concat(ver) : ver.concat(w ? [w] : [])).forEach((b) => c.insertBefore(b, cola)); if (esR) c.classList.toggle("corto", !ver.length && !mas.length);
    if (mas.length) { const t = document.createElement("template"); t.innerHTML = menuM([], ""); const d = t.content.firstChild; mas.forEach((b) => d.lastChild.appendChild(b)); c.insertBefore(d, cola); }
  });
}
anchoM.addEventListener("change", () => { if (ultimo && ultimo.perfil === "interno") pintar(ultimo); });
// Teléfono: el nombre de la pantalla va en la barra de arriba, junto a los botones
function ponTitulo() {
  const h = document.querySelector(".tope .tit"), b = document.querySelector("header.barra"); if (!h || !b) return; let t = b.querySelector(".tit-m");
  if (!t) { t = document.createElement("div"); t.className = "tit-m"; t.setAttribute("aria-hidden", "true"); b.querySelector(".logo-a").insertAdjacentElement("afterend", t); b.querySelector(".logo-a").insertAdjacentHTML("beforeend", `<img class="logo-i" src="/assets/img/icono-192.png?v=4" alt="" width="36" height="36">`); }
  const s = h.querySelector("small") || h.querySelector("p"), n = h.querySelector("h1,h2,b"); t.innerHTML = `${s ? `<small>${s.innerHTML}</small>` : ""}<b>${n ? n.innerHTML.replace(/^Operación /, "") : "GrúaXpert"}</b>`;
}
const kpS = (ic, t, s) => `<p class="kp-s">${t}${s ? `<span>${s}</span>` : ""}</p>`;

const kpF = (xs, val) => { const mx = Math.max(1, ...xs.map((x) => x[1])); return `<div class="kp-f${val ? " an" : ""}">${xs.map((x) => { const t = x[2] ? "button" : "div";
  return `<${t}${x[2] ? ` type="button" ${x[2]}` : ""}><span>${x[0]}</span><i><em style="width:${x[1] ? Math.max(4, Math.round(x[1] / mx * 100)) : 0}%"></em></i><b>${val ? val(x[1]) : x[1]}</b></${t}>`; }).join("")}</div>`; };
const en90 = (f) => !!f && Date.now() - new Date(f) < 90 * 864e5;
function kpDias(fechas, que) {
  const dias = [...Array(14)].map((_, i) => hoyLocal(i - 13)), por = {}; fechas.filter(Boolean).forEach((f) => { const k = hoyLocalDe(new Date(f)); por[k] = (por[k] || 0) + 1; });
  const mx = Math.max(1, ...dias.map((k) => por[k] || 0)), n = dias.reduce((a, k) => a + (por[k] || 0), 0);
  return kpS("i-tendencia", que, `${n} en 14 días`) + `<div class="kp-b" role="img" aria-label="${que}: ${n} en 14 días">${dias.map((k, i) => { const q = por[k] || 0; return `<i class="${i === 13 ? "h" : ""}${q ? "" : " z"}" style="height:${q ? Math.max(14, Math.round(q / mx * 100)) : 6}%" title="${fecha(k)}: ${q}"></i>`; }).join("")}</div>`;
}
// «RT765E-2» no se parte en el guion
const nomG = (t) => esc(t).replace(/-(?=\d)/g, "-\u2060");
const pl = (n, s, p) => `${n} ${n === 1 ? s : p || s + "s"}`;
const precioU = (u) => +u.precio_lista || +((rcDe(u.id).en_sitio || {}).precio) || 0;
const uDe = (d, x) => (d.unidades || []).find((u) => (x.unidad && u.folio === x.unidad) || (x.nombre_unidad && u.nombre === x.nombre_unidad)) || {};

// Las bandas: la cifra propia de cada sección. El dinero sólo está en Dinero; el embudo, sólo en Resultados.
function panBandeja(d) {
  const b = (d.bandeja || []).filter((x) => !x.spam), p = b.filter((x) => !x.atendida), v = p.map((x) => +new Date(x.recibida)).sort((a, c) => a - c)[0], dias = v ? Math.floor((Date.now() - v) / 864e5) : 0;
  return tabM({ sec: "bandeja", acc: bM("contacto", "g-mas", "Contacto", 1) + bM("ia_responder", "i-chispa", "Contestar con IA", 0, "x") + bM("pegar", "i-wa", "Pegar un chat", 0, "x") + bM("exportar", "i-recibo", "Excel", 0, "solicitudes"),
    l: "Por contestar", n: p.length + (d.por_atender || []).length, em: p.length ? (dias >= 1 ? `La más antigua espera ${pl(dias, "día")}` : "Todas llegaron hoy") : "Estás al corriente",
    der: b.length > 2 ? `<div>${kpDias(b.map((x) => x.recibida), "Llegaron")}</div>` : "" });
}
function panRecepcion(d) {
  const p = (d.recepcion || []).filter((x) => ["recibida", "en_revision"].includes(x.estado)), rg = tareasReg(d).filter((x) => x.k === "Registros por recibir"), n = p.length + rg.length, pide = p.reduce((a, x) => a + (+x.neto_acordado || +x.neto_pedido || 0), 0) + rg.reduce((a, x) => a + (x.monto || 0), 0);
  return tabM({ sec: "recepcion", acc: bM("recibir", "g-mas", "Recibir grúa", 1) + bM("rg_invitar", "i-persona", "Invitar a un aliado") + bM("rg_liga", "i-externo", "Copiar liga de registro"), l: "Por revisar", n: n, em: n ? (pide ? `Piden ${mxnCorto(pide)}` : "Falta el neto que piden") : "Estás al corriente" });
}
function panUnidades(d, tab) {
  const un = deInv(d), v = un.filter(enVentaU), val = v.reduce((a, u) => a + precioU(u), 0), fam = {}; v.forEach((u) => { const k = FAMILIA[u.familia] || "Otra"; fam[k] = (fam[k] || 0) + precioU(u); });
  return tabM({ id: "unidades", sec: tab ? "" : "unidades", acc: bM("recibir", "g-mas", "Recibir grúa", 1) + bM("catalogo", "i-carpeta", "Catálogo en PDF", 0, "x") + bM("exportar", "i-recibo", "Excel", 0, "inventario"), nav: `<div class="solo-g">${vistaInv(tab || "unidades")}</div>`, vis: `<div class="solo-m">${vistaInv(tab || "unidades")}</div>`,
    l: "Valor a la venta", n: val ? mxnCorto(val) : "$0", em: `${pl(v.length, "grúa")} de ${un.length} en inventario`, der: !tab && Object.keys(fam).length > 1 ? `<div>${kpS("", "Valor por tipo de grúa")}${kpF(Object.entries(fam).sort((a, b) => b[1] - a[1]), mxnCorto)}</div>` : "" });
}
const pasoI = (v) => v.ofertas > 0 ? 3 : v.estado === "completed" ? 2 : v.estado === "scheduled" ? 1 : 0;
const PASOS_I = ["Preguntó", "Visita agendada", "Ya la vio", "Ofertó"], CLASE_I = ["agendar", "agendada", "realizada", "oferta"];
function panInteresados(d) {
  const v = (d.visitas || []).filter((x) => x.estado_interesado !== "converted" && x.publicacion_estado !== "sold" && x.estado !== "cancelled"), g = new Set(v.map((x) => x.nombre_unidad).filter(Boolean)), fr = seguimientosDe(d).frios.length;
  return tabM({ sec: "interesados", acc: bM("contacto", "g-mas", "Registrar", 1) + (fr ? bM("ver_seg", "i-reloj", `Se enfriaron (${fr})`, 0, "frios") : "") + bM("pegar", "i-wa", "Pegar un chat", 0, "x") + bM("exportar", "i-recibo", "Excel", 0, "interesados"),
    l: "Interesados activos", n: v.length, em: v.length ? `en ${pl(g.size, "grúa")}` : "Nadie en proceso", der: v.length > 2 ? `<div>${kpDias((d.visitas || []).map((x) => x.creado), "Interesados nuevos")}</div>` : "" });
}
const vsLista = (o) => o.precio_lista ? Math.round(o.monto / o.precio_lista * 100) : 0;
function panOfertas(d) {
  const o = d.ofertas || [], ab = o.filter((x) => ["received", "countered"].includes(x.estado)), m = ab.reduce((a, x) => a + (+x.monto || 0), 0);
  return tabM({ sec: "ofertas", acc: `<button type="button" class="btn btn-vi btn-sm" data-tab="interesados"><svg><use href="#i-persona"/></svg>Registrar oferta</button>`, l: "Sobre la mesa", n: m ? mxnCorto(m) : "$0", em: [ab.some((x) => x.estado === "received") ? `${ab.filter((x) => x.estado === "received").length} por responder` : "Ninguna por responder", ab.some((x) => x.estado === "countered") ? `${ab.filter((x) => x.estado === "countered").length} esperando al comprador` : ""].filter(Boolean).join(", ") });
}
function panOperaciones(d) {
  const viva = (d.operaciones || []).filter((x) => !["post_sale", "cancelled", "lost"].includes(x.estado)), ent = viva.filter((x) => x.estado === "delivery").length;
  return tabM({ sec: "operaciones", acc: `<button type="button" class="btn btn-vi btn-sm" data-tab="dinero"><svg><use href="#b-din"/></svg>Ver el dinero</button>` + bM("exportar", "i-recibo", "Excel", 0, "operaciones"), l: "Ventas en curso", n: viva.length, em: ent ? `${ent} por entregar` : viva.length ? "Ninguna por entregar" : "Se abren al aceptar una oferta" });
}
// ===== Cada sección: su banda, sus filtros y una lista con columnas (30 dic 2026) =====
const sec1 = (k, oc, banda, cuerpo) => `<section class="sec${oc}" data-panel="${k}">${banda}${cuerpo}</section>`;
const tel2 = (t) => digitos(t).replace(/^(\d{2})(\d{4})(\d{4})$/, "$1 $2 $3");
const est = (t, c) => `<span class="es${c ? " " + c : ""}">${t}</span>`;
const nomA = (n, a) => `${nomG(String(n || "").replace(/\s+(19|20)\d{2}$/, ""))}${a ? ` <i>${esc(String(a))}</i>` : ""}`;
const lin = (xs) => xs.filter(Boolean).join(", ");
const datosX = (xs) => { const v = xs.filter((x) => x && x[1]); return v.length ? `<dl class="dx">${v.map(([t, x]) => `<div${String(x).replace(/<[^>]+>/g, "").length > 64 ? ' class="w"' : ""}><dt>${t}</dt><dd>${x}</dd></div>`).join("")}</dl>` : ""; };

// El mensaje de un registro en línea viene como lista; se enseña como datos, sin repetir la grúa ni el precio
const delRegistro = (m) => String(m || "").split("\n").map((l) => l.trim()).filter(Boolean).map((l) => { const r = /^Registro (.+)$/.exec(l), fv = /^Fotos: (\d+) · Videos: (\d+)$/.exec(l), x = /^([^:]{2,60}): (.+)$/.exec(l); return r ? ["Registro", esc(r[1].replace(" · ", ", "))] : fv ? ["Fotos y videos", `${fv[1]} y ${fv[2]}`] : x ? [esc(x[1]), esc(x[2]).replace(/ · /g, x[2].length > 64 ? ". " : ", ")] : ["Mensaje", esc(l)]; }).filter(([t]) => !/^(Grúa|Precio que quiere recibir)$/.test(t));
// ---- Solicitudes
function secBandeja(d, oc) {
  const un = d.unidades || [], sub = Object.fromEntries((d.recepcion || []).filter((r) => r.submission_id).map((r) => [r.submission_id, r]));
  const av = (d.por_atender || []).map((a) => { const x = a.archivo, acc = [];
    if (x && x.estado === "recibido") acc.push(x.tipo === "comprobante_pago" ? `<button class="btn btn-yl btn-sm" data-accion="pago_visto" data-id="${x.id}" data-op="${a.operacion_id || ""}">Ya lo vi en el banco</button>` : B3("archivo_ok", x.id, "Aceptar", true));
    if (!x || x.estado !== "recibido") acc.push(B3("atendido", a.id, "Atendido", !x)); if (x) acc.push(B3("ver_archivo", x.id, `Ver ${x.mime === "application/pdf" ? "PDF" : "foto"}`)); if (x && x.estado === "recibido") acc.push(B3("archivo_no", x.id, "Rechazar")); if (a.operacion_id) acc.push(B3("expediente", a.operacion_id, "Ver operación"));
    return renglon({ k: a.id, f: "pend av", g: `<span class="ti${a.urgente ? " c" : ""}"><svg><use href="#i-campana"/></svg></span>`, t: esc(TIPO_AVISO[a.tipo] || "Aviso"), s: esc(a.quien || ""), c: [cel("", nomG(a.nombre_unidad || "—"), esc(String(a.texto || "").slice(0, 60))), cel("", "", "", "c-p"), cel("", a.urgente ? est(hace(a.creado), "r") : hace(a.creado), a.urgente ? "urgente" : "por atender")],
      acc: acc.join(""), x: `<p class="tx">${esc(a.texto)}</p>${a.nota ? `<p class="tx">«${esc(a.nota)}»</p>` : ""}${datosX([["Referencia", x && x.datos && x.datos.referencia ? esc(x.datos.referencia) : ""]])}` }); }).join("");
  const xs = (d.bandeja || []).filter((x) => !x.spam).sort((x, y) => (x.atendida - y.atendida) || (new Date(y.recibida) - new Date(x.recibida)));
  const fs = xs.map((x) => { const rg = deRegistro(x.mensaje), u = un.find((y) => x.unidad && String(y.folio || "").endsWith(x.unidad)) || {}, bu = x.busca || {}, rc = sub[x.id], vende = x.tipo === "sell_crane", busca = ["looking_for", "configuration"].includes(x.tipo), rec = vende && !rc;
    const que = rg.g ? nomG(sinTipo(rg.g)) : u.nombre ? nomG(u.nombre) : busca ? esc([FAMILIA[bu.familia] || bu.familia || "Una grúa", bu.capacidad ? String(bu.capacidad).replace(/\s*t(on.*)?$/i, "") + " t" : ""].filter(Boolean).join(", ")) : esc(String(x.mensaje || "Sin mensaje").slice(0, 46));
    const pz = rg.p || (u.id && precioU(u) ? mxn(precioU(u)) : ""), viejo = !x.atendida && Date.now() - new Date(x.recibida) > 4 * 36e5;
    return renglon({ k: x.id, f: `${x.atendida ? "hechas " : "pend "}${vende ? "pv" : busca ? "pb" : "pc"}`, off: x.atendida, g: rg.fam || u.familia || bu.familia ? gi(rg.fam || u.familia || bu.familia) : `<span class="ti"><svg><use href="#i-persona"/></svg></span>`, t: esc(x.nombre || "Sin nombre"), s: lin([esc(x.empresa || ""), tel2(x.telefono)]),
      c: [cel("", que, lin([vende ? (rc ? "ya está en Recepción" : rec ? "por recibir" : "") : busca ? "" : esc(TIPO[x.tipo] || ""), (x.coincidencias || []).length ? `tenemos ${x.coincidencias.length} así` : ""])), cel("", pz || "—", pz ? (vende ? "quiere recibir" : "precio de la grúa") : "", "c-p"), cel("", viejo ? est(hace(x.recibida), "r") : hace(x.recibida), x.atendida ? "contestada" : "sin contestar")],
      acc: (x.atendida ? (rec ? B3("recibir", x.id, "Recibir grúa") : "") : (rec ? B3("recibir", x.id, "Recibir grúa", true) : "") + B3("escribir", x.id, "Contestar", !rec, ` data-ctx="solicitud"`) + B3("atendida", x.id, "Ya le contestamos")) + btnNota("solicitud", x.id),
      x: `${rg.g ? datosX(delRegistro(x.mensaje)) : x.mensaje ? `<p class="tx">${esc(x.mensaje)}</p>` : ""}${datosX([["WhatsApp", tel2(x.telefono)], ["Prefiere el", x.fecha_preferida ? fecha(x.fecha_preferida) : ""], ["Folio de su solicitud", esc(String(x.id || "").replace(/-/g, "").slice(0, 8).toUpperCase())], ["Entró al panel como", rc ? fol(rc.folio) : ""]])}${coincidencias(x)}${notaLinea(x.id)}` }); }).join("");
  return sec1("bandeja", oc, panBandeja(d), listaL("sol", ["Persona", "Grúa", ">Precio", "Llegó"], av + fs, vacioL("Sin solicitudes", "Lo que escriban en el sitio cae aquí. Quien llame o mande WhatsApp se registra con «Contacto».")));
}
// ---- Interesados
function secInteresados(d, oc) {
  const fs = (d.visitas || []).filter((v) => v.estado_interesado !== "converted").map((v) => { const u = uDe(d, v), g = v.unidad ? gi(u.familia) : `<span class="ti"><svg><use href="#i-persona"/></svg></span>`, quien = esc(v.cliente || v.contacto || "Cliente"), s = tel2(v.telefono), pz = precioU(u);
    // A quien preguntó por una grúa que ya se vendió se le ofrece otra, no se le agenda visita.
    if (v.publicacion_estado === "sold") { const otra = wa(v.telefono, `Hola, te escribimos de GrúaXpert. La ${v.nombre_unidad} ya se vendió; tenemos otras parecidas que te pueden servir.`);
      return renglon({ k: v.id, f: "cerrada", off: 1, g, t: quien, s, c: [cel("", nomG(v.nombre_unidad || ""), "ya se vendió"), cel("", "—"), cel("", "Ofrecerle otra")], acc: (otra ? `<a class="btn btn-yl btn-sm" href="${otra}" target="_blank" rel="noopener">Ofrecerle otra</a>` : "") + B3("cerrar_int", v.id, "Cerrar"), x: "" }); }
    const vendible = ["published", "reserved"].includes(v.publicacion_estado), sin = sinSiguientePaso(v), p = pasoI(v), acc = [], nt = notasDe(v.id).filter((n) => n.seguimiento && !n.hecho).sort((a, b) => a.seguimiento < b.seguimiento ? -1 : 1)[0];
    const cita = v.estado === "scheduled" && v.agendada, paso = cita && new Date(v.agendada) < new Date(), falto = v.estado === "no_show";
    // Lo primero que toca según en qué va; nunca se pregunta cómo le fue antes de la cita.
    if (!v.unidad) acc.push(B3("int_corregir", v.id, "Elegir grúa", true));
    if (paso) acc.push(B3("realizada", v.id, "¿Cómo le fue?", true), B3("no_llego", v.id, "No llegó"));
    if (sin) acc.push(B3("sig_paso", v.id, "Poner paso", v.unidad && !paso && !falto, ` data-ent="interesado"`));
    if (falto) acc.push(B3("agendar", v.id, "Volver a agendar", true));
    if (v.unidad && (!v.estado || ["requested", "contacted"].includes(v.estado))) acc.push(B3("agendar", v.id, "Agendar visita", !v.ofertas && !sin));
    if (v.unidad && !cita) acc.push(B3("oferta", v.id, "Registrar oferta", !v.ofertas && !sin && vendible && v.estado === "completed"));
    acc.push(B3("escribir", v.id, "WhatsApp", false, ` data-ctx="interesado"`));
    if (cita) acc.push(B3("agendar", v.id, "Mover la visita"), B3("cancelar_cita", v.id, "Cancelar la visita"));
    if (v.estado === "completed") acc.push(B3("agendar", v.id, "Otra visita"));
    if (v.unidad && (v.publicacion_estado === "published" || enVentaFolio(v.unidad))) acc.push(B3("propuesta", v.id, "Propuesta"));
    if (v.unidad && ["requested", "contacted", "scheduled"].includes(v.estado)) acc.push(B3("reg_visita", v.id, v.registro ? "Registro de visita" : "Registrar visita"));
    if (cita) acc.push(B3("c_registro", v.id, "Hoja de registro"));
    if (v.unidad && (v.ofertas > 0 || ["scheduled", "completed"].includes(v.estado))) acc.push(B3("c_deposito_lead", v.id, "Convenio de depósito"));
    if (v.unidad && !v.rfc) acc.push(B3("facturacion", v.id, "Datos de facturación"));
    acc.push(btnNota("interesado", v.id)); acc.push(B3("int_datos", v.id, "Corregir datos")); acc.push(B3("cerrar_int", v.id, "Ya no le interesa"));
    const sig = nt ? [esc(nt.texto.length > 44 ? nt.texto.slice(0, 44) + "…" : nt.texto), lin([nt.seguimiento < hoyLocal() ? "atrasado, era el " + fecha(nt.seguimiento) : nt.seguimiento === hoyLocal() ? "hoy" : "el " + fecha(nt.seguimiento), esc(nt.responsable || "")])] : paso ? [est("Falta anotar cómo le fue", "a"), fecha(v.agendada, true), 1] : cita ? ["Visita", fecha(v.agendada, true)] : sin ? [est(falto ? "No llegó, falta qué sigue" : "Sin siguiente paso", "a"), "", 1] : ["—", ""];
    return renglon({ k: v.id, f: (v.unidad ? CLASE_I[p] : "singrua") + (sin ? " sinpaso" : ""), at: `data-oprecio="${pz}" data-opaso="${p}"`, g, t: quien, s, n: v.publicacion_estado === "reserved" ? "La apartó otro; sigue él" : "",
      c: [cel("", v.unidad ? nomG(v.nombre_unidad || "Sin grúa") : "Falta saber cuál", pz ? mxn(pz) : v.dijo ? esc(String(v.dijo).slice(0, 60)) : ""), cel("", segm(p, 4, PASOS_I[p]), (v.ofertas > 1 ? `${v.ofertas} ofertas` : falto ? "No llegó" : PASOS_I[p]) + (p || falto ? "" : " " + hace(v.creado)), "c-s"), cel("", sig[0], sig[1], sig[2] ? "c-f" : "")], acc: acc.join(""),
      x: `${datosX([["Contacto", v.contacto && v.contacto !== v.cliente ? esc(v.contacto) : ""], ["Preguntó", lin([hace(v.creado), { whatsapp: "por WhatsApp", phone: "por teléfono", referral: "recomendado", web: "por el sitio" }[v.canal]])], ["Visita", v.agendada ? fecha(v.agendada, true) + (v.confirmo ? ", confirmó" : "") : v.preferida ? "Prefiere el " + fecha(v.preferida) : ""], ["Registro para la visita", v.unidad && v.estado === "scheduled" ? (regCompleto(v) ? "Completo" : "Falta") : ""], ["RFC", v.rfc ? esc(v.rfc) : v.ofertas ? "Falta" : ""], ["Dónde se muestra", v.visitas_lugar ? `${esc(v.visitas_lugar.lugar)}, ${esc(v.visitas_lugar.horario)}` : ""], ["Empresa", esc(v.empresa || "")], ["Dijo", v.dijo ? esc(v.dijo) : ""]])}${notaLinea(v.id)}` }); }).join("");
  const cer = (d.cerrados || []).map((v) => renglon({ k: v.id, f: "cerrado", off: 1, g: v.unidad ? gi(uDe(d, v).familia) : `<span class="ti"><svg><use href="#i-persona"/></svg></span>`, t: esc(v.cliente || v.contacto || "Cliente"), s: tel2(v.telefono),
    c: [cel("", v.nombre_unidad ? nomG(v.nombre_unidad) : "Sin grúa elegida"), cel("", est(esc(MOT_CIERRE[v.clave] || v.motivo || "Cerrado")), hace(v.fecha), "c-s"), cel("", esc(v.nota || "—"), v.firma ? "lo cerró " + esc(v.firma) : "")], acc: B3("retomar_int", v.id, "Retomar", true) + (v.telefono ? `<a class="btn btn-cl btn-sm" href="${esc(wa(v.telefono, `Hola ${primerNombre(v.contacto || v.cliente)} 👋 Te escribimos de *GrúaXpert*. `))}" target="_blank" rel="noopener">WhatsApp</a>` : ""),
    x: `${datosX([["Preguntó", hace(v.creado)], ["Se cerró", fecha(v.fecha, true)], ["Nota", esc(v.nota || "")]])}${notaLinea(v.id)}` })).join("");
  return sec1("interesados", oc, panInteresados(d), listaL("int", ["Cliente", "Grúa", "Avance", "Qué sigue"], fs + cer, vacioL("Sin interesados", "Registra a quien pregunte por una grúa: aquí se ve hasta dónde llegó y qué sigue.")));
}
// ---- Inventario
function filaUnidad(u) {
  const r = rcDe(u.id), rr = r.asset_id ? r : null, sp = siguientePaso(u, rr), et = etapaUnidad(u, rr), pz = precioU(u), venta = u.publicacion === "published" || (rr && rr.en_sitio && !["sold", "reserved"].includes(u.publicacion)), sold = u.publicacion === "sold", dias = diasEnteros(u.publicada_desde || (rr || {}).recibida);
  const f = (u.publicacion === "reserved" ? "apart" : venta ? "venta" : sold ? "cerrada" : "proceso") + (enVentaU(u) && !(u.interesados || 0) ? " sinint" : "") + (u.documentos_pendientes && !sold ? " docs" : "") + (sinVendedor(rr) ? " sinv" : "");
  const comp = sold || u.publicacion === "reserved" ? ((datosP().operaciones || []).find((o) => o.unidad === u.folio && !["cancelled", "lost"].includes(o.estado)) || {}).comprador : "";
  const paso = sp && !["A la venta", "Apartada", "Vendida"].includes(sp[0]) ? esc(sp[0]) : "";
  return renglon({ k: u.id, f, off: sold, at: `data-oprecio="${pz || 0}" data-odias="${dias || 0}" data-oint="${u.interesados || 0}"`, ir: irU(u.id), g: fotoMarco(u, rr, u.familia, "mx-foto"), t: nomA(u.nombre, u.anio), s: lin([fol(u.folio), esc(u.ciudad || "")]),
    c: [cel("", u.capacidad_t ? `${esc(String(+u.capacidad_t))} t` : "—", u.horometro ? Number(u.horometro).toLocaleString("es-MX") + " h" : "", "c-l"),
      cel("", venta || sold || u.publicacion === "reserved" ? est(esc(estadoU(u, rr)), u.publicacion === "reserved" ? "a" : sold ? "z" : "v") : segm(et, 8, ETAPAS_U[et]), paso || (venta && dias != null ? pl(dias, "día") : comp ? "a " + esc(comp) : sold || u.publicacion === "reserved" ? "" : esc(ETAPAS_U[et])), "c-s"),
      cel("", sinVendedor(rr) ? est("Por registrar", "a") : esc((rr || {}).vendedor || "—"), rr && (rr.neto_acordado || rr.neto_pedido) ? "recibe " + mxnCorto(rr.neto_acordado || rr.neto_pedido) : "", "c-l"),
      cel("", pl(u.interesados || 0, "interesado"), lin([u.ofertas ? pl(u.ofertas, "oferta") : "", u.documentos_pendientes && !sold ? `<u>faltan ${pl(u.documentos_pendientes, "papel", "papeles")}</u>` : ""])), cel("", pz ? mxn(pz) : "Por definir", "", "c-p")], acc: sp && sp[2] ? sp[2] : "" });
}
const deInv = (d) => (d.unidades || []).filter((u) => !u.recepcion || u.recepcion === "aceptada");
const secUnidades = (d, oc) => sec1("unidades", oc, panUnidades(d), listaL("inv", ["Grúa", "-Capacidad", "En qué va", "-Vendedor", "Movimiento", ">Precio"], deInv(d).map(filaUnidad).join(""), vacioL("Sin grúas", "Cuando aceptes una en Recepción, pasa a esta lista.")));
// ---- Recepción: todo lo que llega antes de entrar al inventario
function secRecepcion(d, oc) {
  const pts = (d.puntos_recepcion || []).filter((x) => x.o).length || 1, fs = (d.recepcion || []).filter((r) => r.estado !== "aceptada").map((r) => { const ab = ["recibida", "en_revision"].includes(r.estado), ok = Math.max(0, pts - (r.faltan || []).length);
    return renglon({ k: r.asset_id, f: ab ? "pend rev" : "rech", off: !ab, ir: irU(r.asset_id), g: fotoMarco(null, r, r.familia, "mx-foto"), t: nomA(r.nombre, r.anio), s: lin([fol(r.folio), esc(r.ciudad || "")]),
      c: [cel("", sinVendedor(r) ? est("Por registrar", "a") : esc(r.vendedor || "—"), tel2(r.telefono)), cel("", ab ? barrita(ok / pts * 100) : est("No tomada", ""), ab ? `Revisión previa, ${ok} de ${pts}` : esc(r.motivo || ""), "c-s"), cel("", hace(r.recibida), esc(CANAL_RC[r.canal] || r.canal || ""), "c-l"), cel("", r.neto_acordado || r.neto_pedido ? mxn(r.neto_acordado || r.neto_pedido) : "—", r.neto_acordado ? "acordado" : r.neto_pedido ? "" : "falta su neto", "c-p")],
      acc: ab ? ((r.faltan || []).length ? B3("unidad", r.asset_id, "Revisar", true) : B3("rc_aceptar", r.asset_id, "Aceptar", true)) + (r.telefono ? B3("escribir", r.asset_id, "Escribirle", false, ` data-ctx="vendedor"`) : "") : "" }); }).join("");
  return sec1("recepcion", oc, panRecepcion(d), listaL("rec", ["Grúa", "Quién la vende", "En qué va", "-Llegó", ">Quiere recibir"], fs + filasReg(d), vacioL("Nada por recibir", "Aquí caen las grúas que mandan los vendedores. Al aceptarlas pasan a Inventario.")));
}
// ---- Ofertas
function secOfertas(d, oc) {
  const fs = (d.ofertas || []).map((o) => { const rec = o.estado === "received", esp = o.estado === "countered", ab = rec || esp, acc = [], p = vsLista(o), v = o.vigente_hasta, lead = (d.visitas || []).some((x) => x.id === o.lead_id);
    // Precio firme (0052): debajo de la lista no hay «Aceptar»; se contesta con la lista y, si dice que sí, se marca «Aceptó el precio».
    if (rec) acc.push(o.debajo_lista ? "" : B3("aceptar", o.id, "Aceptar", true), B3("contraoferta", o.id, o.debajo_lista ? "Contestar con el precio" : "Contraoferta", o.debajo_lista), B3("rechazar", o.id, "Rechazar"));
    if (esp) acc.push(B3("aceptar", o.id, "Aceptó el precio", true), B3("of_contra", o.id, "Mandarle la respuesta"), B3("rechazar", o.id, "No siguió"));
    if (o.estado === "accepted" && !o.operacion_id) acc.push(o.rfc ? B3("abrir", o.id, "Abrir operación", true) : B3("facturacion", o.lead_id, "Datos de facturación", true), B3("of_aceptada", o.id, "Avisarle"));
    if (o.operacion_id) acc.push(B3("expediente", o.operacion_id, "Ver operación"));
    if (lead && !esp) acc.push(B3("escribir", o.lead_id, "WhatsApp", false, ` data-ctx="interesado"`));
    if (lead && (ab || (o.estado === "accepted" && !o.operacion_id))) acc.push(btnNota("interesado", o.lead_id), B3("cerrar_int", o.lead_id, "Ya no le interesa"));
    return renglon({ k: o.id, f: rec ? "abiertas" : esp ? "espera" : o.estado === "accepted" ? "acep" : o.estado === "rejected" ? "rech" : "cerradas", off: !ab && o.estado !== "accepted", g: gi(uDe(d, o).familia), t: nomG(o.nombre_unidad), s: esc(o.comprador || (lead ? quienEs(buscar("visitas", o.lead_id)) : "Comprador sin razón social")),
      c: [cel("", o.precio_lista ? barrita(p) : "—", o.precio_lista ? `${p} % de ${mxnCorto(o.precio_lista)}` : "", "c-s"), cel("", fecha(o.recibida), hace(o.recibida), "c-l"), cel("", ab && v ? `${v < hoyLocal() ? "Venció" : "Vence"} el ${fecha(v)}` : est(esc(estadoOferta(o).replace(/ · bajo piso/, "")), o.estado === "accepted" ? "v" : ab ? "a" : ""), ab && v ? esc(estadoOferta(o)) : o.estado === "accepted" && !o.operacion_id ? (o.rfc ? "falta abrir la venta" : "falta su RFC") : ""), cel("", mxn(o.monto), "", "c-p")], acc: acc.join(""),
      x: datosX([["Precio de la grúa", o.precio_lista ? mxn(o.precio_lista) : ""], [o.monto < o.precio_lista ? "Le falta" : "Arriba del precio", o.precio_lista && o.monto !== o.precio_lista ? mxn(Math.abs(o.precio_lista - o.monto)) : ""], ["Contra el mínimo", o.debajo_lista ? "Debajo del precio firme" : o.piso != null && !d.precio_firme ? (o.monto < o.piso ? "Debajo del mínimo" : "Cumple el mínimo") : ""], ["RFC del comprador", o.rfc ? esc(o.rfc) : o.estado === "accepted" ? "Falta" : ""]]) }); }).join("");
  return sec1("ofertas", oc, panOfertas(d), listaL("ofe", ["Grúa y comprador", "Contra el precio", "-Llegó", "Estado", ">Ofrece"], fs, vacioL("Sin ofertas", "Se registran desde cada interesado, cuando ya vio la grúa.")));
}
// ---- Operaciones
function secOperaciones(d, oc) {
  const fs = (d.operaciones || []).map((o) => { const cae = ["cancelled", "lost"].includes(o.estado), ven = o.estado === "post_sale", i = PASOS_O.findIndex((x) => x[1].includes(o.estado)), co = o.monto ? Math.min(100, Math.round((+o.recibido || 0) / o.monto * 100)) : 0, falta = pldFaltan(o), sat = (o.monto || 0) >= umbralAviso();
    return renglon({ k: o.id, f: ven ? "vend" : cae ? "canc" : "activas" + (falta ? " pld" : ""), off: cae, g: gi(uDe(d, o).familia), t: nomG(o.nombre_unidad), s: lin([fol(o.folio), esc(o.comprador || "")]),
      c: [cel("", cae ? est(esc(estadoOp(o.estado))) : segm(Math.max(0, i), 6, (PASOS_O[i] || [""])[0]), cae ? "" : esc((PASOS_O[i] || [estadoOp(o.estado)])[0]), "c-s"), cel("", cae ? "—" : barrita(co), cae ? "" : `${co} % cobrado`), cel("", cae ? "—" : falta ? est(`Faltan ${falta}`, "a") : est("Completo", "v"), cae ? "" : sat && !(o.pld || {}).aviso_folio && venceAviso(o) ? `aviso al SAT, ${fecha(venceAviso(o))}` : "", "c-l"), cel("", mxn(o.monto), "", "c-p")],
      acc: B3("expediente", o.id, "Ver expediente", true) + (cae ? ((of) => of && (d.visitas || []).some((v) => v.id === of.lead_id && v.estado_interesado === "converted") ? B3("retomar_int", of.lead_id, "Retomar al comprador") : "")((d.ofertas || []).find((x) => x.operacion_id === o.id)) : B3("c_deposito", o.id, "Convenio de depósito") + B3("pld", o.id, "Antilavado") + (puedeDir() ? B3("acceso_comprador", o.id, "Acceso del comprador") : "")),
      x: datosX([["Antilavado", cae ? "" : falta ? est(`Faltan ${pl(falta, "dato")}`, "a") : "Completo"], ["Cobrado", mxn(o.recibido || 0)], [o.margen != null ? "Ganancia" : "Por ganar", mxn(o.margen != null ? o.margen : o.margen_esperado)], [o.entregada || cae ? "Apartado por devolver" : "Apartado en resguardo", o.apartado_por_liquidar ? mxn(o.apartado_por_liquidar) : ""], ["Garantía hasta el", o.garantia_hasta ? fecha(o.garantia_hasta) : ""], ["Aviso al SAT", cae || !sat ? "" : (o.pld || {}).aviso_folio ? esc(o.pld.aviso_folio) : venceAviso(o) ? "Vence el " + fecha(venceAviso(o)) : "Al cerrar la venta"]]) }); }).join("");
  return sec1("operaciones", oc, panOperaciones(d), listaL("ope", ["Grúa y comprador", "Paso", "Cobro", "-Antilavado", ">Precio"], fs, vacioL("Sin ventas en curso", "Al aceptar una oferta se abre aquí su operación: papeles, pago y entrega.", "")));
}
// ---- Avisos que mandó el sistema (Ajustes)
function secAvisos(d) {
  const av = d.avisos || [], fl = vista.filtroAvisos || "todos", cu = (k) => av.filter((m) => k === "todos" || m.rol === k).length, xs = av.filter((m) => fl === "todos" || m.rol === fl);
  return `<p class="nota-modo ${d.avisos_modo === "real" ? "real" : ""}">${d.avisos_modo === "real" ? `Los avisos de clientes reales salen por correo${d.avisos_whatsapp ? " y WhatsApp" : "; WhatsApp todavía no está conectado"}.` : "<b>Modo simulación.</b> Ningún aviso sale a la calle: aquí ves qué recibiría cada persona."}</p>
    <div class="fls cl${av.length ? "" : " oculto"}">${[["todos", "Todos"], ["equipo", "Equipo"], ["vendedor", "Vendedores"], ["comprador", "Compradores"], ["inspector", "Inspectores"]].filter(([k]) => k === "todos" || cu(k)).map(([k, t]) => filT(t, cu(k), fl === k, `data-accion="filtro_avisos" data-id="${k}"`)).join("")}</div>
    ${listaL("avi", ["Aviso", "Para", "-Por", "Estado", "-Cuándo"], xs.map((m) => { const e = ESTADO_AVISO[m.estado] || [m.estado, ""]; return renglon({ k: m.id, ir: `data-accion="ver_aviso" data-id="${m.id}"`, g: `<span class="ti"><svg><use href="#${m.canal === "whatsapp" ? "i-wa" : "i-correo"}"/></svg></span>`, t: esc(m.asunto), s: "", c: [cel("", esc(m.nombre || ROL_AVISO[m.rol] || m.rol), esc(m.para || "")), cel("", m.canal === "whatsapp" ? "WhatsApp" : "Correo", "", "c-l"), cel("", est(esc(e[0]), { ok: "v", yl: "a", alta: "r" }[e[1]] || ""), "", "c-e"), cel("", hace(m.creado), "", "c-l")] }); }).join(""), vacioL("Sin avisos todavía", ""))}`;
}
const secCuentas = () => `<div class="ctas">${HERRAMIENTAS.map(([t, fs]) => `<div class="caja"><h3>${esc(t)}</h3>${fs.map(([u, ic, n, s]) => `<a class="cta" href="${esc(u)}"${/^https?:/.test(u) ? ' target="_blank" rel="noopener noreferrer"' : ""}><span class="ti"><svg><use href="#${ic}"/></svg></span><span><b>${esc(n)}</b><small>${esc(s)}</small></span><svg class="ch"><use href="#i-externo"/></svg></a>`).join("")}</div>`).join("")}</div>`;
// ---- Contactos: todos los que han escrito, con su ficha y su chat
const vecesDe = (p) => p.sol.length + p.vis.filter((v) => !p.sol.some((s) => s.lead_id === v.id)).length;
function directorioWa(d, on) {
  const P = Object.values(personas(d)).map((p) => { const fs = p.sol.map((x) => x.recibida).concat(p.vis.map((v) => v.creado), p.cer.map((v) => v.fecha || v.creado), p.cot.map((c) => c.creada)).filter(Boolean).sort(), u = p.vis.concat(p.cer).map((v) => v.nombre_unidad).filter(Boolean)[0], s = p.sol.slice().sort((a, b) => a.recibida < b.recibida ? 1 : -1)[0], rg = s ? deRegistro(s.mensaje) : {}, ux = uDe(d, { nombre_unidad: u });
    return { tel: p.tel, n: [...p.nombres][0] || tel2(p.tel), u: u || sinTipo(rg.g) || (s ? (s.tipo === "sell_crane" && s.mensaje ? String(s.mensaje).replace(/\s+/g, " ").slice(0, 70) : TIPO[s.tipo]) : ((((p.cot[0] || {}).opciones || [])[0]) || {}).titulo || "Sin grúa elegida"), fam: ux.familia || rg.fam, f: fs[fs.length - 1], q: vecesDe(p), pend: p.sol.some((x) => !x.atendida), g: p.op.length ? "co" : p.vis.length ? "in" : s && s.tipo === "sell_crane" ? "ve" : s ? "es" : p.cot.length ? "ct" : "ce", nc: p.cot.length, of: p.of.length }; }).sort((a, b) => a.f < b.f ? 1 : -1);
  const GR = [["co", "Compraron o apartaron"], ["in", "Interesados en una grúa"], ["ve", "Quieren vender"], ["ct", "Con cotización"], ["es", "Sólo han escrito"], ["ce", "Cerrados"]], fl = vista.coF && P.some((p) => p.g === vista.coF) ? vista.coF : "*", np = P.filter((p) => p.pend).length;
  return `${tabM({ id: "wa", l: "Contactos", n: P.length, em: np ? `${np} sin contestar` : "Todos contestados", acc: bM("contacto", "g-mas", "Registrar", 1) + bM("ia_responder", "i-chispa", "Contestar con IA", 0, "x") + bM("pegar", "i-wa", "Pegar un chat", 0, "x"),
      fil: GR.filter(([k]) => P.some((p) => p.g === k)).length > 1 ? filT("Todos", P.length, fl === "*", 'data-cof="*"') + GR.map(([k, t]) => [k, t, P.filter((p) => p.g === k).length]).filter((x) => x[2]).map(([k, t, q]) => filT(t, q, fl === k, `data-cof="${k}"`)).join("") : "", vis: P.length > 4 ? `<label class="busq"><svg><use href="#i-lupa"/></svg><input type="search" data-wdbusca placeholder="Nombre, teléfono o grúa" aria-label="Buscar en contactos"></label>` : "" })}
    ${P.length ? `<div class="rejilla tabla l-con">${cabC(["Contacto", "Grúa", "Ha escrito", "-Último contacto"])}${GR.filter(([k]) => fl === "*" || fl === k).map(([k, t]) => { const xs = P.filter((p) => p.g === k); return xs.length ? `<h3 class="gr">${t}<span>${xs.length}</span></h3>` + xs.map((p) => `<article class="lr co${p.pend ? " pd" : ""}" data-wd="${esc(normal(p.n + " " + p.tel + " " + p.u))}"><div class="lr-r" tabindex="0" data-cliente="${p.tel}"><span class="c-g">${p.fam ? gi(p.fam) : `<span class="ini">${esc(p.n.charAt(0).toUpperCase())}</span>`}</span><div class="c-t"><b>${esc(p.n)}</b><small>${tel2(p.tel)}</small></div>${cel("", nomG(p.u), p.of ? pl(p.of, "oferta") : "", "c-u")}${cel("", p.pend ? est("Sin contestar", "a") : p.q ? pl(p.q, "vez", "veces") : p.nc ? pl(p.nc, "cotización", "cotizaciones") : est("Cerrado"), "", "c-e")}${cel("", hace(p.f), fecha(p.f), "c-l")}<div class="c-a"><a class="btn lr-w" href="${esc(wa(p.tel, ""))}" target="_blank" rel="noopener" title="Escribir por WhatsApp" aria-label="Escribir por WhatsApp"><svg><use href="#i-wa"/></svg></a><svg class="ch"><use href="#i-chev"/></svg></div></div></article>`).join("") : ""; }).join("")}</div>`
      : vacioL("Sin contactos todavía", "Quien escriba por el sitio o registres por WhatsApp aparece aquí.", "")}`;
}
document.addEventListener("click", (e) => { const b = e.target.closest("[data-cof]"); if (b) { vista.coF = b.dataset.cof; waPintar(); } });
const PASOS_O = [["Apartada", ["opened", "negotiation", "reserved"]], ["Papeles", ["due_diligence"]], ["Pago", ["funding"]], ["Cierre", ["closing"]], ["Entrega", ["delivery"]], ["Vendida", ["post_sale"]]];
const rutaN = (ts, i, si) => `<div class="ruta-n" role="img" aria-label="${esc(ts[i] || "")}: paso ${i + 1} de ${ts.length}">${ts.map((t, k) => `<div class="${k === i ? "ya" : (si ? si[k] : k < i) ? "ok" : ""}"><i></i><span>${t}</span></div>`).join("")}</div>`;


// ---- Recepción: la revisión previa se abre punto por punto cuando se va a hacer
document.addEventListener("click", (e) => { const b = e.target.closest("[data-verp]"); if (!b) return; const S = (vista.rcVer = vista.rcVer || {}), id = b.dataset.verp; S[id] = !S[id]; const a = b.closest(".rc"); a.classList.toggle("ver", S[id]); b.textContent = S[id] ? "Cerrar la revisión" : "Hacer la revisión"; });

// ---- Tableros sobre cada lista y su orden
const ORDEN = { bandeja: [["", "Más recientes"], ["viejas", "Más antiguas"]], unidades: [["", "Como entraron"], ["-precio", "Mayor precio"], ["precio", "Menor precio"], ["-dias", "Más días a la venta"], ["-int", "Más interesados"]], interesados: [["", "Más recientes"], ["-precio", "Grúa más cara"], ["-paso", "Más avanzados"]] };
const selOrden = (s) => ORDEN[s] ? `<label class="orden${(vista.orden || {})[s] ? " con" : ""}"><span>Ordenar</span><svg><use href="#g-orden"/></svg><select data-orden="${s}" aria-label="Ordenar">${ORDEN[s].map(([v, t]) => `<option value="${v}"${((vista.orden || {})[s] || "") === v ? " selected" : ""}>${t}</option>`).join("")}</select></label>` : "";
const vistaInv = (k) => `<div class="vseg" role="group" aria-label="Cómo ver el inventario">${[["unidades", "Lista"], ["tablero", "Tablero"]].map(([x, t]) => `<button type="button" data-tab="${x}" aria-pressed="${x === k}">${t}</button>`).join("")}</div>`;
// Primero por grupo; dentro de cada grupo, el orden que se eligió
function aplicarOrden() {
  Object.keys(GRUPOS_L).forEach((s) => { const v = (vista.orden || {})[s], rej = document.querySelector(`[data-panel="${s}"] .rejilla`); if (!rej) return;
    const xs = [...rej.querySelectorAll(":scope > article")]; xs.forEach((x, i) => { if (x.dataset.o0 == null) x.dataset.o0 = i; });
    const n = (x, k) => +x.dataset["o" + k] || 0, c = String(v || "").replace("-", "");
    xs.sort((a, b) => grupoL(s, a) - grupoL(s, b) || (!v ? a.dataset.o0 - b.dataset.o0 : v === "viejas" ? b.dataset.o0 - a.dataset.o0 : v[0] === "-" ? n(b, c) - n(a, c) : n(a, c) - n(b, c)) || a.dataset.o0 - b.dataset.o0).forEach((x) => rej.appendChild(x)); });
}
document.addEventListener("change", (e) => { const s = e.target.closest("[data-orden]"); if (!s) return; (vista.orden = vista.orden || {})[s.dataset.orden] = s.value; s.closest(".orden").classList.toggle("con", !!s.value); aplicarOrden(); aplicarFiltros(); s.blur(); });
// ---- Alertas: por causa, para mañana y una por una
const NO_POSP = new Set(["Antilavado", "Apartados por devolver"]);
const pospuestas = () => { try { const p = JSON.parse(localStorage.getItem("gx_posp") || "{}"), h = Date.now(); Object.keys(p).forEach((k) => { if (p[k] < h) delete p[k]; }); return p; } catch (e) { return {}; } };
function posponer(id) { const p = pospuestas(), m = new Date(); m.setDate(m.getDate() + 1); m.setHours(6, 0, 0, 0); p[id] = +m; try { localStorage.setItem("gx_posp", JSON.stringify(p)); } catch (e) { /* sin memoria en este equipo */ } }
const idAl = (a) => `${a.k}|${a.id || a.t}`;
const conPosp = (A) => { const p = pospuestas(), v = A.filter((a) => a.n === "i" || NO_POSP.has(a.k) || !p[idAl(a)]); v.posp = A.length - v.length; return v; };
const icAl = (a) => a.fam ? gi(a.fam) : `<span class="ti${a.n === "c" ? " c" : ""}"><svg><use href="#${a.ic}"/></svg></span>`;
function rutaAlertas() {
  const vivas = () => alertasDe(datosP()).filter((a) => a.n !== "i").sort((a, b) => (b.n === "c") - (a.n === "c"));
  let xs = vivas(), tot = xs.length, i = 0, act = null; if (!tot) return avisar("No hay nada atrasado.");
  const f = document.createElement("div"); f.className = "hoja-fondo"; f.innerHTML = `<div class="hoja aparece rutx" role="dialog" aria-label="Resolver una por una"></div>`;
  const obs = new MutationObserver(() => queueMicrotask(() => { if (!f.isConnected) return obs.disconnect(); xs = vivas(); const k = xs.findIndex((a) => idAl(a) === act); if (k >= 0) i = k; pinta(); }));
  const cerrar = () => { obs.disconnect(); f.remove(); document.removeEventListener("keydown", tecla); }, tecla = (e) => { if (e.key === "Escape" && [...document.querySelectorAll(".hoja-fondo")].pop() === f) cerrar(); };
  function pinta() {
    const c = f.firstChild, hechas = Math.max(0, tot - xs.length);
    if (!xs.length) { c.innerHTML = `<div class="rutx-fin"><span class="ti"><svg><use href="#i-escudo"/></svg></span><h3>Quedaste al corriente</h3><p class="nota">No queda nada atrasado por hoy.</p></div><div class="pie"><button type="button" class="btn btn-yl" data-cerrar>Listo</button></div>`; return; }
    if (i >= xs.length) i = 0; const a = xs[i]; act = idAl(a);
    c.innerHTML = `<div class="rutx-p"><span>${i + 1} de ${xs.length}</span>${hechas ? `<span class="ok">${pl(hechas, "resuelta")}</span>` : ""}<i><em style="width:${Math.round(hechas / tot * 100)}%"></em></i></div>
      <div class="rutx-a">${icAl(a)}<div><small class="${a.n === "c" ? "c" : ""}">${esc(a.k)}</small><h3>${nomG(a.t)}</h3><p class="nota">${esc([a.s, [a.v, a.vs].filter(Boolean).join(" ").trim()].filter(Boolean).join(", "))}</p></div></div><div class="rutx-b">${a.r || ""}</div>
      <div class="pie">${a.nota || NO_POSP.has(a.k) ? "" : `<button type="button" class="btn btn-cl" data-man>Para mañana</button>`}<button type="button" class="btn btn-cl" data-sigue>${xs.length > 1 ? "Siguiente" : "Cerrar"}</button></div>`;
  }
  f.addEventListener("click", (e) => {
    if (e.target === f || e.target.closest("[data-cerrar]")) return cerrar();
    if (e.target.closest("[data-sigue]")) { if (xs.length < 2) return cerrar(); i = (i + 1) % xs.length; return pinta(); }
    if (e.target.closest("[data-man]")) { posponer(act); xs = vivas(); vista.navega = 1; document.body.classList.add("navegando"); pintar(ultimo); return pinta(); }
    const ir = e.target.closest("[data-ir]"); if (ir) { cerrar(); return irA(ir.dataset.ir, ir.dataset.key); }
    const b = e.target.closest("[data-accion]"); if (!b) return; e.preventDefault(); e.stopPropagation(); if (["unidad", "expediente", "ver_sinpaso"].includes(b.dataset.accion)) cerrar(); ACCIONES[b.dataset.accion](b.dataset.id, b);
  });
  document.addEventListener("keydown", tecla); document.body.appendChild(f); pinta(); obs.observe(document.getElementById("contenido"), { childList: true });
}

// ---- Agenda: la semana arriba, lo de cada día abajo
const ICE = { vis: "i-cal", ven: "i-reloj", "": "i-persona" };
const evF = (e, conDia) => `<button type="button" class="ev4 ${e.atr ? "atr" : e.cl}" ${e.a}><span class="h">${conDia ? `<b>${+e.dia.slice(8)}</b><small>${new Date(e.dia + "T12:00:00").toLocaleDateString("es-MX", { month: "short" })}</small>` : e.h ? `<b>${esc(e.h.replace(/\s*[ap]\.?\s?m\.?/i, ""))}</b><small>${/p/i.test(e.h) ? "p.m." : "a.m."}</small>` : `<svg><use href="#${ICE[e.cl] || "i-reloj"}"/></svg>`}</span><span class="t"><b>${esc(e.t)}</b>${e.s ? `<small>${esc(e.s)}</small>` : ""}</span><svg class="ch"><use href="#i-chev"/></svg></button>`;
function seccionAgenda(d, oc) {
  const off = vista.agendaOff || 0, hoy = hoyLocal(), desde = hoyLocal(off * 7), dias = agendaDe(d, desde, 7), E = eventosDe(d), atr = E.filter((e) => e.atr), sel = dias.some((x) => x.k === vista.agDia) ? vista.agDia : "";
  const f1 = (x) => x.toLocaleDateString("es-MX", { day: "numeric", month: "short" }).replace(".", ""), tot = dias.reduce((a, x) => a + x.ev.length, 0), ult = dias[6].k, luego = E.filter((e) => e.dia > ult && e.cl === "ven").slice(0, 6), conC = E.filter((e) => e.cl === "vis" && !e.atr).length;
  const deQ = (d.notas || []).some((n) => n.seguimiento && !n.hecho) ? `<div class="vseg" role="group" aria-label="De quién">${[["0", "De todos"], ["1", "De " + esc(firma())]].map(([x, t]) => `<button type="button" data-accion="ag_mios" data-id="${x}" aria-pressed="${!!vista.agMios === (x === "1")}">${t}</button>`).join("")}</div>` : "";
  const ver = dias.filter((x) => sel ? x.k === sel : x.ev.length), lib = dias.filter((x) => !x.ev.length);
  return `<section class="sec${oc}" data-panel="agenda">${tabM({ id: "agenda", l: `${off === 0 ? "Próximos 7 días" : `${f1(dias[0].f)} al ${f1(dias[6].f)}`}`, n: tot ? pl(tot, "pendiente") : "Semana libre", em: [conC ? pl(conC, "visita") + " por venir" : "", atr.length ? pl(atr.length, "atrasado") : ""].filter(Boolean).join(", ") || "Nada atrasado", acc: bM("ag_nuevo", "g-mas", "Agendar", 1, sel),
        vis: deQ ? `<div class="solo-m">${deQ}</div>` : "", nav: `<div class="solo-g">${deQ}</div><span class="kp-nav"><button type="button" data-accion="agenda_mover" data-id="-1" aria-label="Semana anterior"><svg class="iz"><use href="#i-chev"/></svg></button>${off ? `<button type="button" data-accion="agenda_mover" data-id="0">Hoy</button>` : ""}<button type="button" data-accion="agenda_mover" data-id="1" aria-label="Semana siguiente"><svg><use href="#i-chev"/></svg></button></span>`,
        pie: `<div class="kd">${dias.map((x) => `<button type="button" data-accion="ag_dia" data-id="${x.k}" aria-pressed="${x.k === sel}" class="${x.k === hoy ? "hoyd" : ""}"><small>${x.k === hoy ? "Hoy" : x.f.toLocaleDateString("es-MX", { weekday: "short" }).replace(".", "")}</small><b>${x.f.getDate()}</b><i>${x.ev.slice(0, 3).map((e) => `<em class="${e.cl}"></em>`).join("")}</i></button>`).join("")}</div>` })}
    <div class="ag-g"><div class="ag-l">${atr.length && off === 0 && !sel ? `<div class="ag-d atr"><h3>Atrasado</h3>${atr.map((e) => evF(e, 1)).join("")}</div>` : ""}
        ${ver.map((x) => `<div class="ag-d"><h3>${mayus((x.k === hoy ? "Hoy, " : "") + x.f.toLocaleDateString("es-MX", { weekday: "long", day: "numeric", month: "long" }))}${sel ? `<button type="button" class="lnk" data-accion="ag_dia" data-id="${sel}">Ver toda la semana</button>` : ""}</h3>${x.ev.length ? x.ev.map((e) => evF(e)).join("") : `<button type="button" class="ag-v" data-accion="ag_nuevo" data-id="${x.k}"><svg><use href="#g-mas"/></svg>Día libre. Agendar algo</button>`}</div>`).join("")}
        ${!sel && !tot ? `<div class="al-dia"><b>${atr.length && off === 0 ? "Nada nuevo en la semana" : "Nada agendado"}</b>Las visitas, los seguimientos y los vencimientos aparecen aquí solos.</div>` : !sel && lib.length ? `<p class="ag-lib">Días libres: ${lib.map((x) => x.k === hoy ? "hoy" : x.f.toLocaleDateString("es-MX", { weekday: "long", day: "numeric" })).join(", ")}.</p>` : ""}</div>
      <div class="caja ag-s"><h3>Lo que vence después</h3><p class="sub3">Ofertas, revisiones, garantías y avisos al SAT.</p>${luego.length ? luego.map((e) => evF(e, 1)).join("") : `<p class="vacio3">Ningún vencimiento más adelante.</p>`}</div></div></section>`;
}
function hojaAgendar(dia) {
  const d = datosP(), vis = (d.visitas || []).filter((v) => v.estado_interesado !== "converted" && v.publicacion_estado !== "sold" && v.estado !== "scheduled" && v.unidad), ins = (d.unidades || []).filter((u) => u.puede_programar);
  ventanaAcciones(dia ? "Agendar para el " + fecha(dia) : "Agendar", `<div class="accs"><button type="button" class="p" data-va="ag_visita" data-dia="${dia || ""}"><span class="gi">${silueta("telescopic")}</span><span><b>Visita a ver una grúa</b><small>${vis.length ? pl(vis.length, "interesado") + " por agendar" : "Primero registra al interesado"}</small></span></button>
    <button type="button" data-va="ag_pend" data-dia="${dia || ""}"><span class="ti"><svg><use href="#i-reloj"/></svg></span><span><b>Pendiente</b><small>Llamada, seguimiento o recordatorio</small></span></button>
    <button type="button" data-va="ag_rev" data-dia="${dia || ""}"><span class="ti"><svg><use href="#i-escudo"/></svg></span><span><b>Revisión en sitio</b><small>${ins.length ? pl(ins.length, "grúa") + " por revisar" : "Ninguna grúa la necesita hoy"}</small></span></button></div>`);
}
const opVisita = (v) => ({ v: v.id, t: `${quienEs(v)}, ${v.nombre_unidad || "sin grúa elegida"}`, s: [tel2(v.telefono), v.estado === "scheduled" && v.agendada ? "ya tiene el " + fecha(v.agendada, true) : v.estado ? estadoVisita(v.estado) : "Preguntó"].filter(Boolean).join(", "), x: [v.cliente, v.empresa, v.telefono, v.unidad].join(" ") });
function agVisita(dia) {
  const vs = (datosP().visitas || []).filter((v) => v.estado_interesado !== "converted" && v.publicacion_estado !== "sold" && v.unidad);
  if (!vs.length) return hojaContacto();
  hoja({ titulo: "Agendar visita", nota: "Le aparece a todos en la Agenda y en Hoy. Si ya tenía fecha, se cambia por ésta.", campos: [{ nombre: "lead", etiqueta: "¿Quién va a verla?", tipo: "busca", requerido: true, opciones: vs.map(opVisita), valor: vs.length === 1 ? vs[0].id : "" },
      { nombre: "cuando", etiqueta: "Fecha y hora", tipo: "fechahora", requerido: true, valor: dia ? dia + "T10:00" : "", valida: (x) => new Date(x) < Date.now() - 6e5 ? "Esa fecha y hora ya pasaron." : "" }, { nombre: "p_notes", etiqueta: "Lugar o notas", tipo: "texto_largo" }],
    boton: "Agendar", enviar: async (v, k) => { await comando("advance_visit", { p_lead_id: v.lead, p_status: "scheduled", p_scheduled_at: new Date(v.cuando).toISOString(), p_notes: v.p_notes }, k); return { msg: "Visita agendada.", movida: vs.find((x) => x.id === v.lead).estado === "scheduled" }; },
    despues: (v, r) => avisoVisita(v.lead, r.movida ? "movida" : "agendada") });
}
function agPendiente(dia) {
  const d = datosP(), op = [].concat((d.visitas || []).filter((v) => v.estado_interesado !== "converted").map((v) => Object.assign(opVisita(v), { v: "interesado:" + v.id })), (d.bandeja || []).filter((x) => !x.spam && !x.atendida).map((x) => ({ v: "solicitud:" + x.id, t: x.nombre || "Sin nombre", s: [TIPO[x.tipo] || "Solicitud", tel2(x.telefono)].filter(Boolean).join(", "), x: [x.telefono, x.empresa].join(" ") })),
    (d.unidades || []).filter((u) => u.publicacion !== "sold").map((u) => ({ v: "unidad:" + u.id, t: u.nombre, s: `Grúa, ${u.folio}`, x: [u.folio, u.ciudad, rcDe(u.id).vendedor].join(" ") })), (d.operaciones || []).filter((o) => !["cancelled", "lost"].includes(o.estado)).map((o) => ({ v: "operacion:" + o.id, t: `Venta ${o.folio}`, s: [o.nombre_unidad, o.comprador].filter(Boolean).join(", "), x: o.folio })),
    (d.cotizaciones || []).filter((c) => c.estado === "vigente").map((c) => ({ v: "cotizacion:" + c.id, t: `Cotización ${c.folio}`, s: (c.cliente || {}).nombre || "", x: [c.folio, (c.cliente || {}).telefono].join(" ") })));
  if (!op.length) return avisar("Primero registra una grúa o un interesado.");
  hoja({ titulo: "Agendar un pendiente", nota: "Ese día aparece en Hoy y en la Agenda de quien lo hace.", campos: [{ nombre: "sobre", etiqueta: "¿Sobre quién o qué grúa?", tipo: "busca", requerido: true, opciones: op, pista: "Cliente, teléfono, grúa o folio" }, { nombre: "texto", etiqueta: "¿Qué hay que hacer?", tipo: "texto_largo", requerido: true },
      { nombre: "fecha", etiqueta: "¿Qué día?", tipo: "fecha", requerido: true, valor: dia || hoyLocal(1) }, { nombre: "resp", etiqueta: "¿Quién lo hace?", tipo: "select", requerido: true, valor: firma(), opciones: opcionesEquipo() }],
    boton: "Agendar", enviar: async (v, k) => { const [e, id] = v.sobre.split(":"); await comando("nota_agregar", { p_entidad: e, p_entidad_id: id, p_texto: v.texto, p_firma: firma(), p_seguimiento: v.fecha, p_responsable: v.resp }, k); return `Listo. El ${fecha(v.fecha)} le aparece a ${v.resp}.`; } });
}
function agRevision(dia) {
  const us = (datosP().unidades || []).filter((u) => u.puede_programar); if (!us.length) return avisar("Ninguna grúa necesita revisión en sitio por ahora.");
  if (us.length === 1) return programarRev(us[0].id, dia);
  hoja({ titulo: "¿Qué grúa se revisa?", campos: [{ nombre: "u", etiqueta: "Grúa", tipo: "busca", requerido: true, pista: "Nombre o folio", opciones: us.map((u) => ({ v: u.id, t: u.nombre, s: [u.folio, u.ciudad].filter(Boolean).join(", "), x: u.folio })) }], boton: "Seguir", enviar: async () => "Elige quién la hace y qué día.", despues: (v) => programarRev(v.u, dia) });
}
Object.assign(ACCIONES, { al_man: (id) => { posponer(id); document.body.classList.add("navegando"); pintar(ultimo); avisar("Vuelve mañana a las 6."); }, al_ruta: () => rutaAlertas(),
  hoy_area: (id) => { vista.hoyArea = id; vista.hoyVer = {}; document.body.classList.add("navegando"); pintar(ultimo); }, sem_dia: (k) => { vista.agendaOff = 0; vista.agDia = k; irA("agenda"); },
  aj_tema: (id) => { vista.ajT = id; document.body.classList.add("navegando"); pintar(ultimo); if (innerWidth < 720) scrollTo({ top: 0 }); }, ag_dia: (k) => { vista.agDia = vista.agDia === k ? "" : k; document.body.classList.add("navegando"); pintar(ultimo); },
  ag_nuevo: (dia) => hojaAgendar(dia), ag_visita: (dia) => agVisita(dia), ag_pend: (dia) => agPendiente(dia), ag_rev: (dia) => agRevision(dia) });
ACC_PALETA.push(["Agendar visita, pendiente o revisión", "ag_nuevo"], ["Resolver pendientes uno por uno", "al_ruta"]);

// ---- Tablero: cuánto dinero hay en cada paso y qué le falta a cada grúa
function seccionTablero(d, oc) {
  const cols = colsTablero(d), sig = (x) => { const u = (d.unidades || []).find((y) => y.id === x.id), r = rcDe(x.id), sp = siguientePaso(u, r.asset_id ? r : null); return sp && !["A la venta", "Apartada", "Vendida"].includes(sp[0]) ? sp[0] : ""; };
  const dato = (x) => { const u = (d.unidades || []).find((y) => y.id === x.id) || {}, r = rcDe(x.id); return { fam: u.familia || r.familia, p: precioU(u) || +((r.precio || {}).sugerido) || 0, dias: diasEnteros(u.publicada_desde || r.recibida) }; };
  const tot = cols.slice(0, 4).reduce((a, [, xs]) => a + xs.length, 0);
  return `<section class="sec${oc}" data-panel="tablero">${panUnidades(d, "tablero")}<div class="tb-r">${cols.map(([t, xs], i) => `<button type="button" data-tbcol="${i}"><b>${xs.length}</b><span>${t}</span></button>`).join("")}</div>
    <div class="tablero">${cols.map(([t, xs]) => { const v = xs.reduce((a, x) => a + dato(x).p, 0);
      return `<div class="col-t"><h4>${t}<span>${xs.length}</span></h4><p class="col-v">${v ? mxnCorto(v) : "—"}</p>${xs.map((x) => { const k = dato(x), s = sig(x);
        return `<button type="button" class="t-card" data-accion="unidad" data-id="${x.id}"><span class="tc-a"><b>${nomG(x.n)}</b><small>${esc(x.s.replace(/^[^·]*· ?/, ""))}</small></span><span class="tc-p"><span class="m">${k.p ? mxn(k.p) : "Sin precio"}</span>${k.dias != null ? `<small>${pl(k.dias, "día")}</small>` : ""}</span>${s ? `<span class="tc-s">${esc(s)}</span>` : ""}</button>`; }).join("") || `<p class="nada">Ninguna aquí.</p>`}</div>`; }).join("")}</div>${tot ? "" : `<div class="al-dia" style="margin-top:14px"><b>Sin grúas en proceso</b>Recibe una y aquí ves en qué paso va.</div>`}</section>`;
}
document.addEventListener("click", (e) => { const b = e.target.closest("[data-tbcol]"); if (!b) return; const c = document.querySelectorAll(".tablero .col-t")[+b.dataset.tbcol], t = c && c.parentNode; if (t) t.scrollTo({ left: c.offsetLeft - t.offsetLeft, behavior: "smooth" }); });

document.addEventListener("input", (e) => { const i = e.target.closest("[data-wdbusca]"); if (!i) return; const q = normal(i.value); document.querySelectorAll("[data-wd]").forEach((x) => x.classList.toggle("oculto", !!q && !x.dataset.wd.includes(q))); });

// ---- Expediente de la grúa: precio y paso arriba; índice para brincar entre partes
function cabezaExp(u, rr, sp, vis, ofs) {
  const p = (u && precioU(u)) || 0, sug = rr && rr.precio && +rr.precio.sugerido, x = u || {}, r = rr || {}, cap = x.capacidad_t || r.capacidad_t, h = x.horometro || r.horometro, dias = diasEnteros(x.publicada_desde || r.recibida);
  const hace1 = sp && !["A la venta", "Apartada", "Vendida"].includes(sp[0]) || sp && sp[2];
  return `<div class="kp bd exp-k"><div class="bd-a"><div class="bd-n"><small>${p ? "Precio de lista" : sug ? "Precio sugerido" : "Precio"}</small><b>${p ? mxn(p) : sug ? mxn(sug) : "Por definir"}</b><em>${r.neto_acordado || r.neto_pedido || x.neto_vendedor ? `El vendedor recibe ${mxn(x.neto_vendedor || r.neto_acordado || r.neto_pedido)}` : "Falta el neto del vendedor"}</em></div>
    <div class="bd-t c4">${[{ l: "Capacidad", n: cap ? esc(String(+cap)) + " t" : "—" }, { l: "Horómetro", n: h ? new Intl.NumberFormat("es-MX").format(h) + " h" : "—" }, { l: "Interesados", n: vis.length }, { l: x.publicada_desde ? "A la venta" : "Con nosotros", n: dias != null ? pl(dias, "día") : "—" }].map(mos).join("")}</div></div>
    ${hace1 ? `<div class="exp-s"><div><small>Siguiente paso</small><b>${esc(sp[0])}</b>${sp[1] ? `<p>${esc(sp[1])}</p>` : ""}</div>${sp[2] && !/data-accion="unidad"/.test(sp[2]) ? `<div class="acciones">${sp[2]}</div>` : ""}</div>` : ""}</div>`;
}
// ---- Expediente de la grúa: arriba el precio y lo que sigue; abajo, una parte a la vez
function partesExp(id, PS) {
  const T = (vista.exT = vista.exT || {}), v = PS.filter((x) => x[2]), s = v.some((x) => x[0] === T[id]) ? T[id] : (v.find((x) => x[3]) || v[0])[0];
  return `<nav class="exp-n" aria-label="Partes del expediente">${v.map(([k, t]) => `<button type="button" data-ep="${k}" data-uid="${id}" aria-current="${k === s}">${t}</button>`).join("")}</nav>${v.map(([k, , h]) => `<div class="ex-p${k === s ? "" : " oculto"}" data-epc="${k}">${h}</div>`).join("")}`;
}
document.addEventListener("click", (e) => { const b = e.target.closest("[data-ep]"); if (!b) return; vista.exT[b.dataset.uid] = b.dataset.ep; const c = b.closest(".cajon"); b.parentNode.querySelectorAll("button").forEach((x) => x.setAttribute("aria-current", x === b)); c.querySelectorAll("[data-epc]").forEach((x) => x.classList.toggle("oculto", x.dataset.epc !== b.dataset.ep)); const y = b.parentNode.offsetTop - c.querySelector(".cajon-cab").offsetHeight - 10; if (c.scrollTop > y) c.scrollTop = y; });

// ---- Venta en curso: lo que falta por cobrar y lo que toca, arriba
function cabezaVenta(e, pasos, i) {
  const co = +((e.libro || {}).cobrado) || 0, f = Math.max(0, (+e.precio || 0) - co), p = e.precio ? Math.min(100, Math.round(co / e.precio * 100)) : 0, ok = pasos.filter((x) => x.listo).length, a = pasos[i];
  return tabM({ id: "venta", cl: "venta", fijo: 1, acc: `<button type="button" class="btn btn-vi btn-sm" id="volver"><svg class="iz"><use href="#i-chev"/></svg>Operaciones</button>`,
    l: `${esc(e.comprador.razon_social || "Comprador")}, ${f ? "falta por cobrar" : "cobrado completo"}`, n: mxn(f || co), em: `${esc(estadoOp(e.estado))}, ${p} % cobrado de ${mxn(e.precio)}`, lado: `<span class="gi">${silueta(famUnidad(e.unidad))}</span>`,
    t: [{ l: "Cobrado", n: mxnCorto(co) }, { l: e.libro.apartado_devuelto ? "Apartado devuelto" : "Apartado", n: mxnCorto(e.libro.apartado_devuelto || e.libro.apartado || 0) }]
      .concat(e.neto_vendedor != null ? [{ l: "Va al vendedor", n: mxnCorto(e.neto_vendedor) }] : [], e.libro.en_resguardo ? [{ l: "En resguardo", n: mxnCorto(e.libro.en_resguardo) }] : []),
    der: `<div>${kpS("i-grafica", "Avance de la venta", `${ok} de ${pasos.length} pasos`)}<div class="kp-f una"><div><i><em style="width:${pasos.length ? ok / pasos.length * 100 : 0}%"></em></i></div></div></div>${a ? `<div class="kp-g ahora-v"><small>${e.viva ? "Ahora toca" : "Falta cerrar"}</small><b>${esc(a.titulo)}</b>${a.detalle ? `<p>${esc(a.detalle)}</p>` : ""}${PASO_FORM[a.comando] ? `<button type="button" class="btn btn-yl" data-paso="${i}">Registrar</button>` : a.quien ? `<p>Le toca a ${esc(a.quien)}.</p>` : ""}</div>` : ""}` });
}

// ---- Resultados: lo que dejó el trabajo de 90 días y dónde se atora
function panResultados(d, pasos) {
  const v = (d.operaciones || []).filter((o) => o.estado === "post_sale" && en90(o.cerrada)), gan = v.reduce((a, o) => a + (+o.margen || 0), 0), mon = v.reduce((a, o) => a + (+o.monto || 0), 0), q = Object.fromEntries(pasos), pc = (a, b) => b ? Math.round(a / b * 100) + " %" : "—", tv = tiempoVenta(d);
  const cx = [["Contestar las solicitudes", q.Contestadas, q.Solicitudes, "bandeja"], ["Pasar de interesado a visita", q["Visitas agendadas"], q.Interesados, "interesados"], ["Pasar de visita a oferta", q.Ofertas, q["Visitas realizadas"], "interesados"], ["Pasar de oferta a venta", q.Vendidas, q.Ofertas, "ofertas"]].filter((x) => x[2] >= 5 && x[1] < x[2]).sort((a, b) => a[1] / a[2] - b[1] / b[2])[0];
  return tabM({ id: "resultados", fijo: 1, acc: `<button type="button" class="btn btn-vi btn-sm" data-tab="dinero"><svg><use href="#b-din"/></svg>Ver el dinero</button>`, l: "Ganancia de 90 días", n: gan ? mxnCorto(gan) : "$0", em: v.length ? `${pl(v.length, "grúa vendida", "grúas vendidas")} por ${mxnCorto(mon)}` : "Todavía sin ventas cerradas",
    t: [{ a: 'data-tab="bandeja"', l: "Contestadas", n: pc(q.Contestadas, q.Solicitudes), s: `de ${pl(q.Solicitudes, "solicitud", "solicitudes")}` }, { a: 'data-tab="interesados"', l: "Llegan a visita", n: pc(q["Visitas agendadas"], q.Interesados), s: `de ${pl(q.Interesados, "interesado")}` },
      { a: 'data-tab="ofertas"', l: "Ofertas", n: q.Ofertas, s: "recibidas" }, { l: "Días en venderse", n: tv == null ? "—" : tv, s: tv == null ? "con 3 ventas se calcula" : "días en promedio" }],
    der: `<div>${kpS("i-grafica", "Del primer mensaje a la venta")}${kpF(pasos)}</div>${cx ? `<div class="kp-g ahora-v"><small>Donde más se pierde</small><b>${cx[0]}</b><p>${cx[1]} de ${cx[2]} (${pc(cx[1], cx[2])}).</p><button type="button" class="btn btn-yl" data-tab="${cx[3]}">Ir a ${esc(SECCIONES[cx[3]].t)}</button></div>` : ""}` });
}


// ---- Enganches ----------------------------------------------------------------------------------
ganchosH.push((h, d) => {
  const p = `<button class="btn btn-cl btn-sm" data-accion="pegar" data-id="x">Pegar un chat de WhatsApp</button>`;
  h = h.split(p).join(`<button class="btn btn-yl btn-sm" data-accion="ia_responder" data-id="x"><svg><use href="#i-chispa"/></svg>Contestar con IA</button>${p}`);
  return h + `<section class="sec${vista.pestana === "conversaciones" ? "" : " oculto"}" data-panel="conversaciones"><div id="wa3"></div></section>`;
});
// Después de pintar: Dinero, Resultados, WhatsApp y el código pendiente de ligar.
function tras109() {
  const d = datosP(); if (!d.unidades) return;
  const res = document.querySelector('[data-panel="resultados"]');
  if (res && !res.querySelector("[data-atr]")) { (res.querySelector(".kp") || res.firstElementChild).insertAdjacentHTML("afterend", cajaAtr(d)); activarAcciones(); if (vista.pestana === "resultados") cargarAtr(); }
  if (vista.pestana === "conversaciones" && document.getElementById("wa3") && !document.getElementById("wa3").firstChild) { waPintar(); }
  document.querySelectorAll('[data-tab="conversaciones"]').forEach((b) => { if (+d.wa_sin_leer && !b.querySelector(".n")) b.insertAdjacentHTML("beforeend", `<span class="n">${d.wa_sin_leer}</span>`); });
  ligarRefPendiente();
}
new MutationObserver(() => queueMicrotask(tras109)).observe(document.getElementById("contenido"), { childList: true });
setInterval(() => { if (vista.pestana === "conversaciones" && !document.hidden && ESTADO_FN["gx-whatsapp"]) waCargar(); }, 20000);
Object.assign(ACCIONES, {
  ver_seg: (cual) => verSeguimientos(cual),
  ia_responder: () => iaResponder({}),
  ia_ficha: (id) => iaFicha(id),
  atr_recargar: () => cargarAtr(true),
  pronostico: (id) => { const p = (datosP().pronostico || {})[id] || {}, f = pronosticoDe(datosP()).find((x) => x.id === id) || {};
    hoja({ titulo: "¿Cuándo y qué tan seguro?", nota: "Para calcular lo que vas a cobrar. Lo que no cambies se estima por la etapa de la operación.",
      campos: [{ nombre: "f", etiqueta: "Fecha en que esperas cobrar lo que falta", tipo: "fecha", valor: p.fecha || f.fecha || "" },
        { nombre: "p", etiqueta: "Probabilidad de que se cierre", tipo: "select", valor: String(p.prob != null ? p.prob : f.prob || 50), opciones: [10, 25, 50, 75, 90, 100].map((x) => ({ v: String(x), t: x + " %" })) }],
      boton: "Guardar", enviar: async (v, k) => { await comando("pronostico_guardar", { p_deal_id: id, p_fecha: v.f || null, p_prob: +v.p, p_firma: firma() }, k); return "Guardado."; } }); },
  gasto_ads: () => { const d = datosP(); let g = {}; try { g = JSON.parse((d.ajustes || {}).gasto_ads || "{}"); } catch (e) { g = {}; }
    const meses = [0, 1, 2, 3, 4, 5].map((i) => { const x = new Date(new Date().getFullYear(), new Date().getMonth() - i, 15); return { v: hoyLocalDe(x).slice(0, 7), t: x.toLocaleDateString("es-MX", { month: "long", year: "numeric" }) }; });
    hoja({ titulo: "Gasto en anuncios", nota: "Lo que se pagó en Google Ads ese mes (viene en la factura o en el resumen de la cuenta). Con eso el panel calcula cuánto cuesta cada cliente y cada grúa vendida.",
      campos: [{ nombre: "m", etiqueta: "Mes", tipo: "select", valor: meses[0].v, opciones: meses }, { nombre: "g", etiqueta: "Gasto, en pesos", tipo: "dinero", requerido: true, valor: +g[meses[0].v] || "" }],
      boton: "Guardar", enviar: async (v, k) => { g[v.m] = String(Math.round(+v.g || 0)); await comando("ajuste_guardar", { p_clave: "gasto_ads", p_valor: JSON.stringify(g) }, k); return "Gasto guardado."; } }); },
});
ACC_PALETA.splice(2, 0, ["Contestar con IA", "ia_responder"], ["Seguimientos de hoy", "ver_seg"]);

function activarAcciones() {
  document.querySelectorAll("#contenido [data-accion]").forEach((el) => { if (el.ligada) return; el.ligada = 1; el.addEventListener("click", (ev) => {
    const q = ev.target.closest("a,button"); if (q && q !== el && el.contains(q)) return; // un botón o liga del renglón hace lo suyo
    ev.stopPropagation();
    const f = ACCIONES[el.dataset.accion]; if (f) f(el.dataset.id, el);
  }); });
}

// ---- Expediente de una operación -----------------------------------
const PASO_FORM = {
  registrar_apartado: (e, p) => ({ titulo: "Registrar apartado", nota: "2 % del precio, mínimo $30,000. Se devuelve según el contrato; no se aplica al precio.",
    campos: [{ nombre: "p_monto", etiqueta: "Monto recibido", tipo: "dinero", requerido: true, valor: p.sugerido && p.sugerido.p_monto },
      { nombre: "p_metodo", etiqueta: "Forma de pago", tipo: "select", requerido: true, valor: "transferencia", opciones: [{ v: "transferencia", t: "Transferencia" }, { v: "cheque", t: "Cheque" }] },
      { nombre: "p_referencia", etiqueta: "Referencia del depósito", requerido: true }],
    enviar: (v, k) => comando("registrar_apartado", { p_deal_id: e.id, ...v }, k) }),
  set_buyer_profile: (e) => ({ titulo: "Uso que le dará el comprador", nota: "Define si aplica la protección al consumidor.",
    campos: [{ nombre: "p_use", etiqueta: "Uso", tipo: "select", requerido: true, vacio: "Elige el uso", opciones: opciones(USOS) }],
    enviar: (v, k) => comando("set_buyer_profile", { p_deal_id: e.id, p_use: v.p_use, p_is_leasing: false, p_user_org_id: null }, k) }),
  approve_consumer_case: (e) => ({ titulo: "Aprobar venta a consumidor final", nota: "Aplica la garantía mínima de 90 días de la ley. Sólo Dirección.",
    campos: [], enviar: (v, k) => comando("approve_consumer_case", { p_deal_id: e.id }, k) }),
  resolver_siniestro: (e, p) => ({ titulo: "Resolver el siniestro", nota: esc(p.detalle || ""),
    campos: [{ nombre: "p_resolucion", etiqueta: "Cómo quedó", tipo: "select", requerido: true, vacio: "Elige cómo quedó", opciones: [
        { v: "sin_dano", t: "Sin daño que afecte la venta" }, { v: "reparado", t: "Reparada (con inspección especializada nueva)" },
        { v: "perdida_total", t: "Pérdida total: se cancela y se devuelve todo" }] },
      { nombre: "p_nota", etiqueta: "Dictamen o cómo se resolvió", tipo: "texto_largo", requerido: true }],
    enviar: (v, k) => comando("resolver_siniestro", { p_siniestro_id: p.id, ...v }, k) }),
  schedule_inspection: (e) => { const ins = (ultimo.datos && ultimo.datos.inspectores) || [];
    return { titulo: "Agendar la revisión en sitio", nota: `${esc(e.unidad.nombre)} salió en vitrina: antes de cobrar el precio se revisa en sitio. Le aparece al inspector en su app.`,
      campos: [{ nombre: "p_inspector_id", etiqueta: "Quién la hace", tipo: "select", requerido: true, valor: ins[0] && ins[0].id,
        opciones: ins.map((x) => ({ v: x.id, t: `${x.nombre} · ${x.rol}` })) }],
      enviar: (v, k) => comando("schedule_inspection", { p_asset_id: e.unidad.id, p_inspector_id: v.p_inspector_id, p_type: "gx_standard" }, k) }; },
  registrar_inspeccion_especializada: (e) => ({ titulo: "Inspección especializada", nota: "Va después del apartado y antes de cobrar el precio.",
    campos: [{ nombre: "p_aprobada", etiqueta: "Resultado", tipo: "sino", si: "Aprobada", no: "Con hallazgo", elegir: true },
      { nombre: "p_reporte", etiqueta: "Referencia del reporte", requerido: true }, { nombre: "p_costo", etiqueta: "Costo de la inspección", tipo: "dinero" },
      { nombre: "p_paga", etiqueta: "Quién la paga", tipo: "select", valor: "gx_sponsored", opciones: [{ v: "gx_sponsored", t: "GrúaXpert" }, { v: "seller_paid", t: "El vendedor" }, { v: "credited_at_closing", t: "Se acredita al cierre" }] },
      { nombre: "p_hallazgo", etiqueta: "Hallazgo (si no se aprueba)", tipo: "texto_largo" }],
    enviar: (v, k) => !v.p_aprobada && !v.p_hallazgo ? Promise.reject(new Error("Escribe el hallazgo: es lo que decide el comprador.")) : comando("registrar_inspeccion_especializada", { p_deal_id: e.id, ...v, p_costo: v.p_costo || 0 }, k) }),
  record_due_diligence: (e, p) => ({ titulo: "Papeles de cierre", nota: "Consultas con menos de 72 horas al momento de comprar.",
    campos: (p.faltan || []).map((f) => ({ nombre: f, etiqueta: FUENTES[f] || f, tipo: "select", requerido: true, vacio: "Elige el resultado",
      opciones: [{ v: "passed", t: "Revisado: en orden" }, { v: "not_applicable", t: "No aplica" }, { v: "failed", t: "Con problema" }] }))
      .concat([{ nombre: "_ref", etiqueta: "Referencia de las consultas", requerido: true }]),
    enviar: async (v, k) => { for (const f of p.faltan || []) await comando("record_due_diligence",
      { p_asset_id: e.unidad.id, p_stage: "close", p_source: f, p_result: v[f], p_reference: v._ref, p_notes: null }, k + ":" + f); } }),
  record_buyer_advance: (e, p) => ({ titulo: "Pago del comprador", nota: "Precio con su factura de anticipo, antes de comprar al vendedor.",
    campos: [{ nombre: "p_amount", etiqueta: "Monto recibido", tipo: "dinero", requerido: true, valor: p.sugerido && p.sugerido.p_amount },
      { nombre: "p_cfdi_uuid", etiqueta: "Folio fiscal de la factura de anticipo", requerido: true }, { nombre: "p_reference", etiqueta: "Referencia del pago", requerido: true }],
    enviar: (v, k) => comando("record_buyer_advance", { p_deal_id: e.id, ...v }, k) }),
  registrar_seguro_custodia: (e) => ({ titulo: "Seguro de custodia", campos: [{ nombre: "p_poliza", etiqueta: "Número de póliza", requerido: true }],
    enviar: (v, k) => comando("registrar_seguro_custodia", { p_deal_id: e.id, ...v }, k) }),
  purchase_from_owner: (e, p) => ({ titulo: "Comprar al vendedor", nota: "La base revisa inspección, papeles, pago del comprador y factura de anticipo antes de dejar pagar.",
    campos: [{ nombre: "p_amount", etiqueta: "Monto a pagar al vendedor", tipo: "dinero", requerido: true, valor: p.sugerido && p.sugerido.p_amount },
      { nombre: "p_cfdi_uuid", etiqueta: "Folio fiscal de la factura del vendedor", requerido: true }],
    enviar: (v, k) => comando("purchase_from_owner", { p_deal_id: e.id, ...v }, k) }),
  set_buyer_contract: (e) => ({ titulo: "Contrato firmado", campos: [{ nombre: "p_version", etiqueta: "Versión del contrato", requerido: true, valor: "GX-COMPRAVENTA-1.0" },
      { nombre: "p_bundle_hash", etiqueta: "Huella del expediente firmado", requerido: true }],
    enviar: (v, k) => comando("set_buyer_contract", { p_deal_id: e.id, ...v }, k) }),
  close_deal: (e, p) => ({ titulo: "Factura de venta y cierre", nota: `Por ${mxn(e.precio)} más IVA, a nombre de ${esc(e.comprador.razon_social || "")}.`,
    campos: [{ nombre: "p_cfdi_uuid", etiqueta: "Folio fiscal de la factura de venta", requerido: true }],
    enviar: (v, k) => comando("close_deal", { p_deal_id: e.id, p_amount: e.precio, ...v }, k) }),
  record_delivery: (e) => ({ titulo: "Entrega", nota: "Desde hoy corre la garantía.", campos: [{ nombre: "p_at", etiqueta: "Fecha de entrega", tipo: "fecha", requerido: true, valor: hoyLocal() }],
    enviar: (v, k) => comando("record_delivery", { p_deal_id: e.id, p_at: new Date(v.p_at + "T12:00:00").toISOString() }, k) }),
  liquidar_apartado: (e, p) => ({ titulo: "Devolver el apartado", nota: `Apartado por devolver: <b>${mxn(e.libro.apartado_por_liquidar)}</b>.`,
    campos: [{ nombre: "p_caso", etiqueta: "Por qué se devuelve", tipo: "select", requerido: true, valor: e.viva ? "closed_and_delivered" : "", vacio: e.viva ? "" : "Elige el caso", opciones: opciones(CASOS).filter((o) => e.viva === (o.v === "closed_and_delivered")) },
      ...(e.viva ? [] : [{ nombre: "p_costo_retenido", etiqueta: "Costo de la inspección que se retiene", tipo: "dinero", ayuda: "Sólo si el comprador se retiró sin causa y sólo lo que costó la inspección especializada." }]),
      { nombre: "p_reference", etiqueta: "Referencia de la devolución", requerido: true }],
    enviar: (v, k) => comando("liquidar_apartado", { p_deal_id: e.id, p_caso: v.p_caso, p_costo_retenido: v.p_costo_retenido || 0, p_method: "transferencia", p_reference: v.p_reference }, k) }),
  liberar_retencion: (e) => ({ titulo: "Liberar la retención al vendedor", campos: [{ nombre: "p_referencia", etiqueta: "Referencia del pago", requerido: true }],
    enviar: (v, k) => comando("liberar_retencion", { p_deal_id: e.id, ...v }, k) }),
};

// ---- Revisión en sitio de una unidad --------------------------------
const SEVERIDAD = { info: "Informativo", observation: "Observación", fix: "Requiere corrección", blocking: "Bloquea" };
// La familia de una unidad del expediente o la revisión: la trae la unidad o la lista de unidades.
const famUnidad = (u) => (u && u.familia) || (((ultimo && ultimo.datos && ultimo.datos.unidades) || []).find((x) => x.folio === (u && u.folio)) || {}).familia || "";
// Lo que capturó el inspector, como se lee: Sí/No, montos con $, horas con h.
function valorLegible(q) {
  const v = String(q.valor).trim();
  if (/^(true|s[ií])$/i.test(v)) return "Sí";
  if (/^(false|no)$/i.test(v)) return "No";
  const n = Number(v.replace(/,/g, ""));
  if (v !== "" && Number.isFinite(n)) {
    if (/valor|value|precio|price/i.test(q.k || "")) return mxn(n);
    const u = q.u || (/hour|horom/i.test(q.k || "") ? "h" : "");
    return new Intl.NumberFormat("es-MX").format(n) + (u ? " " + u : "");
  }
  return v.charAt(0).toUpperCase() + v.slice(1);
}
async function abrirRevision(id) {
  vista.revision = id;
  const r = await comando("revision_unidad", { p_asset_id: id });
  const hs = r.hallazgos || [], abiertos = hs.filter((h) => h.estado === "open" || h.estado === "in_correction");
  let h = `<div class="barra-acciones" style="margin-top:18px"><button class="btn btn-cl btn-sm" id="volver">← Volver</button></div>
    <section class="oscura aparece" style="margin-top:14px" data-fam="${esc(famUnidad(r.unidad))}">${heroe({ pre: `Revisión ${fol(r.folio)} · protocolo ${esc(r.protocolo || "")}`,
      titulo: esc(r.unidad.nombre), meta: `${fol(r.unidad.folio)}${r.inspector ? " · " + esc(r.inspector) : ""}${r.enviada ? " · " + fecha(r.enviada, true) : ""}`,
      chip: `<span class="chip ${r.estado === "approved" ? "ok" : r.estado === "findings" ? "alta" : "yl"}">${esc(mayus(estadoRevision({ ...r, enviada: r.enviada })))}</span>`, fam: famUnidad(r.unidad) })}
      <div class="cifras">
        <div class="cifra"><small>Horómetro medido</small><b>${r.horometro != null ? new Intl.NumberFormat("es-MX").format(r.horometro) + " h" : "—"}</b></div>
        <div class="cifra"><small>Vigente hasta</small><b>${r.vigente_hasta ? fecha(r.vigente_hasta) : "—"}</b></div>
        <div class="cifra"><small>Hallazgos abiertos</small><b>${abiertos.length}</b></div>
      </div></section>`;
  if (hs.length) h += `<section class="sec"><h2>Hallazgos</h2><div class="pieza"><div class="lista">${hs.map((x) =>
    fila(esc(x.texto), `${esc(SEVERIDAD[x.severidad] || x.severidad)}${x.requisito ? " · " + esc(x.requisito) : ""}${x.nota ? ` · Resuelto: ${esc(x.nota)}` : ""}`,
      x.estado === "open" || x.estado === "in_correction"
        ? `<span class="chip ${x.bloquea ? "alta" : "yl"}">${x.bloquea ? "Bloquea" : "Abierto"}</span><button class="btn btn-cl btn-sm" data-accion="resolver" data-id="${x.id}">Resolver</button>`
        : `<span class="chip ok">Resuelto</span>`)).join("")}</div></div></section>`;
  h += `<section class="sec"><h2>Resultados por módulo</h2><div class="rejilla">${(r.modulos || []).map((m) => `
    <div class="pieza aparece"><p class="pre">Módulo ${esc(m.m)}</p><h3 style="margin-top:4px;font-size:19px">${esc(m.t)}</h3>
      <div class="lista">${(m.reqs || []).map((q) => fila(esc(q.d),
        `${q.valor != null ? esc(valorLegible(q)) : "Sin respuesta"}${q.nota ? " · " + esc(q.nota) : ""}`,
        (q.fotos || []).map((f, i) => `<button class="btn btn-cl btn-sm" data-accion="ver_foto" data-id="${esc(f)}">Foto ${i + 1}</button>`).join(""))).join("")}</div></div>`).join("")}</div></section>`;
  $("#entrada").classList.add("oculto"); $("#panel").classList.remove("oculto");
  enLienzo(h, "unidades", "Revisión en sitio", r.unidad.nombre + " · " + (r.folio || ""));
  $("#volver").addEventListener("click", () => { vista.revision = null; vista.pestana = "unidades"; vista.elegida = true; pintar(ultimo); });
  activarAcciones();
}

async function abrirExpediente(id) {
  vista.expediente = id;
  const e = await comando("expediente_operacion", { p_deal_id: id });
  e.unidad.id = e.unidad.id || (ultimo && ((ultimo.datos.unidades || []).find((u) => u.folio === e.unidad.folio) || {}).id);
  const pasos = e.pasos || [];
  // En una venta cancelada sólo queda pendiente devolver el apartado, si lo hubo.
  const hace1 = (p) => PASO_FORM[p.comando] && (e.viva || (p.comando === "liquidar_apartado" && Number((e.libro || {}).apartado_por_liquidar) > 0));
  const i = pasos.findIndex((x) => !x.listo && (e.viva || hace1(x)));
  let h = `${cabezaVenta(e, pasos, i)}
    <section class="sec"><h2>Pasos de la venta</h2><div class="pieza">${pasos.map((p, k) => `
      <div class="paso ${p.listo ? "listo" : k === i ? "ahora" : ""}"><span class="pt">${p.listo ? "✓" : k + 1}</span>
        <div class="t"><b>${esc(p.titulo)}</b><span>${esc(p.detalle || "")}</span>${p.listo ? "" : `<em>${esc(p.quien || "")}</em>`}</div>
        ${!p.listo && hace1(p) ? `<button class="btn ${k === i ? "btn-yl" : "btn-cl"} btn-sm" data-paso="${k}">${k === i ? "Hacer" : "Registrar"}</button>` : ""}
      </div>`).join("")}</div></section>
    ${casosEspeciales(e)}
    ${e.puede_cancelar ? `<section class="sec"><button class="btn btn-peligro btn-sm" id="cancelar">Cancelar operación</button></section>` : ""}`;
  $("#entrada").classList.add("oculto"); $("#panel").classList.remove("oculto");
  enLienzo(h, "operaciones", "Operación " + (e.folio || ""), e.unidad.nombre + (e.comprador.razon_social ? " · " + e.comprador.razon_social : ""));
  $("#volver").addEventListener("click", () => { vista.expediente = null; vista.pestana = "operaciones"; vista.elegida = true; pintar(ultimo); });
  document.querySelectorAll("[data-paso]").forEach((b) => b.addEventListener("click", () => {
    const p = pasos[Number(b.dataset.paso)], f = PASO_FORM[p.comando](e, p);
    hoja({ ...f, boton: f.boton || "Guardar", enviar: async (v, k) => { await f.enviar(v, k); return `${p.titulo}: listo.`; } });
  }));
  activarCasos(e);
  const c = $("#cancelar");
  if (c) c.addEventListener("click", () => hoja({ titulo: "Cancelar operación", peligro: true,
    nota: "La unidad queda en pausa. Después hay que devolver el dinero del cliente que esté en resguardo.",
    campos: [{ nombre: "p_motivo", etiqueta: "Motivo", tipo: "texto_largo", requerido: true },
      { nombre: "p_perdida", etiqueta: "¿Cómo se registra?", tipo: "sino", si: "Cancelada", no: "Perdida", valor: true }, { nombre: "sigue", etiqueta: "¿El comprador sigue buscando grúa?", tipo: "sino", elegir: true }],
    boton: "Cancelar operación", enviar: async (v, k) => { const r = await comando("cancelar_operacion", { p_deal_id: id, p_motivo: v.p_motivo, p_perdida: !v.p_perdida }, k), of = (datosP().ofertas || []).find((o) => o.operacion_id === id); let x = "";
      // Si sigue interesado vuelve a la lista, para no perderlo junto con la venta.
      if (v.sigue && of && of.lead_id) { try { await comando("interesado_estado", { p_lead_id: of.lead_id, p_accion: "retomar", p_nota: `Se cayó la ${e.folio}: ${v.p_motivo}`, p_firma: firma() }, k + ":r"); x = " El comprador está otra vez en Interesados."; } catch (err) { x = ` No se pudo retomar al comprador: ${err.message}`; } }
      return (r.por_devolver ? `Cancelada. Por devolver: ${mxn(r.por_devolver)}.` : "Operación cancelada.") + x; } }));
}

// ---- Casos especiales de una operación (0050) --------------------------
// Movimientos con su forma de pago y quién pagó; y lo que pasa a veces:
// un pago que rebota, un tercero que paga, una renegociación, el banco
// del vendedor, un siniestro antes de la entrega.
const TIPO_MOV = { reservation: "Apartado", deposit: "Depósito", buyer_payment: "Pago del precio",
  financing_disbursement: "Financiamiento", seller_payment: "Pago al vendedor", cost: "Costo", commission: "Comisión", release: "Liberación" };
const paso = (e, c) => (e.pasos || []).find((p) => p.clave === c) || {};
function casosEspeciales(e) {
  const dir = Boolean(ultimo && ultimo.datos && ultimo.datos.soy_direccion) || e.neto_vendedor != null, movs = e.movimientos || [], acc = [];
  const cobros = movs.filter((m) => ["reservation", "deposit", "buyer_payment", "financing_disbursement"].includes(m.tipo) && !m.rebotado && !Number(m.devuelto));
  const sinAbierto = (e.siniestros || []).some((x) => x.estado === "abierto"), entregada = paso(e, "entrega").listo;
  if (e.viva && dir && cobros.length && !paso(e, "factura").listo) acc.push(`<button class="btn btn-cl btn-sm" data-caso="rebote">Un pago rebotó</button>`);
  if (e.viva && dir && !paso(e, "anticipo").listo) acc.push(`<button class="btn btn-cl btn-sm" data-caso="tercero">Pagó un tercero</button>`);
  if (e.viva && dir && !Number(e.libro.cobrado) && !paso(e, "compra").listo) acc.push(`<button class="btn btn-cl btn-sm" data-caso="renegociar">Renegociar el precio</button>`);
  if (e.viva && dir && paso(e, "anticipo").listo && !paso(e, "compra").listo) acc.push(`<button class="btn btn-cl btn-sm" data-caso="acreedor">Pagar al banco del vendedor</button>`);
  if (e.viva && !entregada && !sinAbierto) acc.push(`<button class="btn btn-cl btn-sm" data-caso="siniestro">Registrar un siniestro</button>`);
  if (!e.viva && dir && movs.some((m) => ["buyer_payment", "financing_disbursement"].includes(m.tipo) && !m.rebotado && Number(m.monto) > Number(m.devuelto || 0))) acc.push(`<button class="btn btn-yl btn-sm" data-caso="devolver">Registrar la devolución del pago</button>`);
  if (e.puede_renunciar) acc.push(`<button class="btn btn-cl btn-sm" data-caso="renuncia">El comprador renuncia a la inspección completa</button>`);
  let h = "";
  if (movs.length) h += `<section class="sec"><h2>Movimientos</h2><div class="pieza"><div class="lista">${movs.map((m) =>
    fila(esc(m.tipo === "seller_payment" && String(m.referencia || "").startsWith("Pago al acreedor") ? "Pago al banco del vendedor" : (TIPO_MOV[m.tipo] || m.tipo)), `${fecha(m.fecha, true)}${m.metodo ? " · " + esc(m.metodo) : ""}${m.pagador ? " · pagó " + esc(m.pagador) : ""}${m.referencia ? " · " + esc(m.referencia) : ""}`,
      `<div class="monto">${mxn(m.monto)}</div>${m.rebotado ? `<span class="chip alta">Rebotó</span>` : Number(m.devuelto) ? `<span class="chip">Devuelto ${mxn(m.devuelto)}</span>` : ""}`)).join("")}</div></div></section>`;
  if ((e.renegociaciones || []).length) h += `<section class="sec"><h2>Renegociaciones</h2><div class="pieza"><div class="lista">${e.renegociaciones.map((r) =>
    fila(`${mxn(r.antes)} → ${mxn(r.nuevo)}`, `${fecha(r.fecha, true)} · ${esc(r.motivo)}`)).join("")}</div></div></section>`;
  if ((e.siniestros || []).some((x) => x.estado !== "abierto")) h += `<section class="sec"><h2>Siniestros resueltos</h2><div class="pieza"><div class="lista">${e.siniestros.filter((x) => x.estado !== "abierto").map((x) =>
    fila(esc(x.descripcion), `${fecha(x.fecha, true)} · ${esc({ sin_dano: "Sin daño", reparado: "Reparada", perdida_total: "Pérdida total" }[x.resolucion] || "")} · ${esc(x.nota || "")}`)).join("")}</div></div></section>`;
  if (acc.length) h += `<section class="sec"><h2>Si pasa algo</h2><div class="acciones">${acc.join("")}</div></section>`;
  return h;
}
function activarCasos(e) {
  const movs = e.movimientos || [];
  const FORMS = {
    rebote: () => ({ titulo: "Un pago rebotó", nota: "Cheque sin fondos o transferencia devuelta. Si es el apartado, la unidad deja de estar apartada hasta que lo reponga; si es el precio, su factura de anticipo se cancela.",
      campos: [{ nombre: "p_payment_id", etiqueta: "¿Cuál pago?", tipo: "select", requerido: true,
          opciones: movs.filter((m) => ["reservation", "deposit", "buyer_payment", "financing_disbursement"].includes(m.tipo) && !m.rebotado && !Number(m.devuelto))
            .map((m) => ({ v: m.id, t: `${TIPO_MOV[m.tipo]} · ${mxn(m.monto)} · ${fecha(m.fecha)}` })) },
        { nombre: "p_motivo", etiqueta: "Qué pasó", tipo: "texto_largo", requerido: true }],
      enviar: (v, k) => comando("registrar_rebote", v, k), listo: "Rebote registrado." }),
    devolver: () => { const xs = movs.filter((m) => ["buyer_payment", "financing_disbursement"].includes(m.tipo) && !m.rebotado && Number(m.monto) > Number(m.devuelto || 0)), falta = (m) => Number(m.monto) - Number(m.devuelto || 0);
      return { titulo: "Devolución del pago", nota: "Anota lo que ya le regresaste al comprador por transferencia. Aquí no se mueve dinero.", campos: [{ nombre: "p_payment_id", etiqueta: "¿De cuál pago?", tipo: "select", requerido: true, valor: xs.length === 1 ? xs[0].id : "", vacio: xs.length > 1 ? "Elige el pago" : "", opciones: xs.map((m) => ({ v: m.id, t: `${mxn(falta(m))} del ${fecha(m.fecha)}` })) },
          { nombre: "p_amount", etiqueta: "Cuánto le regresaste", tipo: "dinero", requerido: true, valor: xs.length === 1 ? falta(xs[0]) : "" }, { nombre: "p_reference", etiqueta: "Referencia de la transferencia", requerido: true }, { nombre: "p_motivo", etiqueta: "Motivo", tipo: "texto_largo", requerido: true }],
        enviar: (v, k) => comando("registrar_devolucion", { ...v, p_method: "transferencia" }, k), listo: "Devolución registrada." }; },
    tercero: () => ({ titulo: "Pagó un tercero por el comprador", nota: "Sólo su financiera, su arrendadora, una empresa de su grupo o un socio. La factura sigue a nombre del comprador. GrúaXpert no recibe efectivo.",
      campos: [{ nombre: "p_tipo", etiqueta: "¿Qué pagó?", tipo: "select", requerido: true, valor: "precio", opciones: [{ v: "apartado", t: "El apartado" }, { v: "precio", t: "Parte del precio" }, { v: "financiamiento", t: "El financiamiento (financiera o arrendadora)" }] },
        { nombre: "p_monto", etiqueta: "Monto", tipo: "dinero", requerido: true },
        { nombre: "p_razon_social", etiqueta: "Razón social de quien pagó", requerido: true },
        { nombre: "p_rfc", etiqueta: "RFC de quien pagó", requerido: true },
        { nombre: "p_relacion", etiqueta: "Relación con el comprador", tipo: "select", requerido: true, valor: "financiera", opciones: [{ v: "financiera", t: "Su financiera" }, { v: "arrendadora", t: "Su arrendadora" }, { v: "empresa_del_grupo", t: "Empresa de su grupo" }, { v: "socio_o_accionista", t: "Socio o accionista" }] },
        { nombre: "p_referencia", etiqueta: "Referencia de la transferencia", requerido: true },
        { nombre: "p_cfdi_uuid", etiqueta: "Folio fiscal de la factura de anticipo (si es precio)" }],
      enviar: (v, k) => comando("registrar_pago_de_tercero", { p_deal_id: e.id, ...v, p_cfdi_uuid: v.p_cfdi_uuid || null }, k), listo: "Pago registrado con quién lo hizo." }),
    renegociar: () => ({ titulo: "Renegociar el precio", nota: `Hoy: ${mxn(e.precio)}. Sólo hacia abajo y antes de cobrar el precio. Si queda debajo del mínimo, primero el vendedor firma un neto menor.`,
      campos: [{ nombre: "p_nuevo_precio", etiqueta: "Precio nuevo", tipo: "dinero", requerido: true },
        { nombre: "p_motivo", etiqueta: "Qué hallazgo y qué se acordó", tipo: "texto_largo", requerido: true }],
      enviar: (v, k) => comando("renegociar_precio", { p_deal_id: e.id, ...v }, k), listo: "Precio renegociado." }),
    acreedor: () => ({ titulo: "Pagar al banco del vendedor", nota: "Cuando la grúa está en garantía: parte del neto va directo al banco contra su carta de saldo. Después Documental registra la liberación del gravamen.",
      campos: [{ nombre: "p_razon_social", etiqueta: "Banco o financiera", requerido: true }, { nombre: "p_rfc", etiqueta: "RFC", requerido: true },
        { nombre: "p_monto", etiqueta: "Monto según la carta de saldo", tipo: "dinero", requerido: true },
        { nombre: "p_carta", etiqueta: "Folio de la carta de saldo", requerido: true }],
      enviar: (v, k) => comando("pagar_acreedor", { p_deal_id: e.id, ...v }, k), listo: "Pago al banco registrado." }),
    renuncia: () => ({ titulo: "Renuncia a la inspección completa", nota: "Sólo con tu aprobación, caso por caso. El comprador la pide por escrito y firmada; sin inspección no hay hallazgo que le devuelva el apartado.",
      campos: [{ nombre: "p_motivo", etiqueta: "Por qué la aceptas", tipo: "texto_largo", requerido: true },
        { nombre: "p_firma", etiqueta: "Referencia del escrito firmado por el comprador", requerido: true }],
      enviar: (v, k) => comando("renunciar_inspeccion_completa", { p_deal_id: e.id, ...v }, k), listo: "Renuncia registrada." }),
    siniestro: () => ({ titulo: "Registrar un siniestro", nota: "Golpe, robo de piezas o daño antes de la entrega. Mientras esté abierto no se le paga al vendedor, no se factura ni se entrega.",
      campos: [{ nombre: "p_descripcion", etiqueta: "Qué pasó, cuándo y dónde", tipo: "texto_largo", requerido: true }],
      enviar: (v, k) => comando("registrar_siniestro", { p_deal_id: e.id, ...v }, k), listo: "Siniestro registrado." }),
  };
  document.querySelectorAll("[data-caso]").forEach((b) => b.addEventListener("click", () => {
    const f = FORMS[b.dataset.caso]();
    hoja({ ...f, boton: "Guardar", enviar: async (v, k) => { await f.enviar(v, k); return f.listo; } });
  }));
}

// ---- Inspector -----------------------------------------------------
function vInspector(d, p) {
  return `<section class="saludo aparece"><h1>Hola, ${esc(primerNombre(p.nombre))}.</h1>
    <p>Tus revisiones se hacen desde la app del inspector, que funciona aun sin señal.</p></section>
    <div class="sec"><a class="btn btn-yl" href="/inspect/">Abrir la app del inspector</a></div>`;
}

// ---- Recuperar la contraseña (12 nov 2026) ---------------------------
const TEXTOS = {
  "form-entrar": ["Entra a tu panel", "El avance de tu compra o de tu venta, en un solo lugar."],
  "form-olvide": ["Cambia tu contraseña", "Te mandamos una liga a tu correo para que pongas una nueva."],
  "form-nueva":  ["Pon tu contraseña nueva", "Con ella entras desde ahora."],
};
function verForm(id) {
  ["form-entrar", "form-olvide", "form-nueva"].forEach((f) => $("#" + f).classList.toggle("oculto", f !== id));
  $("#entrada-t").textContent = TEXTOS[id][0]; $("#entrada-sub").textContent = TEXTOS[id][1];
  $(".puertas").classList.toggle("oculto", id !== "form-entrar");
}
const msgEn = (sel, t) => { const e = $(sel); e.textContent = t || ""; e.classList.toggle("oculto", !t); };
$("#ir-olvide").addEventListener("click", () => {
  $("#correo-olvide").value = $("#correo").value.trim(); msgEn("#olvide-msg"); msgEn("#olvide-error"); verForm("form-olvide"); $("#correo-olvide").focus();
});
$("#ir-entrar").addEventListener("click", () => { verForm("form-entrar"); });
$("#form-olvide").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const b = $("#btn-olvide"); b.disabled = true; b.textContent = "Mandando…"; msgEn("#olvide-msg"); msgEn("#olvide-error");
  try {
    const r = await fetch(`${SB}/functions/v1/gx-acceso`, { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ correo: $("#correo-olvide").value.trim() }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || "No pudimos mandar el correo. Intenta en unos minutos.");
    msgEn("#olvide-msg", "Si ese correo tiene acceso, ya te llegó la liga. Revisa también la carpeta de spam; la liga vence en una hora.");
  } catch (err) { msgEn("#olvide-error", err.message); }
  finally { b.disabled = false; b.textContent = "Mandarme la liga"; }
});
const codigoRec = (location.hash.match(/recuperar=([^&]+)/) || [])[1];
let sesionRec = null;   // si la clave nueva no pasa, el código ya se usó: se reintenta con esta sesión
$("#form-nueva").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const c1 = $("#clave-nueva").value, c2 = $("#clave-nueva-2").value;
  msgEn("#nueva-error");
  if (c1.length < 8) return msgEn("#nueva-error", "La contraseña necesita al menos 8 caracteres.");
  if (c1 !== c2) return msgEn("#nueva-error", "Las dos contraseñas no coinciden.");
  const b = $("#btn-nueva"); b.disabled = true; b.textContent = "Guardando…";
  try {
    if (!sesionRec) {
      const v = await fetch(`${SB}/auth/v1/verify`, { method: "POST", headers: { apikey: PUB, "Content-Type": "application/json" },
        body: JSON.stringify({ type: "recovery", token_hash: decodeURIComponent(codigoRec || "") }) });
      const j = await v.json().catch(() => ({}));
      if (!v.ok || !j.access_token) throw new Error("La liga ya se usó o venció. Pide otra desde «¿Olvidaste tu contraseña?».");
      sesionRec = { access: j.access_token, refresh: j.refresh_token, vence: Date.now() + ((j.expires_in || 3600) - 60) * 1000 };
    }
    const u = await fetch(`${SB}/auth/v1/user`, { method: "PUT",
      headers: { apikey: PUB, Authorization: "Bearer " + sesionRec.access, "Content-Type": "application/json" }, body: JSON.stringify({ password: c1 }) });
    const ju = await u.json().catch(() => ({}));
    if (!u.ok) throw new Error(ju.error_code === "same_password" ? "Es la misma contraseña que ya tenías; elige otra."
      : ju.error_code === "weak_password" ? "Esa contraseña es muy débil; usa una más larga o con números."
      : (ju.msg || "No pudimos guardar la contraseña. Intenta de nuevo."));
    guardar(sesionRec); sesionRec = null;
    $("#clave-nueva").value = ""; $("#clave-nueva-2").value = "";
    history.replaceState(null, "", location.pathname + location.search);
    verForm("form-entrar");
    await cargar();
  } catch (err) {
    if (/ya se usó o venció/.test(err.message)) { history.replaceState(null, "", location.pathname + location.search); }
    msgEn("#nueva-error", err.message);
  }
  finally { b.disabled = false; b.textContent = "Guardar y entrar"; }
});

// GX_COT_INI
/* GrúaXpert · Cotizador formal dentro del panel (30 nov 2026).
   Sección «Cotizaciones» en Ventas, editor con vista previa en vivo del documento carta,
   liga privada para el cliente con aviso cuando la abre o elige, y PDF.
   Se carga después de panel.js y usa sus piezas (comando, cargar, hoja, avisar, irA...). */
(function () {
  "use strict";
  if (typeof SECCIONES === "undefined" || !window.GXCot) return;
  const G = window.GXCot, { esc, ic, mxn, miles } = G;
  const LIGA = "https://gruaxpert.com.mx/cotizacion/?t=";
  const FAM = { rough_terrain: "Todo terreno", articulated_hiab: "Articulada tipo HIAB", telescopic: "Telescópica", titan: "Titán", carry_deck: "Carry deck" };
  const TIPO1 = { "Articuladas tipo HIAB": "Articulada tipo HIAB", "Telescópicas": "Telescópica", "Titanes": "Titán" };
  const ESTADO = { vigente: ["Vigente", "ct-azul"], vencida: ["Vencida", "ct-gris"], aceptada: ["Aceptada", "ct-verde"], cancelada: ["Cancelada", "ct-gris"] };
  const VIG = [7, 15, 30, 45];
  const sumaDias = (n) => { const d = new Date(Date.now() + n * 864e5); return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-"); };
  const diasA = (f) => Math.round((new Date(String(f).slice(0, 10) + "T12:00:00") - new Date(G.hoyISO() + "T12:00:00")) / 864e5);
  const tel10 = (t) => String(t || "").replace(/\D/g, "").slice(-10);
  const copiar = async (t) => { try { await navigator.clipboard.writeText(t); return true; } catch (e) {
    const x = document.createElement("textarea"); x.value = t; document.body.appendChild(x); x.select(); let ok = false; try { ok = document.execCommand("copy"); } catch (e2) {} x.remove(); return ok; } };
  const lista = () => (datosP().cotizaciones || []);
  // Quién firma la cotización: el nombre completo de Dirección; del equipo, como se presenta.
  const firmaDoc = () => { const f = firma(); return /^mar[ií]n$/i.test(f) ? "Benjamín Marín" : f; };
  const cotDe = (id) => lista().find((c) => c.id === id);

  // ---- Lugar en el panel: Ventas › Cotizaciones ---------------------------
  SECCIONES.cotizaciones = { g: "ventas", t: "Cotizaciones", d: "Cotizaciones formales: ármala en minutos, mándala por WhatsApp y entérate cuando tu cliente la abre.", ic: "i-recibo" };
  [RIEL, GRUPOS_M].forEach((L) => { const v = L.find((x) => x[0] === "ventas"); if (v && !v[3].includes("cotizaciones")) v[3].splice(1, 0, "cotizaciones"); });
  ACC_PALETA.splice(1, 0, ["Nueva cotización formal", "cotizar"]);

  function seccion(d, oc) {
    if (document.body) G.montarSprite();
    const L = d.cotizaciones || [], vivas = L.filter((c) => c.estado !== "cancelada"), vig = L.filter((c) => c.estado === "vigente"), ab = vivas.filter((c) => c.vistas > 0), eleg = vivas.filter((c) => c.elegida != null), pronto = vig.filter((c) => { const x = diasA(c.vence); return x >= 0 && x <= 3; });
    const monto = vig.reduce((a, c) => a + Math.max(0, ...(c.opciones || []).map((o) => +o.precio || 0)), 0);
    return sec1("cotizaciones", oc, tabM({ sec: "cotizaciones", acc: bM("cotizar", "g-mas", "Nueva cotización", 1), l: "Cotizado, sin IVA", n: mxnCorto(monto), em: `${pl(vig.length, "vigente")}${pronto.length ? `, ${pronto.length} por vencer` : ""}`,
      der: L.length > 2 ? `<div>${kpS("", "De mandada a aceptada")}${kpF([["Mandadas", vivas.length], ["La abrieron", ab.length], ["Eligieron grúa", eleg.length], ["Aceptadas", L.filter((c) => c.estado === "aceptada").length]])}</div>` : "" }),
      listaL("cot", ["Cliente", "Grúa", "Avance", "-Vigencia", ">Total con IVA"], L.map(tarjeta).join(""), vacioL("Sin cotizaciones", "Elige una grúa, escribe para quién es y mándala por WhatsApp en un minuto.")));
  }
  function tarjeta(c) {
    const k = c.cliente || {}, ops = c.opciones || [], can = c.estado === "cancelada", el = c.elegida != null && !can, dv = diasA(c.vence), acep = c.estado === "aceptada", p = acep ? 3 : el ? 2 : c.vistas > 0 ? 1 : 0, o = ops[el ? c.elegida : 0] || {}, tot = G.totales(o), P = ["Mandada", "La abrió", "Eligió grúa", "Aceptada"];
    const f = can ? "canc" : acep ? "acep" : dv < 0 || c.estado === "vencida" ? "venc" : "vig", foto = (o.fotos || [])[0];
    return renglon({ k: c.id, f, off: can, g: foto ? `<figure class="mx-foto"><img src="${esc(foto)}" alt="" loading="lazy"></figure>` : gi(((d) => ((d.unidades || []).find((u) => u.folio === o.folio_unidad) || {}).familia)(datosP())), t: esc(k.nombre || "Cliente"), s: lin([esc(c.folio) + (c.version > 1 ? ` v${c.version}` : ""), esc(k.ciudad || "")]),
      c: [cel("", nomG(o.titulo || "—"), ops.length > 1 ? (el ? `eligió la ${G.LETRA[c.elegida]} de ${ops.length}` : `y ${pl(ops.length - 1, "opción", "opciones")} más`) : ""), cel("", can ? est("Cancelada") : segm(p, 4, P[p]), can ? "" : p === 1 ? `La abrió ${pl(c.vistas, "vez", "veces")}` : P[p], "c-s"),
        cel("", can || acep ? "—" : dv < 0 ? est("Venció", "r") : dv === 0 ? est("Vence hoy", "a") : dv <= 3 ? est(`Vence en ${pl(dv, "día")}`, "a") : `${dv} días`, can || acep ? "" : esc(G.fechaCorta(String(c.vence || "").slice(0, 10))), "c-l"), cel("", mxn(tot.total), "", "c-p")],
      acc: (can ? "" : `<button class="btn btn-yl btn-sm" data-accion="cot_compartir" data-id="${c.id}">Mandar</button>` + B3("cot_editar", c.id, "Editar")) + B3("cot_pdf", c.id, "PDF") + B3("cot_duplicar", c.id, "Duplicar") + B3("cot_estado", c.id, "Cambiar estado") + (can ? "" : B3("cot_escribir", c.id, "Darle seguimiento") + btnNota("cotizacion", c.id)),
      x: `${ops.length > 1 ? `<div class="ops">${ops.map((x, i) => `<div${c.elegida === i ? ' class="s"' : ""}><i>${G.LETRA[i]}</i><b>${esc(x.titulo)}</b><span>${mxn(x.precio)} más IVA</span></div>`).join("")}</div>` : ""}${datosX([["Vence", can || acep || !c.vence ? "" : esc(G.fechaCorta(String(c.vence).slice(0, 10)))], ["Precio sin IVA", ops.length < 2 ? mxn(o.precio) : ""], ["Atención", esc(k.atencion || "")], ["Empresa", esc(k.empresa || "")], ["La última vez que la abrió", c.vistas ? hace(c.ultima_vista) : "Aún no la abre"], ["La hizo", esc(c.firma || "")]])}${notaLinea(c.id)}` });
  }
  ganchosH.push((h, d) => h + seccion(d, vista.pestana === "cotizaciones" ? "" : " oculto"));
  // «Cotizar» en cada interesado: trae su nombre, WhatsApp y la grúa que preguntó.
  ganchosH.push((h) => h.replace(/data-accion="nota" data-ent="interesado" data-id="([^"]+)">Nota<\/button>/g,
    '$&<button class="btn btn-cl btn-sm" data-accion="cotizar_lead" data-id="$1">Cotizar</button>'));

  // ---- Inventario para elegir grúas -------------------------------------------
  let INV = null;
  async function inventario() {
    if (INV) return INV;
    let pub = [];
    try { const r = await fetch("/feeds/inventario.json", { cache: "no-store" }); pub = (await r.json()).unidades || []; } catch (e) { pub = []; }
    const porFolio = Object.fromEntries(pub.map((x) => [x.folio, x]));
    const lst = [];
    (datosP().unidades || []).forEach((u) => { const x = porFolio[u.folio]; lst.push(Object.assign({ u }, x ? { x } : {})); delete porFolio[u.folio]; });
    Object.values(porFolio).forEach((x) => lst.push({ x }));
    INV = lst; return INV;
  }
  function opcionDe(it) {
    const x = it.x || {}, u = it.u || {};
    return { folio_unidad: x.folio || u.folio || "", titulo: x.titulo || u.nombre || "", tipo: TIPO1[x.tipo] || x.tipo || FAM[u.familia] || "",
      marca: x.marca || "", modelo: x.modelo || "", anio: x.anio || u.anio || "", capacidad: x.capacidad_t || +u.capacidad_t || "",
      horometro: x.horometro_h || u.horometro || "", ubicacion: x.ubicacion || [u.ciudad, u.estado].filter((v, i, a) => v && a.indexOf(v) === i).join(", "),
      precio: x.precio_mxn || u.precio_lista || "", url: x.url || "", fotos: (x.fotos || []).slice(0, 6), puntos: null,
      ficha: (x.ficha || []).map((f) => [f.dato, f.unidad ? `${typeof f.valor === "number" ? miles(f.valor) : f.valor} ${f.unidad}` : String(f.valor)]), extras: [], nota: "" };
  }
  // Fotos grandes y puntos revisados: se leen de la ficha pública de la grúa.
  async function completarDeFicha(o) {
    if (!o.url) return o;
    try {
      const t = await (await fetch(o.url.replace(/^https:\/\/(www\.)?gruaxpert\.com\.mx/, ""), { cache: "no-store" })).text();
      const m = t.match(/"image":\s*\[([^\]]*)\]/);
      const fs = m ? [...m[1].matchAll(/"(https:[^"]+)"/g)].map((y) => y[1]) : [];
      if (fs.length) o.fotos = fs.slice(0, 6);
      const p = t.match(/(\d{2})\s*puntos/); if (p) o.puntos = +p[1];
    } catch (e) {}
    return o;
  }

  // ---- Editor ---------------------------------------------------------------
  let E = null, raiz = null, tPrev = 0;
  const vacia = () => ({ id: null, folio: null, version: 1, firma: firmaDoc(), creada: G.hoyISO(), vence: sumaDias(15), vig: 15, lead_ref: null,
    cliente: { nombre: "", empresa: "", atencion: "", rfc: "", ciudad: "", telefono: "", correo: "" }, opciones: [],
    condiciones: { apartado: true, incluye: G.INCLUYE_BASE.slice(), entrega: "", traslado: "", notas: "" } });
  const DIN = (v) => v === "" || v == null ? "" : miles(v);
  function campo(k, et, v, o) {
    o = o || {};
    const tipo = o.tipo || "text", im = o.din ? ' inputmode="numeric"' : tipo === "tel" ? ' inputmode="tel"' : "";
    return `<label class="ce-c${o.ancho ? " ce-w" : ""}${o.cls ? " " + o.cls : ""}"><span>${et}</span>${o.area ? `<textarea data-k="${k}" rows="${o.filas || 3}" placeholder="${esc(o.ph || "")}">${esc(v)}</textarea>`
      : `<div class="ce-in">${o.pre ? `<i>${o.pre}</i>` : ""}<input data-k="${k}"${o.din ? ' data-din="1"' : ""} type="${tipo}"${im} value="${esc(o.din ? DIN(v) : v)}" placeholder="${esc(o.ph || "")}" autocomplete="off">${o.suf ? `<i>${o.suf}</i>` : ""}</div>`}</label>`;
  }
  const cab = (n, t, s, x) => `<div class="ce-h"><span class="ce-n">${n}</span><div><h3>${t}</h3><p>${s}</p></div>${x || ""}</div>`;
  function htmlCliente() {
    const k = E.cliente, vis = (datosP().visitas || []).slice(0, 40), sol = (datosP().bandeja || []).filter((x) => !x.spam && x.tipo !== "sell_crane").slice(0, 20);
    const ops = vis.map((v) => `<option value="v:${v.id}">${esc((v.contacto || v.cliente || "Interesado") + (v.nombre_unidad ? " · " + v.nombre_unidad : ""))}</option>`)
      .concat(sol.map((x) => `<option value="s:${x.id}">${esc((x.nombre || "Solicitud") + (x.unidad ? " · " + x.unidad : ""))}</option>`));
    return `${ops.length ? `<label class="ce-tomar"><span class="ce-tomar-i">${ic("persona")}</span><span class="ce-tomar-t"><b>Tomar los datos de un interesado</b><small>Nombre, WhatsApp y la grúa que preguntó, de tus solicitudes y visitas.</small></span>
        <select data-tomar aria-label="Tomar los datos de"><option value="">Elegir…</option>${ops.join("")}</select>${ic("abajo")}</label>` : ""}
      <section class="ce-card" data-paso="1">${cab(1, "Cliente", "A quién se cotiza. Sale en la portada.")}
      <div class="ce-g2">${campo("cliente.nombre", "Nombre o empresa *", k.nombre, { ancho: 1, ph: "Ej. Constructora del Bajío" })}
        ${campo("cliente.atencion", "Atención (persona)", k.atencion, { ph: "Ej. Ing. Ricardo Salas" })}${campo("cliente.empresa", "Razón social", k.empresa, { ph: "Para la factura" })}
        ${campo("cliente.rfc", "RFC", k.rfc)}${campo("cliente.ciudad", "Ciudad", k.ciudad, { ph: "Ej. León, Gto." })}
        ${campo("cliente.telefono", "WhatsApp", k.telefono, { tipo: "tel", ph: "10 dígitos" })}${campo("cliente.correo", "Correo", k.correo, { tipo: "email" })}</div></section>`;
  }
  const lineaTot = (o) => { const t = G.totales(o); return `<div class="ce-tot" data-tot-op><div><span>Subtotal</span><b>${mxn(t.subtotal, true)}</b></div><div><span>IVA 16 %</span><b>${mxn(t.iva, true)}</b></div>
    <div class="ce-tot-t"><span>Total</span><b>${mxn(t.total, true)}</b></div></div>`; };
  function htmlOpcion(o, i) {
    const multi = E.opciones.length > 1;
    return `<div class="ce-op" data-op="${i}"><div class="ce-op-foto">${(o.fotos || [])[0] ? `<img src="${esc(o.fotos[0])}" alt="">` : ic("grua")}
        <span class="ce-op-l">${multi ? "Opción " + G.LETRA[i] : "Grúa cotizada"}</span>
        <div class="ce-op-b">${i > 0 ? `<button type="button" class="ce-ib" data-subir="${i}" title="Subir">${ic("flecha")}</button>` : ""}<button type="button" class="ce-ib" data-quitar="${i}" title="Quitar">${ic("borrar")}</button></div></div>
      <div class="ce-op-c"><small>${esc([o.folio_unidad || "Escrita a mano", o.tipo, o.ubicacion].filter(Boolean).join(" · "))}</small>
        <div class="ce-g2">${campo(`op.${i}.titulo`, "Nombre de la grúa *", o.titulo, { ancho: 1 })}${campo(`op.${i}.precio`, "Precio de la grúa *", o.precio, { din: 1, ancho: 1, pre: "$", suf: "+ IVA", cls: "ce-precio" })}</div>
        <div class="ce-extras"><div class="ce-sub">Conceptos de la cotización <small>lo que se cobra aparte o va incluido</small></div>
          ${(o.extras || []).map((x, j) => `<div class="ce-ex"><input data-k="op.${i}.extras.${j}.concepto" value="${esc(x.concepto || "")}" placeholder="Concepto" autocomplete="off">
            <div class="ce-in"><i>$</i><input data-k="op.${i}.extras.${j}.monto" data-din="1" inputmode="numeric" value="${esc(DIN(x.monto))}" placeholder="Monto"${x.incluido ? " disabled" : ""}></div>
            <label class="ce-chk"><input type="checkbox" data-k="op.${i}.extras.${j}.incluido"${x.incluido ? " checked" : ""}>Incluido</label>
            <button type="button" class="ce-ib" data-qex="${i}.${j}" title="Quitar">${ic("x")}</button></div>`).join("")}
          <div class="ce-rap">${[["Traslado a ", "Traslado"], ["Capacitación del operador", "Capacitación"], ["Inspección especializada antes de pagar", "Inspección"], ["Eslingas y grilletes Elevant", "Accesorios Elevant"], ["", "Otro concepto"]].map(([s, l]) =>
            `<button type="button" data-ex="${i}" data-txt="${esc(s)}">${ic("mas")}${esc(l)}</button>`).join("")}</div></div>
        ${lineaTot(o)}
        <details class="ce-mas"><summary>Datos de la grúa para la ficha ${ic("abajo")}</summary><div class="ce-g2">
          ${campo(`op.${i}.tipo`, "Tipo", o.tipo)}${campo(`op.${i}.anio`, "Año", o.anio, { din: 1 })}${campo(`op.${i}.marca`, "Marca", o.marca)}${campo(`op.${i}.modelo`, "Modelo", o.modelo)}
          ${campo(`op.${i}.capacidad`, "Capacidad", o.capacidad, { suf: "t" })}${campo(`op.${i}.horometro`, "Horómetro", o.horometro, { din: 1, suf: "h" })}
          ${campo(`op.${i}.ubicacion`, "Dónde está", o.ubicacion, { ancho: 1 })}${campo(`op.${i}.puntos`, "Puntos revisados", o.puntos || "", { din: 1 })}
          ${campo(`op.${i}.nota`, "Nota de esta grúa (sale en su hoja)", o.nota, { area: 1, ancho: 1, filas: 2, ph: "Ej. Incluye juego de eslingas y llantas nuevas." })}</div></details></div></div>`;
  }
  function htmlGruas() {
    const n = E.opciones.length;
    const sel = (a, i, t, s) => `<button type="button" class="ce-sel" ${a}><span class="ce-sel-i">${ic(i)}</span><span><small>${s}</small><b>${t}</b></span>${ic("flecha", "cx-ic ce-sel-f")}</button>`;
    return `<section class="ce-card ce-azul" data-paso="2" data-gruas>${cab(2, n > 1 ? "Las opciones" : "La grúa", "Hasta 3 opciones para que tu cliente compare.", n ? `<span class="ce-cuenta">${n} de 3</span>` : "")}
      ${E.opciones.map(htmlOpcion).join("")}
      ${n < 3 ? `<div class="ce-sels${n ? " ce-sels-1" : ""}">${sel("data-elegir", "grua", n ? "Agregar otra opción" : "Elegir del inventario", n ? "Para que compare" : "Con fotos, ficha y precio")}
        ${n ? "" : sel("data-mano", "editar", "Escribir los datos", "Una grúa que no está en el sitio")}</div>` : ""}</section>`;
  }
  function htmlCond() {
    const k = E.condiciones, todo = G.INCLUYE_TODO(E);
    return `<section class="ce-card" data-paso="3">${cab(3, "Condiciones", "Vigencia, apartado y lo que incluye. Lo demás ya va escrito.")}
      <div class="ce-c ce-w"><span>Vigencia</span><div class="ce-seg">${VIG.map((n) => `<button type="button" data-vig="${n}" aria-pressed="${E.vig === n}">${n} días</button>`).join("")}</div>
        <small class="ce-ay">${ic("cal")}Vigente hasta el ${esc(G.fechaLarga(E.vence))}.</small></div>
      <label class="ce-sw"><input type="checkbox" data-k="cond.apartado"${k.apartado !== false ? " checked" : ""}><span class="ce-sw-t"></span><span><b>Ofrecer apartado</b><small>Depósito de seriedad de 2 % (mínimo ${mxn(G.APARTADO_MIN)}). Se devuelve completo al entregar.</small></span></label>
      <div class="ce-c ce-w"><span>Lo que incluye</span><div class="ce-incl">${Object.keys(todo).map((key) =>
        `<label><input type="checkbox" data-incl="${key}"${(k.incluye || []).includes(key) ? " checked" : ""}><span><i>${ic(todo[key][0])}</i>${esc(todo[key][1])}${ic("ok", "cx-ic ce-incl-ok")}</span></label>`).join("")}</div></div>
      ${campo("cond.entrega", "Entrega", k.entrega, { area: 1, ancho: 1, filas: 2, ph: "Si lo dejas vacío: «Entrega en (ubicación), con su expediente.»" })}
      ${campo("cond.notas", "Notas para el cliente", k.notas, { area: 1, ancho: 1, filas: 3, ph: "Ej. La visita puede ser este sábado en Chihuahua o por videollamada." })}</section>`;
  }
  // Lo que falta para guardar, con dónde está cada cosa.
  function pendientes() {
    const f = [];
    if (!String(E.cliente.nombre || "").trim()) f.push(["cliente", '[data-k="cliente.nombre"]']);
    if (!E.opciones.length) f.push(["grúa", "[data-elegir]"]);
    E.opciones.forEach((o, i) => { if (!String(o.titulo || "").trim()) f.push(["nombre de la grúa", `[data-k="op.${i}.titulo"]`]);
      if (!(+o.precio > 0)) f.push([E.opciones.length > 1 ? "precio " + G.LETRA[i] : "precio", `[data-k="op.${i}.precio"]`]); });
    return f;
  }
  function barra() {
    if (!raiz) return;
    const ve = raiz.querySelector("[data-vence]"); if (ve) ve.textContent = G.fechaCorta(E.vence);
    const f = pendientes(), b = raiz.querySelector(".ce-barra"); if (!b) return;
    b.classList.toggle("lista", !f.length);
    b.innerHTML = f.length ? `<span class="ce-b-i">!</span><p><b>Pendiente:</b> ${esc(f.slice(0, 3).map((x) => x[0]).join(", "))}${f.length > 3 ? ` y ${f.length - 3} más` : ""}</p>
        <button type="button" class="btn btn-yl" data-completar>Completar${ic("flecha")}</button>`
      : `<span class="ce-b-i">${ic("ok")}</span><p><b>Lista para mandar.</b><span class="ce-b-x"> Se guarda con folio y liga privada.</span></p><button type="button" class="btn btn-yl" data-guardar>${E.folio ? "Guardar cambios" : "Guardar y mandar"}${ic("flecha")}</button>`;
    const ok = [!!String(E.cliente.nombre || "").trim(), E.opciones.length && !f.some((x) => /grúa|precio/.test(x[0])), !f.length];
    raiz.querySelectorAll(".ce-pasos li").forEach((li, i) => li.classList.toggle("si", !!ok[i]));
  }
  function pintarForm() {
    const f = raiz.querySelector(".ce-form"), y = f.scrollTop;
    f.innerHTML = htmlCliente() + htmlGruas() + htmlCond() + `<div class="ce-error oculto" role="alert"></div>`;
    f.scrollTop = y; previa(); barra();
  }
  function datosDoc() {
    const ops = E.opciones.map((o) => Object.assign({}, o, { precio: +o.precio || 0, anio: o.anio ? +o.anio : "", horometro: o.horometro ? +o.horometro : "",
      capacidad: o.capacidad ? +String(o.capacidad).replace(",", ".") || o.capacidad : "", puntos: o.puntos ? +o.puntos : null,
      extras: (o.extras || []).filter((x) => String(x.concepto || "").trim()).map((x) => ({ concepto: String(x.concepto).trim(), monto: x.incluido ? 0 : +x.monto || 0, incluido: !!x.incluido })) }));
    return { folio: E.folio, version: E.version, creada: E.creada, vence: E.vence, firma: E.firma, cliente: E.cliente, opciones: ops,
      condiciones: Object.assign({}, E.condiciones, { entrega: String(E.condiciones.entrega || "").trim(), notas: String(E.condiciones.notas || "").trim() }) };
  }
  function previa() {
    clearTimeout(tPrev);
    tPrev = setTimeout(() => {
      const p = raiz && raiz.querySelector(".ce-zoom"); if (!p) return;
      const d = datosDoc();
      if (!d.opciones.length) { const tt = raiz.querySelector("[data-tot]"); if (tt) tt.textContent = "—"; p.innerHTML = `<div class="ce-prev-vacio">${ic("recibo")}<b>Aquí ves la cotización mientras la armas</b><span>Empieza por elegir la grúa.</span></div>`; return; }
      p.innerHTML = G.hojas(d); ajustarZoom();
      const tot = raiz.querySelector("[data-tot]"); if (tot) { const t = d.opciones.map((o) => G.totales(o).total); tot.textContent = t.length > 1 ? `${t.length} opciones · desde ${mxn(Math.min(...t))}` : mxn(t[0]); }
    }, 180);
  }
  function ajustarZoom() {
    const pv = raiz && raiz.querySelector(".ce-prev"), z = raiz && raiz.querySelector(".ce-zoom"); if (!pv || !z) return;
    z.style.zoom = Math.min(1, Math.max(0.3, (pv.clientWidth - 40) / 816)).toFixed(3);
  }
  function poner(path, val) {
    const p = path.split("."); let o = p[0] === "op" ? E.opciones : p[0] === "cond" ? E.condiciones : E.cliente;
    const r = p[0] === "op" ? p.slice(1) : p.slice(1);
    for (let i = 0; i < r.length - 1; i++) o = o[isNaN(r[i]) ? r[i] : +r[i]];
    o[r[r.length - 1]] = val;
  }
  function abrir(base, opts) {
    opts = opts || {};
    E = Object.assign(vacia(), base ? JSON.parse(JSON.stringify(base)) : {});
    if (base && base.vence) E.vig = null;
    E.firma = firmaDoc(); E.llave = llaveNueva(); // una sola llave por captura: si se corta la señal, reintentar no la duplica
    raiz = document.createElement("div"); raiz.className = "ce-fondo";
    raiz.innerHTML = `<div class="ce" role="dialog" aria-modal="true" aria-label="Cotización">
      <header class="ce-top"><button type="button" class="ce-ib ce-cerrar" data-cerrar title="Cerrar">${ic("x")}</button>
        <img class="ce-logo" src="/cotizacion/logo-blanco.svg" alt="GrúaXpert">
        <div class="ce-tit"><b>${E.folio ? "Editar cotización" : "Nueva cotización"}</b><span>Formal en PDF · ${E.folio ? "tu cliente ve la versión nueva en la misma liga" : "borrador sin guardar"}</span></div>
        <div class="ce-meta"><div class="ce-mf"><small>Folio</small><b>${E.folio ? esc(E.folio) + " · v" + (E.version + 1) : "Borrador"}</b></div>
          <div class="ce-mi">${ic("reloj")}<span><small>Vigencia</small><b data-vence>${esc(G.fechaCorta(E.vence))}</b></span></div>
          <div class="ce-mi">${ic("dinero")}<span><small>Total con IVA</small><b data-tot>—</b></span></div></div>
        <button type="button" class="btn btn-cl btn-sm ce-solo-m" data-vprev>${ic("ojo")}<span class="ce-tx">Vista previa</span></button>
        <button type="button" class="btn btn-yl" data-guardar><span class="ce-largo">${E.folio ? "Guardar cambios" : "Guardar cotización"}</span><span class="ce-corto">Guardar</span></button></header>
      <div class="ce-cuerpo"><div class="ce-izq"><ol class="ce-pasos">${["Cliente", "Grúa", "Condiciones", "Mandar"].map((t, i) =>
        `<li><button type="button" data-ir-paso="${i + 1}"><span>${i + 1}</span>${t}</button></li>`).join("")}</ol>
        <div class="ce-form"></div><div class="ce-barra"></div></div><div class="ce-prev"><div class="ce-zoom"></div></div></div></div>`;
    document.body.appendChild(raiz); document.body.style.overflow = "hidden"; G.montarSprite();
    pintarForm();
    raiz.addEventListener("input", alEscribir); raiz.addEventListener("change", alCambiar); raiz.addEventListener("click", alClic);
    document.addEventListener("keydown", tecla); window.addEventListener("resize", ajustarZoom);
    if (opts.elegir) setTimeout(() => elegirGrua(), 60);
    E0 = huella();
  }
  // Una cotización a medias no se cierra sin preguntar.
  let E0 = ""; const huella = () => E ? JSON.stringify([E.cliente, E.opciones, E.condiciones, E.vence]) : "";
  async function salirCot() { if (!raiz || huella() === E0) return cerrar(); if (await pregunta("¿Descartas la cotización?", "Los cambios todavía no se guardan.", "Descartar", "Seguir aquí")) cerrar(); }
  function cerrar() {
    if (!raiz) return; raiz.remove(); raiz = null; E = null; document.body.style.overflow = "";
    document.removeEventListener("keydown", tecla); window.removeEventListener("resize", ajustarZoom);
  }
  const tecla = (e) => { if (e.key === "Escape" && !document.querySelector(".ce-pick,.ce-comp,.hoja-fondo")) salirCot(); };
  function alEscribir(e) {
    const t = e.target, k = t.dataset && t.dataset.k; if (!k || t.type === "checkbox") return;
    let v = t.value;
    if (t.dataset.din) { const n = String(v).replace(/[^0-9.]/g, ""); v = n === "" ? "" : +n; }
    poner(k, v);
    if (/^op\.\d+\.(precio|extras)/.test(k)) { const i = +k.split(".")[1], c = raiz.querySelector(`[data-op="${i}"] [data-tot-op]`); if (c) c.outerHTML = lineaTot(E.opciones[i]); }
    previa(); barra();
  }
  function alCambiar(e) {
    const t = e.target;
    if (t.dataset.din && t.value) { const n = String(t.value).replace(/[^0-9.]/g, ""); if (n) t.value = miles(+n); }
    if (t.matches("[data-tomar]")) return tomar(t.value);
    if (t.matches("[data-incl]")) { E.condiciones.incluye = [...raiz.querySelectorAll("[data-incl]:checked")].map((x) => x.dataset.incl); return previa(); }
    if (t.type === "checkbox" && t.dataset.k) { poner(t.dataset.k, t.checked); if (/incluido$/.test(t.dataset.k)) return pintarForm(); previa(); }
  }
  function alClic(e) {
    const t = e.target.closest("button,[data-cerrar]"); if (!t) return;
    if (t.matches("[data-cerrar]")) return salirCot();
    if (t.matches("[data-guardar]")) return guardar(t);
    if (t.matches("[data-vprev]")) { raiz.classList.toggle("ver-prev"); t.innerHTML = raiz.classList.contains("ver-prev") ? `${ic("editar")}<span class="ce-tx">Editar</span>` : `${ic("ojo")}<span class="ce-tx">Vista previa</span>`; return ajustarZoom(); }
    if (t.matches("[data-elegir]")) return elegirGrua();
    if (t.matches("[data-mano]")) return aMano();
    if (t.matches("[data-completar]")) { const f = pendientes()[0]; if (!f) return; if (f[1] === "[data-elegir]") return elegirGrua();
      const x = raiz.querySelector(f[1]); if (x) { x.scrollIntoView({ block: "center", behavior: "smooth" }); setTimeout(() => x.focus({ preventScroll: true }), 300); } return; }
    if (t.matches("[data-ir-paso]")) { const n = +t.dataset.irPaso; if (n === 4) return guardar(raiz.querySelector(".ce-top [data-guardar]"));
      const x = raiz.querySelector(`[data-paso="${n}"]`); if (x) x.scrollIntoView({ block: "start", behavior: "smooth" }); return; }
    if (t.matches("[data-vig]")) { E.vig = +t.dataset.vig; E.vence = sumaDias(E.vig); return pintarForm(); }
    if (t.matches("[data-quitar]")) { E.opciones.splice(+t.dataset.quitar, 1); return pintarForm(); }
    if (t.matches("[data-subir]")) { const i = +t.dataset.subir; [E.opciones[i - 1], E.opciones[i]] = [E.opciones[i], E.opciones[i - 1]]; return pintarForm(); }
    if (t.matches("[data-ex]")) { const o = E.opciones[+t.dataset.ex]; if ((o.extras || []).length >= 8) return avisar("Hasta 8 conceptos por grúa.");
      const s = t.dataset.txt; (o.extras = o.extras || []).push({ concepto: s, monto: "", incluido: /Inspección/.test(s) }); pintarForm();
      const ins = raiz.querySelectorAll(`[data-k^="op.${t.dataset.ex}.extras."][data-k$=".concepto"]`), u = ins[ins.length - 1];
      if (u) { u.focus(); u.setSelectionRange(u.value.length, u.value.length); } return; }
    if (t.matches("[data-qex]")) { const [i, j] = t.dataset.qex.split(".").map(Number); E.opciones[i].extras.splice(j, 1); return pintarForm(); }
  }
  function tomar(v) {
    if (!v) return; const [tp, id] = v.split(":"), D = datosP();
    if (tp === "v") { const x = (D.visitas || []).find((y) => y.id === id) || {};
      Object.assign(E.cliente, { nombre: x.empresa || x.cliente || x.contacto || E.cliente.nombre, atencion: x.contacto || x.cliente || "", empresa: x.empresa || "", rfc: x.rfc || E.cliente.rfc, telefono: tel10(x.telefono) });
      E.lead_ref = "interesado:" + id; if (x.unidad && !E.opciones.some((o) => o.folio_unidad === x.unidad)) return agregarPorFolio(x.unidad); }
    if (tp === "s") { const x = (D.bandeja || []).find((y) => y.id === id) || {};
      Object.assign(E.cliente, { nombre: x.empresa || x.nombre || E.cliente.nombre, atencion: x.nombre || "", empresa: x.empresa || "", telefono: tel10(x.telefono), correo: x.correo || "" });
      E.lead_ref = "solicitud:" + id; }
    pintarForm();
  }
  async function agregarPorFolio(folio) {
    const inv = await inventario(), it = inv.find((y) => (y.x && y.x.folio === folio) || (y.u && y.u.folio === folio));
    if (it && E.opciones.length < 3) { const o = opcionDe(it); E.opciones.push(o); pintarForm(); await completarDeFicha(o); if (E) pintarForm(); } else pintarForm();
  }
  function aMano() {
    if (E.opciones.length >= 3) return;
    E.opciones.push({ titulo: "", tipo: "", precio: "", fotos: [], extras: [], ficha: [] }); pintarForm();
    const d = raiz.querySelectorAll(".ce-mas"); if (d.length) d[d.length - 1].open = true;
    const i = raiz.querySelector(`[data-k="op.${E.opciones.length - 1}.titulo"]`); if (i) i.focus();
  }
  async function elegirGrua() {
    const inv = await inventario(), ya = new Set(E.opciones.map((o) => o.folio_unidad));
    const p = document.createElement("div"); p.className = "ce-pick";
    p.innerHTML = `<div class="ce-pick-c" role="dialog" aria-label="Elegir grúa"><div class="ce-pick-t"><div><h3>Elige la grúa</h3><p>Del inventario, con sus fotos, ficha y precio. O escríbela si aún no está en el sitio.</p></div>
        <button type="button" class="ce-ib" data-x>${ic("x")}</button></div>
      <div class="ce-pick-g">${inv.map((it, k) => { const o = opcionDe(it), usado = ya.has(o.folio_unidad);
        return `<button type="button" class="ce-u" data-i="${k}"${usado ? " disabled" : ""}><span class="ce-u-f">${o.fotos[0] ? `<img src="${esc(o.fotos[0])}" alt="" loading="lazy">` : silueta(o.familia || o.fam)}</span>
          <span class="ce-u-t"><small>${esc(o.tipo || "Grúa")}${o.ubicacion ? " · " + esc(o.ubicacion) : ""}</small><b>${esc(o.titulo)}</b>
          <em>${o.precio ? mxn(o.precio) + " más IVA" : "Sin precio en el sitio"}${usado ? " · ya está en la cotización" : ""}</em></span></button>`; }).join("")}
        <button type="button" class="ce-u ce-u-mano" data-mano><span class="ce-u-f">${ic("editar")}</span><span class="ce-u-t"><small>Una grúa que no está en el sitio</small><b>Escribir los datos</b><em>Nombre, tipo, año, precio…</em></span></button></div></div>`;
    document.body.appendChild(p);
    const fuera = () => p.remove();
    p.addEventListener("click", async (e) => {
      if (e.target === p || e.target.closest("[data-x]")) return fuera();
      if (e.target.closest("[data-mano]")) { fuera(); return aMano(); }
      const b = e.target.closest("[data-i]"); if (!b || b.disabled) return;
      fuera(); const o = opcionDe(inv[+b.dataset.i]); E.opciones.push(o); pintarForm();
      await completarDeFicha(o); if (E) pintarForm();
    });
  }
  async function guardar(btn) {
    const d = datosDoc(), err = raiz.querySelector(".ce-error");
    const falta = !String(d.cliente.nombre || "").trim() ? "Escribe para quién es la cotización." : !d.opciones.length ? "Elige al menos una grúa."
      : d.opciones.some((o) => !String(o.titulo || "").trim()) ? "A una grúa le falta el nombre." : d.opciones.some((o) => !(o.precio > 0)) ? "A una grúa le falta el precio." : "";
    if (falta) { err.textContent = falta; err.classList.remove("oculto"); err.scrollIntoView({ block: "center", behavior: "smooth" }); return; }
    err.classList.add("oculto"); btn.disabled = true; const t0 = btn.innerHTML; btn.textContent = "Guardando…";
    const cli = Object.fromEntries(Object.entries(d.cliente).map(([k, v]) => [k, String(v || "").trim()]).filter(([, v]) => v));
    if (cli.telefono) cli.telefono = tel10(cli.telefono);
    try {
      const r = await comando("cotizacion_guardar", { p_id: E.id, p_cliente: cli, p_opciones: d.opciones, p_condiciones: d.condiciones, p_vence: E.vence,
        p_lead_ref: E.lead_ref, p_firma: firmaDoc() }, E.llave);
      const c = Object.assign({}, d, { id: r.id, folio: r.folio, token: r.token, version: r.version, cliente: cli });
      cerrar(); vista.pestana = "cotizaciones"; vista.elegida = true; await cargar(); compartir(c, true);
    } catch (e) { err.textContent = e.message; err.classList.remove("oculto"); btn.disabled = false; btn.innerHTML = t0; }
  }

  // ---- Mandar al cliente ------------------------------------------------------
  function compartir(c, nueva) {
    const liga = LIGA + c.token, msg = G.mensajeWA(c, liga), t = tel10((c.cliente || {}).telefono);
    const p = document.createElement("div"); p.className = "ce-comp";
    p.innerHTML = `<div class="ce-comp-c" role="dialog" aria-label="Mandar cotización">
      <div class="ce-comp-ok">${ic(nueva ? "ok" : "enviar")}<div><b>${nueva ? "Cotización lista" : "Mandar cotización"}</b><span>${esc((c.cliente || {}).nombre || "")}</span></div>
        <div class="ce-mf"><small>Folio</small><b>${esc(c.folio)}</b></div>
        <button type="button" class="ce-ib" data-x>${ic("x")}</button></div>
      <p class="ce-comp-n">Tu cliente la abre en su celular, con fotos, desglose y PDF. Te avisamos por correo cuando la abra y cuando elija una grúa.</p>
      <div class="ce-msg"><small>Mensaje para WhatsApp</small><pre>${esc(msg)}</pre></div>
      <div class="ce-comp-b">${t ? `<a class="btn btn-yl" href="https://wa.me/52${t}?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener">${ic("wa")}Mandar por WhatsApp</a>` : ""}
        <button type="button" class="btn ${t ? "btn-cl" : "btn-yl"}" data-copiar="msg">${ic("copiar")}Copiar mensaje</button>
        <button type="button" class="btn btn-cl" data-copiar="liga">${ic("liga")}Copiar liga</button>
        <a class="btn btn-cl" href="${liga}" target="_blank" rel="noopener">${ic("abrir")}Ver como cliente</a>
        <a class="btn btn-cl" href="${liga}&pdf=1" target="_blank" rel="noopener">${ic("bajar")}PDF</a></div></div>`;
    document.body.appendChild(p);
    p.addEventListener("click", async (e) => {
      if (e.target === p || e.target.closest("[data-x]")) return p.remove();
      const b = e.target.closest("[data-copiar]"); if (b) avisar((await copiar(b.dataset.copiar === "msg" ? msg : liga)) ? "Copiado." : "No se pudo copiar.");
    });
  }

  // ---- Acciones del panel --------------------------------------------------------
  Object.assign(ACCIONES, {
    cotizar: () => abrir(null, { elegir: true }),
    cotizar_lead: (id) => { abrir(null); tomar("v:" + id); },
    cot_editar: (id) => { const c = cotDe(id); if (c) abrir(c); },
    cot_duplicar: (id) => { const c = cotDe(id); if (!c) return;
      abrir(Object.assign({}, c, { id: null, folio: null, version: 1, creada: G.hoyISO(), vence: sumaDias(15), vig: 15, elegida: null, lead_ref: c.lead_ref })); E.vig = 15; pintarForm(); },
    // Darle seguimiento: el mensaje cambia según si ya eligió, si está por vencer o si no la ha abierto
    cot_escribir: (id) => { const c = cotDe(id); if (!c) return; const k = c.cliente || {}, n = primerNombre(k.atencion || k.nombre), o = (c.opciones || [])[c.elegida == null ? 0 : c.elegida] || {}, dv = diasA(c.vence), L = [];
      if (c.elegida != null) L.push(["Ya eligió", `Hola ${n} 👋 Vi que elegiste la *${o.titulo}* en tu cotización *${c.folio}*. ¿Qué día te acomoda verla trabajando? Es sin costo y sin apartado.`, k.telefono]);
      if (dv >= 0 && dv <= 5) L.push(["Está por vencer", `Hola ${n}, tu cotización *${c.folio}* de la *${o.titulo}* vence ${dv ? "el " + G.fechaCorta(String(c.vence).slice(0, 10)) : "hoy"}. ¿Te quedó alguna duda o la revisamos juntos?\n${LIGA + c.token}`, k.telefono]);
      L.push([c.vistas ? "Ya la abrió" : "No la ha abierto", c.vistas ? `Hola ${n}, ¿qué te pareció la cotización *${c.folio}* de la *${o.titulo}*? Si quieres te mando video trabajando o agendamos para que la veas.` : `Hola ${n}, ¿pudiste ver la cotización *${c.folio}* de la *${o.titulo}*? Te la dejo otra vez:\n${LIGA + c.token}`, k.telefono]);
      mensajes(k.nombre, k.telefono, L, { titulo: "Darle seguimiento", nota: "Se abre WhatsApp con el texto listo. Al terminar toca «Ya le escribí» para que salga de pendientes.", boton: "Ya le escribí",
        listo: async () => { try { await comando("nota_agregar", { p_entidad: "cotizacion", p_entidad_id: id, p_texto: "Se le escribió por WhatsApp por su cotización.", p_firma: firma() }, llaveNueva()); avisar("Anotado."); await cargar(); } catch (e) { avisar(e.message); } } }); },
    cot_sigue: (id) => { const c = cotDe(id); if (!c) return; const k = c.cliente || {}, o = (c.opciones || [])[c.elegida] || {}, u = (datosP().unidades || []).find((x) => x.folio === o.folio_unidad), ya = u && (datosP().visitas || []).find((v) => v.unidad === u.folio && digitos(v.telefono) === digitos(k.telefono));
      ventanaAcciones(`${k.nombre || "El cliente"} ya eligió`, `<p class="nota">${esc(o.titulo || "")}, ${mxn(o.precio)}. ${esc(c.folio)}.</p><div class="accs"><button type="button" class="p" data-va="cot_escribir" data-dia="${id}"><span class="ti"><svg><use href="#i-wa"/></svg></span><span><b>Escribirle</b><small>El mensaje para agendar la visita ya va escrito</small></span></button>
        ${ya ? `<button type="button" data-va="agendar" data-dia="${ya.id}"><span class="ti"><svg><use href="#i-cal"/></svg></span><span><b>Agendar su visita</b><small>Ya está en Interesados</small></span></button>` : u ? `<button type="button" data-va="cot_interesado" data-dia="${id}"><span class="ti"><svg><use href="#i-persona"/></svg></span><span><b>Pasarlo a Interesados</b><small>Para agendarle visita y registrar su oferta</small></span></button>` : ""}
        <button type="button" data-va="cot_estado" data-dia="${id}"><span class="ti"><svg><use href="#i-escudo"/></svg></span><span><b>Cambiar el estado</b><small>Aceptada, vigente o cancelada</small></span></button></div>`); },
    cot_interesado: (id) => { const c = cotDe(id), k = c.cliente || {}, o = (c.opciones || [])[c.elegida] || {}; hojaContacto({ p_nombre: k.atencion || k.nombre, p_telefono: k.telefono, p_empresa: k.empresa || (k.atencion ? k.nombre : ""), p_unidad_folio: o.folio_unidad, p_nota: `Eligió la ${o.titulo} en su cotización ${c.folio}.` }); },
    cot_compartir: (id) => { const c = cotDe(id); if (c) compartir(c, false); },
    cot_pdf: (id) => { const c = cotDe(id); if (c) window.open(LIGA + c.token + "&pdf=1", "_blank", "noopener"); },
    cot_estado: (id) => { const c = cotDe(id); if (!c) return;
      hoja({ titulo: "Estado de la cotización", nota: `${esc(c.folio)} · ${esc((c.cliente || {}).nombre || "")}. Si la cancelas, la liga deja de mostrarla.`,
        campos: [{ nombre: "e", etiqueta: "Estado", tipo: "opciones", requerido: true, valor: c.estado === "vencida" ? "vigente" : c.estado,
          opciones: [{ v: "vigente", t: "Vigente", d: "Tu cliente la ve y puede elegir." }, { v: "aceptada", t: "Aceptada", d: "El cliente dijo que sí: sigue la visita o el apartado." },
            { v: "cancelada", t: "Cancelada", d: "Ya no aplica. La liga avisa que no está vigente." }] }],
        boton: "Guardar", enviar: async (v, k) => { await comando("cotizacion_estado", { p_id: c.id, p_estado: v.e, p_firma: firma() }, k); return "Estado guardado."; } }); },
  });

  // Desde el correo de aviso: gruaxpert.com.mx/panel/#cotizaciones
  const pintar0 = pintar;
  let primera = true;
  pintar = function (p) {
    if (primera && p && p.perfil === "interno" && location.hash === "#cotizaciones") { primera = false; vista.pestana = "cotizaciones"; vista.elegida = true; history.replaceState(null, "", location.pathname); }
    return pintar0(p);
  };
})();

// GX_COT_FIN

// GX_REG_INI
/* GrúaXpert · Registros de grúas, invitaciones y Radar de precios v2 (2 dic 2026).
   · Entradas › Registros: cada grúa que un dueño registró en línea, enviada o a
     medias, con su expediente completo (fotos con fecha y lugar, videos, cómo
     está, papeles, precio y la autorización que aceptó), y las invitaciones
     para aliados con su liga ?i=CÓDIGO.
   · Radar v2 en el expediente de cada grúa y en cada registro: comparables
     limpios y ajustados, tres cifras (anuncio, mercado, salida rápida), neto que
     cabe, etiqueta pública y argumentos listos para el vendedor y el comprador.
   Se carga dentro de panel.js y usa sus piezas (comando, cargar, hoja, avisar…). */
(function () {
  "use strict";
  if (typeof SECCIONES === "undefined" || !window.GXCot) return;
  const G = window.GXCot, { esc, ic } = G;
  const LIGA_REG = "gruaxpert.com.mx/registra-tu-grua";
  const ICONOS = {"video": "<symbol id=\"rg-video\" viewBox=\"0 0 256 256\"><g fill=\"currentColor\"><path d=\"M192,72V184a16,16,0,0,1-16,16H32a16,16,0,0,1-16-16V72A16,16,0,0,1,32,56H176A16,16,0,0,1,192,72Zm58,.25a8.23,8.23,0,0,0-6.63,1.22L209.78,95.86A4,4,0,0,0,208,99.19v57.62a4,4,0,0,0,1.78,3.33l33.78,22.52a8,8,0,0,0,8.58.19,8.33,8.33,0,0,0,3.86-7.17V80A8,8,0,0,0,250,72.25Z\"/></g></symbol>", "camara": "<symbol id=\"rg-camara\" viewBox=\"0 0 256 256\"><g fill=\"currentColor\"><path d=\"M208,56H180.28L166.65,35.56A8,8,0,0,0,160,32H96a8,8,0,0,0-6.65,3.56L75.71,56H48A24,24,0,0,0,24,80V192a24,24,0,0,0,24,24H208a24,24,0,0,0,24-24V80A24,24,0,0,0,208,56Zm-44,76a36,36,0,1,1-36-36A36,36,0,0,1,164,132Z\"/></g></symbol>", "radar": "<symbol id=\"rg-radar\" viewBox=\"0 0 256 256\"><g fill=\"currentColor\"><path d=\"M232,120h-8.34A96.14,96.14,0,0,0,136,32.34V24a8,8,0,0,0-16,0v8.34A96.14,96.14,0,0,0,32.34,120H24a8,8,0,0,0,0,16h8.34A96.14,96.14,0,0,0,120,223.66V232a8,8,0,0,0,16,0v-8.34A96.14,96.14,0,0,0,223.66,136H232a8,8,0,0,0,0-16Zm-32,16h7.6A80.15,80.15,0,0,1,136,207.6V200a8,8,0,0,0-16,0v7.6A80.15,80.15,0,0,1,48.4,136H56a8,8,0,0,0,0-16H48.4A80.15,80.15,0,0,1,120,48.4V56a8,8,0,0,0,16,0V48.4A80.15,80.15,0,0,1,207.6,120H200a8,8,0,0,0,0,16Zm-32-8a40,40,0,1,1-40-40A40,40,0,0,1,168,128Z\"/></g></symbol>", "liga": "<symbol id=\"rg-liga\" viewBox=\"0 0 256 256\"><g fill=\"currentColor\"><path d=\"M208,32H48A16,16,0,0,0,32,48V208a16,16,0,0,0,16,16H208a16,16,0,0,0,16-16V48A16,16,0,0,0,208,32ZM144.56,173.66l-21.45,21.45a44,44,0,0,1-62.22-62.22l21.45-21.46a8,8,0,0,1,11.32,11.31L72.2,144.2a28,28,0,0,0,39.6,39.6l21.45-21.46a8,8,0,0,1,11.31,11.32Zm-34.9-16a8,8,0,0,1-11.32-11.32l48-48a8,8,0,0,1,11.32,11.32Zm85.45-34.55-21.45,21.45a8,8,0,0,1-11.32-11.31L183.8,111.8a28,28,0,0,0-39.6-39.6L122.74,93.66a8,8,0,0,1-11.31-11.32l21.46-21.45a44,44,0,0,1,62.22,62.22Z\"/></g></symbol>", "reloj2": "<symbol id=\"rg-reloj2\" viewBox=\"0 0 256 256\"><g fill=\"currentColor\"><path d=\"M200,75.64V40a16,16,0,0,0-16-16H72A16,16,0,0,0,56,40V76a16.07,16.07,0,0,0,6.4,12.8L114.67,128,62.4,167.2A16.07,16.07,0,0,0,56,180v36a16,16,0,0,0,16,16H184a16,16,0,0,0,16-16V180.36a16.09,16.09,0,0,0-6.35-12.77L141.27,128l52.38-39.59A16.09,16.09,0,0,0,200,75.64ZM184,180.36V216H72V180l48-36v24a8,8,0,0,0,16,0V144.08Zm0-104.72L178.23,80H77.33L72,76V40H184Z\"/></g></symbol>", "sube": "<symbol id=\"rg-sube\" viewBox=\"0 0 256 256\"><g fill=\"currentColor\"><path d=\"M240,56v64a8,8,0,0,1-13.66,5.66L200,99.31l-58.34,58.35a8,8,0,0,1-11.32,0L96,123.31,29.66,189.66a8,8,0,0,1-11.32-11.32l72-72a8,8,0,0,1,11.32,0L136,140.69,188.69,88,162.34,61.66A8,8,0,0,1,168,48h64A8,8,0,0,1,240,56Z\"/></g></symbol>", "baja": "<symbol id=\"rg-baja\" viewBox=\"0 0 256 256\"><g fill=\"currentColor\"><path d=\"M240,128v64a8,8,0,0,1-8,8H168a8,8,0,0,1-5.66-13.66L188.69,160,136,107.31l-34.34,34.35a8,8,0,0,1-11.32,0l-72-72A8,8,0,0,1,29.66,58.34L96,124.69l34.34-34.35a8,8,0,0,1,11.32,0L200,148.69l26.34-26.35A8,8,0,0,1,240,128Z\"/></g></symbol>", "balanza": "<symbol id=\"rg-balanza\" viewBox=\"0 0 256 256\"><g fill=\"currentColor\"><path d=\"M239.43,133l-32-80A8,8,0,0,0,200,48a8.27,8.27,0,0,0-1.73.21L136,62V40a8,8,0,0,0-16,0V65.58L54.27,80.21A8,8,0,0,0,48.57,85l-32,80a7.92,7.92,0,0,0-.57,3c0,23.31,24.54,32,40,32s40-8.69,40-32a7.92,7.92,0,0,0-.57-3L66.92,93.77,120,82V208H104a8,8,0,0,0,0,16h48a8,8,0,0,0,0-16H136V78.42L187,67.1,160.57,133a7.92,7.92,0,0,0-.57,3c0,23.31,24.54,32,40,32s40-8.69,40-32A7.92,7.92,0,0,0,239.43,133Zm-160,35H32.62L56,109.54Zm97.24-32L200,77.54,223.38,136Z\"/></g></symbol>", "pin": "<symbol id=\"rg-pin\" viewBox=\"0 0 256 256\"><g fill=\"currentColor\"><path d=\"M128,16a88.1,88.1,0,0,0-88,88c0,75.3,80,132.17,83.41,134.55a8,8,0,0,0,9.18,0C136,236.17,216,179.3,216,104A88.1,88.1,0,0,0,128,16Zm0,56a32,32,0,1,1-32,32A32,32,0,0,1,128,72Z\"/></g></symbol>", "alerta": "<symbol id=\"rg-alerta\" viewBox=\"0 0 256 256\"><g fill=\"currentColor\"><path d=\"M236.8,188.09,149.35,36.22h0a24.76,24.76,0,0,0-42.7,0L19.2,188.09a23.51,23.51,0,0,0,0,23.72A24.35,24.35,0,0,0,40.55,224h174.9a24.35,24.35,0,0,0,21.33-12.19A23.51,23.51,0,0,0,236.8,188.09ZM120,104a8,8,0,0,1,16,0v40a8,8,0,0,1-16,0Zm8,88a12,12,0,1,1,12-12A12,12,0,0,1,128,192Z\"/></g></symbol>", "okc": "<symbol id=\"rg-okc\" viewBox=\"0 0 256 256\"><g fill=\"currentColor\"><path d=\"M128,24A104,104,0,1,0,232,128,104.11,104.11,0,0,0,128,24Zm45.66,85.66-56,56a8,8,0,0,1-11.32,0l-24-24a8,8,0,0,1,11.32-11.32L112,148.69l50.34-50.35a8,8,0,0,1,11.32,11.32Z\"/></g></symbol>", "xc": "<symbol id=\"rg-xc\" viewBox=\"0 0 256 256\"><g fill=\"currentColor\"><path d=\"M128,24A104,104,0,1,0,232,128,104.11,104.11,0,0,0,128,24Zm37.66,130.34a8,8,0,0,1-11.32,11.32L128,139.31l-26.34,26.35a8,8,0,0,1-11.32-11.32L116.69,128,90.34,101.66a8,8,0,0,1,11.32-11.32L128,116.69l26.34-26.35a8,8,0,0,1,11.32,11.32L139.31,128Z\"/></g></symbol>", "play": "<symbol id=\"rg-play\" viewBox=\"0 0 256 256\"><g fill=\"currentColor\"><path d=\"M128,24A104,104,0,1,0,232,128,104.11,104.11,0,0,0,128,24Zm40.55,110.58-52,36A8,8,0,0,1,104,164V92a8,8,0,0,1,12.55-6.58l52,36a8,8,0,0,1,0,13.16Z\"/></g></symbol>", "foto": "<symbol id=\"rg-foto\" viewBox=\"0 0 256 256\"><g fill=\"currentColor\"><path d=\"M216,40H40A16,16,0,0,0,24,56V200a16,16,0,0,0,16,16H216a16,16,0,0,0,16-16V56A16,16,0,0,0,216,40ZM156,88a12,12,0,1,1-12,12A12,12,0,0,1,156,88Zm60,112H40V160.69l46.34-46.35a8,8,0,0,1,11.32,0h0L165,181.66a8,8,0,0,0,11.32-11.32l-17.66-17.65L173,138.34a8,8,0,0,1,11.31,0L216,170.07V200Z\"/></g></symbol>", "invitar": "<symbol id=\"rg-invitar\" viewBox=\"0 0 256 256\"><g fill=\"currentColor\"><path d=\"M256,136a8,8,0,0,1-8,8H232v16a8,8,0,0,1-16,0V144H200a8,8,0,0,1,0-16h16V112a8,8,0,0,1,16,0v16h16A8,8,0,0,1,256,136ZM144,157.68a68,68,0,1,0-71.9,0c-20.65,6.76-39.23,19.39-54.17,37.17A8,8,0,0,0,24,208H192a8,8,0,0,0,6.13-13.15C183.18,177.07,164.6,164.44,144,157.68Z\"/></g></symbol>", "ticket": "<symbol id=\"rg-ticket\" viewBox=\"0 0 256 256\"><g fill=\"currentColor\"><path d=\"M232,104a8,8,0,0,0,8-8V64a16,16,0,0,0-16-16H32A16,16,0,0,0,16,64V96a8,8,0,0,0,8,8,24,24,0,0,1,0,48,8,8,0,0,0-8,8v32a16,16,0,0,0,16,16H224a16,16,0,0,0,16-16V160a8,8,0,0,0-8-8,24,24,0,0,1,0-48ZM32,167.2a40,40,0,0,0,0-78.4V64H88V192H32Z\"/></g></symbol>", "avion": "<symbol id=\"rg-avion\" viewBox=\"0 0 256 256\"><g fill=\"currentColor\"><path d=\"M231.4,44.34s0,.1,0,.15l-58.2,191.94a15.88,15.88,0,0,1-14,11.51q-.69.06-1.38.06a15.86,15.86,0,0,1-14.42-9.15L107,164.15a4,4,0,0,1,.77-4.58l57.92-57.92a8,8,0,0,0-11.31-11.31L96.43,148.26a4,4,0,0,1-4.58.77L17.08,112.64a16,16,0,0,1,2.49-29.8l191.94-58.2.15,0A16,16,0,0,1,231.4,44.34Z\"/></g></symbol>", "barras": "<symbol id=\"rg-barras\" viewBox=\"0 0 256 256\"><g fill=\"currentColor\"><path d=\"M232,208a8,8,0,0,1-8,8H32a8,8,0,0,1,0-16h8V136a8,8,0,0,1,8-8H72a8,8,0,0,1,8,8v64H96V88a8,8,0,0,1,8-8h32a8,8,0,0,1,8,8V200h16V40a8,8,0,0,1,8-8h40a8,8,0,0,1,8,8V200h8A8,8,0,0,1,232,208Z\"/></g></symbol>", "rayo": "<symbol id=\"rg-rayo\" viewBox=\"0 0 256 256\"><g fill=\"currentColor\"><path d=\"M213.85,125.46l-112,120a8,8,0,0,1-13.69-7l14.66-73.33L45.19,143.49a8,8,0,0,1-3-13l112-120a8,8,0,0,1,13.69,7L153.18,90.9l57.63,21.61a8,8,0,0,1,3,12.95Z\"/></g></symbol>", "mano": "<symbol id=\"rg-mano\" viewBox=\"0 0 256 256\"><g fill=\"currentColor\"><path d=\"M254.3,107.91,228.78,56.85a16,16,0,0,0-21.47-7.15L182.44,62.13,130.05,48.27a8.14,8.14,0,0,0-4.1,0L73.56,62.13,48.69,49.7a16,16,0,0,0-21.47,7.15L1.7,107.9a16,16,0,0,0,7.15,21.47l27,13.51,55.49,39.63a8.06,8.06,0,0,0,2.71,1.25l64,16a8,8,0,0,0,7.6-2.1l40-40,15.08-15.08,26.42-13.21a16,16,0,0,0,7.15-21.46Zm-54.89,33.37L165,113.72a8,8,0,0,0-10.68.61C136.51,132.27,116.66,130,104,122L147.24,80h31.81l27.21,54.41Zm-41.87,41.86L99.42,168.61l-49.2-35.14,28-56L128,64.28l9.8,2.59-45,43.68-.08.09a16,16,0,0,0,2.72,24.81c20.56,13.13,45.37,11,64.91-5L188,152.66Zm-25.72,34.8a8,8,0,0,1-7.75,6.06,8.13,8.13,0,0,1-1.95-.24L80.41,213.33a7.89,7.89,0,0,1-2.71-1.25L51.35,193.26a8,8,0,0,1,9.3-13l25.11,17.94L126,208.24A8,8,0,0,1,131.82,217.94Z\"/></g></symbol>", "pausa": "<symbol id=\"rg-pausa\" viewBox=\"0 0 256 256\"><g fill=\"currentColor\"><path d=\"M128,24A104,104,0,1,0,232,128,104.13,104.13,0,0,0,128,24ZM112,160a8,8,0,0,1-16,0V96a8,8,0,0,1,16,0Zm48,0a8,8,0,0,1-16,0V96a8,8,0,0,1,16,0Z\"/></g></symbol>", "huella": "<symbol id=\"rg-huella\" viewBox=\"0 0 256 256\"><g fill=\"currentColor\"><path d=\"M126.42,24C70.73,24.85,25.21,70.09,24,125.81a103.53,103.53,0,0,0,13.52,53.54,4,4,0,0,0,7.1-.3,119.35,119.35,0,0,0,11.37-51A71.77,71.77,0,0,1,83,71.83a8,8,0,1,1,9.86,12.61A55.82,55.82,0,0,0,72,128.07a135.28,135.28,0,0,1-18.45,68.35,4,4,0,0,0,.61,4.85c2,2,4.09,4,6.25,5.82a4,4,0,0,0,6-1A151.18,151.18,0,0,0,85,158.49a8,8,0,1,1,15.68,3.19,167.33,167.33,0,0,1-21.07,53.64,4,4,0,0,0,1.6,5.63c2.47,1.25,5,2.41,7.57,3.47a4,4,0,0,0,5-1.61A183,183,0,0,0,120,128.28a8.16,8.16,0,0,1,7.44-8.21,8,8,0,0,1,8.56,8,198.94,198.94,0,0,1-25.21,97.16,4,4,0,0,0,2.95,5.92q4.55.63,9.21.86a4,4,0,0,0,3.67-2.1A214.88,214.88,0,0,0,152,128.8c.05-13.25-10.3-24.49-23.54-24.74A24,24,0,0,0,104,128a8.1,8.1,0,0,1-7.29,8,8,8,0,0,1-8.71-8,40,40,0,0,1,40.42-40c22,.23,39.68,19.17,39.57,41.16a231.37,231.37,0,0,1-20.52,94.57,4,4,0,0,0,4.62,5.51,103.49,103.49,0,0,0,10.26-3,4,4,0,0,0,2.35-2.22,243.76,243.76,0,0,0,11.48-34,8,8,0,1,1,15.5,4q-1.12,4.37-2.4,8.7a4,4,0,0,0,6.46,4.17A104,104,0,0,0,126.42,24ZM198,161.08a8,8,0,0,1-7.92,7,8.39,8.39,0,0,1-1-.06,8,8,0,0,1-6.95-8.93,252.57,252.57,0,0,0,1.92-31,56.08,56.08,0,0,0-56-56,56.78,56.78,0,0,0-7,.43,8,8,0,0,1-2-15.89,72.1,72.1,0,0,1,81,71.49A266.93,266.93,0,0,1,198,161.08Z\"/></g></symbol>", "candado": "<symbol id=\"rg-candado\" viewBox=\"0 0 256 256\"><g fill=\"currentColor\"><path d=\"M208,80H176V56a48,48,0,0,0-96,0V80H48A16,16,0,0,0,32,96V208a16,16,0,0,0,16,16H208a16,16,0,0,0,16-16V96A16,16,0,0,0,208,80ZM96,56a32,32,0,0,1,64,0V80H96Z\"/></g></symbol>", "escudo": "<symbol id=\"rg-escudo\" viewBox=\"0 0 256 256\"><g fill=\"currentColor\"><path d=\"M208,40H48A16,16,0,0,0,32,56v56c0,52.72,25.52,84.67,46.93,102.19,23.06,18.86,46,25.26,47,25.53a8,8,0,0,0,4.2,0c1-.27,23.91-6.67,47-25.53C198.48,196.67,224,164.72,224,112V56A16,16,0,0,0,208,40Zm-34.32,69.66-56,56a8,8,0,0,1-11.32,0l-24-24a8,8,0,0,1,11.32-11.32L112,148.69l50.34-50.35a8,8,0,0,1,11.32,11.32Z\"/></g></symbol>", "cronometro": "<symbol id=\"rg-cronometro\" viewBox=\"0 0 256 256\"><g fill=\"currentColor\"><path d=\"M128,40a96,96,0,1,0,96,96A96.11,96.11,0,0,0,128,40Zm45.66,61.66-40,40a8,8,0,0,1-11.32-11.32l40-40a8,8,0,0,1,11.32,11.32ZM96,16a8,8,0,0,1,8-8h48a8,8,0,0,1,0,16H104A8,8,0,0,1,96,16Z\"/></g></symbol>", "apagar": "<symbol id=\"rg-apagar\" viewBox=\"0 0 256 256\"><g fill=\"currentColor\"><path d=\"M128,24A104,104,0,1,0,232,128,104,104,0,0,0,128,24Zm-8,40a8,8,0,0,1,16,0v64a8,8,0,0,1-16,0Zm8,144A80,80,0,0,1,83.55,61.48a8,8,0,1,1,8.9,13.29,64,64,0,1,0,71.1,0,8,8,0,1,1,8.9-13.29A80,80,0,0,1,128,208Z\"/></g></symbol>", "motor": "<symbol id=\"rg-motor\" viewBox=\"0 0 256 256\"><g fill=\"currentColor\"><path d=\"M256,120v48a16,16,0,0,1-16,16H227.31L192,219.31A15.86,15.86,0,0,1,180.69,224H103.31A15.86,15.86,0,0,1,92,219.31L52.69,180A15.86,15.86,0,0,1,48,168.69V148H24v24a8,8,0,0,1-16,0V108a8,8,0,0,1,16,0v24H48V80A16,16,0,0,1,64,64h60V40H100a8,8,0,0,1,0-16h64a8,8,0,0,1,0,16H140V64h40.69A15.86,15.86,0,0,1,192,68.69L227.31,104H240A16,16,0,0,1,256,120Z\"/></g></symbol>", "llanta": "<symbol id=\"rg-llanta\" viewBox=\"0 0 256 256\"><g fill=\"currentColor\"><path d=\"M184,128c0,22.09-7.16,40-16,40s-16-17.91-16-40,7.16-40,16-40S184,105.91,184,128Zm56,96a8,8,0,0,1-8,8H92c-33.64,0-60-45.68-60-104S58.36,24,92,24h72c33.64,0,60,45.68,60,104,0,37.47-10.88,69.73-27.59,88H232A8,8,0,0,1,240,224ZM57.87,111.81a7.93,7.93,0,0,0,4.64-1.49L80,97.83l13.28,9.49a8,8,0,0,0,9.3-13L84.65,81.49a8,8,0,0,0-9.3,0L53.21,97.3a8,8,0,0,0,4.66,14.51Zm46.67,47.89L84.65,145.49a8,8,0,0,0-9.3,0L56,159.29a8,8,0,1,0,9.3,13L80,161.83l15.24,10.88a8,8,0,1,0,9.3-13Zm89.2,32.37c9.19-17,14.26-39.74,14.26-64.07s-5.07-47.09-14.26-64.07C185.38,48.5,174.82,40,164,40s-21.38,8.5-29.74,23.93C125.07,80.91,120,103.67,120,128s5.07,47.09,14.26,64.07C142.62,207.5,153.18,216,164,216S185.38,207.5,193.74,192.07Z\"/></g></symbol>", "calc": "<symbol id=\"rg-calc\" viewBox=\"0 0 256 256\"><g fill=\"currentColor\"><path d=\"M200,24H56A16,16,0,0,0,40,40V216a16,16,0,0,0,16,16H200a16,16,0,0,0,16-16V40A16,16,0,0,0,200,24ZM88,200a12,12,0,1,1,12-12A12,12,0,0,1,88,200Zm0-40a12,12,0,1,1,12-12A12,12,0,0,1,88,160Zm40,40a12,12,0,1,1,12-12A12,12,0,0,1,128,200Zm0-40a12,12,0,1,1,12-12A12,12,0,0,1,128,160Zm40,40a12,12,0,1,1,12-12A12,12,0,0,1,168,200Zm0-40a12,12,0,1,1,12-12A12,12,0,0,1,168,160Zm16-56a8,8,0,0,1-8,8H80a8,8,0,0,1-8-8V64a8,8,0,0,1,8-8h96a8,8,0,0,1,8,8Z\"/></g></symbol>", "oferta": "<symbol id=\"rg-oferta\" viewBox=\"0 0 256 256\"><g fill=\"currentColor\"><path d=\"M128.09,57.38a36,36,0,0,1,55.17-27.82,4,4,0,0,1-.56,7A52.06,52.06,0,0,0,152,84c0,1.17,0,2.34.12,3.49a4,4,0,0,1-6,3.76A36,36,0,0,1,128.09,57.38ZM240,160.61a24.47,24.47,0,0,1-13.6,22l-.44.2-38.83,16.54a6.94,6.94,0,0,1-1.19.4l-64,16A7.93,7.93,0,0,1,120,216H16A16,16,0,0,1,0,200V160a16,16,0,0,1,16-16H44.69l22.62-22.63A31.82,31.82,0,0,1,89.94,112H140a28,28,0,0,1,27.25,34.45l41.84-9.62A24.61,24.61,0,0,1,240,160.61Zm-16,0a8.61,8.61,0,0,0-10.87-8.3l-.31.08-67,15.41a8.32,8.32,0,0,1-1.79.2H112a8,8,0,0,1,0-16h28a12,12,0,0,0,0-24H89.94a15.86,15.86,0,0,0-11.31,4.69L56,155.31V200h63l62.43-15.61,38-16.18A8.56,8.56,0,0,0,224,160.61ZM168,84a36,36,0,1,0,36-36A36,36,0,0,0,168,84Z\"/></g></symbol>", "estrella": "<symbol id=\"rg-estrella\" viewBox=\"0 0 256 256\"><g fill=\"currentColor\"><path d=\"M225.86,102.82c-3.77-3.94-7.67-8-9.14-11.57-1.36-3.27-1.44-8.69-1.52-13.94-.15-9.76-.31-20.82-8-28.51s-18.75-7.85-28.51-8c-5.25-.08-10.67-.16-13.94-1.52-3.56-1.47-7.63-5.37-11.57-9.14C146.28,23.51,138.44,16,128,16s-18.27,7.51-25.18,14.14c-3.94,3.77-8,7.67-11.57,9.14C88,40.64,82.56,40.72,77.31,40.8c-9.76.15-20.82.31-28.51,8S41,67.55,40.8,77.31c-.08,5.25-.16,10.67-1.52,13.94-1.47,3.56-5.37,7.63-9.14,11.57C23.51,109.72,16,117.56,16,128s7.51,18.27,14.14,25.18c3.77,3.94,7.67,8,9.14,11.57,1.36,3.27,1.44,8.69,1.52,13.94.15,9.76.31,20.82,8,28.51s18.75,7.85,28.51,8c5.25.08,10.67.16,13.94,1.52,3.56,1.47,7.63,5.37,11.57,9.14C109.72,232.49,117.56,240,128,240s18.27-7.51,25.18-14.14c3.94-3.77,8-7.67,11.57-9.14,3.27-1.36,8.69-1.44,13.94-1.52,9.76-.15,20.82-.31,28.51-8s7.85-18.75,8-28.51c.08-5.25.16-10.67,1.52-13.94,1.47-3.56,5.37-7.63,9.14-11.57C232.49,146.28,240,138.44,240,128S232.49,109.73,225.86,102.82Zm-52.2,6.84-56,56a8,8,0,0,1-11.32,0l-24-24a8,8,0,0,1,11.32-11.32L112,148.69l50.34-50.35a8,8,0,0,1,11.32,11.32Z\"/></g></symbol>", "fuego": "<symbol id=\"rg-fuego\" viewBox=\"0 0 256 256\"><g fill=\"currentColor\"><path d=\"M143.38,17.85a8,8,0,0,0-12.63,3.41l-22,60.41L84.59,58.26a8,8,0,0,0-11.93.89C51,87.53,40,116.08,40,144a88,88,0,0,0,176,0C216,84.55,165.21,36,143.38,17.85Zm40.51,135.49a57.6,57.6,0,0,1-46.56,46.55A7.65,7.65,0,0,1,136,200a8,8,0,0,1-1.32-15.89c16.57-2.79,30.63-16.85,33.44-33.45a8,8,0,0,1,15.78,2.68Z\"/></g></symbol>"};
  const ri = (id, cls) => `<svg class="${cls || "rg-i"}" aria-hidden="true"><use href="#rg-${id}"/></svg>`;
  function montarIconos() {
    if (document.getElementById("rg-sprite")) return;
    const s = document.createElement("div");
    s.id = "rg-sprite"; s.style.display = "none";
    s.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg">${Object.values(ICONOS).join("")}</svg>`;
    document.body.prepend(s);
  }
  const miles = (n) => new Intl.NumberFormat("es-MX").format(Math.round(+n || 0));
  const tel10 = (t) => String(t || "").replace(/\D/g, "").slice(-10);
  const telBonito = (t) => { const d = tel10(t); return d.length === 10 ? `${d.slice(0, 2)} ${d.slice(2, 6)} ${d.slice(6)}` : (t || ""); };
  const copiar = async (t) => { try { await navigator.clipboard.writeText(t); return true; } catch (e) {
    const x = document.createElement("textarea"); x.value = t; document.body.appendChild(x); x.select(); let ok = false; try { ok = document.execCommand("copy"); } catch (e2) { ok = false; } x.remove(); return ok; } };

  // Del registro al motor
  const FAM_DE_TIPO = { "Articulada": "articulated_hiab", "Titán": "titan", "Telescópica sobre camión": "telescopic", "Telescópica": "telescopic",
    "Todo terreno": "rough_terrain", "Carry deck": "carry_deck" };
  // Capacidad del registro: la articulada se registra en t·m (momento); el Radar y el inventario usan toneladas de carga máxima.
  // Para compararla se estima la carga máxima como t·m ÷ 3 (Fassi F385RA: 36.6 t·m y 12 t; F515RA: 49.5 t·m y 15 t). Es ESTIMADO.
  const TM_A_T = 3;
  const capTon = (tipo, cap) => { const c = +String(cap || "").replace(/[^\d.]/g, "") || 0; return tipo === "Articulada" ? Math.round(c / TM_A_T * 10) / 10 : c; };
  const capTexto = (tipo, cap) => { if (!cap) return ""; return tipo === "Articulada" ? `${cap} t·m` : `${cap} t`; };
  const capLargo = (tipo, cap) => { if (!cap) return ""; return tipo === "Articulada" ? `${cap} t·m · carga máxima estimada ${capTon(tipo, cap)} t` : `${cap} t`; };
  const PASO = { bienvenida: "el inicio", quien: "quién es", contacto: "sus datos", tipo: "el tipo de grúa", marca: "la marca y el modelo",
    anio: "el año y las horas", donde: "dónde está", fotos: "las fotos", video: "los videos", estado: "cómo está",
    papeles: "los papeles", precio: "el precio", autorizacion: "la autorización" };
  const ORDEN_PASOS = ["quien", "contacto", "tipo", "marca", "anio", "donde", "fotos", "video", "estado", "papeles", "precio", "autorizacion"];
  const TOMA = { frente: "Frente completo", "lado-izq": "Lado izquierdo", "lado-der": "Lado derecho", pluma: "Pluma levantada", placa: "Placa de serie",
    horometro: "Horómetro", cabina: "Cabina y tablero", controles: "Controles", motor: "Motor", atras: "Parte de atrás", llantas: "Llantas",
    estabilizadores: "Estabilizadores", tabla: "Tabla de cargas", "detalle-1": "Detalle 1", "detalle-2": "Detalle 2", "detalle-3": "Detalle 3",
    "video-motor": "Motor arrancando", "video-trabajo": "Grúa trabajando", "video-vuelta": "Vuelta completa" };
  const INDISPENSABLES = ["frente", "lado-izq", "lado-der", "pluma"];
  const CONDS = [["fugas", "Sin fugas"], ["reparaciones", "Sin reparaciones de pluma o componentes críticos"], ["opera", "Arranca, avanza y opera completa"],
    ["seguridad", "Seguridad y controles funcionando"], ["trabajando", "¿Está trabajando hoy?"]];
  const DECL = [["publicar", "Autoriza publicar y promover la grúa sin exclusividad"], ["dueno", "Es dueño o tiene autorización escrita para venderla"],
    ["adeudos", "Sin adeudos, embargos, gravámenes ni reporte de robo"], ["trato", "Los interesados que lleguen por GrúaXpert se atienden por GrúaXpert"],
    ["privacidad", "Leyó y acepta el aviso de privacidad"]];

  const lista = () => datosP().registros || [];
  const invs = () => datosP().invitaciones || [];
  const rcPorSub = () => Object.fromEntries((datosP().recepcion || []).filter((r) => r.submission_id).map((r) => [r.submission_id, r]));
  const regDeSub = (sid) => lista().find((r) => r.submission_id && r.submission_id === sid);
  const nombreGrua = (r) => [r.marca, r.modelo, r.anio].filter(Boolean).join(" ") || r.tipo || "Grúa sin datos";
  const esViejo = (r) => r.seccion === "oportunidades" || (+r.anio && +r.anio < 2010);
  const estadoReg = (r) => {
    if (r.estado !== "enviado") return "medias";
    return rcPorSub()[r.submission_id] ? "recibida" : "revisar";
  };
  const ESTADO_REG = { revisar: ["Por revisar", "rg-ch-am"], medias: ["A medias", "rg-ch-gris"], recibida: ["Recibida", "rg-ch-verde"] };

  // ---- Mensajes listos ------------------------------------------------------
  function msjRecibido(r) {
    return `Hola, ${primerNombre(r.nombre) || ""} 👋 Recibimos el registro de tu *${nombreGrua(r)}* (folio ${r.folio}). ¡Gracias!\n\n`
      + `Ya lo estamos revisando. En menos de 24 horas te mandamos por aquí *tu neto por escrito*.\n\n${firmaBloque()}`;
  }
  function msjMedias(r) {
    const p = PASO[r.paso] || "algún paso";
    return `Hola, ${primerNombre(r.nombre) || ""} 👋 Vimos que empezaste a registrar tu ${r.marca ? "*" + nombreGrua(r) + "*" : "grúa"} y te quedaste en *${p}*.\n\n`
      + (r.reanudar
        ? `Tu avance quedó guardado. Con esta liga lo sigues donde te quedaste, *desde tu celular o tu computadora*:\n👉 ${LIGA_REG}?r=${r.reanudar}${r.invitacion ? "&i=" + r.invitacion : ""}\n\n`
        : `Tu avance quedó guardado: abre la misma liga *en el mismo celular o computadora donde lo empezaste* y toca *Continuar donde me quedé*.\n👉 ${LIGA_REG}${r.invitacion ? "?i=" + r.invitacion : ""}\n\n`)
      + `Si prefieres, mándame por aquí las fotos que te falten y lo terminamos juntos.\n\n${firmaBloque()}`;
  }
  function msjInvitacion(i) {
    const aliado = i.aliado !== false;
    return aliado
      ? `Hola, ${primerNombre(i.nombre)} 👋 Te escribimos de *Marín Grúas*.\nGracias por todo lo que hemos sacado juntos este año.\n\n`
        + `Este es el WhatsApp de *GrúaXpert*, nuestra empresa de compraventa de grúas; guárdalo. Con ella arrancamos *Renueva*, el programa para que nuestros aliados *renueven su flotilla*.\n\n`
        + `Si tienes alguna grúa que ya estés pensando cambiar, regístrala aquí en unos minutos desde tu celular, con fotos y el precio que quieres recibir. Ya trae tus datos:\n👉 ${LIGA_REG}?i=${i.codigo}\n\n`
        + `Nosotros la promovemos con los clientes de GrúaXpert y de Marín Grúas. *Sin costo y sin exclusividad*, y sigues siendo aliado igual que siempre.\n\n${firmaBloque()}`
      : `Hola, ${primerNombre(i.nombre)} 👋 Te escribimos de *GrúaXpert*.\n\nPara vender tu grúa con nosotros, regístrala aquí en unos minutos desde tu celular: fotos, cómo está y cuánto quieres recibir. Ya trae tus datos:\n👉 ${LIGA_REG}?i=${i.codigo}\n\n`
        + `La publicamos *sin costo y sin exclusividad*, y te damos *tu neto por escrito*.\n\n${firmaBloque()}`;
  }

  // ---- Lugar en el panel: Entradas › Registros ------------------------------------
  SECCIONES.registros = { g: "entradas", t: "Registros", d: "Grúas que los dueños registran en línea, enviadas o a medias, y las invitaciones para aliados.", ic: "i-carpeta" };
  if (typeof ACC_PALETA !== "undefined") ACC_PALETA.splice(2, 0, ["Invitar a un aliado a registrar su grúa", "rg_invitar"]);
  // 30 dic 2026: los registros y las invitaciones viven en Recepción, junto a las grúas que se están revisando.
  const quienR = (r) => esc(r.nombre || "Sin nombre todavía"), fotoR = (r) => `<figure class="mx-foto sin">${r.portada ? `<img data-rg-portada="${esc(r.folio)}" alt="" onload="this.parentNode.classList.remove('sin')">` : ""}<span class="plano">${silueta(famR(r))}</span>${""}</figure>`;
  const famR = (r) => deRegistro("Grúa: " + (r.tipo || "")).fam || "telescopic", sinRc = (d) => (d.registros || []).filter((r) => r.estado === "enviado" && !rcPorSub()[r.submission_id]);
  tareasReg = (d) => sinRc(d).map((r) => ({ k: "Registros por recibir", id: r.folio, ic: "i-camara", fam: famR(r), t: nombreGrua(r), s: [r.nombre, r.ciudad].filter(Boolean).join(", "), v: r.monto ? mxn(r.monto) : "Sin precio", vs: hace(r.enviado || r.actualizado), monto: +r.monto || 0, ir: `data-accion="rg_ver" data-id="${esc(r.folio)}"`,
      r: B3("rg_recibir", esc(r.folio), "Recibir", true) + (tel10(r.telefono).length === 10 ? B3("rg_escribir", esc(r.folio), "Escribirle") : "") }))
    .concat((d.registros || []).filter((r) => r.estado !== "enviado" && tel10(r.telefono).length === 10 && diasDesde(r.actualizado) > 2 / 24 && diasDesde(r.actualizado) < 2).map((r) => ({ k: "Registros a medias", id: r.folio, ic: "i-camara", fam: famR(r), t: r.nombre || "Alguien", s: r.marca ? nombreGrua(r) : "Todavía sin datos de la grúa", v: `Paso: ${PASO[r.paso] || "los primeros"}`, vs: hace(r.actualizado), ir: `data-accion="rg_ver" data-id="${esc(r.folio)}"`, r: B3("rg_escribir", esc(r.folio), "Escribirle", true) })));
  filasReg = (d) => {
    montarIconos(); const pend = new Set(sinRc(d).map((r) => r.folio));
    const R = (d.registros || []).filter((r) => r.estado !== "enviado" || pend.has(r.folio)).map((r) => { const env = r.estado === "enviado", i = Math.max(0, ORDEN_PASOS.indexOf(r.paso)), id = esc(r.folio);
      return renglon({ k: r.folio, f: env ? "pend reg" : "medias", ir: `data-accion="rg_ver" data-id="${id}"`, g: fotoR(r), t: r.marca || r.modelo ? nomG(nombreGrua(r)) : "Grúa sin datos", s: lin([id, esc(r.ciudad || "")]),
        c: [cel("", quienR(r), tel2(r.telefono)), cel("", env ? `${pl(r.nfotos || 0, "foto")}${r.nvideos ? `, ${pl(r.nvideos, "video")}` : ""}` : barrita((i + 0.5) / ORDEN_PASOS.length * 100), env ? r.programa === "aliado" || r.aliado_inv ? "aliado" : r.compromiso ? "con mantenimiento" : "" : `Se quedó en ${esc(PASO[r.paso] || "los primeros pasos")}`, "c-s"), cel("", hace(env ? r.enviado || r.actualizado : r.actualizado), r.invitacion ? "por invitación" : "por la liga", "c-l"), cel("", r.monto ? mxn(r.monto) : "—", r.monto ? (r.negociable ? "negociable" : "firme") : "", "c-p")],
        acc: (env ? B3("rg_recibir", id, "Recibir", true) : "") + (tel10(r.telefono).length === 10 ? B3("rg_escribir", id, "Escribirle") : "") }); }).join("");
    const I = (d.invitaciones || []).map((i) => { const id = esc(i.codigo), con = tel10(i.telefono).length === 10;
      return renglon({ k: "inv" + i.codigo, f: "inv", off: !i.activa, g: `<span class="ti"><svg><use href="#i-persona"/></svg></span>`, t: esc(i.nombre), s: lin([esc(i.empresa || ""), esc(i.ciudad || "")]) || id,
        c: [cel("", i.aliado ? "Aliado" : "Vendedor", con ? tel2(i.telefono) : ""), cel("", i.enviados ? est(pl(i.enviados, "grúa enviada", "grúas enviadas"), "v") : i.a_medias ? est("A medias", "a") : i.usos ? "Abrió la liga" : "No la ha abierto", i.usos ? `abrió ${pl(i.usos, "vez", "veces")}` : "", "c-s"), cel("", i.creada || i.creado ? hace(i.creada || i.creado) : "—", "", "c-l"), cel("", i.activa ? "" : est("Apagada"), "", "c-p")],
        acc: (i.activa ? (con ? `<a class="btn btn-yl btn-sm" href="${esc(wa(i.telefono, msjInvitacion(i)))}" target="_blank" rel="noopener">Mandar</a>` : "") + B3("rg_inv_msj", id, "Copiar mensaje") + B3("rg_inv_copiar", id, "Copiar liga") : "") + B3("rg_inv_activa", id, i.activa ? "Apagar" : "Encender"),
        x: datosX([["Código", id], ["Su liga", `${LIGA_REG}?i=${id}`], ["Dejó a medias", i.a_medias || ""], ["Nota", esc(i.nota || "")]]) }); }).join("");
    return R + I;
  };

  // Fotos de portada: se firman al pintar, en un solo viaje.
  let PORT = {}, PORT_t = 0, PORT_pidiendo = false;
  async function portadas() {
    const imgs = Array.from(document.querySelectorAll("img[data-rg-portada]"));
    if (!imgs.length) return;
    const falta = imgs.map((x) => x.dataset.rgPortada).filter((f) => !PORT[f]);
    if (falta.length && !PORT_pidiendo && Date.now() - PORT_t > 2000) {
      PORT_pidiendo = true;
      try { const r = await comando("registro_portadas", { folios: falta.slice(0, 60) }); Object.assign(PORT, r.urls || {}); PORT_t = Date.now(); } catch (e) { /* sin portada se ve el ícono */ }
      PORT_pidiendo = false;
    }
    document.querySelectorAll("img[data-rg-portada]").forEach((x) => { const u = PORT[x.dataset.rgPortada]; if (u && x.getAttribute("src") !== u) x.src = u; });
  }
  new MutationObserver(() => { if (document.querySelector("img[data-rg-portada]:not([src])")) queueMicrotask(portadas); }).observe(document.getElementById("contenido"), { childList: true, subtree: true });

  // ---- Expediente del registro ------------------------------------------------------
  let EXP = null;
  async function abrir(folio) {
    montarIconos();
    const r0 = lista().find((x) => x.folio === folio) || { folio };
    const fondo = document.createElement("div"); fondo.className = "rg-fondo";
    fondo.innerHTML = `<div class="rg-exp aparece" role="dialog" aria-modal="true" aria-label="Registro ${esc(folio)}"><div class="rg-x-cab">
      <button type="button" class="rg-cerrar" data-cerrar aria-label="Cerrar">${ri("xc")}</button>
      <div><p class="ct-folio"><b><small>Folio</small>${esc(folio)}</b></p><h2>${esc(nombreGrua(r0))}</h2></div></div>
      <div class="rg-x-cuerpo"><div class="vacio">Abriendo el registro…</div></div></div>`;
    document.body.appendChild(fondo); document.body.classList.add("rg-sin-scroll");
    const tecla = (e) => { if (e.key === "Escape") cerrar(); if (e.key === "ArrowRight") mover(1); if (e.key === "ArrowLeft") mover(-1); };
    const cerrar = () => { fondo.remove(); document.removeEventListener("keydown", tecla); document.body.classList.remove("rg-sin-scroll"); EXP = null; };
    document.addEventListener("keydown", tecla);
    fondo.addEventListener("click", (e) => { if (e.target === fondo || e.target.closest("[data-cerrar]")) cerrar(); });
    let x;
    try { x = await comando("registro_detalle", { folio }); }
    catch (e) { fondo.querySelector(".rg-x-cuerpo").innerHTML = `<div class="vacio">${esc(e.message)}</div>`; return; }
    EXP = { x, r0, i: 0 };
    fondo.querySelector(".rg-exp").outerHTML = expHtml(x, r0);
    const ex = fondo.querySelector(".rg-exp");
    ex.addEventListener("click", async (e) => {
      const t = e.target.closest("[data-rg-i]"); if (t) { EXP.i = +t.dataset.rgI; pintarFoto(); return; }
      if (e.target.closest("[data-rg-mov]")) return mover(+e.target.closest("[data-rg-mov]").dataset.rgMov);
      const c = e.target.closest("[data-rg-copiar]"); if (c) { avisar(await copiar(c.dataset.rgCopiar) ? "Copiado." : "No se pudo copiar."); return; }
      // Las acciones del panel sólo se enlazan dentro de #contenido: aquí se despachan a mano.
      const a = e.target.closest("[data-accion]"); if (a && ACCIONES[a.dataset.accion]) { e.preventDefault(); ACCIONES[a.dataset.accion](a.dataset.id, a); }
    });
    pintarFoto();
    function mover(n) { const F = fotosDe(EXP.x); if (!F.length) return; EXP.i = (EXP.i + n + F.length) % F.length; pintarFoto(); }
  }
  const fotosDe = (x) => (x.archivos || []).filter((a) => a.tipo === "foto" && a.url);
  function pintarFoto() {
    const F = fotosDe(EXP.x), a = F[EXP.i], v = document.querySelector(".rg-visor");
    if (!v) return;
    if (!a) { v.innerHTML = `<div class="rg-sin">${ri("camara")}<small>Sin fotos</small></div>`; return; }
    v.querySelector("img").src = a.url;
    v.querySelector("[data-rg-pie]").innerHTML = pieFoto(a, EXP.i, F.length);
    v.querySelector("[data-rg-abrir]").href = a.url;
    document.querySelectorAll("[data-rg-i]").forEach((b) => b.setAttribute("aria-current", +b.dataset.rgI === EXP.i));
  }
  const mapa = (lat, lng) => `https://www.google.com/maps?q=${lat},${lng}`;
  function pieFoto(a, i, n) {
    return `<b>${esc(TOMA[a.toma] || a.toma)}</b><span>${i + 1} de ${n}${a.fecha ? " · " + esc(fecha(a.fecha, true)) : ""}</span>
      ${a.lat && a.lng ? `<a href="${mapa(a.lat, a.lng)}" target="_blank" rel="noopener">${ri("pin")}Dónde se tomó</a>` : ""}${a.oscura ? `<em>${ri("alerta")}Salió oscura</em>` : ""}${a.borrosa ? `<em>${ri("alerta")}Salió movida: pídele otra</em>` : ""}${a.chica ? `<em>${ri("alerta")}Foto chica: pídele la original</em>` : ""}`;
  }
  function expHtml(x, r0) {
    const d = x.datos || {}, q = d.quien || {}, g = d.grua || {}, c = d.condiciones || {}, doc = d.documentos || {}, p = d.precio || {}, dc = d.declaraciones || {};
    const F = fotosDe(x), V = (x.archivos || []).filter((a) => a.tipo === "video" && a.url);
    const tomas = new Set(F.map((a) => a.toma)), faltan = INDISPENSABLES.filter((t) => !tomas.has(t));
    const r = Object.assign({}, r0, { folio: x.folio, nombre: q.nombre, telefono: q.telefono, empresa: q.empresa, marca: g.marca, modelo: g.modelo, anio: g.anio, tipo: g.tipo, monto: p.monto });
    const e = x.estado !== "enviado" ? "medias" : rcPorSub()[x.submission_id] ? "recibida" : "revisar", [et, ec] = ESTADO_REG[e];
    const fila = (k, v) => v ? `<div class="rg-f"><dt>${k}</dt><dd>${v}</dd></div>` : "";
    const condNo = CONDS.filter(([k]) => c[k] && /tiene|falla|algo|no |parada/i.test(c[k]));
    const ubic = [g.ciudad, g.estado].filter(Boolean).join(", ");
    const radar = radarRegistro(x);
    const acc = [];
    if (e === "revisar") acc.push(`<button class="btn btn-yl" data-accion="rg_recibir" data-id="${esc(x.folio)}">Recibir unidad</button>`);
    if (tel10(q.telefono).length === 10) acc.push(`<button class="btn ${e === "revisar" ? "btn-cl" : "btn-yl"}" data-accion="rg_escribir" data-id="${esc(x.folio)}">${ri("avion")}Escribirle</button>`);
    return `<div class="rg-exp" role="dialog" aria-modal="true" aria-label="Registro ${esc(x.folio)}">
      <div class="rg-x-cab"><button type="button" class="rg-cerrar" data-cerrar aria-label="Cerrar">${ri("xc")}</button>
        <div class="rg-x-t"><p class="ct-folio"><b><small>Folio</small>${esc(x.folio)}</b>${x.enviado ? `<span>Enviado el ${esc(fecha(x.enviado, true))}</span>` : `<span>Empezó ${esc(hace(x.creado))}</span>`}</p>
          <h2>${esc(nombreGrua(r))}</h2><p>${esc([g.tipo, capTexto(g.tipo, g.capacidad), ubic].filter(Boolean).join(" · "))}</p></div>
        <span class="rg-ch ${ec}">${et}</span></div>
      <div class="rg-x-cuerpo">
        <div class="rg-x-izq">
          <div class="rg-visor">${F.length ? `<img alt="Foto del registro" decoding="async"><button type="button" class="rg-mov rg-mov-a" data-rg-mov="-1" aria-label="Foto anterior">‹</button><button type="button" class="rg-mov rg-mov-s" data-rg-mov="1" aria-label="Foto siguiente">›</button>
            <div class="rg-pie" data-rg-pie></div><a class="rg-abrir" data-rg-abrir target="_blank" rel="noopener">Abrir completa</a>` : `<div class="rg-sin">${ri("camara")}<small>Sin fotos todavía</small></div>`}</div>
          ${F.length ? `<div class="rg-miniaturas">${F.map((a, i) => `<button type="button" data-rg-i="${i}" aria-current="${i === 0}" title="${esc(TOMA[a.toma] || a.toma)}"><img src="${esc(a.mini || a.url)}" alt="" loading="lazy"><span>${esc(TOMA[a.toma] || a.toma)}</span>${a.oscura || a.borrosa || a.chica ? `<i>${ri("alerta")}</i>` : ""}</button>`).join("")}</div>` : ""}
          ${faltan.length ? `<p class="rg-falta">${ri("alerta")}Faltan fotos indispensables: ${faltan.map((t) => TOMA[t]).join(", ")}.</p>` : ""}
          ${V.length ? `<div class="rg-bloque"><h3>${ri("video")}Videos</h3><div class="rg-videos">${V.map((a) => `<figure><video src="${esc(a.url)}" controls preload="metadata" playsinline></video><figcaption>${esc(TOMA[a.toma] || a.toma)}${a.fecha ? " · " + esc(fecha(a.fecha, true)) : ""}</figcaption></figure>`).join("")}</div></div>` : ""}
          ${radar}
          ${valBloque(x)}
        </div>
        <div class="rg-x-der">
          <div class="rg-bloque rg-precio"><small>Quiere recibir</small><b>${p.monto ? G.mxn(+p.monto) : "Sin precio todavía"}</b>
            <span>${p.monto ? (p.negociable ? "Abierto a negociar con base en nuestra evaluación" : "Precio firme") : ""}</span>
            ${esViejo({ anio: g.anio, seccion: g.seccion }) ? `<p class="rg-op">${ri("reloj2")}Anterior a 2010: va a <b>Oportunidades</b>, como está y sin garantía.</p>` : ""}</div>
          <div class="rg-bloque"><h3>${ri("invitar")}Quién vende</h3><dl>
            ${fila("Nombre", esc(q.nombre))}${fila("Es", esc(q.relacion))}${fila("Empresa", esc(q.empresa))}
            ${fila("WhatsApp", q.telefono ? `<a href="${esc(wa(q.telefono, ""))}" target="_blank" rel="noopener">${esc(telBonito(q.telefono))}</a>` : "")}
            ${fila("Correo", q.correo ? `<a href="mailto:${esc(q.correo)}">${esc(q.correo)}</a>` : "")}
            ${fila("Invitación", x.invitacion ? `${esc(x.invitacion.codigo)} · ${esc(x.invitacion.nombre || "")}${x.invitacion.aliado ? " · aliado" : ""}` : "")}</dl></div>
          <div class="rg-bloque"><h3>${ri("candado")}La grúa</h3><dl>
            ${fila("Tipo", esc(g.tipo))}${fila("Marca y modelo", esc([g.marca, g.modelo].filter(Boolean).join(" ")))}${fila("Año de la grúa", esc(g.anio))}
            ${fila("Capacidad", esc(capLargo(g.tipo, g.capacidad)))}${fila("Pluma", g.pluma ? esc(g.pluma) + " m" : "")}
            ${fila("Horómetro", g.horas ? miles(g.horas) + " h" : "")}${fila("Kilometraje", g.km ? miles(g.km) + " km" : "")}
            ${fila("Camión", esc([g.camion_marca, g.camion_modelo, g.camion_anio].filter(Boolean).join(" ")))}
            ${fila("Dónde está", ubic ? `${esc(ubic)}${g.coords ? ` · <a href="${mapa(g.coords.lat, g.coords.lng)}" target="_blank" rel="noopener">ver mapa</a>` : ""}` : "")}</dl></div>
          <div class="rg-bloque"><h3>${ri("escudo")}Cómo está, según el dueño</h3>
            <ul class="rg-conds">${CONDS.map(([k, t]) => { const v = c[k] || ""; const mal = /tiene|falla|algo|parada más/i.test(v); const det = c[k + "_det"];
              return v ? `<li class="${mal ? "mal" : "bien"}">${ri(mal ? "alerta" : "okc")}<span><b>${esc(t)}</b>${esc(v)}${det ? `<small>${esc(det)}</small>` : ""}</span></li>` : ""; }).join("") || `<li class="nada">Aún no lo llena.</li>`}</ul>
            ${d.compromiso ? `<p class="rg-comp">${ri("okc")}Se compromete a dar mantenimiento antes de la venta.</p>` : ""}
            ${condNo.length ? `<p class="rg-nota-rev">Declaró ${condNo.length} ${condNo.length === 1 ? "detalle" : "detalles"}: se revisan en sitio antes de que el comprador pague.</p>` : ""}</div>
          <div class="rg-bloque"><h3>${ri("ticket")}Papeles</h3><dl>${fila("Factura", esc(doc.factura))}${fila("Origen", esc(doc.origen))}${fila("Tarjeta de circulación", esc(doc.tarjeta))}</dl>
            ${!doc.factura ? `<p class="sin">Aún no lo llena.</p>` : ""}</div>
          ${d.notas ? `<div class="rg-bloque"><h3>${ri("liga")}Lo que agregó</h3><p class="rg-notas">${esc(d.notas)}</p></div>` : ""}
          <div class="rg-bloque rg-sello"><h3>${ri("huella")}Autorización de publicación</h3>
            <ul>${DECL.map(([k, t]) => `<li class="${dc[k] ? "si" : "no"}">${ri(dc[k] ? "okc" : "xc")}${esc(t)}</li>`).join("")}</ul>
            <p>${x.enviado ? `Aceptada el ${esc(fecha(x.enviado, true))}` : "Aún no la acepta"}${x.ip ? ` · desde ${esc(x.ip)}` : ""}${x.consentimiento ? ` · aviso de privacidad del ${esc(x.consentimiento.aviso)} · novedades: ${x.consentimiento.decision === "granted" ? "sí" : "no"}` : ""}.</p>
            <small>Autorización de Publicación y No Elusión 1.0 · sin exclusividad · vigencia 12 meses.</small></div>
        </div>
      </div>
      ${acc.length ? `<div class="rg-x-pie">${acc.join("")}</div>` : ""}</div>`;
  }

  // ---- Recibir desde el registro: todo prellenado -----------------------------------
  async function recibir(folio) {
    let x;
    try { x = await comando("registro_detalle", { folio }); } catch (e) { return avisar(e.message); }
    const d = x.datos || {}, q = d.quien || {}, g = d.grua || {}, p = d.precio || {};
    const aliado = (x.invitacion && x.invitacion.aliado) || q.programa === "aliado";
    const nota = [`Registro ${x.folio}${x.invitacion ? " · invitación " + x.invitacion.codigo : ""}.`, d.resumen_condiciones ? "Condiciones: " + d.resumen_condiciones : "",
      d.resumen_documentos ? "Documentos: " + d.resumen_documentos : "", p.negociable ? "Abierto a negociar." : "Precio firme.",
      d.compromiso ? "Compromiso de mantenimiento antes de la venta." : "", g.camion_marca ? `Camión: ${[g.camion_marca, g.camion_modelo, g.camion_anio].filter(Boolean).join(" ")}.` : "",
      g.km ? `Kilometraje: ${miles(g.km)} km.` : "", d.notas ? "Notas del dueño: " + d.notas : ""].filter(Boolean).join("\n");
    hoja({ titulo: "Recibir unidad del registro", nota: `Todo viene del registro ${esc(x.folio)}: revísalo y confírmalo. Las fotos del registro pasan a su ficha (menos la placa de serie) y su autorización de publicación queda como acuerdo firmado.`,
      campos: [{ nombre: "p_origen", etiqueta: "Origen", tipo: "opciones", requerido: true, valor: aliado ? "renueva" : "abierto", opciones: [
          { v: "abierto", t: "Mercado abierto", d: "Un vendedor que ya la tenía a la venta. Margen de referencia 25 %." },
          { v: "renueva", t: "Programa Renueva", d: "Un aliado de Marín Grúas. Margen de referencia 15 %, sin captación." }] },
        { nombre: "p_canal", etiqueta: "Llegó por", tipo: "select", requerido: true, valor: "formulario", opciones: Object.entries(CANAL_RC).map(([v, t]) => ({ v, t })) },
        { nombre: "p_familia", etiqueta: "Tipo de grúa", tipo: "select", requerido: true, valor: FAM_DE_TIPO[g.tipo] || "", vacio: "Elige el tipo", opciones: Object.entries(FAMILIA).map(([v, t]) => ({ v, t })) },
        { nombre: "p_marca", etiqueta: "Marca", requerido: true, valor: g.marca || "" }, { nombre: "p_modelo", etiqueta: "Modelo", requerido: true, valor: g.modelo || "" },
        { nombre: "p_anio", etiqueta: "Año", tipo: "tel", requerido: true, valor: g.anio || "" }, { nombre: "p_capacidad_t", etiqueta: g.tipo === "Articulada" ? `Carga máxima (toneladas) · estimada de ${g.capacidad || "?"} t·m, confírmala con su tabla de carga` : "Capacidad (toneladas)", tipo: "tel", valor: capTon(g.tipo, g.capacidad) || "" },
        { nombre: "p_horometro", etiqueta: "Horómetro (horas)", tipo: "tel", valor: g.horas || "" },
        { nombre: "p_ciudad", etiqueta: "Ciudad donde está", requerido: true, valor: g.ciudad || "" },
        { nombre: "p_estado", etiqueta: "Estado", tipo: "select", requerido: true, valor: g.estado || "", vacio: "Elige el estado", opciones: ESTADOS_MX.map((e) => ({ v: e, t: e })) },
        { nombre: "p_vendedor_nombre", etiqueta: "Quién vende", requerido: true, valor: q.nombre || "" },
        { nombre: "p_vendedor_telefono", etiqueta: "Su WhatsApp (10 dígitos)", tipo: "tel", requerido: true, valor: tel10(q.telefono) },
        { nombre: "p_vendedor_empresa", etiqueta: "Empresa", valor: q.empresa || "" },
        { nombre: "p_neto_pedido", etiqueta: "Neto que pide, sin IVA", tipo: "dinero", valor: p.monto ? +p.monto : "" },
        { nombre: "p_nota", etiqueta: "Nota", tipo: "texto_largo", valor: nota }],
      boton: "Recibir unidad", enviar: async (v, k) => {
        const r = await comando("recibir_unidad", { ...v, p_estado: v.p_estado || null, p_submission_id: x.submission_id || null,
          p_anio: numero(v.p_anio), p_capacidad_t: v.p_capacidad_t == null ? null : numero(v.p_capacidad_t), p_horometro: v.p_horometro == null ? null : numero(v.p_horometro) }, k);
        // Las fotos del registro pasan a la ficha (las que ve el sitio). La placa de serie no se publica.
        const fotos = (x.archivos || []).filter((a) => a.tipo === "foto" && a.url && !/placa|serie/.test(a.toma || "")).slice(0, 24);
        let n = 0;
        for (const f of fotos) {
          try { const bl = await (await fetch(f.url)).blob();
            await subir("foto_ficha", r.asset_id, new File([bl], (f.toma || "foto") + ".jpg", { type: bl.type || "image/jpeg" }), null, `${k}-f-${f.toma}`); n++; }
          catch (e) { /* una foto que no pasa no detiene la recepción; se sube a mano desde la ficha */ }
        }
        document.querySelectorAll(".rg-fondo").forEach((f) => f.remove()); document.body.classList.remove("rg-sin-scroll");
        vista.pestana = "recepcion"; vista.elegida = true;
        return `Recibida como ${r.folio}${fotos.length ? ` con ${n} de ${fotos.length} fotos del registro en su ficha` : ""}. Ahora revísala punto por punto y corre el Radar.`; } });
  }

  // ---- Invitar ------------------------------------------------------------------
  function invitar() {
    hoja({ titulo: "Invitar a registrar su grúa", nota: "Crea su liga con sus datos ya puestos. Él sólo toma las fotos y pone su precio. Cada invitación lleva su código para saber quién registró.",
      campos: [{ nombre: "p_nombre", etiqueta: "Nombre", requerido: true }, { nombre: "p_telefono", etiqueta: "Su WhatsApp (10 dígitos)", tipo: "tel" },
        { nombre: "p_empresa", etiqueta: "Empresa" }, { nombre: "p_ciudad", etiqueta: "Ciudad" },
        { nombre: "p_estado", etiqueta: "Estado", tipo: "select", vacio: "Elige el estado", opciones: ESTADOS_MX.map((e) => ({ v: e, t: e })) },
        { nombre: "p_aliado", etiqueta: "Es aliado de Marín Grúas", tipo: "sino", valor: true, si: "Sí, aliado", no: "No, vendedor" },
        { nombre: "p_nota", etiqueta: "Nota interna", tipo: "texto_largo" }],
      boton: "Crear invitación", enviar: async (v, k) => {
        const r = await comando("registro_invitacion_crear", { ...v, p_estado: v.p_estado || null }, k);
        (vista.filtros = vista.filtros || {}).recepcion = "inv"; vista.pestana = "recepcion"; vista.elegida = true;
        const i = { codigo: r.codigo, nombre: v.p_nombre, telefono: v.p_telefono, aliado: v.p_aliado };
        setTimeout(() => mensajes(v.p_nombre, v.p_telefono, [["Invitación con su liga", msjInvitacion(i)]],
          { titulo: "Invitación lista", nota: `Su liga es ${LIGA_REG}?i=${r.codigo}. Manda el mensaje y, enseguida, la hoja Programa Renueva.` }), 400);
        return `Invitación ${r.codigo} creada.`; } });
  }

  Object.assign(ACCIONES, {
    rg_ver: (folio) => abrir(folio),
    rg_recibir: (folio) => recibir(folio),
    rg_valuacion: (folio, el) => valuacion(folio, el && el.dataset.val),
    rg_val_mandar: (folio, el) => valMandar(folio, el && el.dataset.val),
    rg_invitar: () => invitar(),
    rg_liga: async () => avisar(await copiar("https://" + LIGA_REG) ? "Liga copiada: " + LIGA_REG : "No se pudo copiar."),
    rg_escribir: (folio) => {
      const r = lista().find((x) => x.folio === folio) || {};
      const L = r.estado === "enviado" ? [["Recibimos tu registro", msjRecibido(r)]] : [["Terminar su registro", msjMedias(r)]];
      mensajes(r.nombre, r.telefono, L, { titulo: `Escribirle a ${primerNombre(r.nombre) || "quien registró"}` });
    },
    rg_inv_copiar: async (cod) => avisar(await copiar(`https://${LIGA_REG}?i=${cod}`) ? "Liga copiada." : "No se pudo copiar."),
    rg_inv_msj: (cod) => { const i = invs().find((x) => x.codigo === cod) || {}; mensajes(i.nombre, i.telefono, [["Invitación con su liga", msjInvitacion(i)]], { titulo: "Invitación" }); },
    rg_inv_activa: async (cod, el) => { const i = invs().find((x) => x.codigo === cod) || {}; if (el) el.disabled = true;
      try { await comando("registro_invitacion_activa", { p_codigo: cod, p_activa: !i.activa }, llaveNueva()); avisar(i.activa ? "Invitación apagada: la liga ya no trae sus datos." : "Invitación encendida."); await cargar(); }
      catch (e) { avisar(e.message); if (el) el.disabled = false; } },
  });
  // «Recibir unidad» desde la Bandeja o desde Hoy: si la solicitud viene de un registro, se recibe con todo prellenado.
  const recibir0 = ACCIONES.recibir;
  ACCIONES.recibir = (subId, el) => { const r = subId && regDeSub(subId); return r ? recibir(r.folio) : recibir0(subId, el); };
  // En la Bandeja, la solicitud que viene de un registro abre su expediente.
  ganchosH.push((h) => h.replace(/<article class="tarjeta aparece( apagada)?" data-key="([0-9a-f-]{36})"/g, (m, ap, id) => {
    const r = regDeSub(id); return r ? m.replace('data-key="', `data-rg="${esc(r.folio)}" data-key="`) : m; })
    .replace(/(<article class="tarjeta aparece(?: apagada)?" data-rg="([^"]+)"[\s\S]*?<div class="acciones">)/g, `$1<button class="btn btn-cl btn-sm" data-accion="rg_ver" data-id="$2">Ver registro $2</button>`));

  // =================================================================================
  // Radar de precios v2
  // =================================================================================
  const AJ = { anio: 0.04, horas: 0.015, cap: 0.6, cierre: 0.95, rapida: 0.93, prima: 1.08 };
  const FUENTES = ["Mercado Libre", "Marketplace", "Machinery Trader", "Ritchie Bros.", "IronPlanet", "Distribuidor", "Otro sitio", "Un conocido"];
  const tc = () => +(datosP().ajustes || {}).tipo_cambio || 18;
  // Costo puesto en México de una grúa del extranjero: arancel + DTA + agente aduanal sobre el precio, más el flete de su tipo.
  const IMP = () => { let j = {}; try { j = JSON.parse((datosP().ajustes || {}).importacion || "{}"); } catch (e) { j = {}; }
    return { arancel: +j.arancel_pct || 0, dta: j.dta_pct == null ? 0.8 : +j.dta_pct, agente: j.agente_pct == null ? 1.5 : +j.agente_pct, flete: j.flete || {} }; };
  function puestoMx(r, fam) {
    if (r.origen !== "ext" || !(+r.precio)) return null;
    const im = IMP(), pct = (im.arancel + im.dta + im.agente) / 100, flete = +(im.flete[fam || r.familia] || 0);
    return { v: +r.precio * (1 + pct) + flete, pct, flete };
  }
  // Repetida: la misma grúa publicada dos veces (queda fuera). Subasta: su precio es de salida, no de venta (pesa menos).
  const esRepetida = (r) => r.vigente === false && /duplicad/i.test(r.notas || "");
  const esSubasta = (r) => /subasta/i.test(r.notas || "");
  const sinCamion = (r) => /s[oó]lo gr[uú]a|sin cami[oó]n/i.test(r.notas || "");
  // Nombre de la grúa: marca, modelo y año escritos bien; si no hay, lo que dijo el anuncio (sin gritar en mayúsculas).
  const nombreRef = (r) => { if (r.marca && r.modelo) return [r.marca, r.modelo, r.tipo === "nueva" ? "nueva" : r.anio].filter(Boolean).join(" ");
    // Sin modelo: la marca y el año (el título del anuncio a veces trae el camión en lugar de la grúa).
    if (r.marca && r.capturado_por === "barrido") return [r.marca, (Object.fromEntries(FAM_OPC)[r.familia] || ""), r.tipo === "nueva" ? "nueva" : r.anio].filter(Boolean).join(" ");
    const d = String(r.descripcion || "").trim(); if (d && d === d.toUpperCase() && /[A-Z]{4}/.test(d)) return d.toLowerCase().replace(/(^|\s)\S/g, (m) => m.toUpperCase());
    return d || [r.marca, r.modelo, r.anio].filter(Boolean).join(" ") || r.fuente || "Grúa"; };
  const chipsRef = (r) => (esSubasta(r) ? `<em class="mk-o sub">Subasta</em>` : "") + (sinCamion(r) ? `<em class="mk-o sub">Sólo grúa</em>` : "") + (esRepetida(r) ? `<em class="mk-o baja">Repetida</em>` : r.vigente === false ? `<em class="mk-o baja">Ya no publicada</em>` : "");
  function comparables(s, d) {
    const cap = +s.capacidad || 0, refs = d.referencias || [], un = d.unidades || [];
    return refs.map((r) => {
      if (r.tipo === "nueva" || esRepetida(r)) return null;
      if (sinCamion(r) && (s.familia === "articulated_hiab" || s.familia === "titan")) return null;
      const propia = !!s.id && r.asset_id === s.id;
      const o = !propia && r.asset_id ? un.find((x) => x.id === r.asset_id) : null;
      if (!propia) {
        if (s.id && r.asset_id === s.id) return null;
        const fam = r.familia || (o && o.familia);
        if (!fam || fam !== s.familia) return null;
        const rc = +r.capacidad_t || (o ? +o.capacidad_t : 0) || 0;
        if (cap && rc && Math.abs(rc - cap) / cap > 0.35) return null;
      }
      return Object.assign({}, r, { _propia: propia, _cap: +r.capacidad_t || (o ? +o.capacidad_t : cap) || 0 });
    }).filter(Boolean);
  }
  // Precio de nueva: el mismo modelo si lo hay; si no, modelos del mismo tipo con capacidad parecida, ajustados por capacidad.
  function nuevaDe(s, d) {
    const cap = +s.capacidad || 0, mod = String(s.modelo || "").toLowerCase().replace(/\W/g, "");
    const xs = (d.referencias || []).filter((r) => r.tipo === "nueva" && r.familia === s.familia && r.vigente !== false).map((r) => {
      const rc = +r.capacidad_t || 0, mismo = !!mod && String(r.modelo || "").toLowerCase().replace(/\W/g, "") === mod;
      if (!mismo && cap && rc && Math.abs(rc - cap) / cap > 0.35) return null;
      const pm = puestoMx(r, s.familia); let p = pm ? pm.v : +r.precio;
      if (!mismo && cap && rc && Math.abs(cap - rc) / cap >= 0.05) p *= Math.min(1.4, Math.max(0.7, Math.pow(cap / rc, AJ.cap)));
      return { p, r, mismo };
    }).filter(Boolean);
    if (!xs.length) {
      const y = new Date().getFullYear();
      const cn = (d.referencias || []).filter((r) => r.tipo === "anuncio" && r.familia === s.familia && r.vigente !== false && +r.anio >= y - 1 && !esSubasta(r)
        && !(sinCamion(r) && (s.familia === "articulated_hiab" || s.familia === "titan"))).map((r) => {
        const rc = +r.capacidad_t || 0; if (!cap || !rc || Math.abs(rc - cap) / cap > 0.35) return null;
        const pm = puestoMx(r, s.familia); let p = pm ? pm.v : +r.precio;
        if (Math.abs(cap - rc) / cap >= 0.05) p *= Math.min(1.4, Math.max(0.7, Math.pow(cap / rc, AJ.cap)));
        return { p, r };
      }).filter(Boolean);
      if (!cn.length) return null;
      const ps0 = cn.map((x) => x.p).sort((a, b) => a - b);
      return { p: Math.round(cuantil(ps0, 0.5) / 10000) * 10000, n: cn.length, mismo: false, casi: true, refs: cn.map((x) => x.r) };
    }
    const m = xs.filter((x) => x.mismo), use = m.length ? m : xs, ps = use.map((x) => x.p).sort((a, b) => a - b);
    return { p: Math.round(cuantil(ps, 0.5) / 10000) * 10000, n: use.length, mismo: !!m.length, refs: use.map((x) => x.r) };
  }
  function ajustar(s, r) {
    const aj = [], pm = puestoMx(r, s.familia); let p = pm ? pm.v : +r.precio;
    if (pm) aj.push(["Puesto en México", `${Math.round(pm.pct * 1000) / 10} % + flete ${mxnCorto(pm.flete)}`, pm.v / +r.precio]);
    const sa = +s.anio, ra = +r.anio;
    if (sa && ra && sa !== ra) { const f = Math.min(1.35, Math.max(0.7, Math.pow(1 + AJ.anio, sa - ra))); p *= f; aj.push(["Año", `${ra} → ${sa}`, f]); }
    const sh = +s.horas, rh = +r.horometro;
    if (sh && rh && Math.abs(sh - rh) >= 300) { const f = Math.min(1.2, Math.max(0.8, 1 - (sh - rh) / 1000 * AJ.horas)); p *= f; aj.push(["Horómetro", `${miles(rh)} → ${miles(sh)} h`, f]); }
    const sc = +s.capacidad, rc = +r._cap;
    if (sc && rc && Math.abs(sc - rc) / sc >= 0.05) { const f = Math.min(1.4, Math.max(0.7, Math.pow(sc / rc, AJ.cap))); p *= f; aj.push(["Capacidad", `${rc} → ${sc} t`, f]); }
    const dias = (Date.now() - new Date(r.fecha_anuncio || r.fecha)) / 864e5;
    let w = r._propia ? 1 : 0.7;
    if (s.marca && r.marca && r.marca.toLowerCase() === String(s.marca).toLowerCase()) w += 0.2;
    if (s.modelo && r.modelo && r.modelo.toLowerCase().replace(/\W/g, "") === String(s.modelo).toLowerCase().replace(/\W/g, "")) w += 0.3;
    if (dias > 180) w *= 0.6;
    if (r.vigente === false) w *= 0.6;
    if (r.origen === "ext") w *= 0.85;
    if (esSubasta(r)) w *= 0.5;
    if (!ra) w *= 0.7;  // el anuncio no dice el año: pesa menos
    return { p, aj, w, dias };
  }
  const cuantil = (xs, q) => { if (!xs.length) return 0; const i = (xs.length - 1) * q, lo = Math.floor(i), hi = Math.ceil(i); return xs[lo] + (xs[hi] - xs[lo]) * (i - lo); };
  function medianaP(pares) {
    const xs = pares.slice().sort((a, b) => a.p - b.p), tot = xs.reduce((a, x) => a + x.w, 0); let ac = 0;
    for (const x of xs) { ac += x.w; if (ac >= tot / 2) return x.p; }
    return xs.length ? xs[xs.length - 1].p : 0;
  }
  function calcular(s, d) {
    const C = comparables(s, d).map((r) => Object.assign(r, ajustar(s, r))), nueva = nuevaDe(s, d);
    if (!C.length) return { n: 0, C, nueva };
    const ps = C.map((r) => r.p).sort((a, b) => a - b), q1 = cuantil(ps, 0.25), q3 = cuantil(ps, 0.75), iqr = q3 - q1, md = cuantil(ps, 0.5);
    // Fuera de rango: lejos de la caja intercuartil Y a más de 25 % de la mediana (un grupo apretado no tira anuncios buenos).
    C.forEach((r) => { r.fuera = (C.length >= 4 && (r.p < q1 - 1.5 * iqr || r.p > q3 + 1.5 * iqr) && Math.abs(r.p / md - 1) > 0.25) || r.p < md * 0.35 || r.p > md * 2.8; });
    const B = C.filter((r) => !r.fuera), bs = B.map((r) => r.p).sort((a, b) => a - b);
    if (!B.length) return { n: 0, C, nueva };
    const med = medianaP(B), p25 = cuantil(bs, 0.25), p75 = cuantil(bs, 0.75);
    let anuncio = med * AJ.prima; if (B.length >= 3) anuncio = Math.min(anuncio, p75 * 1.05);
    const red = (x) => Math.round(x / 10000) * 10000;
    const disp = med ? (p75 - p25) / med : 1;
    const conf = B.length >= 5 && disp < 0.25 ? "alta" : B.length >= 3 ? "media" : "baja";
    return { n: B.length, C, med, p25: red(p25), p75: red(p75), min: bs[0], max: bs[bs.length - 1], anuncio: red(anuncio), mercado: red(med * AJ.cierre), rapida: red(p25 * AJ.rapida), conf, disp,
      otras: B.filter((r) => !r._propia).length, nueva, mx: B.filter((r) => r.origen !== "ext").length, ext: B.filter((r) => r.origen === "ext").length };
  }
  // Compatibilidad: el resto del panel sigue usando mercadoDe(u, d).
  mercadoDe = function (u, d) {
    const r = rcDe(u.id), R = calcular({ id: u.id, familia: u.familia, capacidad: +u.capacidad_t || 0, anio: +u.anio || +r.anio || 0, horas: +u.horometro || 0, marca: r.marca || u.marca, modelo: r.modelo || u.modelo }, d);
    return R.n ? { n: R.n, med: R.med, p25: R.p25, p75: R.p75, sug: R.anuncio, otras: R.otras, R } : null;
  };
  function netoQueCabe(lista0, origen, d) {
    const po = d.politica || {}, ref = (origen === "renueva" ? +po.ref_renueva || 15 : +po.ref_abierto || 25) / 100;
    const piso = Math.max(lista0 * (+po.min_pct || 10) / 100, +po.min_mxn || 150000);
    const sug = Math.round(lista0 / (1 + ref) / 5000) * 5000, max = Math.floor((lista0 - piso) / 5000) * 5000;
    return { sug: Math.min(sug, max), max, ref, piso };
  }
  // Nuestro precio se compara con el precio de anuncio (anuncio contra anuncio, con revisión y garantía incluidas).
  // «Buen precio» si queda en el valor de cierre o abajo; «Precio de mercado» si no pasa del anuncio sugerido + 3 %.
  function etiquetaDe(precio, R) {
    if (!precio || !R || R.n < 3 || R.conf === "baja") return null;
    if (precio <= R.mercado) return "buen_precio";
    if (precio <= R.anuncio * 1.03) return "precio_mercado";
    return null;
  }
  const posicion = (precio, R) => precio ? Math.round((precio / R.anuncio - 1) * 100) : null;
  const ETQ = { buen_precio: "Buen precio", precio_mercado: "Precio de mercado" };
  function franja(R, marcas) {
    const xs = R.C.filter((r) => !r.fuera).map((r) => r.p).concat(marcas.map((m) => m[1]).filter(Boolean)), lo = Math.min(...xs) * 0.94, hi = Math.max(...xs) * 1.06;
    const pos = (v) => Math.min(100, Math.max(0, (v - lo) / (hi - lo) * 100)).toFixed(2);
    return `<div class="rdr-franja" role="img" aria-label="Comparables ajustados entre ${G.mxn(R.min)} y ${G.mxn(R.max)}">
      <div class="rdr-eje"><i class="rdr-rango" style="left:${pos(R.p25)}%;width:${(pos(R.p75) - pos(R.p25)).toFixed(2)}%"></i>
        ${R.C.map((r) => `<b class="rdr-pt${r.fuera ? " fuera" : ""}${r._propia ? " propia" : ""}" style="left:${pos(r.p)}%" title="${esc(r.fuente)}: ${G.mxn(r.p)} ajustado${r.fuera ? " (fuera de rango, no cuenta)" : ""}"></b>`).join("")}
        ${marcas.filter((m) => m[1]).map(([t, v, c]) => `<em class="rdr-m ${c}" style="left:${pos(v)}%"><span>${t}</span></em>`).join("")}</div>
      <div class="rdr-esc"><span>${mxnCorto(lo)}</span><span>${mxnCorto(hi)}</span></div></div>`;
  }
  function tablaComp(R, quitar) {
    return `<div class="rdr-tabla">${R.C.slice().sort((a, b) => a.p - b.p).map((r) => {
      const dias = Math.round(r.dias), orig = r.moneda === "USD" && r.precio_original ? `US$${miles(r.precio_original)} · ` : "";
      return `<div class="rdr-fila${r.fuera ? " fuera" : ""}"><div class="rdr-c1"><b>${esc(nombreRef(r))}</b>
          <span>${esc([r.fuente, r.anio, r.horometro ? miles(r.horometro) + " h" : "", r._cap ? r._cap + " t" : "", r.ciudad].filter(Boolean).join(" · "))}</span>
          <small><em class="mk-o ${r.origen === "ext" ? "ext" : "mx"}">${r.origen === "ext" ? esc(r.pais || "Extranjero") : "México"}</em>${chipsRef(r)}${r.fecha_anuncio ? (esSubasta(r) ? "Subasta del " : "Anuncio del ") + esc(fecha(r.fecha_anuncio)) : "Visto el " + esc(fecha(r.fecha))}${dias > 120 ? " · viejo" : ""}${r._propia ? "" : r.asset_id ? " · de otra grúa parecida" : " · del mercado"}${r.capturado_por === "barrido" ? " · leída sola" : r.firma ? " · " + esc(r.firma) : ""}</small></div>
        <div class="rdr-c2"><span>${esSubasta(r) ? "Sale en " : "Anuncio "}${orig}${G.mxn(+r.precio)}</span>${r.aj.length ? `<small>${r.aj.map(([t, x, f]) => `${t} ${f >= 1 ? "+" : "−"}${Math.abs(Math.round((f - 1) * 100))} %`).join(" · ")}</small>` : `<small>sin ajuste</small>`}
          <b>${G.mxn(Math.round(r.p / 1000) * 1000)}</b>${r.fuera ? `<em>fuera de rango, no cuenta</em>` : ""}</div>
        <div class="rdr-c3">${r.liga ? `<a class="btn btn-cl btn-sm" href="${esc(r.liga)}" target="_blank" rel="noopener">Ver</a>` : ""}${quitar && (r._propia || !r.asset_id) ? `<button class="btn btn-cl btn-sm" data-accion="ref_quitar" data-id="${r.id}">Quitar</button>` : ""}</div></div>`; }).join("")}</div>`;
  }
  function argumentos(u, R, precio, neto) {
    const nombre = (u.marca && u.modelo ? [u.marca, u.modelo, u.anio].filter(Boolean).join(" ") : u.nombre) || "grúa";
    const pos = posicion(precio, R);
    const comp = `Este precio lo comparamos con ${R.n} ${R.n === 1 ? "grúa parecida" : "grúas parecidas"} a la venta (entre ${G.mxn(R.p25)} y ${G.mxn(R.p75)}, ajustadas por año, horas y capacidad).`;
    const comprador = `La *${nombre}* está ${pos == null ? "en precio de mercado" : precio <= R.mercado ? `*${Math.abs(pos)} % abajo* de lo que se anuncian las parecidas` : pos <= 3 ? "*en precio de mercado*" : "con un precio que incluye todo el respaldo"}. ${comp}\n\n`
      + `Además incluye lo que un anuncio no te da: *revisión en sitio de 62 puntos antes de que pagues*, papeles verificados y *30 días de garantía* en motor, transmisión e hidráulico.`;
    const vendedor = neto ? `Revisamos el mercado de tu *${nombre}*: grúas parecidas se están anunciando entre *${G.mxn(R.p25)} y ${G.mxn(R.p75)}*, y suelen cerrarse cerca de *${G.mxn(R.mercado)}*.\n\n`
      + `Para que se venda en semanas y no en meses, te proponemos un *neto para ti de ${G.mxn(neto)}*. Ese neto es tuyo y no baja sin tu firma.` : "";
    return { comprador, vendedor };
  }
  function cajaRadar(u, id) {
    if (!u || u.publicacion === "sold") return "";
    montarIconos();
    const d = datosP(), r = rcDe(id), s = { id, familia: u.familia, capacidad: +u.capacidad_t || 0, anio: +u.anio || +r.anio || 0, horas: +u.horometro || 0, marca: r.marca || u.marca, modelo: r.modelo || u.modelo };
    const R = calcular(s, d), precio = +(u.precio_lista || (r.en_sitio || {}).precio) || 0, pub = (d.radar_publico || {})[id];
    const head = `<div class="rdr aparece" data-radar="${id}"><div class="rdr-cab"><div><p class="rdr-k">${ri("radar")}Radar de precios</p>
        <h4>${R.n ? `${R.n} ${R.n === 1 ? "comparable" : "comparables"} · confianza ${R.conf}` : "Sin comparables todavía"}</h4></div>
        <button class="btn btn-yl btn-sm" data-accion="rd_agregar" data-id="${id}">${ri("radar")}Agregar comparable</button></div>`;
    const precio0 = +(u.precio_lista || (r.en_sitio || {}).precio) || 0;
    if (!R.n) return `${head}${cajaNueva(R.nueva, precio0)}<div class="rdr-vacio"><p>Anota 3 o más anuncios de grúas parecidas (Mercado Libre, Machinery Trader, distribuidores). El Radar los ajusta por año, horas y capacidad, quita los que no cuadran y te da tres precios: <b>anuncio</b>, <b>mercado</b> y <b>salida rápida</b>.</p>
      ${R.C.length ? tablaComp(R, true) : ""}</div></div>`;
    const origen = r.origen || "abierto", net = netoQueCabe(precio || R.anuncio, origen, d), etq = etiquetaDe(precio, R);
    const pedido = +(r.neto_pedido || 0), arg = argumentos({ marca: r.marca || u.marca, modelo: r.modelo || u.modelo, anio: s.anio, nombre: u.nombre || r.nombre }, R, precio, net.sug);
    const pos = posicion(precio, R);
    const veredicto = pos == null ? "" : precio <= R.mercado ? `<span class="rdr-v ok">Buen precio: ${Math.abs(pos)} % abajo del anuncio sugerido</span>` : pos <= 3 ? `<span class="rdr-v ok">En precio de mercado</span>` : `<span class="rdr-v alto">${pos} % arriba del anuncio sugerido</span>`;
    return `${head}
      <div class="rdr-tres"><div class="rdr-t rdr-t-a"><small>Precio de anuncio</small><b>${G.mxn(R.anuncio)}</b><span>Mediana ajustada + 8 % por revisión, papeles y garantía</span></div>
        <div class="rdr-t rdr-t-m"><small>Valor de mercado</small><b>${G.mxn(R.mercado)}</b><span>Lo que se cierra: los anuncios bajan cerca de 5 % al negociar</span></div>
        <div class="rdr-t rdr-t-r"><small>Salida rápida</small><b>${G.mxn(R.rapida)}</b><span>Para venderla en unas semanas: cuartil bajo menos 7 %</span></div></div>
      ${cajaNueva(R.nueva, precio)}
      ${franja(R, [["Nuestro", precio, "nuestro"], ["Mercado", R.mercado, "mercado"]])}
      <div class="rdr-cifras">${precio ? `<div><small>Nuestro precio</small><b>${G.mxn(precio)}</b>${veredicto}</div>` : ""}
        <div><small>Neto que cabe (${origen === "renueva" ? "Renueva" : "mercado abierto"})</small><b>${G.mxn(net.sug)}</b><span>máximo ${G.mxn(net.max)} para cumplir el piso</span></div>
        ${pedido ? `<div><small>Neto que pide</small><b>${G.mxn(pedido)}</b>${pedido > net.max ? `<span class="rdr-v alto">Arriba de lo que cabe: usa el mensaje 3b</span>` : `<span class="rdr-v ok">Cabe</span>`}</div>` : ""}</div>
      <div class="rdr-pub"><div>${ri("estrella")}<span><b>Etiqueta en el sitio:</b> ${pub ? `«${ETQ[pub.etiqueta]}» desde ${esc(fecha(pub.actualizado))}` : "ninguna"}${etq && (!pub || pub.etiqueta !== etq) ? `. El Radar sugiere «${ETQ[etq]}».` : !etq && !pub ? ". Se publica sólo si nuestro precio queda en el anuncio sugerido o abajo, con 3 o más comparables." : "."}</span></div>
        <div class="rdr-pub-b">${etq && (!pub || pub.etiqueta !== etq) ? `<button class="btn btn-yl btn-sm" data-accion="rd_publicar" data-id="${id}" data-etq="${etq}">Publicar «${ETQ[etq]}»</button>` : ""}${pub ? `<button class="btn btn-cl btn-sm" data-accion="rd_publicar" data-id="${id}" data-etq="">Quitar etiqueta</button>` : ""}</div></div>
      <details class="rdr-det"><summary>Comparables y ajustes <span>${R.C.length}</span></summary>${tablaComp(R, true)}
        <p class="rdr-como">Cada anuncio se lleva a esta grúa: año ±4 % por año, horómetro ±1.5 % por cada 1,000 h (tope 20 %), capacidad con exponente 0.6. Si hay 4 o más, se quitan los que caen fuera de 1.5 veces el rango intercuartil. Los anuncios de otras grúas parecidas pesan menos; los de la misma marca y modelo, más; los de más de 6 meses, menos.</p></details>
      <div class="rdr-args"><div><b>${ri("mano")}Para el comprador</b><pre>${esc(arg.comprador)}</pre><button type="button" class="btn btn-cl btn-sm" data-rd-copiar="c">Copiar</button></div>
        <div><b>${ri("oferta")}Para el vendedor</b><pre>${esc(arg.vendedor)}</pre><button type="button" class="btn btn-cl btn-sm" data-rd-copiar="v">Copiar</button></div></div></div>`;
  }
  cajaReferencias = cajaRadar;
  function cajaNueva(N, precio, mini) {
    if (!N) return "";
    const pct = precio ? Math.round(precio / N.p * 100) : null;
    return `<div class="mk-nueva${mini ? " mini" : ""}">${ri("estrella")}<div><small>Nueva hoy, puesta en México</small><b>${G.mxn(N.p)}</b>
      <span>${N.casi ? `Grúas ${new Date().getFullYear() - 1}–${new Date().getFullYear()} a la venta (casi nuevas), ajustadas por capacidad` : N.mismo ? "Mismo modelo" : "Modelo parecido, ajustado por capacidad"} · ${N.n} ${N.n === 1 ? "referencia" : "referencias"}${N.casi || N.refs.some((x) => /^(ESTIMADO|SUPUESTO)/.test(x.notas || "")) ? " · estimado" : ""}</span></div>
      ${pct ? `<div class="mk-pct"><b>${pct} %</b><small>${mini ? "de nueva, lo que pide" : "de nueva, nuestro precio"}</small></div>` : ""}</div>`;
  }
  document.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-rd-copiar]"); if (!b) return;
    const pre = b.parentElement.querySelector("pre"); avisar(await copiar(pre.textContent) ? "Copiado." : "No se pudo copiar.");
  });
  // Radar rápido del registro: compara contra las referencias de grúas parecidas del inventario.
  function radarRegistro(x) {
    const g = (x.datos || {}).grua || {}, p = (x.datos || {}).precio || {}, d = datosP();
    const s = { id: null, familia: FAM_DE_TIPO[g.tipo], capacidad: capTon(g.tipo, g.capacidad), anio: +g.anio || 0, horas: +g.horas || 0, marca: g.marca, modelo: g.modelo };
    if (!s.familia) return "";
    const R = calcular(s, d), pedido = +p.monto || 0, aliado = ((x.invitacion || {}).aliado) || ((x.datos || {}).quien || {}).programa === "aliado";
    if (!R.n) return `<div class="rg-bloque rdr-mini"><h3>${ri("radar")}Radar de precios</h3>${cajaNueva(R.nueva, pedido, true)}<p class="sin">Aún no hay anuncios de ${esc(g.tipo || "este tipo")}${g.capacidad ? " de " + esc(capTexto(g.tipo, g.capacidad)) : ""} en el mercado. Agrega dos o tres y el Radar te da el neto para el mensaje 3.</p>
      <div class="acciones"><button type="button" class="btn btn-yl btn-sm" data-accion="mk_agregar" data-id="${esc(s.familia)}|${esc(s.capacidad || "")}|${esc(g.marca || "")}|${esc(g.modelo || "")}">${ri("radar")}Agregar un anuncio</button></div></div>`;
    const net = netoQueCabe(R.anuncio, aliado ? "renueva" : "abierto", d), cabe = pedido && pedido <= net.max;
    const nombre = [g.marca, g.modelo, g.anio].filter(Boolean).join(" ");
    const q = (x.datos || {}).quien || {};
    const m3 = `${primerNombre(q.nombre)}, ya revisamos tu *${nombre}* (folio ${x.folio}). ¡Gracias por registrarla!\n\nGrúas como la tuya se están vendiendo entre *${G.mxn(R.p25)} y ${G.mxn(R.p75)}*. Con su estado y sus fotos, te proponemos un *neto para ti de ${G.mxn(cabe ? pedido : net.sug)}*.\n\nEse neto es tuyo y no baja sin tu firma. Si lo ves bien, la publicamos esta semana. ¿Le damos?\n\n${firmaBloque()}`;
    const m3b = `${primerNombre(q.nombre)}, gracias por registrar tu *${nombre}*.\n\nRevisamos el mercado: grúas parecidas se están vendiendo entre *${G.mxn(R.p25)} y ${G.mxn(R.p75)}*. Con *${G.mxn(pedido)}* quedaría arriba de todas y tardaría en venderse.\n\nTe propongo un *neto para ti de ${G.mxn(net.sug)}*: así sale a un precio que sí se mueve y te llegan compradores serios. ¿Cómo lo ves?\n\n${firmaBloque()}`;
    return `<div class="rg-bloque rdr-mini"><h3>${ri("radar")}Radar de precios <span>${R.n} comparables · confianza ${R.conf}</span></h3>
      <div class="rdr-tres rdr-tres-mini"><div class="rdr-t rdr-t-a"><small>Anuncio</small><b>${mxnCorto(R.anuncio)}</b></div><div class="rdr-t rdr-t-m"><small>Mercado</small><b>${mxnCorto(R.mercado)}</b></div><div class="rdr-t rdr-t-r"><small>Salida rápida</small><b>${mxnCorto(R.rapida)}</b></div></div>
      ${cajaNueva(R.nueva, pedido, true)}
      <p class="rdr-fuentes">${R.mx} de México · ${R.ext} del extranjero, puestas en México</p>
      <p class="rdr-dice">${pedido ? (cabe ? `${ri("okc")}<span>Lo que pide (${G.mxn(pedido)}) <b>cabe</b>: el neto máximo con este mercado es ${G.mxn(net.max)}. Manda el mensaje 3.</span>` : `${ri("alerta")}<span>Lo que pide (${G.mxn(pedido)}) queda <b>arriba</b> del máximo que cabe (${G.mxn(net.max)}). El mensaje 3b le propone ${G.mxn(net.sug)}.</span>`) : "Aún no pone su precio."}</p>
      ${pedido ? `<div class="rdr-args"><div><b>${cabe ? "Mensaje 3 · su neto" : "Mensaje 3b · precio arriba del mercado"}</b><pre>${esc(cabe ? m3 : m3b)}</pre>
        <div class="acciones">${tel10(q.telefono).length === 10 ? `<a class="btn btn-yl btn-sm" href="${esc(wa(q.telefono, cabe ? m3 : m3b))}" target="_blank" rel="noopener"><svg><use href="#i-wa"/></svg>Mandar</a>` : ""}<button type="button" class="btn btn-cl btn-sm" data-rd-copiar="m">Copiar</button></div></div></div>` : ""}</div>`;
  }

  // ---- Valuación por escrito (0076): el neto del aliado con el Radar, como liga privada ----------------
  const LIGA_VAL = "https://gruaxpert.com.mx/valuacion/?v=";
  const VAL_CACHE = {};
  function valBloque(x) {
    VAL_CACHE[x.folio] = x;
    const V = x.valuaciones || [], e = x.estado === "enviado";
    if (!e && !V.length) return "";
    const vis = (v) => v.acepto_at ? `<em class="v-ok">Tocó «Acepto mi neto» ${esc(hace(v.acepto_at))}</em>`
      : v.duda_at ? `<em class="v-duda">Tocó «Tengo una duda» ${esc(hace(v.duda_at))}</em>`
      : v.vistas ? `La abrió ${v.vistas === 1 ? "una vez" : v.vistas + " veces"} · ${esc(hace(v.ultima_vista))}` : "Aún no la abre";
    return `<div class="rg-bloque rg-val"><h3>${ri("ticket")}Valuación por escrito${V.length ? ` <span>${V.length === 1 ? "1 enviada" : V.length + " versiones"}</span>` : ""}</h3>
      ${V.length ? `<ul class="rg-val-l">${V.slice(0, 3).map((v, i) => `<li${i ? ' class="vieja"' : ""}><div><b>${G.mxn(+v.neto)}</b><small>${esc(v.folio)}${v.version > 1 ? " · v" + v.version : ""} · ${vis(v)}</small></div>
        <div class="acciones"><a class="btn btn-cl btn-sm" href="${LIGA_VAL}${esc(v.token)}" target="_blank" rel="noopener">${ri("liga")}Abrir</a>
          <button type="button" class="btn btn-yl btn-sm" data-accion="rg_val_mandar" data-id="${esc(x.folio)}" data-val="${esc(v.id)}"><svg><use href="#i-wa"/></svg>Mandar</button>
          ${i === 0 ? `<button type="button" class="btn btn-cl btn-sm" data-accion="rg_valuacion" data-id="${esc(x.folio)}" data-val="${esc(v.id)}">Corregir</button>` : ""}</div></li>`).join("")}</ul>`
        : `<p class="sin">Arma el neto por escrito con el Radar: rango de mercado, grúas parecidas y la foto del aliado. Se manda como liga privada.</p>`}
      ${e ? `<div class="acciones"><button type="button" class="btn ${V.length ? "btn-cl" : "btn-yl"} btn-sm" data-accion="rg_valuacion" data-id="${esc(x.folio)}">${ri("ticket")}${V.length ? "Nueva valuación" : "Armar valuación por escrito"}</button></div>` : ""}</div>`;
  }
  function msjValuacion(x, v) {
    const q = (x.datos || {}).quien || {}, g = (x.datos || {}).grua || {};
    const nombre = [g.marca, g.modelo, g.anio].filter(Boolean).join(" ") || "grúa";
    const pidio = +((x.datos || {}).precio || {}).monto || 0;
    return `${primerNombre(q.nombre) || "Hola"}, aquí está la valuación de tu *${nombre}* (folio ${x.folio}) con *tu neto por escrito: ${G.mxn(+v.neto)}*.\n\n`
      + (pidio > +v.neto ? `Pediste ${G.mxn(pidio)}; con lo que hoy se está vendiendo, a ese precio tardaría en salir. Con este neto sale a un precio que sí se mueve y te llegan compradores serios.\n\n` : "")
      + `Ahí ves lo que vale en el mercado y las grúas parecidas que hoy están a la venta:\n👉 ${LIGA_VAL}${v.token}\n\n`
      + `Si te late, tócale *Acepto mi neto* y seguimos con la publicación. Cualquier duda, aquí estoy.\n\n${firmaBloque()}`;
  }
  function valMandar(folio, id) {
    const x = VAL_CACHE[folio]; if (!x) return;
    const v = (x.valuaciones || []).find((y) => y.id === id); if (!v) return;
    const q = (x.datos || {}).quien || {};
    mensajes(q.nombre, q.telefono, [["Valuación por escrito", msjValuacion(x, v)]], { titulo: `Mandar valuación a ${primerNombre(q.nombre) || "el aliado"}` });
  }
  const valLectura = (neto, min, max) => !neto || !min || !max ? ""
    : neto < min ? "Tu neto está calculado para que tu grúa se venda pronto frente a las grúas parecidas que hoy están a la venta."
    : neto > max ? "Tu neto queda arriba de lo que hoy piden por grúas parecidas; puede tardar más en venderse."
    : "Por su año, sus horas y lo que se ve en las fotos, tu grúa está dentro del rango de mercado.";
  async function valFn(body) {
    const r = await fetch(`${SB}/functions/v1/gx-registro`, { method: "POST",
      headers: { Authorization: "Bearer " + await token(), "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (r.status === 401) { guardar(null); throw new Error("Tu sesión terminó. Vuelve a entrar."); }
    if (!r.ok || !j.ok) throw new Error(j.message || "No se pudo guardar. Intenta de nuevo.");
    return j.result;
  }
  async function valuacion(folio, idPrevio) {
    let x;
    try { x = await comando("registro_detalle", { folio }); } catch (e) { return avisar(e.message); }
    VAL_CACHE[folio] = x;
    const d = datosP(), dt = x.datos || {}, g = dt.grua || {}, q = dt.quien || {}, p = dt.precio || {};
    const previa = idPrevio ? (x.valuaciones || []).find((v) => v.id === idPrevio) : null;
    const s = { id: null, familia: FAM_DE_TIPO[g.tipo], capacidad: capTon(g.tipo, g.capacidad), anio: +g.anio || 0, horas: +g.horas || 0, marca: g.marca, modelo: g.modelo };
    const R = s.familia ? calcular(s, d) : { n: 0, C: [] };
    const aliado = ((x.invitacion || {}).aliado) || q.programa === "aliado", pedido = +p.monto || 0;
    const net = R.n ? netoQueCabe(R.anuncio, aliado ? "renueva" : "abierto", d) : null;
    const neto0 = previa ? +previa.neto : net ? (pedido && pedido <= net.max ? pedido : net.sug) : pedido || null;
    const min0 = previa ? +previa.mercado_min : R.n ? R.p25 : null, max0 = previa ? +previa.mercado_max : R.n ? R.p75 : null;
    const ref = (r) => ({ grua: [r.marca, r.modelo].filter(Boolean).join(" ") || String(r.descripcion || "Grúa").slice(0, 60), anio: r.anio ? String(r.anio) : "",
      horas: r.horometro ? miles(r.horometro) : "", lugar: [r.ciudad, r.origen === "ext" ? (r.pais || "extranjero") : ""].filter(Boolean).join(", "),
      precio: Math.round(+r.precio || +r.p || 0), fecha: r.fecha_anuncio || "" });
    const cands = (R.C || []).filter((r) => !r.fuera && !r._propia && (+r.precio || +r.p))
      .map((r) => ({ r, k: (r.anio && +g.anio ? Math.abs(r.anio - g.anio) : 6)
        + (g.modelo && r.modelo && String(r.modelo).toLowerCase() === String(g.modelo).toLowerCase() ? -4 : g.marca && r.marca && String(r.marca).toLowerCase() === String(g.marca).toLowerCase() ? -1.5 : 0)
        + (R.med ? Math.abs(r.p - R.med) / R.med * 8 : 0) }))
      .sort((a, b) => a.k - b.k).map((o) => o.r)
      .filter((r, i, L) => i < 3 || !(+g.anio) || !r.anio || Math.abs(r.anio - g.anio) <= 10 || L.length <= 3).slice(0, 8).map(ref);
    const elegidos = previa ? new Set((previa.comparables || []).map((c) => c.grua + "|" + c.anio + "|" + c.precio)) : null;
    const fotos = (x.archivos || []).filter((a) => a.tipo === "foto" && a.ruta);
    const foto = (fotos.find((a) => a.toma === "frente") || fotos[0] || {}).ruta || "";
    const titulo = [g.marca, g.modelo, g.anio].filter(Boolean).join(" ") || g.tipo || "Grúa";
    const campos = [
      { nombre: "neto", etiqueta: "Su neto propuesto", tipo: "dinero", requerido: true, valor: neto0,
        ayuda: net ? `Con este mercado: sugerido ${G.mxn(net.sug)}, máximo ${G.mxn(net.max)}.${pedido ? " Pidió " + G.mxn(pedido) + "." : ""}` : pedido ? `Pidió ${G.mxn(pedido)}. Sin comparables, pon el rango a mano.` : "" },
      { nombre: "mercado_min", etiqueta: "Mercado desde", tipo: "dinero", requerido: true, valor: min0 },
      { nombre: "mercado_max", etiqueta: "Mercado hasta", tipo: "dinero", requerido: true, valor: max0, ayuda: R.n ? `Radar: ${R.n} comparables, confianza ${R.conf}.` : "" },
      { nombre: "lectura", etiqueta: "Cómo lo leemos (lo ve el aliado)", tipo: "texto_largo", valor: previa ? previa.lectura || "" : valLectura(neto0, min0, max0) },
      { nombre: "estado", etiqueta: "Estado según fotos", valor: previa ? (previa.grua || {}).estado || "" : "", ayuda: "Ejemplo: «Buen estado, sin fugas visibles»." },
      { nombre: "vence", etiqueta: "Vigente hasta", tipo: "fecha", requerido: true, valor: previa && previa.vence >= hoyLocal() ? previa.vence : hoyLocal(30) }]
      .concat(cands.map((c, i) => ({ nombre: "cmp_" + i, tipo: "acepto", valor: elegidos ? elegidos.has(c.grua + "|" + c.anio + "|" + c.precio) : i < 4,
        etiqueta: `Comparable: ${c.grua}${c.anio ? " " + c.anio : ""} · ${c.lugar || "sin ciudad"} · ${G.mxn(c.precio)}` })));
    hoja({ titulo: previa ? `Corregir valuación ${previa.folio}` : "Valuación por escrito",
      nota: `Para ${esc(q.nombre || "el aliado")} · ${esc(titulo)}. ${R.n ? "Todo viene del Radar: revísalo." : "Aún no hay anuncios parecidos en el Radar: agrega alguno o pon el rango a mano."} El aliado ve su neto, el rango, las grúas que marques y la foto ${foto ? "de frente" : "(no hay fotos)"}; nunca ve a cuánto se venderá.`,
      campos, boton: previa ? "Guardar versión nueva" : "Crear valuación",
      enviar: async (v, llave) => {
        if (v.mercado_min > v.mercado_max) throw new Error("El mercado «desde» no puede ser mayor que «hasta».");
        const datos = { neto: v.neto, mercado_min: v.mercado_min, mercado_max: v.mercado_max, lectura: v.lectura || "", vence: v.vence,
          grua: { titulo, tipo: g.tipo || "", capacidad: capTexto(g.tipo, g.capacidad), marca: g.marca || "", modelo: g.modelo || "", anio: g.anio || "",
            horas: g.horas ? miles(g.horas) + " h" : "", ubicacion: [g.ciudad, g.estado].filter(Boolean).join(", "), estado: v.estado || "", foto_ruta: foto },
          comparables: cands.filter((c, i) => v["cmp_" + i]) };
        const r = await valFn({ accion: "valuacion_guardar", args: { registro: folio, datos, id: previa ? previa.id : null, firma: NOMBRE_FIRMA[firma()] || firma(), llave } });
        const nv = { id: r.id, folio: r.folio, token: r.token, version: r.version, neto: v.neto, vistas: 0 };
        x.valuaciones = [nv].concat((x.valuaciones || []).filter((y) => y.id !== r.id)); VAL_CACHE[folio] = x;
        const caja = document.querySelector(".rg-exp .rg-val"); if (caja) caja.outerHTML = valBloque(x);
        setTimeout(() => mensajes(q.nombre, q.telefono, [["Valuación por escrito", msjValuacion(x, nv)]], { titulo: `Valuación ${r.folio} lista` }), 60);
        return `Valuación ${r.folio} lista.`;
      } });
  }

  // ---- Agregar al mercado: pega la liga o el texto del anuncio, revisa y guarda ----------------
  const FAM_OPC = [["articulated_hiab", "Articulada"], ["titan", "Titán"], ["rough_terrain", "Todo terreno"], ["telescopic", "Telescópica sobre camión"], ["carry_deck", "Carry deck"]];
  async function mercadoFn(body) {
    const r = await fetch(`${SB}/functions/v1/gx-mercado`, { method: "POST",
      headers: { Authorization: "Bearer " + await token(), "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (r.status === 401) { guardar(null); throw new Error("Tu sesión terminó. Vuelve a entrar."); }
    if (!r.ok) throw new Error(j.mensaje || j.error || "No respondió. Intenta de nuevo.");
    return j;
  }
  const mercadoCmd = async (nombre, args, llave) => (await mercadoFn({ accion: "comando", nombre, args, llave })).result;
  function agregarMercado(ctx) {
    ctx = ctx || {};
    hoja({ titulo: "Agregar un anuncio al mercado", nota: "Pega la liga del anuncio y el panel lo lee solo. Si la página no deja leerse (Mercado Libre, por ejemplo), copia el texto del anuncio y pégalo abajo. Antes de guardar revisas los datos.",
      campos: [{ nombre: "liga", etiqueta: "Liga del anuncio", ayuda: "La que copias de la barra del navegador." },
        { nombre: "texto", etiqueta: "Texto del anuncio", tipo: "texto_largo", ayuda: "Título, precio, año, horas, capacidad y ciudad. Con eso basta." },
        { nombre: "nueva", etiqueta: "¿Qué es?", tipo: "sino", valor: true, si: "Una usada a la venta", no: "Precio de una nueva" }],
      boton: "Leer anuncio", enviar: async (v) => {
        let datos = {};
        if (v.texto) datos = (await mercadoFn({ accion: "texto", texto: v.texto, liga: v.liga || "" })).datos || {};
        else if (v.liga) {
          const j = await mercadoFn({ accion: "leer", liga: v.liga });
          if (!j.ok) throw new Error(j.mensaje || "No se pudo leer la liga.");
          datos = j.datos || {};
        }
        if (v.liga && !datos.liga) datos.liga = v.liga;
        if (v.nueva === false) datos.tipo = "nueva";
        setTimeout(() => confirmarMercado(datos, ctx), 60);
        return v.liga || v.texto ? "Anuncio leído: revisa los datos y guárdalo." : "Captúralo a mano.";
      } });
  }
  function confirmarMercado(x, ctx) {
    const fam = x.familia || ctx.familia || "", leido = x.precio_original != null;
    const falta = [!leido && "precio", !fam && "tipo de grúa", !x.anio && x.tipo !== "nueva" && "año"].filter(Boolean);
    hoja({ titulo: x.tipo === "nueva" ? "Confirma el precio de nueva" : "Confirma el anuncio",
      nota: falta.length ? `No se pudo leer: ${falta.join(", ")}. Complétalo con lo que dice el anuncio.` : "Así lo leyó el panel. Corrige lo que no cuadre y guárdalo.",
      campos: [{ nombre: "p_familia", etiqueta: "Tipo de grúa", tipo: "select", requerido: true, vacio: "Elige", valor: fam, opciones: FAM_OPC.map(([v2, t]) => ({ v: v2, t })) },
        { nombre: "dinero_mx", etiqueta: "Moneda", tipo: "sino", valor: x.moneda !== "USD", si: "Pesos", no: "Dólares" },
        { nombre: "p_precio_original", etiqueta: x.tipo === "nueva" ? "Precio de nueva" : "Precio que piden", tipo: "dinero", requerido: true, valor: x.precio_original || "",
          ayuda: `Los dólares se pasan a pesos con el tipo de cambio del día (${tc()}).` },
        { nombre: "origen_mx", etiqueta: "¿Dónde está la grúa?", tipo: "sino", valor: x.origen !== "ext", si: "En México", no: "En el extranjero", ayuda: "Si está fuera, el Radar le suma lo que cuesta traerla: aduana y flete." },
        { nombre: "p_marca", etiqueta: "Marca", valor: x.marca || ctx.marca || "" }, { nombre: "p_modelo", etiqueta: "Modelo", valor: x.modelo || ctx.modelo || "" },
        { nombre: "p_anio", etiqueta: "Año", tipo: "tel", valor: x.anio || "" }, { nombre: "p_capacidad_t", etiqueta: "Capacidad (toneladas)", tipo: "tel", valor: x.capacidad_t || ctx.capacidad || "" },
        { nombre: "p_horometro", etiqueta: "Horómetro", tipo: "tel", valor: x.horometro || "" }, { nombre: "p_ciudad", etiqueta: "Ciudad", valor: x.ciudad || "" },
        { nombre: "p_fuente", etiqueta: "Dónde está anunciada", requerido: true, valor: x.fuente || (x.liga ? "" : "Distribuidor") },
        { nombre: "p_liga", etiqueta: "Liga", valor: x.liga || "" },
        { nombre: "p_descripcion", etiqueta: "Descripción corta", valor: x.descripcion || "" },
        { nombre: "p_notas", etiqueta: "Notas", valor: x.notas || "", ayuda: x.tipo === "nueva" ? "De dónde sale el precio: cotización, lista o estimado." : "" },
        ...(ctx.id ? [{ nombre: "ligar", etiqueta: "¿Pesa más para esta grúa?", tipo: "sino", valor: true, si: "Sí, es su comparable", no: "Sólo para el mercado" }] : [])],
      boton: "Guardar", enviar: async (v, k) => {
        const n = (t) => +String(t || "").replace(/[^0-9.]/g, "") || null;
        await mercadoCmd("mercado_agregar", { p_familia: v.p_familia, p_fuente: v.p_fuente, p_precio_original: v.p_precio_original,
          p_moneda: v.dinero_mx === false ? "USD" : "MXN", p_origen: v.origen_mx === false ? "ext" : "mx", p_tipo: x.tipo === "nueva" ? "nueva" : "anuncio",
          p_anio: n(v.p_anio), p_horometro: n(v.p_horometro), p_marca: v.p_marca, p_modelo: v.p_modelo, p_capacidad_t: n(v.p_capacidad_t),
          p_ciudad: v.p_ciudad, p_pais: v.origen_mx === false ? (x.pais && x.pais !== "México" ? x.pais : "EE. UU.") : "México", p_liga: v.p_liga,
          p_descripcion: v.p_descripcion, p_notas: v.p_notas, p_asset_id: ctx.id && v.ligar ? ctx.id : null }, k);
        return x.tipo === "nueva" ? "Precio de nueva guardado." : "Anuncio guardado. El Radar ya lo cuenta.";
      } });
  }
  function agregarComparable(id) {
    const u = (datosP().unidades || []).find((x) => x.id === id) || {}, r = rcDe(id);
    agregarMercado({ id, familia: u.familia, capacidad: u.capacidad_t || "", marca: r.marca || u.marca || "", modelo: r.modelo || u.modelo || "" });
  }
  Object.assign(ACCIONES, {
    rd_agregar: (id) => agregarComparable(id),
    mk_agregar: (id) => { const [familia, capacidad, marca, modelo] = String(id || "").split("|"); agregarMercado({ familia, capacidad, marca, modelo }); },
    ref_agregar: (id) => agregarComparable(id),
    rd_publicar: async (id, el) => {
      const d = datosP(), u = (d.unidades || []).find((x) => x.id === id) || {}, r = rcDe(id), etq = el ? el.dataset.etq : "";
      const R = calcular({ id, familia: u.familia, capacidad: +u.capacidad_t || 0, anio: +u.anio || +r.anio || 0, horas: +u.horometro || 0, marca: r.marca, modelo: r.modelo }, d);
      if (el) el.disabled = true;
      try { await comando("radar_guardar", { p_asset_id: id, p_etiqueta: etq || null, p_mercado: R.mercado || null, p_n: R.n || 0,
          p_detalle: { anuncio: R.anuncio, mercado: R.mercado, rapida: R.rapida, p25: R.p25, p75: R.p75, conf: R.conf } }, llaveNueva());
        avisar(etq ? `Etiqueta «${ETQ[etq]}» publicada: el sitio la muestra en su ficha.` : "Etiqueta quitada."); await cargar(); }
      catch (e) { avisar(e.message); if (el) el.disabled = false; }
    },
  });

  // =================================================================================
  // Inventario › Mercado: la base de precios que usa el Radar
  // =================================================================================
  SECCIONES.mercado = { g: "inventario", t: "Mercado", d: "Precios de grúas parecidas en México y en el extranjero, y lo que cuesta cada una nueva. De aquí saca sus números el Radar.", ic: "i-tendencia" };
  [RIEL, GRUPOS_M].forEach((L) => { const e = L.find((x) => x[0] === "inventario"); if (e && !e[3].includes("mercado")) e[3].push("mercado"); });
  const MK = { f: "todas", n: 30, ver: "anuncios" };
  const FAM_N = Object.fromEntries(FAM_OPC);
  function filaMk(r) {
    const pm = puestoMx(r), orig = r.moneda === "USD" && r.precio_original ? `US$${miles(r.precio_original)}` : G.mxn(+r.precio);
    const nombre = nombreRef(r);
    return renglon({ k: r.id, off: r.vigente === false, g: gi(r.familia), t: esc(nombre), s: lin([r.marca && !nombre.includes(r.marca) ? esc(r.marca) : "", r.modelo && !nombre.includes(r.modelo) ? esc(r.modelo) : "", r.anio && !nombre.includes(String(r.anio)) ? r.anio : "", r.capacidad_t ? r.capacidad_t + " t" : "", r.horometro ? miles(r.horometro) + " h" : ""]),
      c: [cel("", r.origen === "ext" ? esc(r.pais || "Extranjero") : "México", esc(r.ciudad || "")), cel("", esc(r.fuente || "—"), r.vigente === false ? "ya no está publicada" : r.revisado_en ? "revisada " + hace(r.revisado_en) : "vista el " + fecha(r.fecha), "c-l"), cel("", pm ? esc(orig) : "En pesos", r.tipo === "nueva" ? "de nueva" : esSubasta(r) ? "sale en" : "piden", "c-l"), cel("", pm ? G.mxn(Math.round(pm.v / 1000) * 1000) : G.mxn(+r.precio), r.moneda === "USD" && !pm ? "en pesos" : "", "c-p")],
      acc: `${r.liga ? `<a class="btn btn-cl btn-sm" href="${esc(r.liga)}" target="_blank" rel="noopener">Ver el anuncio</a>` : ""}<button class="btn btn-cl btn-sm" data-accion="mk_baja" data-id="${r.id}" data-v="${r.vigente === false ? "1" : "0"}">${r.vigente === false ? "Sigue a la venta" : "Ya no está"}</button><button class="btn btn-cl btn-sm" data-accion="ref_quitar" data-id="${r.id}">Quitar</button>`,
      x: `${r.notas && !/^\s*subasta\s*\.?\s*$/i.test(r.notas) ? `<p class="tx">${esc(r.notas)}</p>` : ""}<div class="datos">${chipsRef(r)}</div>` });
  }
  function seccionMercado(d, oc) {
    montarIconos();
    const T = (d.referencias || []).filter((r) => r.familia), A = T.filter((r) => r.tipo !== "nueva" && !esRepetida(r)), N = T.filter((r) => r.tipo === "nueva");
    const vig = A.filter((r) => r.vigente !== false), mx = vig.filter((r) => r.origen !== "ext").length, ext = vig.length - mx;
    const aj = d.ajustes || {}, im = IMP(), cola = d.mercado_cola || {}, F = d.mercado_fuentes || [];
    const solas = A.filter((r) => r.capturado_por === "barrido").length;
    const cuenta = (k) => (MK.ver === "nuevas" ? N : A).filter((r) => k === "todas" || r.familia === k).length;
    const filtros = [["todas", "Todas"], ...FAM_OPC].map(([k, t]) => [k, t, cuenta(k)]).filter(([k, , n]) => k === "todas" || n);
    if (!filtros.some(([k]) => k === MK.f)) MK.f = "todas";
    const lista = (MK.ver === "nuevas" ? N : A).filter((r) => MK.f === "todas" || r.familia === MK.f)
      .sort((a, b) => (a.vigente === false) - (b.vigente === false) || String(a.familia).localeCompare(String(b.familia)) || (+a.capacidad_t || 0) - (+b.capacidad_t || 0) || (+a.precio || 0) - (+b.precio || 0));
    // Resumen por tipo: rango de precio por tonelada, puesta en México (para comparar tamaños distintos).
    const porTipo = FAM_OPC.map(([k, t]) => {
      const xs = vig.filter((r) => r.familia === k && +r.capacidad_t > 0 && !esSubasta(r)).map((r) => (puestoMx(r) || { v: +r.precio }).v / +r.capacidad_t).sort((a, b) => a - b);
      return xs.length ? `<div class="mk-tipo"><small>${t}</small><b>${mxnCorto(cuantil(xs, 0.5))}</b><span>por tonelada · ${xs.length} ${xs.length === 1 ? "anuncio" : "anuncios"}</span></div>` : "";
    }).join("");
    const fuente = (f) => `<li><b>${esc(f.nombre)}</b><span>${f.ultima_lectura ? "Leída " + esc(hace(f.ultima_lectura)) : "Aún no se lee"}${f.ultimo_estado ? " · " + esc(f.ultimo_estado) : ""}</span><em>${f.nuevos_total || 0} ${f.nuevos_total === 1 ? "anuncio" : "anuncios"}</em></li>`;
    return `<section class="sec${oc}" data-panel="mercado">
      ${tabM({ id: "mercado", acc: bM("mk_agregar", "g-mas", "Agregar", 1) + bM("mk_vuelta", "i-lupa", "Buscar ahora"), l: "Anuncios vigentes", n: vig.length, em: `${mx} de México y ${ext} de fuera`,
        t: [{ l: "Importarla", n: `${Math.round((im.arancel + im.dta + im.agente) * 10) / 10} %`, s: `Arancel ${im.arancel} %, DTA ${im.dta} % y agente ${im.agente} %, más el flete` }, { l: "Dólar", n: (+aj.tipo_cambio || 0).toFixed(2), s: esc(String(aj.tipo_cambio_fecha || "").replace(/^(\d{4})-(\d{2})-(\d{2})/, "$3/$2/$1")) }, { l: "Por leer", n: solas, s: cola.pendientes ? `${cola.pendientes} por leer, una cada 10 minutos` : "Al día" }],
        fil: filT("Usadas a la venta", A.length, MK.ver === "anuncios", 'data-mk-v="anuncios"') + filT("Precio de nueva", N.length, MK.ver === "nuevas", 'data-mk-v="nuevas"') + (filtros.length > 2 ? `<i class="fl-s"></i>` + filtros.map(([k, t, n]) => filT(t, n, MK.f === k, `data-mk-f="${k}"`)).join("") : ""),
        der: porTipo ? `<div class="ancho">${kpS("", "Precio por tonelada, puesta en México")}<div class="mk-tipos">${porTipo}</div></div>` : "" })}
      ${lista.length ? `<div class="tabla l-mer">${cabC(["Grúa", "Dónde", "-Anuncio", "-Precio", ">Puesta en México"])}${((gs) => gs.map(([k, t, xs]) => (gs.length > 1 ? `<h3 class="gr">${t}<span>${lista.filter((r) => r.familia === k).length}</span></h3>` : "") + xs.map(filaMk).join("")).join(""))(FAM_OPC.map(([k, t]) => [k, t, lista.slice(0, MK.n).filter((r) => r.familia === k)]).filter((x) => x[2].length))}${lista.length > MK.n ? `<button type="button" class="ver-t" data-mk-mas="1">Ver ${Math.min(30, lista.length - MK.n)} más de ${lista.length - MK.n}<svg><use href="#i-chev"/></svg></button>` : ""}</div>`
        : vacioL(MK.ver === "nuevas" ? "Aún no hay precios de nueva" : "Aún no hay anuncios de este tipo", MK.ver === "nuevas" ? "Pega la cotización o la lista de precios de un distribuidor." : "Pega la liga de un anuncio o su texto. La búsqueda automática también agrega.", bM("mk_agregar", "g-mas", "Agregar un anuncio", 1))}
      <details class="reglas mk-pie-d"><summary>Cómo busca y cómo calcula</summary><div class="mk-pie">
        <div class="mk-fuentes"><h4>${ri("rayo")}Búsqueda automática</h4><p>Lee una página cada 10 minutos, se presenta con su nombre y no fuerza a ninguna fuente: si una pide verificación, lo deja para más tarde. Cada 10 días revisa que los anuncios guardados sigan publicados y si cambió su precio.</p>
          <ul>${F.map(fuente).join("")}</ul></div>
        <div class="mk-param"><h4>${ri("avion")}Cómo se calcula «puesta en México»</h4>
          <p>Precio en dólares × tipo de cambio FIX de Banxico (se actualiza solo cada día hábil), más arancel (0 % con certificado de origen T-MEC; 5 % sin él), DTA de 0.8 % y agente aduanal, más el flete según el tipo de grúa. El IVA de importación no se suma porque se acredita.</p>
          <div class="mk-fletes">${FAM_OPC.map(([k, t]) => `<span>${t}<b>${mxnCorto(+(im.flete[k] || 0))}</b></span>`).join("")}</div>
          <button type="button" class="btn btn-cl btn-sm" data-accion="mk_param" data-id="">Cambiar parámetros</button></div>
      </div></details>
    </section>`;
  }
  ganchosH.push((h, d) => h + seccionMercado(d, vista.pestana === "mercado" ? "" : " oculto"));
  document.addEventListener("click", (e) => {
    const f = e.target.closest("[data-mk-f]"), v = e.target.closest("[data-mk-v]"), m = e.target.closest("[data-mk-mas]");
    if (f) { MK.f = f.dataset.mkF; MK.n = 30; pintar(ultimo); }
    else if (v) { MK.ver = v.dataset.mkV; MK.f = "todas"; MK.n = 30; pintar(ultimo); }
    else if (m) { MK.n += 30; pintar(ultimo); }
  });
  Object.assign(ACCIONES, {
    mk_baja: async (id, el) => {
      if (el) el.disabled = true;
      try { await mercadoCmd("mercado_vigencia", { p_referencia_id: id, p_vigente: el && el.dataset.v === "1" }, llaveNueva()); avisar(el && el.dataset.v === "1" ? "Marcada como a la venta." : "Marcada como ya no publicada: pesa menos en el Radar."); await cargar(); }
      catch (e) { avisar(e.message); if (el) el.disabled = false; }
    },
    mk_vuelta: async (id, el) => {
      if (el) { el.disabled = true; el.textContent = "Buscando…"; }
      try {
        const j = await mercadoFn({ accion: "vuelta" }), vs = j.vueltas || [];
        const nuevos = vs.filter((x) => x.nuevo).length, pos = vs.find((x) => x.pospuesto), nada = vs.some((x) => x.nada);
        avisar(nuevos ? `${nuevos} ${nuevos === 1 ? "anuncio nuevo" : "anuncios nuevos"} en la base.` : pos ? "La fuente pidió esperar; se vuelve a intentar sola en un rato." : nada ? "Todo al día: no hay páginas pendientes." : "Se leyeron las páginas pendientes; no hubo anuncios nuevos.");
        await cargar();
      } catch (e) { avisar(e.message); if (el) el.disabled = false; }
    },
    mk_param: () => {
      const d = datosP(), aj = d.ajustes || {}, im = IMP();
      hoja({ titulo: "Parámetros para traerla a México", nota: "Se usan para comparar grúas del extranjero con las de México. El tipo de cambio se actualiza solo cada día hábil; si lo cambias aquí, se respeta hoy.",
        campos: [{ nombre: "tc", etiqueta: "Tipo de cambio (pesos por dólar)", tipo: "tel", requerido: true, valor: (+aj.tipo_cambio || 19.65).toFixed(4) },
          { nombre: "arancel", etiqueta: "Arancel (%)", tipo: "tel", valor: im.arancel, ayuda: "0 % con certificado de origen T-MEC (EE. UU. y Canadá). 5 % sin él." },
          { nombre: "dta", etiqueta: "DTA (%)", tipo: "tel", valor: im.dta }, { nombre: "agente", etiqueta: "Agente aduanal y trámites (%)", tipo: "tel", valor: im.agente },
          ...FAM_OPC.map(([k, t]) => ({ nombre: "f_" + k, etiqueta: `Flete hasta tu patio · ${t} (pesos)`, tipo: "dinero", valor: +(im.flete[k] || 0) }))],
        boton: "Guardar", enviar: async (v, k) => {
          const n = (x) => +String(x == null ? "" : x).replace(/[^0-9.]/g, "") || 0;
          await mercadoCmd("mercado_parametros", { p_tipo_cambio: n(v.tc), p_arancel_pct: n(v.arancel), p_dta_pct: n(v.dta), p_agente_pct: n(v.agente),
            p_flete: Object.fromEntries(FAM_OPC.map(([k2]) => [k2, String(Math.round(+v["f_" + k2] || 0))])) }, k);
          return "Parámetros guardados. El Radar ya los usa.";
        } });
    },
  });

  // Desde un aviso: gruaxpert.com.mx/panel/#registros
  const pintar1 = pintar;
  let prim = true;
  pintar = function (p) {
    if (prim && p && p.perfil === "interno" && /^#registros/.test(location.hash)) { prim = false; vista.pestana = "recepcion"; vista.elegida = true; history.replaceState(null, "", location.pathname + location.search); }
    return pintar1(p);
  };
  window.GXRadar = { calcular, netoQueCabe, etiquetaDe, puestoMx, nuevaDe };
})();
// GX_REG_FIN

// GX_APP_INICIO · App GrúaXpert (30 dic 2026) ==============================
// El panel se instala como app en iPhone, Android, Mac y Windows: abre al
// instante con lo último que se cargó, se puede mirar sin señal, avisa cuando
// llega algo y conserva la sesión aunque haya varias ventanas abiertas.
const APP = (() => {
  const ua = navigator.userAgent, ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const ipad = ios && !/iPhone|iPod/.test(ua), android = /Android/.test(ua), mac = !ios && /Macintosh/.test(ua), win = /Windows/.test(ua);
  const safari = /^((?!chrome|chromium|android|crios|fxios|edg).)*safari/i.test(ua), firefox = /Firefox\//.test(ua);
  const dentro = () => matchMedia("(display-mode: standalone)").matches || matchMedia("(display-mode: minimal-ui)").matches || navigator.standalone === true;
  const que = ipad ? "iPad" : ios ? "iPhone" : android ? "teléfono" : mac ? "Mac" : win ? "PC" : "computadora";
  const este = ipad || ios || android ? "este " + que : "esta " + que;
  return { ios, ipad, android, mac, win, safari, firefox, movil: ios || android, dentro, que, este, instalar: null, reg: null, push: null, version: false };
})();
const lsLee = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const lsPon = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) { /* sin lugar */ } };
if (APP.dentro()) document.documentElement.classList.add("en-app");

// ---- Copia de lo último que se cargó (sólo en este equipo; se borra al salir) ----
const COPIA = "gx-app-datos";
async function copiaLeer() { try { const r = await (await caches.open(COPIA)).match("/panel/ultimo"); return r ? await r.json() : null; } catch (e) { return null; } }
async function copiaGuardar(p) { try { APP.hora = Date.now(); await (await caches.open(COPIA)).put("/panel/ultimo", new Response(JSON.stringify({ t: APP.hora, p }), { headers: { "Content-Type": "application/json" } })); } catch (e) { /* sin lugar o sin caché */ } }
async function copiaBorrar() { try { await caches.delete(COPIA); await caches.delete("gx-app-estado"); if (navigator.clearAppBadge) await navigator.clearAppBadge(); } catch (e) { /* nada que borrar */ } }

// ---- Arranque ----
function quitaArranque() { const a = document.getElementById("arranque"); if (!a) return; a.classList.add("ya"); setTimeout(() => a.remove(), 260); }

// ---- Señal ----
function marcaSenal(hay) {
  const antes = APP.sinSenal; APP.sinSenal = !hay;
  let b = document.getElementById("sin-senal");
  if (hay) { if (b) b.remove(); document.body.classList.remove("sin-senal"); if (antes) { refrescoSilencioso(); avisar("Ya hay señal."); } return; }
  if (!sesion) return;
  if (!b) { b = document.createElement("div"); b.id = "sin-senal"; b.setAttribute("role", "status"); document.body.appendChild(b); }
  const h = APP.hora ? new Date(APP.hora) : null, hoyEs = h && h.toDateString() === new Date().toDateString();
  b.innerHTML = `<b>Sin señal</b><span>${h ? `Ves lo que se cargó ${hoyEs ? "a las " + h.toLocaleTimeString("es-MX", { hour: "numeric", minute: "2-digit" }) : "el " + fecha(h.toISOString(), true)}.`.replace("..", ".") : "Vuelve a intentar en un momento."}</span>`;
  document.body.classList.add("sin-senal");
}
addEventListener("offline", () => marcaSenal(false));
addEventListener("online", () => { if (APP.sinSenal) marcaSenal(true); });

// ---- Ir a una sección desde un aviso, un acceso directo o una liga ----
const ACC_LIGA = { recibir: "recibir", contacto: "contacto", busqueda: "busqueda", cotizar: "cotizar", calculadora: "calculadora" };
const leerLiga = (h) => { const m = /^#([a-z_]+)(?:\/([\w-]{1,60}))?$/.exec(h || ""); return m && (SECCIONES[m[1]] || (m[1] === "accion" && ACC_LIGA[m[2]])) ? { k: m[1], id: m[2] } : null; };
function cierraCapas() { let f, n = 0; while ((f = capaDeArriba()) && n++ < 8) cierraCapa(f); }
const capaDeArriba = () => [...document.querySelectorAll(".hoja-fondo,.doc-fondo,.ce-fondo,.rg-fondo,.cajon-fondo")].pop() || null;
function cierraCapa(f) {
  if (f.classList.contains("cajon-fondo")) return cerrarUnidad();
  const b = [...f.querySelectorAll("[data-cerrar],[data-x],[aria-label^='Cerrar']")].find((x) => x.offsetParent || x.getClientRects().length);
  if (b) b.click(); if (f.isConnected && capaDeArriba() === f && !f.classList.contains("ce-fondo")) f.remove();
}
function irLiga(h) {
  const x = leerLiga(h); if (!x || !ultimo || ultimo.perfil !== "interno") return;
  if (x.k === "accion") { const f = ACCIONES[ACC_LIGA[x.id]]; if (f && !capaDeArriba()) f(""); return; }
  // Lo que se está escribiendo no se cierra: se avisa y ya.
  const f = capaDeArriba(); if (f && !f.classList.contains("cajon-fondo") && f.querySelector("form,textarea,input")) { avisar("Hay algo nuevo en " + SECCIONES[real(x.k)].t + "."); return; }
  cierraCapas(); irA(x.k); if (x.k === "unidades" && x.id) abrirUnidad(x.id);
}
addEventListener("hashchange", () => { const h = location.hash; if (leerLiga(h)) { history.replaceState({ gx: vista.pestana }, "", location.pathname); irLiga(h); } });
if ("launchQueue" in window) launchQueue.setConsumer((l) => { if (l.targetURL && ultimo) irLiga(new URL(l.targetURL).hash); });

// ---- El botón «atrás» del teléfono cierra lo abierto o regresa de sección ----
let sinHist = false, histLista = false;
const irA0 = irA;
irA = function (k, key) {
  const antes = vista.pestana; irA0(k, key);
  if (histLista && !sinHist && vista.pestana !== antes) history.pushState({ gx: vista.pestana }, "", location.pathname);
};
addEventListener("popstate", (e) => {
  if (location.hash || !histLista || !ultimo || ultimo.perfil !== "interno") return;
  const otra = (k) => history.pushState({ gx: k }, "", location.pathname), f = capaDeArriba();
  if (f) { otra(vista.pestana); cierraCapa(f); return; }
  if (vista.expediente || vista.revision) { otra(vista.pestana); const v = document.getElementById("volver"); if (v) v.click(); return; }
  const k = e.state && e.state.gx;
  if (k && SECCIONES[k]) { sinHist = true; try { irA(k); } finally { sinHist = false; } return; }
  if (vista.pestana !== "hoy") { otra("hoy"); sinHist = true; try { irA("hoy"); } finally { sinHist = false; } return; }
  history.back();
});

// ---- Jalar hacia abajo para actualizar (en la app del iPhone no hay otro modo) ----
if (APP.ios && APP.dentro()) {
  let y0 = null, d = 0, el = null;
  addEventListener("touchstart", (e) => { y0 = window.scrollY <= 0 && !capaDeArriba() && e.touches.length === 1 && !e.target.closest(".subt,.tb3,input,textarea") ? e.touches[0].clientY : null; d = 0; }, { passive: true });
  addEventListener("touchmove", (e) => { if (y0 == null) return; d = e.touches[0].clientY - y0; if (d < 12) return;
    if (!el) { el = document.createElement("div"); el.className = "jalar"; el.innerHTML = `<svg><use href="#i-recargar"/></svg>`; document.body.appendChild(el); }
    const p = Math.min(1, d / 110); el.style.transform = `translate(-50%, ${p * 64}px) rotate(${p * 280}deg)`; el.style.opacity = p; }, { passive: true });
  addEventListener("touchend", async () => { const x = el; el = null; const va = y0 != null && d > 110; y0 = null; if (!x) return;
    if (va) { x.classList.add("gira"); await cargar(); } x.remove(); }, { passive: true });
}

// ---- Service worker y versión nueva ----
if ("serviceWorker" in navigator && !demo) {
  const habia = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register("/panel/sw.js", { scope: "/panel/", updateViaCache: "none" }).then((r) => {
    APP.reg = r; const busca = () => { if (navigator.onLine) r.update().catch(() => {}); };
    setInterval(busca, 36e5); document.addEventListener("visibilitychange", () => { if (!document.hidden) busca(); });
  }).catch(() => {});
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (habia || APP.version) versionNueva(); APP.version = true; });
  navigator.serviceWorker.addEventListener("message", (e) => {
    const m = e.data || {}; if (m.gx === "llego") { APP.pendienteLiga = null; refrescoSilencioso(); }
    if (m.gx === "ir") { if (ultimo) { refrescoSilencioso().then(() => irLiga(m.h)); } else APP.pendienteLiga = m.h; }
  });
}
async function versionNueva() {
  // Si esta ventana ya bajó lo nuevo, no hay nada que avisar.
  try { const t = await (await fetch("/panel/", { cache: "no-store" })).text();
    if ([...document.querySelectorAll('script[src*="?v="],link[rel="stylesheet"][href*="?v="]')].every((x) => t.includes(x.getAttribute("src") || x.getAttribute("href")))) return; } catch (e) { return; }
  const libre = () => !ocupado() && !capaDeArriba();
  if (document.hidden && libre()) return location.reload();
  document.addEventListener("visibilitychange", () => { if (document.hidden && libre()) location.reload(); });
  if (document.getElementById("version-nueva")) return;
  const b = document.createElement("div"); b.id = "version-nueva"; b.setAttribute("role", "status");
  b.innerHTML = `<span><b>Hay una versión nueva</b> de la app.</span><button type="button" class="btn btn-yl btn-sm">Actualizar</button>`;
  b.querySelector("button").addEventListener("click", () => location.reload()); document.body.appendChild(b);
}

// ---- Instalar ----
addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); APP.instalar = e; repintaApp(); });
addEventListener("appinstalled", () => { APP.instalar = null; APP.recien = true; lsPon("gx_app_puesta", "1"); avisar(`GrúaXpert ya está en ${APP.este}.`); repintaApp(); });
const GUIA = () => APP.ios ? [
    ["Toca Compartir", `Es el cuadro con la flecha hacia arriba${APP.ipad ? ", junto a la dirección" : ", abajo en Safari. Si no lo ves, está dentro de los tres puntos"}.`, "compartir"],
    ["Elige «Agregar a Inicio»", "Baja un poco en la lista. Si sale «Abrir como app web», déjalo prendido.", "agregar"],
    ["Toca «Agregar» y ábrela desde tu inicio", "La primera vez entra con tu correo y tu contraseña. Después ya no te los pide.", "icono"]]
  : APP.mac && APP.safari ? [
    ["Abre el menú Archivo", "Arriba a la izquierda, en la barra de Safari.", "archivo"],
    ["Elige «Agregar al Dock»", "Deja el nombre GrúaXpert y toca «Agregar».", "agregar"],
    ["Ábrela desde el Dock", "Queda como cualquier app de tu Mac, con su propia ventana y sus avisos.", "icono"]]
  : APP.firefox ? [["Ábrela en Chrome, Edge o Safari", "Firefox no instala apps web. Entra a gruaxpert.com.mx/panel desde otro navegador.", "archivo"]]
  : APP.android ? [
    ["Toca los tres puntos de Chrome", "Arriba a la derecha.", "puntos"],
    ["Elige «Agregar a la pantalla principal»", "Después toca «Instalar».", "agregar"],
    ["Ábrela desde tu pantalla", "La primera vez entra con tu correo y tu contraseña.", "icono"]]
  : [["Toca el ícono de instalar", "Está al final de la barra de direcciones: una pantalla con una flecha.", "barra"],
    ["Toca «Instalar»", `GrúaXpert se abre en su propia ventana y queda en ${APP.mac ? "Launchpad y en el Dock" : "el menú Inicio"}.`, "icono"]];
const DIB = {
  compartir: `<rect x="70" y="58" width="60" height="64" rx="12" class="l"/><path d="M100 88V34M84 48l16-16 16 16" class="a"/>`,
  agregar: `<rect x="60" y="46" width="80" height="80" rx="20" class="l"/><path d="M100 66v40M80 86h40" class="a"/>`,
  puntos: `<circle cx="100" cy="48" r="8" class="f"/><circle cx="100" cy="80" r="8" class="f"/><circle cx="100" cy="112" r="8" class="f"/>`,
  archivo: `<rect x="34" y="44" width="132" height="84" rx="12" class="l"/><path d="M34 66h132" class="l"/><rect x="46" y="51" width="40" height="8" rx="4" class="f"/>`,
  barra: `<rect x="24" y="62" width="152" height="40" rx="14" class="l"/><rect x="132" y="70" width="28" height="19" rx="4" class="a"/><path d="M146 74v9m-4-4 4 4 4-4M140 94h12" class="a"/>`,
};
function guiaInstalar() {
  const pasos = GUIA(); let i = 0;
  const f = document.createElement("div"); f.className = "hoja-fondo";
  const pinta = () => { const [t, d, k] = pasos[i], fin = i === pasos.length - 1;
    f.innerHTML = `<div class="hoja guia-app aparece"><div class="ga-dib">${k === "icono" ? `<img src="/assets/img/icono-192.png?v=4" alt="" width="96" height="96">` : `<svg viewBox="0 0 200 160" aria-hidden="true">${DIB[k]}</svg>`}</div>
      <p class="ga-n">Paso ${i + 1} de ${pasos.length}</p><h3>${t}</h3><p class="nota">${d}</p>
      <div class="pie"><button type="button" class="btn btn-cl" ${i ? "data-atras" : "data-cerrar"}>${i ? "Atrás" : "Ahora no"}</button><button type="button" class="btn btn-yl" ${fin ? "data-cerrar" : "data-sig"}>${fin ? "Entendido" : "Siguiente"}</button></div></div>`; };
  f.addEventListener("click", (e) => { if (e.target === f || e.target.closest("[data-cerrar]")) return f.remove();
    if (e.target.closest("[data-sig]")) { i++; pinta(); } if (e.target.closest("[data-atras]")) { i--; pinta(); } });
  pinta(); document.body.appendChild(f);
}
async function instalar() {
  if (!APP.instalar) return guiaInstalar();
  const p = APP.instalar; APP.instalar = null; p.prompt();
  const r = await p.userChoice.catch(() => ({})); if (r.outcome !== "accepted") repintaApp();
}

// ---- Avisos en este equipo ----
const pushHay = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const deB64 = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
const huella = async (t) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)))].map((x) => x.toString(16).padStart(2, "0")).join("").slice(0, 16);
const nombreEquipo = () => `${APP.ipad ? "iPad" : APP.ios ? "iPhone" : APP.android ? "Teléfono" : APP.mac ? "Mac" : APP.win ? "PC" : "Computadora"} de ${firma()}`;
async function subActual() { const r = APP.reg || await navigator.serviceWorker.getRegistration("/panel/"); return r ? r.pushManager.getSubscription() : null; }
async function cargarPush() {
  try { const e = await llamarFn("gx-push", { accion: "estado" }), s = pushHay() ? await subActual() : null, h = s ? await huella(s.endpoint) : null;
    APP.push = { llave: e.llave, equipos: e.equipos || [], mio: h && (e.equipos || []).find((x) => x.huella === h) || null }; }
  catch (e) { APP.push = { error: e.message, equipos: [] }; }
  repintaApp(); return APP.push;
}
async function altaPush(s, anterior) { const r = await llamarFn("gx-push", { accion: "alta", suscripcion: s.toJSON(), nombre: nombreEquipo(), anterior: anterior || null }); lsPon("gx_push", s.endpoint); return r; }
async function prenderAvisos() {
  // El permiso se pide aquí, con el toque de la persona, antes de cualquier espera.
  const p = await Notification.requestPermission();
  if (p !== "granted") { repintaApp(); return avisar(p === "denied" ? "Los avisos quedaron bloqueados en este equipo." : "Quedó sin prender. Puedes hacerlo cuando quieras."); }
  try {
    const e = APP.push && APP.push.llave ? APP.push : await cargarPush(); if (!e.llave) throw new Error(e.error || "Intenta de nuevo.");
    const r = await navigator.serviceWorker.ready; let s = await r.pushManager.getSubscription();
    if (!s) s = await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: deB64(e.llave) });
    const x = await altaPush(s); await cargarPush(); await llamarFn("gx-push", { accion: "prueba", id: x.id });
    avisar("Avisos prendidos. Te mandé uno de prueba.");
  } catch (e) { avisar("No se pudieron prender: " + e.message); repintaApp(); }
}
async function apagarAvisos() {
  try { const s = await subActual(); if (APP.push && APP.push.mio) await llamarFn("gx-push", { accion: "baja", id: APP.push.mio.id }); if (s) await s.unsubscribe(); lsPon("gx_push", null); }
  catch (e) { avisar(e.message); } await cargarPush();
}
// El navegador puede cambiar la dirección del equipo sin avisar: al abrir se pone al día.
async function repasarPush() {
  const ant = lsLee("gx_push"); if (!ant || !pushHay() || Notification.permission !== "granted") return;
  const hoy = hoyLocal(); if (lsLee("gx_push_dia") === hoy) return;
  try { const e = await cargarPush(); if (!e.llave) return; const r = await navigator.serviceWorker.ready;
    let s = await r.pushManager.getSubscription(); if (!s) s = await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: deB64(e.llave) });
    if (s.endpoint !== ant || !e.mio) await altaPush(s, ant); lsPon("gx_push_dia", hoy); } catch (e) { /* mañana se vuelve a intentar */ }
}

// ---- Sección «App» ----
// 30 dic 2026: el menú se clasifica por tema. Clientes: con quién hablas. Grúas: lo que tienes o te ofrecen. Ventas: lo que se está cerrando.
Object.assign(SECCIONES.bandeja, { t: "Solicitudes", d: "Lo que escriben compradores y vendedores, por tipo." }); Object.assign(SECCIONES.unidades, { t: "Inventario", d: "Cada grúa, clasificada por en qué va." });
MENU.splice(0, 9, ["Hoy", [["hoy", "b-hoy"], ["agenda", "b-age"]]], ["Clientes", [["bandeja", "b-ent"], ["interesados", "i-persona"], ["conversaciones", "i-wa"]]],
  ["Grúas", [["unidades", "b-inv"], ["recepcion", "i-escudo"], ["mercado", "i-tendencia"]]], ["Ventas", [["cotizaciones", "i-recibo"], ["ofertas", "b-ven"], ["operaciones", "i-carpeta"]]],
  ["Números", [["dinero", "b-din"], ["resultados", "b-res"]]], ["Sistema", [["ajustes", "b-aju"]]]);
const TEMAS = [["entradas", "Clientes", "b-ent", ["bandeja", "interesados", "conversaciones"]], ["inventario", "Grúas", "b-inv", ["unidades", "recepcion", "mercado"], ["tablero"]], ["ventas", "Ventas", "b-ven", ["cotizaciones", "ofertas", "operaciones"]]];
[RIEL, GRUPOS_M].forEach((L) => TEMAS.forEach((t) => { const i = L.findIndex((x) => x[0] === t[0]); L[i] = t.map((x) => Array.isArray(x) ? x.slice() : x); }));
SECCIONES.app = { g: "mas", t: "App", d: "", ic: "i-app" };
Object.assign(SECCIONES.conversaciones, { t: "Contactos", d: "Todos los que han escrito, con su ficha y su chat." }); Object.assign(SECCIONES.recepcion, { t: "Recepción", d: "Lo que llega antes de entrar al inventario." });
const TIPOS_AV = [["solicitudes", "Solicitudes nuevas", "Alguien quiere comprar, vender o visitar."], ["clientes", "Avisos de clientes", "Subió un documento, reportó un pago o una falla."],
  ["cotizaciones", "Cotización o valuación abierta", "El cliente la acaba de abrir: buen momento para escribirle."], ["revisiones", "Revisión en sitio", "El inspector mandó su revisión."],
  ["resumen", "Resumen de la mañana", "A las 8, sólo cuando hay pendientes."]];
const sw = (on, attr, lbl, dis) => `<button class="switch" type="button" role="switch" aria-checked="${!!on}" aria-label="${lbl}" ${attr}${dis ? " disabled" : ""}></button>`;
function cajaEquipoApp() {
  const d = APP.dentro(), puesta = d || APP.recien;
  const t = puesta ? `GrúaXpert ya está en ${APP.este}` : `Pon GrúaXpert en ${APP.este}`;
  const s = d ? `Abre al instante, guarda lo último para cuando no hay señal y se actualiza sola.${APP.hora ? ` Datos de ${hace(APP.hora)}.` : ""}`
    : APP.recien ? "Ábrela desde su ícono; esta pestaña ya la puedes cerrar." : "Con su ícono y su propia ventana. Abre al instante, se puede consultar sin señal y te avisa cuando llega algo.";
  return `<div class="ga-hero"><img src="/assets/img/icono-192.png?v=4" alt="" width="84" height="84"><div class="ga-ht"><h2>${t}</h2><p>${s}</p>
    ${puesta ? "" : `<button type="button" class="btn btn-yl" data-app="instalar">${APP.instalar ? "Instalar" : "Cómo instalarla"}</button>`}</div></div>`;
}
function cajaAvisosApp() {
  const p = APP.push, m = p && p.mio, perm = pushHay() ? Notification.permission : "no";
  let cab, cuerpo = "";
  if (perm === "no") cab = `<div class="aj-f"><div class="t"><b>Avisos en ${APP.este}</b><small>${APP.ios && !APP.dentro() ? `En ${APP.que} se prenden desde la app ya puesta en la pantalla de inicio.` : "Este navegador no recibe avisos. Usa Chrome, Edge o Safari al día."}</small></div>${sw(false, "", "Avisos", true)}</div>`;
  else if (perm === "denied") cab = `<div class="aj-f"><div class="t"><b>Avisos en ${APP.este}</b><small>Están bloqueados. ${APP.ios ? "Préndelos en Configuración › Notificaciones › GrúaXpert." : APP.android ? "Deja oprimido el ícono de GrúaXpert, toca la «i» y prende Notificaciones." : "Toca el ícono a la izquierda de la dirección, permite las notificaciones y vuelve a abrir."}</small></div>${sw(false, "", "Avisos", true)}</div>`;
  else {
    cab = `<div class="aj-f"><div class="t"><b>Recibir avisos en ${APP.este}</b><small>${m ? "Prendidos. Llegan aunque la app esté cerrada." : p && p.error ? esc(p.error) : "Te llega al momento, aunque la app esté cerrada."}</small></div>${sw(m, 'data-app="avisos"', "Recibir avisos en este equipo", !p)}</div>`;
    if (m) cuerpo = TIPOS_AV.map(([k, t, d]) => `<div class="aj-f ga-sub"><div class="t"><b>${t}</b><small>${d}</small></div>${sw((m.prefs || {})[k] !== false, `data-app="pref" data-k="${k}"`, t)}</div>`).join("")
      + `<div class="aj-f ga-sub"><div class="t"><b>De noche, no avisar</b><small>De 10 de la noche a 7 de la mañana. Lo que llegue queda en Solicitudes.</small></div>${sw(m.noche, 'data-app="noche"', "De noche, no avisar")}</div>
        <div class="acciones" style="margin-top:14px"><button type="button" class="btn btn-cl btn-sm" data-app="prueba">Mandarme uno de prueba</button></div>`;
  }
  return `<div class="caja"><h3>Avisos</h3>${cab}${cuerpo}</div>`;
}
function cajaEquiposApp() {
  const p = APP.push, eq = (p && p.equipos) || []; if (!eq.length) return "";
  return `<div class="caja ga-eq"><h3>Equipos con avisos</h3><p class="sub3">Quita el que ya no uses.</p><div class="lista3">${eq.map((x) => `<div class="fila3"><span class="tl i"><svg><use href="#i-campana"/></svg></span>
    <div class="t"><b>${esc(x.nombre)}${p.mio && p.mio.id === x.id ? " · este" : ""}</b><small>${x.ultimo ? "Último aviso " + hace(x.ultimo) : "Dado de alta " + hace(x.desde)}</small></div>
    <div class="r"><button type="button" class="btn btn-cl btn-sm" data-app="quitar" data-id="${x.id}">Quitar</button></div></div>`).join("")}</div></div>`;
}
const cajaQR = () => APP.movil ? "" : `<div class="caja ga-qr"><div class="ga-q"><svg viewBox="0 0 29 29" role="img" aria-label="Código para abrir el panel en el teléfono" shape-rendering="crispEdges"><path fill="#04356D" d="M0 0h1v1h-1zM1 0h1v1h-1zM2 0h1v1h-1zM3 0h1v1h-1zM4 0h1v1h-1zM5 0h1v1h-1zM6 0h1v1h-1zM10 0h1v1h-1zM14 0h1v1h-1zM17 0h1v1h-1zM18 0h1v1h-1zM19 0h1v1h-1zM22 0h1v1h-1zM23 0h1v1h-1zM24 0h1v1h-1zM25 0h1v1h-1zM26 0h1v1h-1zM27 0h1v1h-1zM28 0h1v1h-1zM0 1h1v1h-1zM6 1h1v1h-1zM8 1h1v1h-1zM10 1h1v1h-1zM12 1h1v1h-1zM13 1h1v1h-1zM17 1h1v1h-1zM18 1h1v1h-1zM19 1h1v1h-1zM22 1h1v1h-1zM28 1h1v1h-1zM0 2h1v1h-1zM2 2h1v1h-1zM3 2h1v1h-1zM4 2h1v1h-1zM6 2h1v1h-1zM11 2h1v1h-1zM12 2h1v1h-1zM15 2h1v1h-1zM19 2h1v1h-1zM22 2h1v1h-1zM24 2h1v1h-1zM25 2h1v1h-1zM26 2h1v1h-1zM28 2h1v1h-1zM0 3h1v1h-1zM2 3h1v1h-1zM3 3h1v1h-1zM4 3h1v1h-1zM6 3h1v1h-1zM9 3h1v1h-1zM12 3h1v1h-1zM13 3h1v1h-1zM18 3h1v1h-1zM22 3h1v1h-1zM24 3h1v1h-1zM25 3h1v1h-1zM26 3h1v1h-1zM28 3h1v1h-1zM0 4h1v1h-1zM2 4h1v1h-1zM3 4h1v1h-1zM4 4h1v1h-1zM6 4h1v1h-1zM8 4h1v1h-1zM11 4h1v1h-1zM13 4h1v1h-1zM16 4h1v1h-1zM17 4h1v1h-1zM19 4h1v1h-1zM20 4h1v1h-1zM22 4h1v1h-1zM24 4h1v1h-1zM25 4h1v1h-1zM26 4h1v1h-1zM28 4h1v1h-1zM0 5h1v1h-1zM6 5h1v1h-1zM10 5h1v1h-1zM11 5h1v1h-1zM14 5h1v1h-1zM15 5h1v1h-1zM17 5h1v1h-1zM19 5h1v1h-1zM20 5h1v1h-1zM22 5h1v1h-1zM28 5h1v1h-1zM0 6h1v1h-1zM1 6h1v1h-1zM2 6h1v1h-1zM3 6h1v1h-1zM4 6h1v1h-1zM5 6h1v1h-1zM6 6h1v1h-1zM8 6h1v1h-1zM10 6h1v1h-1zM12 6h1v1h-1zM14 6h1v1h-1zM16 6h1v1h-1zM18 6h1v1h-1zM20 6h1v1h-1zM22 6h1v1h-1zM23 6h1v1h-1zM24 6h1v1h-1zM25 6h1v1h-1zM26 6h1v1h-1zM27 6h1v1h-1zM28 6h1v1h-1zM9 7h1v1h-1zM10 7h1v1h-1zM15 7h1v1h-1zM17 7h1v1h-1zM19 7h1v1h-1zM20 7h1v1h-1zM0 8h1v1h-1zM2 8h1v1h-1zM4 8h1v1h-1zM6 8h1v1h-1zM9 8h1v1h-1zM10 8h1v1h-1zM11 8h1v1h-1zM17 8h1v1h-1zM18 8h1v1h-1zM19 8h1v1h-1zM20 8h1v1h-1zM24 8h1v1h-1zM27 8h1v1h-1zM1 9h1v1h-1zM5 9h1v1h-1zM9 9h1v1h-1zM12 9h1v1h-1zM13 9h1v1h-1zM16 9h1v1h-1zM20 9h1v1h-1zM22 9h1v1h-1zM25 9h1v1h-1zM28 9h1v1h-1zM0 10h1v1h-1zM1 10h1v1h-1zM3 10h1v1h-1zM5 10h1v1h-1zM6 10h1v1h-1zM7 10h1v1h-1zM8 10h1v1h-1zM9 10h1v1h-1zM11 10h1v1h-1zM12 10h1v1h-1zM14 10h1v1h-1zM16 10h1v1h-1zM17 10h1v1h-1zM23 10h1v1h-1zM24 10h1v1h-1zM26 10h1v1h-1zM27 10h1v1h-1zM28 10h1v1h-1zM0 11h1v1h-1zM2 11h1v1h-1zM7 11h1v1h-1zM8 11h1v1h-1zM10 11h1v1h-1zM11 11h1v1h-1zM13 11h1v1h-1zM14 11h1v1h-1zM15 11h1v1h-1zM17 11h1v1h-1zM18 11h1v1h-1zM20 11h1v1h-1zM21 11h1v1h-1zM23 11h1v1h-1zM27 11h1v1h-1zM0 12h1v1h-1zM1 12h1v1h-1zM2 12h1v1h-1zM3 12h1v1h-1zM5 12h1v1h-1zM6 12h1v1h-1zM7 12h1v1h-1zM8 12h1v1h-1zM11 12h1v1h-1zM14 12h1v1h-1zM17 12h1v1h-1zM19 12h1v1h-1zM20 12h1v1h-1zM21 12h1v1h-1zM22 12h1v1h-1zM25 12h1v1h-1zM27 12h1v1h-1zM28 12h1v1h-1zM4 13h1v1h-1zM8 13h1v1h-1zM10 13h1v1h-1zM11 13h1v1h-1zM14 13h1v1h-1zM16 13h1v1h-1zM17 13h1v1h-1zM18 13h1v1h-1zM20 13h1v1h-1zM22 13h1v1h-1zM25 13h1v1h-1zM28 13h1v1h-1zM1 14h1v1h-1zM2 14h1v1h-1zM3 14h1v1h-1zM4 14h1v1h-1zM5 14h1v1h-1zM6 14h1v1h-1zM8 14h1v1h-1zM9 14h1v1h-1zM10 14h1v1h-1zM11 14h1v1h-1zM12 14h1v1h-1zM13 14h1v1h-1zM18 14h1v1h-1zM22 14h1v1h-1zM23 14h1v1h-1zM24 14h1v1h-1zM25 14h1v1h-1zM27 14h1v1h-1zM28 14h1v1h-1zM0 15h1v1h-1zM5 15h1v1h-1zM11 15h1v1h-1zM15 15h1v1h-1zM17 15h1v1h-1zM21 15h1v1h-1zM25 15h1v1h-1zM27 15h1v1h-1zM2 16h1v1h-1zM6 16h1v1h-1zM10 16h1v1h-1zM12 16h1v1h-1zM16 16h1v1h-1zM17 16h1v1h-1zM20 16h1v1h-1zM21 16h1v1h-1zM22 16h1v1h-1zM23 16h1v1h-1zM25 16h1v1h-1zM27 16h1v1h-1zM28 16h1v1h-1zM4 17h1v1h-1zM7 17h1v1h-1zM12 17h1v1h-1zM13 17h1v1h-1zM16 17h1v1h-1zM17 17h1v1h-1zM20 17h1v1h-1zM21 17h1v1h-1zM22 17h1v1h-1zM25 17h1v1h-1zM26 17h1v1h-1zM28 17h1v1h-1zM0 18h1v1h-1zM3 18h1v1h-1zM5 18h1v1h-1zM6 18h1v1h-1zM8 18h1v1h-1zM9 18h1v1h-1zM10 18h1v1h-1zM11 18h1v1h-1zM12 18h1v1h-1zM14 18h1v1h-1zM18 18h1v1h-1zM20 18h1v1h-1zM21 18h1v1h-1zM22 18h1v1h-1zM27 18h1v1h-1zM28 18h1v1h-1zM1 19h1v1h-1zM2 19h1v1h-1zM4 19h1v1h-1zM5 19h1v1h-1zM7 19h1v1h-1zM8 19h1v1h-1zM11 19h1v1h-1zM12 19h1v1h-1zM13 19h1v1h-1zM14 19h1v1h-1zM17 19h1v1h-1zM18 19h1v1h-1zM20 19h1v1h-1zM23 19h1v1h-1zM25 19h1v1h-1zM27 19h1v1h-1zM0 20h1v1h-1zM2 20h1v1h-1zM3 20h1v1h-1zM4 20h1v1h-1zM5 20h1v1h-1zM6 20h1v1h-1zM8 20h1v1h-1zM10 20h1v1h-1zM12 20h1v1h-1zM14 20h1v1h-1zM16 20h1v1h-1zM17 20h1v1h-1zM19 20h1v1h-1zM20 20h1v1h-1zM21 20h1v1h-1zM22 20h1v1h-1zM23 20h1v1h-1zM24 20h1v1h-1zM8 21h1v1h-1zM9 21h1v1h-1zM10 21h1v1h-1zM11 21h1v1h-1zM14 21h1v1h-1zM19 21h1v1h-1zM20 21h1v1h-1zM24 21h1v1h-1zM26 21h1v1h-1zM27 21h1v1h-1zM28 21h1v1h-1zM0 22h1v1h-1zM1 22h1v1h-1zM2 22h1v1h-1zM3 22h1v1h-1zM4 22h1v1h-1zM5 22h1v1h-1zM6 22h1v1h-1zM11 22h1v1h-1zM13 22h1v1h-1zM17 22h1v1h-1zM19 22h1v1h-1zM20 22h1v1h-1zM22 22h1v1h-1zM24 22h1v1h-1zM25 22h1v1h-1zM27 22h1v1h-1zM28 22h1v1h-1zM0 23h1v1h-1zM6 23h1v1h-1zM11 23h1v1h-1zM16 23h1v1h-1zM17 23h1v1h-1zM19 23h1v1h-1zM20 23h1v1h-1zM24 23h1v1h-1zM25 23h1v1h-1zM28 23h1v1h-1zM0 24h1v1h-1zM2 24h1v1h-1zM3 24h1v1h-1zM4 24h1v1h-1zM6 24h1v1h-1zM8 24h1v1h-1zM9 24h1v1h-1zM10 24h1v1h-1zM12 24h1v1h-1zM15 24h1v1h-1zM16 24h1v1h-1zM17 24h1v1h-1zM20 24h1v1h-1zM21 24h1v1h-1zM22 24h1v1h-1zM23 24h1v1h-1zM24 24h1v1h-1zM28 24h1v1h-1zM0 25h1v1h-1zM2 25h1v1h-1zM3 25h1v1h-1zM4 25h1v1h-1zM6 25h1v1h-1zM9 25h1v1h-1zM10 25h1v1h-1zM11 25h1v1h-1zM12 25h1v1h-1zM17 25h1v1h-1zM19 25h1v1h-1zM24 25h1v1h-1zM26 25h1v1h-1zM27 25h1v1h-1zM28 25h1v1h-1zM0 26h1v1h-1zM2 26h1v1h-1zM3 26h1v1h-1zM4 26h1v1h-1zM6 26h1v1h-1zM8 26h1v1h-1zM11 26h1v1h-1zM12 26h1v1h-1zM16 26h1v1h-1zM19 26h1v1h-1zM20 26h1v1h-1zM21 26h1v1h-1zM23 26h1v1h-1zM24 26h1v1h-1zM25 26h1v1h-1zM28 26h1v1h-1zM0 27h1v1h-1zM6 27h1v1h-1zM9 27h1v1h-1zM13 27h1v1h-1zM15 27h1v1h-1zM16 27h1v1h-1zM17 27h1v1h-1zM18 27h1v1h-1zM20 27h1v1h-1zM21 27h1v1h-1zM24 27h1v1h-1zM27 27h1v1h-1zM0 28h1v1h-1zM1 28h1v1h-1zM2 28h1v1h-1zM3 28h1v1h-1zM4 28h1v1h-1zM5 28h1v1h-1zM6 28h1v1h-1zM8 28h1v1h-1zM10 28h1v1h-1zM12 28h1v1h-1zM14 28h1v1h-1zM15 28h1v1h-1zM16 28h1v1h-1zM17 28h1v1h-1zM19 28h1v1h-1zM20 28h1v1h-1zM23 28h1v1h-1zM24 28h1v1h-1zM27 28h1v1h-1zM28 28h1v1h-1z"/></svg></div><div><h3>Ponla en tu teléfono</h3><p class="sub3">Apunta la cámara a este código. Se abre el panel y ahí mismo te dice cómo dejarla en la pantalla de inicio.</p>
  <div class="acciones" style="margin-top:12px"><button type="button" class="btn btn-cl btn-sm" data-app="copiar">Copiar la liga</button></div></div></div>`;
const interiorApp = () => `<div class="aj3-g"><div class="hoy3-col">${cajaEquipoApp()}${cajaQR()}</div><div class="hoy3-col">${cajaAvisosApp()}${cajaEquiposApp()}</div></div>`;
function repintaApp() { const c = document.querySelector('[data-app-int]'); if (c) c.innerHTML = interiorApp(); const t = document.getElementById("tira-app"); if (t) { const n = tiraApp(); n ? t.outerHTML = n : t.remove(); } }
// En Hoy, una sola invitación a la vez: primero instalarla, luego los avisos.
function tiraApp() {
  const hasta = +lsLee("gx_app_tira") || 0; if (Date.now() < hasta) return "";
  const d = APP.dentro();
  if (!d && !APP.recien && !APP.firefox) return tira("instalar", `Pon GrúaXpert en ${APP.este}`, "Abre al instante y te avisa cuando llega una solicitud.", APP.instalar ? "Instalar" : "Ver cómo");
  if (d && pushHay() && Notification.permission === "default") return tira("avisos", "Prende los avisos", "Te llega cada solicitud al momento, aunque la app esté cerrada.", "Prender");
  return "";
}
const tira = (a, t, s, b) => `<div id="tira-app" class="tira-app"><img src="/assets/img/icono-192.png?v=4" alt="" width="44" height="44"><div class="t"><b>${t}</b><small>${s}</small></div>
  <button type="button" class="btn btn-yl btn-sm" data-app="${a}">${b}</button><button type="button" class="tira-x" data-app="luego" aria-label="Ahora no"><svg><use href="#i-cerrar"/></svg></button></div>`;
ganchosH.push((h) => h.replace(/(<section class="sec[^"]*" data-panel="hoy">)/, (m) => m + tiraApp()));
ACC_PALETA.push(["App y avisos en este equipo", "#app"]);
$("#contenido").addEventListener("click", async (e) => {
  const b = e.target.closest("[data-app]"); if (!b) return; e.preventDefault(); const a = b.dataset.app, m = APP.push && APP.push.mio;
  const guarda = async (x) => { try { await llamarFn("gx-push", { accion: "ajustar", id: m.id, ...x }); Object.assign(m, x); } catch (err) { avisar(err.message); } repintaApp(); };
  if (a === "instalar") return instalar();
  if (a === "avisos") { b.disabled = true; return m ? apagarAvisos() : prenderAvisos(); }
  if (a === "luego") { lsPon("gx_app_tira", Date.now() + 14 * 864e5); return repintaApp(); }
  if (a === "pref") return guarda({ prefs: { ...(m.prefs || {}), [b.dataset.k]: b.getAttribute("aria-checked") !== "true" } });
  if (a === "noche") return guarda({ noche: !m.noche });
  if (a === "prueba") { b.disabled = true; try { await llamarFn("gx-push", { accion: "prueba", id: m.id }); avisar("Va en camino."); } catch (err) { avisar(err.message); } b.disabled = false; return; }
  if (a === "quitar") { if (m && m.id === b.dataset.id) return apagarAvisos(); try { await llamarFn("gx-push", { accion: "baja", id: b.dataset.id }); } catch (err) { avisar(err.message); } return cargarPush(); }
  if (a === "copiar") { try { await navigator.clipboard.writeText("https://gruaxpert.com.mx/panel/#app"); avisar("Liga copiada."); } catch (err) { avisar("gruaxpert.com.mx/panel"); } }
});

// ---- Menú lateral: se queda donde estaba, con la pantalla actual a la vista ----
function acomodaMenu(y) {
  const m = document.querySelector(".riel .rs"); if (!m) return;
  const orilla = () => { m.style.setProperty("--de", Math.min(18, m.scrollTop) + "px"); m.style.setProperty("--a", Math.min(18, Math.max(0, m.scrollHeight - m.clientHeight - m.scrollTop)) + "px"); };
  m.scrollTop = y || 0; const b = m.querySelector('[aria-current="true"]');
  if (b && m.clientHeight) { const c = m.getBoundingClientRect(), r = b.getBoundingClientRect(); if (r.bottom > c.bottom - 24) m.scrollTop += r.bottom - c.bottom + 40; else if (r.top < c.top + 24) m.scrollTop -= c.top - r.top + 40; }
  m.addEventListener("scroll", orilla, { passive: true }); orilla();
}
addEventListener("resize", () => { const m = document.querySelector(".riel .rs"); if (m) acomodaMenu(m.scrollTop); });

// ---- Enganche con el pintado del panel ----
const pintarApp0 = pintar; let primeraApp = true;
pintar = function (p) {
  const inter = p && p.perfil === "interno", liga = primeraApp && inter ? leerLiga(APP.pendienteLiga || location.hash) : null;
  if (liga && liga.k !== "accion") { vista.pestana = real(liga.k); vista.elegida = true; }
  const rsA = document.querySelector(".riel .rs"), yRs = rsA ? rsA.scrollTop : 0;
  const r = pintarApp0(p); quitaArranque();
  const camp = document.getElementById("btn-campana"); if (camp) camp.classList.add("oculto"); // la cuenta de pendientes ya va en «Hoy», del menú
  ["btn-mas", "btn-buscar"].forEach((x) => document.getElementById(x).classList.toggle("oculto", !inter));
  document.querySelector('meta[name="theme-color"]').content = !inter ? "#04356D" : innerWidth < 1080 ? "#EDF1F7" : "#0A4A90";
  if (!inter) return r;
  acomodaMenu(yRs);
  if (camp) { const q = conteos3(datosP()).alertas, e = camp.querySelector(".pt"); e.textContent = q > 99 ? "99+" : q; e.classList.toggle("oculto", !q); camp.setAttribute("aria-label", "Pendientes: " + q); }
  if (primeraApp) {
    primeraApp = false; if (liga || leerLiga(location.hash)) history.replaceState(null, "", location.pathname);
    history.replaceState({ gx: "base" }, "", location.pathname); history.pushState({ gx: vista.pestana }, "", location.pathname); histLista = true;
    if (liga && liga.k === "accion") setTimeout(() => irLiga("#accion/" + liga.id), 60);
    if (liga && liga.k === "unidades" && liga.id) setTimeout(() => abrirUnidad(liga.id), 60);
    APP.pendienteLiga = null; setTimeout(repasarPush, 2500);
  }
  if (vista.pestana === "ajustes" && vista.ajT === "app" && !APP.push) cargarPush();
  const n = conteos3(datosP()).alertasC || 0;
  try { if (navigator.setAppBadge) (n ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => {}); } catch (e) { /* sin número en el ícono */ }
  if (navigator.serviceWorker && navigator.serviceWorker.controller) navigator.serviceWorker.controller.postMessage({ gx: "pendientes", n });
  return r;
};
const mostrarEntrada0 = mostrarEntrada;
mostrarEntrada = function (msg) { quitaArranque(); return mostrarEntrada0(msg); };
// Otra ventana cerró la sesión: ésta también sale.
addEventListener("storage", (e) => { if (e.key !== SESION || demo) return; if (!e.newValue) { sesion = null; ultimo = null; mostrarEntrada(); } else { try { sesion = JSON.parse(e.newValue); } catch (x) { /* se queda la que hay */ } } });
// Salir quita los avisos de este equipo y borra la copia guardada.
async function salir() {
  const espera = (p) => Promise.race([p, new Promise((ok) => setTimeout(ok, 2500))]);
  if (lsLee("gx_push") && pushHay()) await espera((async () => { try { const s = await subActual(); if (s) { await llamarFn("gx-push", { accion: "baja", endpoint: s.endpoint }); await s.unsubscribe(); } } catch (e) { /* sin señal: al dar de alta otra cuenta se reasigna */ } })());
  lsPon("gx_push", null); lsPon("gx_push_dia", null); APP.push = null; await espera(copiaBorrar());
  guardar(null); borrTodos(); ultimo = null; primeraApp = true; histLista = false; document.title = "GrúaXpert";
}
// GX_APP_FIN

// Si la liga se abre en una pestaña donde el panel ya estaba abierto, sólo
// cambia el #: se recarga para leer el código.
addEventListener("hashchange", () => { if (/recuperar=/.test(location.hash)) location.reload(); });
if (codigoRec) { guardar(null); mostrarEntrada(); verForm("form-nueva"); }
else cargar();
})();
