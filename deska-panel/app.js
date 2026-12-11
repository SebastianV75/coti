// Cambia solo esta línea si Coti vive en otro dominio.
const API = "https://sebas-pc.tail357514.ts.net";

const $ = (id) => document.getElementById(id);
const money = (n) =>
  new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
    maximumFractionDigits: 0,
  }).format(n);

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
      <span class="work"></span>
      <span class="pill"></span>
    </span>`;
  el.querySelector(".name").textContent = q.cliente?.nombre || "Cliente";
  el.querySelector(".total").textContent = money(q.total || 0);
  const work = [q.folio, q.trabajo?.descripcion].filter(Boolean).join(" · ");
  el.querySelector(".work").textContent = work;
  el.title = work;
  el.querySelector(".pill").classList.add(q.status);
  el.querySelector(".pill").textContent = STATUS[q.status] || q.status;
  el.addEventListener("click", () => openUrl(`${API}/cotizacion/${q.id}`));
  return el;
}

let loaded = false;

async function load() {
  try {
    const res = await fetch(`${API}/api/quotes`, { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const { quotes } = await res.json();
    if (!Array.isArray(quotes)) throw new Error("Respuesta inesperada");

    const porCobrar = quotes
      .filter((q) => q.status === "aceptada")
      .reduce((s, q) => s + q.anticipo, 0);
    const cobrado = quotes
      .filter((q) => q.status === "anticipo_pagado")
      .reduce((s, q) => s + q.anticipo, 0);

    $("porCobrar").textContent = money(porCobrar);
    $("cobrado").textContent = money(cobrado);

    const pendientes = quotes.filter((q) =>
      ["enviada", "aceptada", "borrador"].includes(q.status)
    );
    $("count").textContent = `${pendientes.length} abiertas`;

    const list = $("list");
    list.replaceChildren();
    if (pendientes.length === 0) {
      const p = document.createElement("p");
      p.className = "empty";
      p.textContent = "Nada pendiente. Buen trabajo.";
      list.appendChild(p);
    }
    pendientes.slice(0, 12).forEach((q) => list.appendChild(row(q)));
    loaded = true;

    const now = new Date();
    $("stamp").textContent = `Actualizado ${now.toLocaleTimeString("es-MX", {
      hour: "2-digit",
      minute: "2-digit",
    })}`;
  } catch (err) {
    // Si ya había datos, se dejan a la vista y solo se avisa en la marca de hora.
    if (!loaded) {
      const p = document.createElement("p");
      p.className = "empty";
      p.textContent = "No pude cargar. Revisa que Coti esté en línea.";
      $("list").replaceChildren(p);
    }
    $("stamp").textContent = "Sin conexión. Reintento en un minuto";
  }
}

$("refresh").addEventListener("click", load);
$("open").addEventListener("click", () => openUrl(API));
load();
setInterval(load, 60000);
