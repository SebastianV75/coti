// Cambia solo esta línea si Coti vive en otro dominio.
const API = "https://coti-production-a6833b8d.up.railway.app";

const $ = (id) => document.getElementById(id);
const money = (n) =>
  new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
    maximumFractionDigits: 0,
  }).format(Number(n) || 0);

const STATUS = {
  borrador: "Borrador",
  enviada: "Enviada",
  aceptada: "Aceptada",
  anticipo_pagado: "Anticipo pagado",
  perdida: "Perdida",
};

async function openUrl(url) {
  if (!window.deska?.openUrl) {
    // Fuera de Deska (por ejemplo, en un navegador) se abre como enlace normal.
    window.open(url, "_blank");
    return;
  }
  try {
    // El SDK de Deska pide permiso la primera vez, por sitio.
    await window.deska.openUrl(url);
  } catch (err) {
    $("stamp").textContent = `No se pudo abrir el enlace (${err?.code || err?.message || "error"})`;
  }
}

const { pendientes: seguimientosDeHoy, borradores, detalle, detalleBorrador, mensaje, waLink, avisos } =
  window.CotiSeguimiento;

// Tarjeta de "toca escribir hoy": datos de la cotización y el recordatorio listo.
// Un borrador olvidado no lleva recordatorio: se abre en Coti para terminarlo y mandarlo.
function followUp({ quote: q, diasDesdeEnvio, dias, horas }) {
  const borrador = q.status === "borrador";
  const nombre = q.cliente?.nombre || "Cliente";
  const el = document.createElement("article");
  el.className = "follow";

  const info = document.createElement("button");
  info.type = "button";
  info.className = "follow-info";
  info.innerHTML = `
    <span class="l1"><span class="name"></span><span class="total"></span></span>
    <span class="when"></span>`;
  info.querySelector(".name").textContent = nombre;
  info.querySelector(".total").textContent = money(q.total);
  info.querySelector(".when").textContent = borrador ? detalleBorrador(dias, horas) : detalle(q.status, diasDesdeEnvio);
  info.setAttribute("aria-label", `${nombre}, ${money(q.total)}. Abrir la cotización en Coti`);
  info.addEventListener("click", () => openUrl(`${API}/cotizacion/${q.id}`));

  const href = borrador ? null : waLink(q.cliente?.telefono, mensaje(q, `${API}/pagar/${q.id}`));
  const send = document.createElement("button");
  send.type = "button";
  send.className = "btn-secondary wa";
  send.textContent = borrador ? "Terminar y mandar" : href ? "Mandar recordatorio" : "Falta el teléfono";
  send.setAttribute(
    "aria-label",
    borrador
      ? `Terminar y mandar la cotización de ${nombre} en Coti`
      : href
        ? `Mandar recordatorio por WhatsApp a ${nombre}`
        : `Agregar el teléfono de ${nombre} en Coti`
  );
  send.addEventListener("click", () => openUrl(href || `${API}/cotizacion/${q.id}`));

  el.append(info, send);
  return el;
}

function sheet(children) {
  const el = document.createElement("div");
  el.className = "sheet";
  el.append(...children);
  return el;
}

function sectionHead(title, count) {
  const head = document.createElement("div");
  head.className = "list-head";
  const h = document.createElement("h2");
  h.className = "k";
  h.textContent = title;
  const c = document.createElement("span");
  c.className = "count";
  c.textContent = count;
  head.append(h, c);
  return head;
}

// Aviso de Deska. Lo guardado evita repetir el mismo aviso en cada actualización.
let avisando = false;
async function notificar(quotes) {
  const sdk = window.deska;
  if (!sdk?.notify || !sdk.storage || avisando) return;
  avisando = true;
  try {
    await sdk.ready();
    const { aviso, estado } = avisos(quotes, (await sdk.storage.get("avisos")) ?? null);
    if (aviso) {
      try {
        await sdk.notify(aviso);
      } catch (err) {
        // Si la persona no dio permiso no se insiste; cualquier otro fallo se reintenta luego.
        if (!["permission_denied", "declined"].includes(err?.code)) return;
      }
    }
    await sdk.storage.set("avisos", estado);
  } catch {
    // Sin avisos el panel sigue funcionando.
  } finally {
    avisando = false;
  }
}

function row(q) {
  const el = document.createElement("button");
  el.className = "row";
  el.type = "button";
  el.innerHTML = `
    <span class="l1">
      <span class="name"></span>
      <span class="total"></span>
    </span>
    <span class="l2">
      <span class="work"><span class="folio"></span><span class="desc"></span></span>
      <span class="pill"></span>
    </span>`;
  const nombre = q.cliente?.nombre || "Cliente";
  const estado = STATUS[q.status] || q.status;
  el.querySelector(".name").textContent = nombre;
  el.querySelector(".total").textContent = money(q.total);
  const work = [q.folio, q.trabajo?.descripcion].filter(Boolean).join(" · ");
  el.querySelector(".folio").textContent = q.folio || "";
  el.querySelector(".desc").textContent = q.trabajo?.descripcion || "";
  el.title = work;
  el.querySelector(".pill").classList.add(q.status);
  el.querySelector(".pill").textContent = estado;
  el.setAttribute("aria-label", `${nombre}, ${money(q.total)}, ${estado}. Abrir la cotización en Coti`);
  el.addEventListener("click", () => openUrl(`${API}/cotizacion/${q.id}`));
  return el;
}

