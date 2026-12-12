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

function setList(node) {
  const list = $("list");
  list.replaceChildren(node);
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
    $("cobrado").textContent = money(cobrado);

    const pendientes = quotes
      .filter((q) => ["enviada", "aceptada", "borrador"].includes(q.status))
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    $("count").textContent =
      pendientes.length === 0
        ? ""
        : pendientes.length === 1
          ? "1 abierta"
          : `${pendientes.length} abiertas`;

    if (pendientes.length === 0) {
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
      const frag = document.createDocumentFragment();
      pendientes.slice(0, 12).forEach((q) => frag.appendChild(row(q)));
      setList(frag);
    }
    loaded = true;
    setBanner("");

    const now = new Date();
    $("stamp").textContent = `Actualizado ${now.toLocaleTimeString("es-MX", {
      hour: "2-digit",
      minute: "2-digit",
    })}`;
  } catch (err) {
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
setInterval(() => {
  if (!document.hidden) load();
}, 60000);
