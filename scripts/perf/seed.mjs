// Siembra N cotizaciones en una carpeta de datos temporal.
// Uso: node scripts/perf/seed.mjs <carpeta> [cantidad=300]
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const dir = process.argv[2];
const n = Number(process.argv[3] ?? 300);
if (!dir) {
  console.error("Uso: node scripts/perf/seed.mjs <carpeta> [cantidad]");
  process.exit(1);
}

const estados = ["borrador", "enviada", "aceptada", "anticipo_pagado", "perdida"];
const oficios = ["pintura", "impermeabilizacion", "electricidad"];
const quotes = Array.from({ length: n }, (_, i) => {
  const createdAt = new Date(Date.now() - i * 3_600_000).toISOString();
  const items = Array.from({ length: 4 }, (_, k) => ({
    descripcion: `Concepto de prueba ${k + 1} con una descripción un poco larga para pesar como un dato real`,
    cantidad: 10 + k,
    unidad: "m²",
    precioUnitario: 100 + k,
    total: (10 + k) * (100 + k),
  }));
  const subtotal = items.reduce((s, x) => s + x.total, 0);
  const iva = Math.round(subtotal * 16) / 100;
  const total = subtotal + iva;
  return {
    id: `perf-${i}`,
    folio: `COT-2026-${String(i + 1).padStart(4, "0")}`,
    createdAt,
    status: estados[i % estados.length],
    cliente: { nombre: `Cliente ${i}`, telefono: "5213318425590", direccion: `Calle ${i} #${i}, Guadalajara` },
    trabajo: {
      oficio: oficios[i % oficios.length],
      descripcion: `Trabajo de prueba número ${i}`,
      areaM2: 40 + (i % 60),
      notas: "Nota de prueba. ".repeat(6),
      cuando: "Esta semana",
    },
    items,
    subtotal,
    iva,
    total,
    anticipo: Math.round(total * 50) / 100,
    transcripcion: "Transcripción de prueba. ".repeat(20),
    mensaje: "Hola, te comparto la cotización. ".repeat(4),
    steps: [],
    followUpAt: new Date(Date.now() + 3 * 86_400_000).toISOString(),
    fotos: 3,
    origen: "agente",
  };
});

mkdirSync(dir, { recursive: true });
writeFileSync(path.join(dir, "quotes.json"), JSON.stringify(quotes, null, 2));
console.log(`${n} cotizaciones en ${path.join(dir, "quotes.json")}`);