// Mensaje centrado dentro de la lista: vacío, todo al día o error.
function stateBlock({ tone, mark, title, text, action }) {
  const box = document.createElement("div");
  box.className = "empty-state";
  const badge = document.createElement("span");
  badge.className = `badge ${tone}`;
  badge.setAttribute("aria-hidden", "true");
  badge.textContent = mark;
  const h = document.createElement("h2");
  h.textContent = title;
  const p = document.createElement("p");
  p.textContent = text;
  box.append(badge, h, p);
  if (action) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "btn-secondary";
    b.textContent = action.label;
    b.addEventListener("click", action.run);
    box.appendChild(b);
  }
  return box;
}

function setList(...nodes) {
  const list = $("list");
  list.replaceChildren(...nodes);
  list.setAttribute("aria-busy", "false");
}

function setBanner(text) {
  const b = $("banner");
  b.textContent = text || "";
  b.hidden = !text;
}

let loaded = false;
let loading = false;

async function load() {
  if (loading) return; // un toque doble no lanza dos cargas
  loading = true;
  $("refresh").setAttribute("aria-busy", "true");
  try {
    const res = await fetch(`${API}/api/quotes`, {
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const { quotes } = await res.json();
    if (!Array.isArray(quotes)) throw new Error("Respuesta inesperada");

    const porCobrar = quotes
      .filter((q) => q.status === "aceptada")
      .reduce((s, q) => s + (Number(q.anticipo) || 0), 0);
    const cobrado = quotes
      .filter((q) => q.status === "anticipo_pagado")
      .reduce((s, q) => s + (Number(q.anticipo) || 0), 0);

    $("porCobrar").textContent = money(porCobrar);
    // Dinero que falta por cobrar: el talón se tiñe, como en el tablero.
    $("porCobrar").parentElement.classList.toggle("pending", porCobrar > 0);
    $("cobrado").textContent = money(cobrado);

    const abiertas = quotes
      .filter((q) => ["enviada", "aceptada", "borrador"].includes(q.status))
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    $("count").textContent =
      abiertas.length === 0 ? "" : abiertas.length === 1 ? "1 abierta" : `${abiertas.length} abiertas`;

    if (abiertas.length === 0) {
      setList(
        quotes.length === 0
          ? stateBlock({
              tone: "new",
              mark: "+",
              title: "Aún no tienes cotizaciones",
              text: "Toma una foto del trabajo y graba una nota de voz. Coti arma la primera.",
              action: { label: "Hacer una cotización", run: () => openUrl(`${API}/nueva`) },
            })
          : stateBlock({
              tone: "ok",
              mark: "✓",
              title: "Todo al día",
              text: "No tienes cotizaciones esperando respuesta ni cobro.",
            })
      );
    } else {
      // Las que toca escribir hoy van arriba y no se repiten en el resto.
      const hoy = [...seguimientosDeHoy(quotes), ...borradores(quotes)];
      const enHoy = new Set(hoy.map((p) => p.quote.id));
      const resto = abiertas.filter((q) => !enHoy.has(q.id)).slice(0, 12);
      const nodes = [];
      if (hoy.length) {
        nodes.push(sectionHead("Toca escribir hoy", String(hoy.length)), sheet(hoy.map(followUp)));
        if (resto.length) nodes.push(sectionHead("Las demás", ""));
      }
      if (resto.length) nodes.push(sheet(resto.map(row)));
      setList(...nodes);
    }
    notificar(quotes);
    loaded = true;
    setBanner("");

    const now = new Date();
    $("stamp").textContent = `Actualizado ${now.toLocaleTimeString("es-MX", {
      hour: "2-digit",
      minute: "2-digit",
    })}`;
  } catch {
    if (loaded) {
      // Si ya había datos, se dejan a la vista y solo se avisa arriba del botón.
      setBanner("No se pudo actualizar. Se ven los últimos datos y se vuelve a intentar en un minuto.");
    } else {
      $("porCobrar").textContent = "—";
      $("cobrado").textContent = "—";
      $("count").textContent = "";
      setList(
        stateBlock({
          tone: "err",
          mark: "!",
          title: "No se pudieron cargar tus cotizaciones",
          text: "Revisa tu conexión y que Coti esté en línea. Tus cotizaciones no se perdieron.",
          action: { label: "Reintentar", run: load },
        })
      );
      $("stamp").textContent = "Sin conexión";
    }
  } finally {
    loading = false;
    $("refresh").setAttribute("aria-busy", "false");
  }
}

$("refresh").addEventListener("click", load);
$("open").addEventListener("click", () => openUrl(API));
load();
// También con el panel fuera de vista: así llegan los avisos.
setInterval(load, 60000);
