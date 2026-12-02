/* GrúaXpert · ficha v2 (2 dic 2026)
   Se suma a cualquier ficha (página propia o /gruas/ver/): etiqueta de precio
   del Radar, hacer una oferta, apartar para agendar la revisión, lo que se
   revisa antes de que pagues por bloques, y dos calculadoras (mensualidad y
   renta contra compra). Todo lo que se manda entra al panel como solicitud de
   visita con su operación y su mensaje; nada se cobra en línea. */
(function () {
  "use strict";
  var API = "https://ybnkmqvrawbgpimtsese.supabase.co/functions/v1/gx-sitio";
  var WA = "525659002924";
  var IVA = 1.16;
  // Bloques del protocolo GrúaXpert por tipo de grúa (pub.v_protocol_scope + papeles).
  var BLOQUES = {
    base: [
      { t: "Papeles e identidad", n: 11, s: ["Número de serie y placa contra la factura", "Factura y su cadena, sin gravámenes", "Importación y reporte de robo"] },
      { t: "Grúa y estructura", n: 16, s: ["Pluma, secciones y soldaduras", "Desgaste de pernos, bujes y cable", "Configuración y accesorios"] },
      { t: "Sistemas y seguridad", n: 16, s: ["Motor, hidráulico y eléctrico", "Limitador de carga, alarmas y paro", "Prueba trabajando: levanta, extiende y gira"] },
      { t: "Evidencia y reporte", n: 19, s: ["Fotos, video y horómetro fechados", "Observaciones por escrito", "Reporte antes de que pagues"] }]
  };
  var AJ = { articulated_hiab: [0, 0, -1, 0], carry_deck: [0, -3, 0, 0] };
  function bloquesDe(fam) {
    var d = AJ[fam] || [0, 0, 0, 0];
    return BLOQUES.base.map(function (b, i) { return { t: b.t, n: b.n + d[i], s: b.s }; });
  }
  var $ = function (s, c) { return (c || document).querySelector(s); };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var mxn = function (n) { return "$" + Math.round(+n || 0).toLocaleString("es-MX"); };
  var ic = function (id) { return '<svg class="ic"><use href="#' + id + '"/></svg>'; };
  var mide = function (n, d) { if (window.gxEvento) window.gxEvento(n, d || {}); };
  var wa = function (t) { return "https://wa.me/" + WA + "?text=" + encodeURIComponent(t); };

  function contexto() {
    var f = $('form[data-gx-form="visit_request"][data-asset-folio]'), h1 = $(".f6-cab h1"), pr = $(".b-precio .price");
    if (!f || !h1 || !pr) return null;
    var fam = ($(".f6-pre .tc-fam[data-fam]") || {}).getAttribute ? $(".f6-pre .tc-fam[data-fam]").getAttribute("data-fam") : "";
    return { folio6: f.getAttribute("data-asset-folio"), titulo: h1.textContent.trim(), familia: fam || "",
      precio: +String(pr.textContent).replace(/[^0-9]/g, "") || 0, ciudad: (($(".b .b-m") || {}).textContent || "").trim() };
  }

  // ---- Hoja que sube desde abajo -------------------------------------------
  function hoja(html, alAbrir) {
    var f = document.createElement("div");
    f.className = "f2-fondo";
    f.innerHTML = '<div class="f2-hoja" role="dialog" aria-modal="true"><button type="button" class="f2-x" data-f2-cerrar aria-label="Cerrar">' + ic("i-x") + "</button>" + html + "</div>";
    document.body.appendChild(f); document.documentElement.classList.add("f2-abierta");
    var previo = document.activeElement;
    // El botón «atrás» del teléfono cierra la hoja en vez de salir de la ficha.
    var conHist = false, cerrada = false, y0 = window.scrollY, sr = history.scrollRestoration;
    try { history.scrollRestoration = "manual"; history.pushState({ f2: 1 }, ""); conHist = true; } catch (e) {}
    var alVolver = function () { conHist = false; cerrar(); window.scrollTo(0, y0); setTimeout(function () { window.scrollTo(0, y0); try { history.scrollRestoration = sr || "auto"; } catch (e) {} }, 60); };
    var cerrar = function () { if (cerrada) return; cerrada = true; window.removeEventListener("popstate", alVolver); if (conHist) { conHist = false; try { history.back(); } catch (e) {} }
      f.classList.add("sale"); setTimeout(function () { f.remove(); }, 220); document.documentElement.classList.remove("f2-abierta"); document.removeEventListener("keydown", tecla); if (previo && previo.focus) previo.focus(); };
    window.addEventListener("popstate", alVolver);
    var tecla = function (e) { if (e.key === "Escape") cerrar(); };
    document.addEventListener("keydown", tecla);
    f.addEventListener("click", function (e) { if (e.target === f || e.target.closest("[data-f2-cerrar]")) cerrar(); });
    requestAnimationFrame(function () { f.classList.add("entra"); var x = f.querySelector("input,select,button"); if (x && matchMedia("(pointer:fine)").matches) x.focus(); });
    if (alAbrir) alAbrir(f, cerrar);
    return f;
  }
  function enviar(form, kind, payload, folio6) {
    var url = document.body.getAttribute("data-ingest");
    var hp = (form.querySelector('[name="website"]') || {}).value || "";
    var cod = (document.querySelector('[name="rastreo_cod"]') || {}).value; if (cod) payload.rastreo_cod = cod;
    return fetch(url, { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: kind, payload: payload, honeypot: hp, asset_folio: folio6 || null }) })
      .then(function (r) { return r.json(); });
  }
  function soloDigitos(s) { return String(s || "").replace(/\D/g, ""); }
  function campoTel(v) { var d = soloDigitos(v); return d.length >= 10 && d.length <= 13; }
  function listo(caja, titulo, texto, waTexto) {
    caja.innerHTML = '<div class="f2-listo" role="status" tabindex="-1"><span class="f2-listo-ic">' + ic("i-check") + "</span><h3>" + esc(titulo) + "</h3><p>" + esc(texto) + "</p>"
      + '<a class="btn btn-ws" href="' + wa(waTexto) + '">' + ic("i-wa") + "Seguir por WhatsApp</a></div>";
    var x = caja.querySelector(".f2-listo"); if (x) x.focus();
  }
  function formatearDinero(inp) {
    inp.addEventListener("input", function () { var d = soloDigitos(inp.value).slice(0, 10); inp.value = d ? (+d).toLocaleString("es-MX") : ""; });
  }
  var avisoPriv = '<p class="f2-priv">Al enviarlo confirmo que tuve a mi disposición el <a href="/aviso-de-privacidad/">Aviso de Privacidad</a> de GrúaXpert. Usamos tus datos sólo para atender esta solicitud.</p>'
    + '<label class="hp" aria-hidden="true">No llenes esto<input type="text" name="website" tabindex="-1" autocomplete="off"></label>';
  var camposContacto = '<div class="f2-2"><label class="f2-c"><span>Tu nombre</span><input name="nombre" autocomplete="name" placeholder="Nombre y apellido" required></label>'
    + '<label class="f2-c"><span>WhatsApp</span><input name="telefono" type="tel" inputmode="tel" autocomplete="tel" placeholder="55 1234 5678" required></label></div>'
    + '<label class="f2-c"><span>Empresa <em>(opcional)</em></span><input name="empresa" autocomplete="organization" placeholder="Razón social"></label>';
  function validar(form) {
    var n = form.nombre.value.trim(), t = form.telefono.value;
    form.querySelectorAll(".f2-c").forEach(function (c) { c.classList.remove("mal"); });
    if (!n) { form.nombre.closest(".f2-c").classList.add("mal"); form.nombre.focus(); return "Escribe tu nombre."; }
    if (!campoTel(t)) { form.telefono.closest(".f2-c").classList.add("mal"); form.telefono.focus(); return "Revisa tu WhatsApp: necesitamos 10 dígitos."; }
    return "";
  }

  // ---- Hacer una oferta --------------------------------------------------------
  function oferta(c) {
    mide("oferta_abrir", { folio: c.folio6 });
    hoja('<p class="f2-k">' + ic("i-tag") + "Hacer una oferta</p><h2>¿Cuánto ofreces por la " + esc(c.titulo) + "?</h2>"
      + "<p class=\"f2-lead\">Precio publicado: <b>" + mxn(c.precio) + "</b> más IVA. Tu oferta la revisa el dueño con nosotros y te contestamos por WhatsApp.</p>"
      + '<form class="f2-form" novalidate><label class="f2-c f2-monto"><span>Tu oferta, más IVA</span><div class="f2-pesos"><b>$</b><input name="monto" inputmode="numeric" autocomplete="off" placeholder="Escribe tu monto" required></div><small data-f2-pct></small></label>'
      + '<fieldset class="f2-opc"><legend>¿Cómo la pagarías?</legend>'
      + ["Contado", "Financiamiento", "Dejando mi grúa a cuenta"].map(function (t, i) { return '<label><input type="radio" name="pago" value="' + t + '"' + (i ? "" : " checked") + "><span>" + t + "</span></label>"; }).join("") + "</fieldset>"
      + camposContacto + '<label class="f2-c"><span>Comentario <em>(opcional)</em></span><textarea name="nota" rows="2" placeholder="Por ejemplo: si incluye traslado a Monterrey"></textarea></label>'
      + avisoPriv + '<p class="f2-err" role="alert" hidden></p><button class="btn btn-yl btn-w" type="submit">' + ic("i-tag") + "Mandar mi oferta</button>"
      + '<p class="f2-nota">Una oferta no te compromete. Si el dueño la acepta, la apartas y la revisamos en sitio antes de que pagues.</p></form>',
      function (f) {
        var form = f.querySelector("form"), m = form.monto, pct = form.querySelector("[data-f2-pct]");
        formatearDinero(m);
        m.addEventListener("input", function () { var v = +soloDigitos(m.value); pct.textContent = v && c.precio ? (v >= c.precio ? "Igual o arriba del precio publicado." : Math.round((1 - v / c.precio) * 100) + " % abajo del precio publicado.") : ""; });
        form.addEventListener("submit", function (e) {
          e.preventDefault();
          var err = form.querySelector(".f2-err"), v = +soloDigitos(m.value);
          var x = !v || v < c.precio * 0.3 ? "Escribe tu oferta en pesos." : validar(form);
          if (x) { err.textContent = x; err.hidden = false; if (!v) m.focus(); return; }
          err.hidden = true;
          var pago = (form.querySelector('[name="pago"]:checked') || {}).value || "";
          var msj = "Oferta por " + c.titulo + " (folio " + c.folio6 + "): " + mxn(v) + " más IVA · " + pago + (form.nota.value.trim() ? " · " + form.nota.value.trim() : "") + ". Precio publicado " + mxn(c.precio) + ".";
          var b = form.querySelector('[type="submit"]'); b.disabled = true; b.textContent = "Enviando…";
          enviar(form, "visit_request", { nombre: form.nombre.value.trim(), telefono: form.telefono.value.trim(), empresa: form.empresa.value.trim(),
            unidad: c.titulo + " · " + mxn(c.precio), operacion: "Oferta", mensaje: msj }, c.folio6)
            .then(function (o) {
              if (!o || !o.accepted) throw new Error((o && o.message) || "");
              mide("oferta_enviada", { folio: c.folio6, monto: v });
              listo(form.parentNode, "Recibimos tu oferta", "La revisamos con el dueño y te contestamos por WhatsApp, en horario, el mismo día.", "Hola, mandé una oferta de " + mxn(v) + " más IVA por la " + c.titulo + " (folio " + c.folio6 + ").");
            })
            .catch(function () { b.disabled = false; b.innerHTML = ic("i-tag") + "Mandar mi oferta"; err.innerHTML = 'No pudimos registrarla. <a href="' + wa(msj) + '">Mándala por WhatsApp</a>: ya va escrita.'; err.hidden = false; });
        });
      });
  }

  // ---- Apartar y agendar la revisión --------------------------------------
  function apartar(c) {
    mide("apartado_abrir", { folio: c.folio6 });
    var monto = Math.max(30000, Math.ceil(c.precio * 0.02 / 1000) * 1000);
    hoja('<p class="f2-k">' + ic("i-candado") + "Apártala y agenda su revisión</p><h2>" + esc(c.titulo) + "</h2>"
      + '<div class="f2-ap"><div><small>Apartado</small><b>' + mxn(monto) + "</b><span>2 % del precio, mínimo $30,000</span></div>"
      + "<ol><li><b>La sacamos de la venta</b><span>Nadie más la puede apartar mientras está a tu nombre.</span></li>"
      + "<li><b>La revisamos en sitio, a nuestro costo</b><span>" + bloquesDe(c.familia).reduce(function (a, b) { return a + b.n; }, 0) + " puntos, con fotos, video y reporte por escrito, antes de que pagues.</span></li>"
      + "<li><b>Decides con el reporte en la mano</b><span>Si la revisión encuentra algo grave o te retiras antes de la revisión, te devolvemos el 100 %.</span></li></ol></div>"
      + '<p class="f2-seg">' + ic("i-shield") + "El apartado se paga por transferencia a la cuenta de Marin Crane Xperts S.A. de C.V., con contrato. Nunca a otra cuenta ni en efectivo.</p>"
      + '<form class="f2-form" novalidate>' + camposContacto
      + '<label class="f2-c"><span>¿Cuándo te gustaría la revisión? <em>(opcional)</em></span><input name="fecha" type="date"></label>'
      + avisoPriv + '<p class="f2-err" role="alert" hidden></p><button class="btn btn-yl btn-w" type="submit">' + ic("i-candado") + "Quiero apartarla</button>"
      + '<p class="f2-nota">Te escribimos para confirmar el contrato y los datos de pago. Todavía no pagas nada aquí.</p></form>',
      function (f) {
        var form = f.querySelector("form");
        form.addEventListener("submit", function (e) {
          e.preventDefault();
          var err = form.querySelector(".f2-err"), x = validar(form);
          if (x) { err.textContent = x; err.hidden = false; return; }
          err.hidden = true;
          var msj = "Quiere apartar la " + c.titulo + " (folio " + c.folio6 + ") con " + mxn(monto) + " para agendar su revisión en sitio" + (form.fecha.value ? ", de preferencia el " + form.fecha.value : "") + ".";
          var b = form.querySelector('[type="submit"]'); b.disabled = true; b.textContent = "Enviando…";
          enviar(form, "visit_request", { nombre: form.nombre.value.trim(), telefono: form.telefono.value.trim(), empresa: form.empresa.value.trim(),
            unidad: c.titulo + " · " + mxn(c.precio), operacion: "Apartado para revisión", fecha: form.fecha.value || "", mensaje: msj }, c.folio6)
            .then(function (o) {
              if (!o || !o.accepted) throw new Error("");
              mide("apartado_enviado", { folio: c.folio6 });
              listo(form.parentNode, "Recibimos tu solicitud", "Te escribimos por WhatsApp para mandarte el contrato de apartado y agendar la revisión.", "Hola, quiero apartar la " + c.titulo + " (folio " + c.folio6 + ") y agendar su revisión.");
            })
            .catch(function () { b.disabled = false; b.innerHTML = ic("i-candado") + "Quiero apartarla"; err.innerHTML = 'No pudimos registrarla. <a href="' + wa(msj) + '">Escríbenos por WhatsApp</a>: ya va escrito.'; err.hidden = false; });
        });
      });
  }

  // ---- Lo que revisamos antes de que pagues -------------------------------
  function seccionRevision(c, u) {
    var B = bloquesDe(c.familia), tot = B.reduce(function (a, b) { return a + b.n; }, 0);
    var rev = u && u.revisada, obs = u && Array.isArray(u.observaciones) ? u.observaciones : [];
    var graves = obs.filter(function (o) { return /grave|cr[ií]tic/i.test(JSON.stringify(o)); }).length;
    var cal = !rev ? null : graves ? ["Requiere servicio", "f2-cal-r"] : obs.length ? ["Lista con detalles", "f2-cal-d"] : ["Lista para trabajar", "f2-cal-ok"];
    var fecha = rev && u.revisada_el ? new Date(u.revisada_el).toLocaleDateString("es-MX", { day: "numeric", month: "long", year: "numeric" }) : "";
    return '<div class="f2-rev"><div class="f2-rev-cab"><div><b>' + tot + " puntos</b><span>" + (rev ? "revisados en sitio" + (fecha ? " el " + esc(fecha) : "") : "que revisamos en sitio antes de que pagues" + (tot !== 62 ? ", los que aplican a " + (/articul/i.test(c.familia) ? "una articulada" : /carry/i.test(c.familia) ? "una carry deck" : "esta grúa") : "")) + "</span></div>"
      + (cal ? '<span class="f2-cal ' + cal[1] + '">' + ic("i-sello") + cal[0] + "</span>" : '<span class="f2-cal f2-cal-p">' + ic("i-doc") + "Con reporte por escrito</span>") + "</div>"
      + '<div class="f2-bloques">' + B.map(function (b) {
        return '<div class="f2-b"><div class="f2-b-n"><b>' + b.n + "</b><span>puntos</span></div><div><h4>" + esc(b.t) + "</h4><ul>" + b.s.map(function (s) { return "<li>" + esc(s) + "</li>"; }).join("") + "</ul></div></div>";
      }).join("") + "</div>"
      + (rev && obs.length ? '<p class="f2-obs">' + obs.length + " " + (obs.length === 1 ? "observación" : "observaciones") + " en el reporte. Pide el reporte completo por WhatsApp.</p>" : "")
      + "</div>";
  }

  // ---- Haz cuentas: mensualidad y renta contra compra ----------------------
  function seccionCuentas(c) {
    return '<section class="expediente" id="cuentas"><p class="exp-t">Haz cuentas</p><div class="f2-cuentas">'
      + '<div class="f2-tabs" role="tablist"><button type="button" role="tab" aria-selected="true" data-f2-tab="men">' + ic("i-cal") + "Mensualidad</button>"
      + '<button type="button" role="tab" aria-selected="false" data-f2-tab="ren">' + ic("i-scale") + "¿Rentar o comprar?</button></div>"
      + '<div class="f2-pan" data-f2-pan="men"><div class="f2-in">'
      + '<label class="f2-r"><span>Enganche <b data-f2-v="eng">30 %</b></span><input type="range" min="10" max="60" step="5" value="30" data-f2="eng"></label>'
      + '<div class="f2-r"><span>Plazo en meses</span><div class="f2-seg2">' + [12, 24, 36, 48, 60].map(function (m) { return '<label><input type="radio" name="f2-plazo" value="' + m + '"' + (m === 36 ? " checked" : "") + "><span>" + m + "</span></label>"; }).join("") + "</div></div>"
      + '<label class="f2-r"><span>Tasa anual estimada <b data-f2-v="tasa">16 %</b></span><input type="range" min="8" max="36" step="1" value="16" data-f2="tasa"></label></div>'
      + '<div class="f2-out"><small>Mensualidad estimada</small><b data-f2-o="men">—</b><span data-f2-o="men-s"></span>'
      + '<dl><div><dt>Precio con IVA</dt><dd>' + mxn(c.precio * IVA) + '</dd></div><div><dt>Enganche</dt><dd data-f2-o="eng">—</dd></div><div><dt>A financiar</dt><dd data-f2-o="fin">—</dd></div></dl>'
      + '<a class="btn btn-sm" data-f2-fin href="#">' + ic("i-wa") + "Quiero opciones de financiamiento</a></div>"
      + '<p class="f2-ref">Es una estimación para hacer números; la tasa, el plazo y el enganche los define la financiera o el arrendamiento. Te ponemos en contacto.</p></div>'
      + '<div class="f2-pan" data-f2-pan="ren" hidden><div class="f2-in">'
      + '<label class="f2-c f2-monto"><span>¿Cuánto pagas de renta al mes por una grúa así?</span><div class="f2-pesos"><b>$</b><input inputmode="numeric" data-f2="renta" placeholder="180,000" autocomplete="off"></div><small>Lo que te cobran hoy por renta o por servicios con grúa en un mes normal.</small></label></div>'
      + '<div class="f2-out"><small>Con lo que pagas de renta, la pagas en</small><b data-f2-o="meses">—</b><span data-f2-o="meses-s">Escribe tu renta mensual.</span>'
      + '<div class="f2-barra" aria-hidden="true"><i data-f2-o="barra"></i></div>'
      + '<dl><div><dt>Renta en 3 años</dt><dd data-f2-o="r36">—</dd></div><div><dt>Precio con IVA</dt><dd>' + mxn(c.precio * IVA) + "</dd></div></dl>"
      + '<p class="f2-ref f2-ref-o">Al comprarla, la grúa sigue siendo tuya: tiene valor de reventa y, si lo decides, puede trabajar con Marín Grúas cuando no la uses.</p></div></div>'
      + "</div></section>";
  }
  function activarCuentas(c, raiz) {
    var q = function (s) { return raiz.querySelector(s); }, qs = function (s) { return raiz.querySelectorAll(s); };
    raiz.querySelectorAll("[data-f2-tab]").forEach(function (t) { t.addEventListener("click", function () {
      qs("[data-f2-tab]").forEach(function (x) { x.setAttribute("aria-selected", x === t); });
      qs("[data-f2-pan]").forEach(function (p) { p.hidden = p.getAttribute("data-f2-pan") !== t.getAttribute("data-f2-tab"); });
      mide("calculadora", { tipo: t.getAttribute("data-f2-tab"), folio: c.folio6 });
    }); });
    var total = c.precio * IVA;
    function men() {
      var eng = +q('[data-f2="eng"]').value, tasa = +q('[data-f2="tasa"]').value, n = +((raiz.querySelector('[name="f2-plazo"]:checked') || {}).value || 36);
      q('[data-f2-v="eng"]').textContent = eng + " %"; q('[data-f2-v="tasa"]').textContent = tasa + " %";
      var e = total * eng / 100, pv = total - e, r = tasa / 1200, p = r ? pv * r / (1 - Math.pow(1 + r, -n)) : pv / n;
      q('[data-f2-o="men"]').textContent = mxn(Math.round(p / 100) * 100);
      q('[data-f2-o="men-s"]').textContent = n + " mensualidades · " + tasa + " % anual";
      q('[data-f2-o="eng"]').textContent = mxn(e); q('[data-f2-o="fin"]').textContent = mxn(pv);
      q("[data-f2-fin]").href = wa("Hola, me interesa la " + c.titulo + " (folio " + c.folio6 + "). Quiero opciones de financiamiento: enganche de " + eng + " % a " + n + " meses.");
    }
    function ren() {
      var i = q('[data-f2="renta"]'), v = +String(i.value).replace(/\D/g, "");
      i.value = v ? v.toLocaleString("es-MX") : "";
      if (!v) { q('[data-f2-o="meses"]').textContent = "—"; q('[data-f2-o="meses-s"]').textContent = "Escribe tu renta mensual."; q('[data-f2-o="r36"]').textContent = "—"; q('[data-f2-o="barra"]').style.width = "0"; return; }
      var m = total / v;
      q('[data-f2-o="meses"]').textContent = m < 1 ? "menos de 1 mes" : Math.ceil(m) + (Math.ceil(m) === 1 ? " mes" : " meses");
      q('[data-f2-o="meses-s"]').textContent = m <= 36 ? "Antes de 3 años de renta ya habrías pagado su precio." : "Te conviene si la vas a usar varios años.";
      q('[data-f2-o="r36"]').textContent = mxn(v * 36);
      q('[data-f2-o="barra"]').style.width = Math.min(100, Math.round(36 / Math.max(m, 1) * 100)) + "%";
    }
    qs('[data-f2="eng"],[data-f2="tasa"],[name="f2-plazo"]').forEach(function (x) { x.addEventListener("input", men); x.addEventListener("change", men); });
    q('[data-f2="renta"]').addEventListener("input", ren);
    men();
  }

  // ---- Montaje ---------------------------------------------------------------
  var montado = false;
  function montar(datos) {
    var c = contexto();
    if (!c || montado || !c.precio) return;
    montado = true;
    var u = null, etq = null;
    if (datos) {
      (datos.unidades || []).forEach(function (x) { if (String(x.f6 || "").slice(-6) === c.folio6 || String(x.folio || "").slice(-6) === c.folio6) u = x; });
      Object.keys(datos.etiquetas || {}).forEach(function (k) { if (k.slice(-6) === c.folio6) etq = datos.etiquetas[k]; });
    }
    // Botones de trato debajo de Preguntar / Agendar visita
    var cta = $(".b-cta");
    if (cta && !$(".f2-tratos")) {
      var t = document.createElement("div");
      t.className = "f2-tratos";
      t.innerHTML = '<button type="button" class="btn" data-f2-oferta>' + ic("i-tag") + 'Hacer una oferta</button><button type="button" class="btn" data-f2-apartar>' + ic("i-candado") + "Apartar y revisar</button>";
      cta.parentNode.insertBefore(t, cta.nextSibling);
      t.querySelector("[data-f2-oferta]").addEventListener("click", function () { oferta(c); });
      t.querySelector("[data-f2-apartar]").addEventListener("click", function () { apartar(c); });
    }
    // Etiqueta de precio del Radar
    if (etq && etq.etiqueta) {
      var pn = $(".b-precio .price-note");
      if (pn && !$(".f2-etq")) {
        var e = document.createElement("p"); e.className = "f2-etq " + (etq.etiqueta === "buen_precio" ? "buen" : "mercado");
        e.innerHTML = ic("i-graph") + "<span><b>" + (etq.etiqueta === "buen_precio" ? "Buen precio" : "Precio de mercado") + "</b> comparada con " + (+etq.n || 3) + " grúas parecidas a la venta</span>";
        pn.parentNode.insertBefore(e, pn.nextSibling);
        var pre = $(".f6-pre"); if (pre && !$(".f2-ins")) { var b = document.createElement("span"); b.className = "f2-ins"; b.innerHTML = ic("i-graph") + (etq.etiqueta === "buen_precio" ? "Buen precio" : "Precio de mercado"); pre.appendChild(b); }
      }
    }
    // «¿En mensualidades?» lleva a la calculadora
    var mens = $('[data-mide="mensualidades"]');
    if (mens) { mens.setAttribute("href", "#cuentas"); mens.innerHTML = ic("i-cal") + "Calcula tu mensualidad"; mens.addEventListener("click", function () { var x = $('[data-f2-tab="men"]'); if (x) x.click(); }); }
    // Revisión por bloques
    var rv = $("#revision");
    if (rv && !$(".f2-rev")) {
      var d = document.createElement("div"); d.innerHTML = seccionRevision(c, u);
      var tt = rv.querySelector(".exp-t"); rv.insertBefore(d.firstChild, tt ? tt.nextSibling : rv.firstChild);
    }
    // Haz cuentas
    var us = $("#usos") || $("#datos");
    if (us && !$("#cuentas")) { var w = document.createElement("div"); w.innerHTML = seccionCuentas(c); var s = w.firstChild; us.parentNode.insertBefore(s, us.nextSibling); activarCuentas(c, s);
      if (location.hash === "#cuentas" || location.hash === "#revision") setTimeout(function () { var d = $(location.hash); if (d) d.scrollIntoView({ block: "start" }); }, 60); }
  }
  function datos() {
    return fetch(API, { cache: "default" }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
  }
  function arrancar() {
    var p = datos();
    var intento = function () { if (contexto()) { p.then(montar); return true; } return false; };
    if (intento()) return;
    // /gruas/ver/ pinta la ficha después de leer el inventario en vivo.
    var mo = new MutationObserver(function () { if (intento()) mo.disconnect(); });
    mo.observe(document.body, { childList: true, subtree: true });
    setTimeout(function () { mo.disconnect(); }, 15000);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", arrancar); else arrancar();
})();
