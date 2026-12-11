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

function openUrl(url) {
  if (window.deska?.openUrl) {
    // El SDK de Deska pide permiso la primera vez, por sitio.
    window.deska.openUrl(url).catch(() => window.open(url, "_blank"));
  } else {
    window.open(url, "_blank");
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
      <span class="pill ${q.status}"></span>
    </span>`;
  el.querySelector(".name").textContent = q.cliente?.nombre || "Cliente";
  el.querySelector(".total").textContent = money(q.total || 0);
  el.querySelector(".work").textContent = q.trabajo?.descripcion || "";
  el.querySelector(".pill").textContent = STATUS[q.status] || q.status;
  el.addEventListener("click", () => openUrl(`${API}/cotizacion/${q.id}`));
  return el;
}

async function load() {
  try {
    const res = await fetch(`${API}/api/quotes`, { cache: "no-store" });
    const { quotes } = await res.json();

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

    const now = new Date();
    $("stamp").textContent = `Actualizado ${now.toLocaleTimeString("es-MX", {
      hour: "2-digit",
      minute: "2-digit",
    })}`;
  } catch (err) {
    $("list").innerHTML = '<p class="empty">No pude cargar. Revisa que Coti esté en línea.</p>';
    $("stamp").textContent = "Sin conexión";
  }
}

$("refresh").addEventListener("click", load);
$("open").addEventListener("click", () => openUrl(API));
load();
setInterval(load, 60000);
