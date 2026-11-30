/**
 * Muro de pago reutilizable de Projectability.
 *
 * Lo usan los diagnósticos que se pueden probar gratis (modo demo) pero cuyo
 * estudio a fondo es de pago: Projectability Index y Diagnóstico de Madurez
 * Digital e IA. Mismo comportamiento que el de Circularidad / GRI / Materialidad:
 *   - Pago con PayPal o tarjeta (PayPal Business de Projectability).
 *   - O código de acceso de venta manual (solo viven los hashes SHA-256).
 *   - El acceso queda guardado en este navegador.
 *   - Si hay una promoción activa (assets/promo.js) el contenido se abre solo.
 *
 * Regla de oro de todo el sitio: lo que es de pago NO se dibuja en el DOM
 * mientras no haya acceso; el muro sustituye al contenido, no lo tapa.
 *
 * Uso:
 *   const PW = PALPaywall.create({ producto, accessKey, hashes, price, ... });
 *   if (PW.hasAccess()) { ...contenido completo... } else { PW.mount(host, { onUnlock }); }
 */
(function (global) {
  var CSS =
    ".pal-pw{box-sizing:border-box;margin:18px 0;padding:24px 26px;border-radius:14px;color:#fff;" +
    "background:linear-gradient(135deg,#1f4e79 0%,#16817a 100%);box-shadow:0 14px 36px rgba(15,42,68,.28);" +
    "font-family:Inter,'Segoe UI',Arial,sans-serif;text-align:left}" +
    ".pal-pw h3{margin:0 0 8px;color:#fff;font-size:20px;line-height:1.3}" +
    ".pal-pw p{margin:0 0 14px;color:rgba(255,255,255,.9);font-size:13.5px;line-height:1.55}" +
    ".pal-pw ul{margin:0 0 16px;padding-left:20px;color:rgba(255,255,255,.92);font-size:13px;line-height:1.7}" +
    ".pal-pw-price{display:inline-block;margin:0 0 16px;padding:6px 14px;border-radius:999px;" +
    "background:rgba(255,255,255,.16);font-weight:800;font-size:14px}" +
    ".pal-pw-cols{display:grid;grid-template-columns:1fr 1fr;gap:16px}" +
    ".pal-pw-box{padding:14px 16px;border-radius:10px;background:rgba(255,255,255,.1);min-width:0}" +
    ".pal-pw-box h4{margin:0 0 10px;color:#fff;font-size:14px}" +
    ".pal-pw-row{display:flex;gap:8px}" +
    ".pal-pw-row input{flex:1;min-width:0;padding:10px 12px;border:0;border-radius:8px;font:inherit;font-size:14px;" +
    "text-transform:uppercase;letter-spacing:.5px}" +
    ".pal-pw-row button{padding:10px 16px;border:0;border-radius:8px;background:#fff;color:#1f4e79;font:inherit;" +
    "font-weight:800;font-size:14px;cursor:pointer}" +
    ".pal-pw-fb{min-height:18px;margin-top:8px;font-size:12.5px;font-weight:600}" +
    ".pal-pw-note{margin-top:14px;font-size:12px;color:rgba(255,255,255,.78)}" +
    ".pal-pw-note a{color:#a7e3dd;font-weight:700}" +
    ".pal-pw-ok{display:inline-block;margin:0 0 12px;padding:6px 12px;border-radius:999px;background:#e5f5f1;" +
    "color:#0b5f58;font-weight:800;font-size:12.5px}" +
    ".pal-lock{box-sizing:border-box;margin:10px 0;padding:14px 16px;border:1px dashed #9fb4c8;border-radius:10px;" +
    "background:#f5f8fb;color:#33475c;font-size:13px;line-height:1.55}" +
    "@media(max-width:640px){.pal-pw-cols{grid-template-columns:1fr}.pal-pw{padding:18px}}" +
    "@media print{.pal-pw{display:none!important}}";

  var cssPuesto = false;
  function ponerCss() {
    if (cssPuesto || !global.document) return;
    cssPuesto = true;
    var st = global.document.createElement("style");
    st.textContent = CSS;
    global.document.head.appendChild(st);
  }

  function promoActiva() {
    try { return !!(global.PALPromo && global.PALPromo.activa()); } catch (e) { return false; }
  }

  function esc(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  function sha256(text) {
    return global.crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)).then(function (buf) {
      return Array.prototype.map.call(new Uint8Array(buf), function (b) {
        return b.toString(16).padStart(2, "0");
      }).join("");
    });
  }

  /**
   * cfg: {
   *   producto      nombre tal como se mide en analítica y se muestra en PayPal
   *   accessKey     clave de localStorage donde queda el acceso
   *   hashes        lista de hashes SHA-256 de los códigos válidos (venta + maestro)
   *   price         "14.99"  (texto, tal como lo pide PayPal)
   *   priceLabel    "USD $14.99"
   *   currency      "USD"
   *   paypalClientId
   *   codigoEjemplo "IDX-XXXX-XXXX"
   *   titulo        encabezado del muro
   *   intro         párrafo bajo el título (puede llevar HTML propio, ya escapado)
   *   bullets       lista de lo que incluye el estudio completo
   *   descripcionPago texto que ve el comprador en PayPal
   *   correoAsunto  asunto del correo para otros medios de pago
   * }
   */
  function create(cfg) {
    var hashes = {};
    (cfg.hashes || []).forEach(function (h) { hashes[h] = true; });
    var precio = parseFloat(cfg.price);
    var paypalCargando = false;

    function hasAccess() {
      try { return promoActiva() || global.localStorage.getItem(cfg.accessKey) === "granted"; }
      catch (e) { return promoActiva(); }
    }
    function grant() { try { global.localStorage.setItem(cfg.accessKey, "granted"); } catch (e) {} }

    function analytics(metodo) {
      var A = global.PALAnalytics;
      if (!A || !A[metodo]) return null;
      return A;
    }

    function html() {
      return '<div class="pal-pw" id="pal-pw-' + esc(cfg.accessKey) + '">' +
        "<h3>" + cfg.titulo + "</h3>" +
        (cfg.intro ? "<p>" + cfg.intro + "</p>" : "") +
        "<ul>" + (cfg.bullets || []).map(function (b) { return "<li>" + b + "</li>"; }).join("") + "</ul>" +
        '<div class="pal-pw-price">Pago único · ' + esc(cfg.priceLabel) + "</div>" +
        '<div class="pal-pw-cols">' +
          '<div class="pal-pw-box"><h4>💳 Pagar con PayPal o tarjeta</h4><div class="pal-pw-paypal"></div></div>' +
          '<div class="pal-pw-box"><h4>🔑 ¿Ya tiene un código de acceso?</h4>' +
            '<div class="pal-pw-row"><input class="pal-pw-code" placeholder="' + esc(cfg.codigoEjemplo) + '" maxlength="22" autocomplete="off">' +
            '<button type="button" class="pal-pw-go">Validar</button></div>' +
            '<div class="pal-pw-fb" role="status"></div></div>' +
        "</div>" +
        '<div class="pal-pw-note">¿Prefiere otro medio de pago (transferencia, Nequi)? Escríbanos a ' +
          '<a href="mailto:projectability.pal@gmail.com?subject=' + encodeURIComponent(cfg.correoAsunto || ("Acceso " + cfg.producto)) + '">projectability.pal@gmail.com</a>' +
          " y le enviaremos su código tras confirmar el pago. El acceso queda guardado en este navegador.</div>" +
        "</div>";
    }

    function cargarPayPal(host, onUnlock) {
      var zona = host.querySelector(".pal-pw-paypal");
      if (!zona) return;
      function montar() {
        if (!global.paypal || !host.contains(zona)) return;
        zona.innerHTML = "";
        global.paypal.Buttons({
          style: { layout: "vertical", color: "gold", shape: "rect", label: "pay" },
          onClick: function () {
            var A = analytics("iniciarPago"); if (A) A.iniciarPago(cfg.producto, precio);
          },
          createOrder: function (data, actions) {
            return actions.order.create({
              purchase_units: [{
                description: cfg.descripcionPago || cfg.producto,
                amount: { value: cfg.price, currency_code: cfg.currency }
              }]
            });
          },
          onApprove: function (data, actions) {
            return actions.order.capture().then(function (det) {
              var A = analytics("compra"); if (A) A.compra(cfg.producto, precio, det && det.id);
              grant();
              if (onUnlock) onUnlock();
            });
          },
          onError: function () {
            var fb = host.querySelector(".pal-pw-fb");
            if (fb) { fb.style.color = "#ffd6d6"; fb.textContent = "Hubo un problema con el pago. Intente de nuevo o use un código de acceso."; }
          }
        }).render(zona);
      }
      if (global.paypal) return montar();
      if (paypalCargando) return;
      paypalCargando = true;
      var s = global.document.createElement("script");
      s.src = "https://www.paypal.com/sdk/js?client-id=" + cfg.paypalClientId + "&currency=" + cfg.currency;
      s.onload = montar;
      s.onerror = function () {
        paypalCargando = false;
        zona.innerHTML = '<div style="font-size:12.5px;color:rgba(255,255,255,.88)">No fue posible cargar PayPal. Use un código de acceso o escríbanos por correo.</div>';
      };
      global.document.head.appendChild(s);
    }

    /** Dibuja el muro dentro de host. Es idempotente: si ya está puesto no lo vuelve a armar. */
    function mount(host, opts) {
      if (!host || host.querySelector(".pal-pw")) return;
      opts = opts || {};
      ponerCss();
      host.innerHTML = html();
      var A = analytics("verPaywall"); if (A) A.verPaywall(cfg.producto, precio);

      var input = host.querySelector(".pal-pw-code");
      var fb = host.querySelector(".pal-pw-fb");
      function probar() {
        var code = input.value.trim().toUpperCase();
        if (!code) return;
        sha256(code).then(function (h) {
          if (hashes[h]) {
            var AA = analytics("canje"); if (AA) AA.canje(cfg.producto);
            grant();
            fb.style.color = "#c9f5ec";
            fb.textContent = "✓ Código válido. Abriendo su estudio completo…";
            setTimeout(function () { if (opts.onUnlock) opts.onUnlock(); }, 600);
          } else {
            fb.style.color = "#ffd6d6";
            fb.textContent = "✗ Código no válido. Verifique e intente de nuevo.";
          }
        });
      }
      host.querySelector(".pal-pw-go").addEventListener("click", probar);
      input.addEventListener("keydown", function (e) { if (e.key === "Enter") probar(); });
      cargarPayPal(host, opts.onUnlock);
    }

    function unmount(host) { if (host) host.innerHTML = ""; }

    function irAlMuro(host) {
      if (host && host.scrollIntoView) host.scrollIntoView({ behavior: "smooth", block: "center" });
    }

    /** Recuadro discreto para marcar un contenido bloqueado dentro del demo. */
    function lockNote(texto, hostId) {
      ponerCss();
      return '<div class="pal-lock">🔒 ' + texto +
        (hostId ? ' <a href="#' + esc(hostId) + '" style="color:#1f4e79;font-weight:700">Desbloquear →</a>' : "") + "</div>";
    }

    return { hasAccess: hasAccess, grant: grant, mount: mount, unmount: unmount, irAlMuro: irAlMuro, lockNote: lockNote, promoActiva: promoActiva };
  }

  global.PALPaywall = { create: create };
})(window);
