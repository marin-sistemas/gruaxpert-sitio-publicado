/* GrúaXpert · sitio en vivo (30 nov 2026)
   Las grúas que Dirección aprueba en el panel aparecen solas en el sitio, sin
   redespliegue: ficha en /gruas/<slug>/ (la sirve /gruas/ver/ mientras no tenga
   página propia), tarjeta en el catálogo, en su tipo y en la portada, y los
   conteos del menú. Datos de gx-sitio (sólo lo publicado, sin datos del vendedor).
   Si la grúa ya tiene página propia, gana la página. */
(function () {
  "use strict";
  var API = "https://ybnkmqvrawbgpimtsese.supabase.co/functions/v1/gx-sitio";
  var WA = "525659002924";
  var FAM = { telescopic: ["Telescópicas", "telescopicas", "Telescópica"], rough_terrain: ["Todo terreno", "todo-terreno", "Todo terreno"],
    titan: ["Titán", "titan", "Titán"], articulated_hiab: ["Articuladas", "articuladas", "Articulada tipo HIAB"], carry_deck: ["Carry deck", "carry-deck", "Carry deck"] };
  var PUNTOS = { telescopic: 62, rough_terrain: 62, titan: 62, articulated_hiab: 61, carry_deck: 59 };
  var USOS = {
    telescopic: ["Llegar rodando a la obra y trabajar en ciudad o carretera.", "Montar estructura, equipos y materiales a buena altura."],
    rough_terrain: ["Terracería, lodo y sitios sin preparar.", "Quedarse en la obra y moverse dentro de ella."],
    titan: ["Cargas pesadas con la grúa montada en el camión.", "Maniobras largas en carretera, plantas y patios."],
    articulated_hiab: ["Cargar, descargar y colocar material en calles, techos y patios estrechos.", "Llevar su propia carga en la plataforma: grúa y transporte en una unidad."],
    carry_deck: ["Espacios reducidos dentro de plantas, naves y bodegas.", "Mover la carga dentro del sitio sobre su propia plataforma."] };
  var GAR = {
    telescopic: [["Motor", "bloque, cabeza, cigüeñal, árbol de levas y partes internas lubricadas del camión"], ["Transmisión", "caja de velocidades del camión y toma de fuerza"], ["Hidráulico principal", "bomba y válvula de control principales, malacate principal, giro, cilindros de elevación y telescopiado"]],
    rough_terrain: [["Motor", "bloque, cabeza, cigüeñal, árbol de levas y partes internas lubricadas"], ["Transmisión", "transmisión, convertidor de par y partes internas de los ejes motrices"], ["Hidráulico principal", "bomba y válvula de control principales, malacate principal, giro, cilindros de elevación, telescopiado y estabilizadores"]],
    titan: [["Motor", "del camión: partes internas lubricadas"], ["Transmisión", "caja de velocidades y toma de fuerza"], ["Hidráulico principal", "bomba y válvula de control principales, malacate, giro, cilindros de elevación y extensión de pluma"]],
    articulated_hiab: [["Motor", "del camión: partes internas lubricadas"], ["Transmisión", "caja de velocidades y toma de fuerza"], ["Hidráulico principal", "bomba y válvula de control principales, cilindros de elevación, articulación y extensión, mecanismo de giro"]],
    carry_deck: [["Motor", "del equipo: partes internas lubricadas"], ["Transmisión", "transmisión o sistema hidrostático de tracción"], ["Hidráulico principal", "bomba y válvula de control principales, malacate, giro, cilindros de elevación y telescopiado"]] };
  var nf = new Intl.NumberFormat("es-MX");
  var mxn = function (n) { return "$" + nf.format(Math.round(+n || 0)); };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var cap = function (u) { return u.capacidad_t ? nf.format(+u.capacidad_t) + " t" : ""; };
  var titulo = function (u) { return [u.marca, u.modelo, u.anio].filter(Boolean).join(" "); };
  var waL = function (t) { return "https://wa.me/" + WA + "?text=" + encodeURIComponent(t); };
  var esperaSite = !!window.GX_SITE_JS;
  function cargarSite() { if (!esperaSite || window.__gxSite) return; window.__gxSite = 1; var s = document.createElement("script"); s.src = window.GX_SITE_JS; document.body.appendChild(s); }
  function traer() {
    return new Promise(function (ok) {
      var listo = false, fin = function (d) { if (!listo) { listo = true; ok(d); } };
      setTimeout(function () { fin(null); }, esperaSite ? 2500 : 4000);
      fetch(API).then(function (r) { return r.ok ? r.json() : null; }).then(fin, function () { fin(null); });
    });
  }

  // ---- Tarjeta: copia de una tarjeta de la página, con los datos de la grúa ----
  function tarjeta(base, u) {
    var a = base.cloneNode(true), t = titulo(u), url = "/gruas/" + u.slug + "/", fs = u.fotos || [];
    a.dataset.fam = u.familia; a.dataset.precio = u.precio || 0; a.dataset.cap = u.capacidad_t || 0; a.dataset.anio = u.anio || 0; a.dataset.horas = u.horometro || 0; a.dataset.vivo = u.slug;
    a.querySelectorAll("a[href^='/gruas/']").forEach(function (x) { x.href = url; });
    var foto = a.querySelector(".tc-foto");
    if (foto) { foto.setAttribute("aria-label", "Ver " + t); if (foto.dataset.busca != null) foto.dataset.busca = [u.marca, u.modelo, u.f6, FAM[u.familia] && FAM[u.familia][0], u.ciudad].join(" ").toLowerCase();
      var tira = foto.querySelector(".tc-tira"), pts = foto.querySelector(".tc-pts");
      if (tira) tira.innerHTML = fs.slice(0, 3).map(function (f, i) { return i ? '<img data-src="' + esc(f) + '" alt="' + esc(t) + ' · foto ' + (i + 1) + '" decoding="async" width="800" height="600">'
        : '<img src="' + esc(f) + '" alt="' + esc(t) + '" loading="lazy" decoding="async" width="800" height="600" onerror="this.parentNode.classList.add(\'sin-foto\');this.remove()">'; }).join("") || "";
      if (tira && !fs.length) tira.classList.add("sin-foto");
      if (pts) pts.innerHTML = fs.slice(0, 3).map(function (f, i) { return i ? "<i></i>" : '<i class="on"></i>'; }).join(""); }
    var ck = a.querySelector(".cmp-tick"); if (ck) { ck.dataset.folio = u.slug; ck.setAttribute("aria-pressed", "false"); ck.setAttribute("aria-label", "Comparar " + t); }
    var q = function (s) { return a.querySelector(s); };
    if (q(".tc-fam")) q(".tc-fam").textContent = FAM[u.familia] ? FAM[u.familia][0] : "";
    if (q(".tc-t a")) q(".tc-t a").textContent = [u.marca, u.modelo].filter(Boolean).join(" ");
    if (q(".tc-chips")) q(".tc-chips").innerHTML = [u.estado === "reserved" ? "Apartada" : "", u.anio, cap(u), +u.horometro ? nf.format(+u.horometro) + " h" : ""].filter(Boolean).map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("");
    if (q(".tc-precio")) q(".tc-precio").textContent = mxn(u.precio);
    if (q(".tc-ir")) q(".tc-ir").setAttribute("aria-label", "Ver unidad " + t);
    if (q(".tc-loc span")) q(".tc-loc span").textContent = u.ciudad || "";
    return a;
  }
  function tarjetaX(base, u) {
    var a = base.cloneNode(true), fs = u.fotos || [], fam = FAM[u.familia] || ["Grúa", "", "Grúa"], q = function (s) { return a.querySelector(s); };
    a.href = "/gruas/" + u.slug + "/"; a.dataset.vivo = u.slug;
    var im = a.querySelectorAll(".x-ph img");
    im.forEach(function (x, i) { if (!fs[i]) { x.remove(); return; } x.removeAttribute("srcset"); x.removeAttribute("sizes"); x.src = fs[i]; x.alt = i ? "" : [u.marca, u.modelo].filter(Boolean).join(" "); });
    if (q(".x-sl")) q(".x-sl").innerHTML = "<i></i>" + (u.revisada ? "Revisada · " + (u.puntos || "") + " puntos" : "Con revisión en sitio");
    if (q(".x-ty")) q(".x-ty").innerHTML = "<i></i>" + esc(fam[2]) + (u.ciudad ? " · " + esc(u.ciudad) : "");
    if (q("h3")) q("h3").innerHTML = esc([u.marca, u.modelo].filter(Boolean).join(" ")) + (u.anio ? "<small>" + esc(u.anio) + "</small>" : "");
    var es = q(".x-es");
    if (es) es.innerHTML = [[cap(u), "capacidad"], [u.anio, "modelo"], +u.horometro ? [nf.format(+u.horometro) + " h", "horómetro"] : [u.ciudad, "ubicación"]]
      .filter(function (x) { return x[0]; }).map(function (x) { return "<div><b>" + esc(x[0]) + "</b><span>" + x[1] + "</span></div>"; }).join("");
    if (q(".x-pp strong")) q(".x-pp strong").textContent = mxn(u.precio);
    return a;
  }
  function enListas(us) {
    var path = location.pathname, famPag = null;
    Object.keys(FAM).forEach(function (k) { if (path === "/gruas/" + FAM[k][1] + "/") famPag = k; });
    var cat = document.getElementById("cat"), base = cat && cat.querySelector(".unit");
    if (cat && base) {
      var nuevas = us.filter(function (u) { return u.estado === "published" && (!famPag || u.familia === famPag) && !cat.querySelector('[data-folio="' + u.slug + '"]'); });
      nuevas.slice().reverse().forEach(function (u) { cat.insertBefore(tarjeta(base, u), cat.firstChild); });
      var c = document.getElementById("cat-cuenta"), n = cat.querySelectorAll(".unit").length;
      if (c && nuevas.length) c.textContent = n + (n === 1 ? " unidad disponible" : " unidades disponibles");
    }
    // Portada (rediseño): carrusel #pista con tarjetas a.x-uc.
    var px = !cat && document.getElementById("pista"), bx = px && px.querySelector("a.x-uc");
    if (px && bx && !document.body.hasAttribute("data-vivo-ficha")) us.filter(function (u) { return u.estado === "published" && !px.querySelector('[data-vivo="' + u.slug + '"],a[href="/gruas/' + u.slug + '/"]'); })
      .forEach(function (u) { px.appendChild(tarjetaX(bx, u)); }); // al final: no mueve la tarjeta que ya se está viendo
    var pista = !cat && document.querySelector(".carrusel-pista"), b2 = pista && pista.querySelector("article.tc");
    if (pista && b2 && !document.body.hasAttribute("data-vivo-ficha")) us.filter(function (u) { return u.estado === "published" && !pista.querySelector('[data-folio="' + u.slug + '"]'); })
      .slice().reverse().forEach(function (u) { pista.insertBefore(tarjeta(b2, u), pista.firstChild); });
  }
  // «N publicadas» del botón flotante. Los conteos por tipo, la grúa destacada del
  // menú y «N grúas con precio» los pinta site.js con GX_MEZCLA (abajo).
  function conteos(us) {
    var n = us.filter(function (u) { return u.estado === "published" && !document.querySelector('a[href="/gruas/' + u.slug + '/"]:not([data-vivo] a)'); }).length;
    if (n) document.querySelectorAll(".gl-cnt").forEach(function (s) { var m = s.textContent.match(/^(\d+)/); if (m) s.textContent = (+m[1] + n) + (+m[1] + n === 1 ? " publicada" : " publicadas"); });
  }
  // site.js arma el menú leyendo las tarjetas del catálogo estático; aquí se le suman
  // las grúas en vivo con la misma forma.
  window.GX_MEZCLA = function (us, d) {
    us = (us || []).slice();
    ((d && d.unidades) || []).forEach(function (u) {
      if (u.estado !== "published") return; var href = "/gruas/" + u.slug + "/";
      if (us.some(function (x) { return x.href === href; })) return;
      us.push({ n: +u.f6 || 0, fam: u.familia, href: href, nombre: titulo(u), famT: FAM[u.familia] ? FAM[u.familia][0] : "", cap: cap(u), loc: u.ciudad || "", precio: mxn(u.precio), srcset: "", src: (u.fotos || [])[0] || "", w: "800", h: "600" });
    });
    return us;
  };

  // ---- Ficha en vivo (/gruas/ver/, servida para /gruas/<slug>/) ----------
  function ficha(us) {
    var raiz = document.getElementById("gx-ficha"), tpl = document.getElementById("gx-tpl"); if (!raiz || !tpl) return;
    var slug = (location.pathname.match(/^\/gruas\/([a-z0-9-]+-\d{6})\/?$/) || [])[1], u = us && us.filter(function (x) { return x.slug === slug; })[0];
    if (!u) {
      var m = document.createElement("meta"); m.name = "robots"; m.content = "noindex"; document.head.appendChild(m);
      document.title = "Esta grúa ya no está a la venta | GrúaXpert";
      raiz.innerHTML = '<section class="sec"><div class="wrap"><div class="sec-head"><h1>' + (us ? "Esta grúa ya no está a la venta" : "No pudimos cargar la ficha") + '</h1><p class="lead">' + (us ? "Pudo venderse o salir del inventario. Mira las que siguen disponibles o dinos qué necesitas." : "Revisa tu conexión y vuelve a intentarlo.") +
        '</p></div><p><a class="btn btn-yl" href="/gruas/">Ver grúas disponibles</a> <a class="btn" href="' + waL("Hola, busco una grúa.") + '">Escríbenos por WhatsApp</a></p></div></section>';
      raiz.classList.remove("gx-cargando"); return;
    }
    var t = titulo(u), fam = FAM[u.familia] || ["Grúa", "", "Grúa"], fs = u.fotos || [], f6 = u.f6, precio = mxn(u.precio), url = "https://gruaxpert.com.mx/gruas/" + u.slug + "/";
    var B = window.GX_BENTO || {}, hor = +u.horometro ? nf.format(+u.horometro) + " h" : "";
    var datos = [["Marca", u.marca], ["Modelo", u.modelo], ["Año", u.anio], ["Capacidad máxima", cap(u)], ["Horómetro", hor], ["Ubicación", u.ciudad]].filter(function (x) { return x[1]; });
    var figs = fs.map(function (f, i) { return '<figure class="gal-s" id="foto-' + i + '" aria-label="Foto ' + (i + 1) + ' de ' + fs.length + '"><img class="gal-fondo" src="' + esc(f) + '" alt="" aria-hidden="true" loading="' + (i ? "lazy" : "eager") + '"><img src="' + esc(f) + '" alt="' + esc(t) + ' · foto ' + (i + 1) + '" loading="' + (i ? "lazy" : "eager") + '"' + (i ? "" : ' fetchpriority="high"') + ' width="800" height="600" onerror="this.closest(\'.gal-s\').classList.add(\'sin-foto\')"></figure>'; }).join("")
      || '<figure class="gal-s sin-foto" id="foto-0" aria-label="Sin fotos todavía"></figure>';
    var thumbs = fs.length > 1 ? fs.map(function (f, i) { return '<button class="gal-m" data-i="' + i + '" aria-label="Ver foto ' + (i + 1) + '"' + (i ? "" : ' aria-current="true"') + '><img src="' + esc(f) + '" alt="" loading="lazy" width="120" height="90"></button>'; }).join("") : "";
    var bento = [cap(u) && (B.cap || "").replace("{{v}}", esc(cap(u))), u.anio && (B.anio || "").replace("{{v}}", esc(u.anio)), hor && (B.hor || "").replace("{{v}}", esc(hor)), u.ciudad && (B.ciudad || "").replace("{{v}}", esc(u.ciudad))].filter(Boolean).join("");
    var usos = (USOS[u.familia] || []).concat(u.capacidad_t ? ["Hasta " + cap(u) + " pegada a la grúa; a más distancia carga menos. Con tu maniobra leemos su tabla de carga."] : []);
    var tok = {
      titulo: esc(t), tituloU: encodeURIComponent(t), precio: precio, f6: f6, slug: u.slug, ciudad: esc(u.ciudad || ""), famL: esc(fam[0]), famS: fam[1], fam: u.familia,
      nfotos: String(Math.max(fs.length, 1)), figs: figs, thumbs: thumbs, foto1: esc(fs[0] || "/assets/img/logo-480.png"), foto2: esc(fs[2] || fs[1] || fs[0] || "/assets/img/logo-480.png"),
      gtag: u.revisada ? (window.GX_GTAG || "").replace(/\d+ puntos/, (PUNTOS[u.familia] || 62) + " puntos") : "", puntos: String(PUNTOS[u.familia] || 62), bento: bento,
      datos: datos.map(function (x) { return "<div><dt>" + x[0] + "</dt><dd>" + esc(x[1]) + "</dd></div>"; }).join(""),
      hpdatos: datos.map(function (x) { return "<p><span>" + x[0] + "</span><b>" + esc(x[1]) + "</b></p>"; }).join(""),
      usos: usos.map(function (x) { return "<li>" + (window.GX_USO_IC || "") + "<span>" + esc(x) + "</span></li>"; }).join(""),
      garantia: (GAR[u.familia] || GAR.telescopic).map(function (x) { return "<li><b>" + x[0] + "</b><span>" + x[1] + "</span></li>"; }).join(""),
      compTexto: esc(t + " · " + precio + (u.ciudad ? " · " + u.ciudad : "") + ". Con revisión en sitio, papeles en regla y 30 días de garantía."),
      hidden: esc(t + (u.ciudad ? " · " + u.ciudad : "") + " · " + precio)
    };
    raiz.innerHTML = tpl.innerHTML.replace(/\{\{(\w+)\}\}/g, function (m, k) { return tok[k] != null ? tok[k] : ""; });
    if (u.estado === "reserved") { var pr = raiz.querySelector(".b-precio .price-note"); if (pr) pr.insertAdjacentHTML("beforebegin", '<span class="price-note"><b>Apartada.</b> Pregunta si sigue disponible.</span>'); }
    if (!thumbs) { var th = raiz.querySelector(".thumbs"); if (th) th.remove(); raiz.querySelectorAll(".gal-nav,.gal-cont").forEach(function (x) { if (fs.length < 2) x.remove(); }); }
    document.body.classList.add("con-ficha"); raiz.classList.remove("gx-cargando");
    // Cabecera: título, descripción, canónica, Open Graph y datos estructurados.
    var desc = t + " en venta. " + [cap(u), hor, u.ciudad].filter(Boolean).join(", ") + ". " + fam[0] + ", " + precio + " a la vista. Con revisión en sitio y 30 días de garantía.";
    document.title = "Grúa " + fam[2] + " " + t + (cap(u) ? " " + cap(u) : "") + " en Venta | GrúaXpert";
    var meta = function (sel, attr, val) { var e = document.head.querySelector(sel); if (!e) { e = document.createElement(sel.indexOf("link") === 0 ? "link" : "meta"); var mm = sel.match(/\[(\w+(?::\w+)?)="([^"]+)"\]/); if (mm) e.setAttribute(mm[1], mm[2]); document.head.appendChild(e); } e.setAttribute(attr, val); };
    meta('meta[name="description"]', "content", desc); meta('link[rel="canonical"]', "href", url);
    meta('meta[property="og:title"]', "content", document.title); meta('meta[property="og:description"]', "content", desc); meta('meta[property="og:url"]', "content", url);
    if (fs[0]) meta('meta[property="og:image"]', "content", fs[0]);
    var ld = document.createElement("script"); ld.type = "application/ld+json";
    ld.textContent = JSON.stringify({ "@context": "https://schema.org", "@type": "Product", name: t, brand: u.marca ? { "@type": "Brand", name: u.marca } : undefined, model: u.modelo || undefined,
      sku: "GX-" + f6, image: fs.slice(0, 4), description: desc, category: "Grúa " + fam[2],
      offers: { "@type": "Offer", price: u.precio, priceCurrency: "MXN", url: url, availability: u.estado === "reserved" ? "https://schema.org/LimitedAvailability" : "https://schema.org/InStock", itemCondition: "https://schema.org/UsedCondition",
        seller: { "@type": "Organization", name: "GrúaXpert" } } });
    document.head.appendChild(ld);
    if (location.hash) { var h = document.getElementById(location.hash.slice(1)); if (h) setTimeout(function () { h.scrollIntoView(); }, 50); }
  }

  function correr(d) {
    var us = d && d.unidades ? d.unidades.filter(function (u) { return u.estado === "published" || u.estado === "reserved"; }) : null;
    try { if (document.body.hasAttribute("data-vivo-ficha")) ficha(us); else if (us && us.length) enListas(us); if (us && us.length) conteos(us); } catch (e) { if (window.console) console.error(e); }
    cargarSite();
  }
  window.GX_VIVO_P = traer();
  window.GX_VIVO_P.then(correr);
})();
