import { CATALOG, categoriaKey } from "@/lib/catalog";
import type { QuoteNueva } from "@/lib/quote-store";
import type { EvalCase } from "./cases";

export type Check = { nombre: string; ok: boolean; detalle: string };
export type CaseResult = { id: string; ok: boolean; checks: Check[] };

/** Tolerancia relativa por defecto para cantidades. */
const TOL = 0.05;
const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Califica una cotización contra lo esperado en un caso. Las mismas reglas sirven
 * para la corrida real y para la versión unitaria.
 */
export function checkCase(c: EvalCase, q: QuoteNueva): CaseResult {
  const checks: Check[] = [];
  const add = (nombre: string, ok: boolean, detalle = "") => checks.push({ nombre, ok, detalle });
  const byConcept = new Map(CATALOG.map((p) => [p.concepto, p]));
  const got = new Map(q.items.map((i) => [byConcept.get(i.descripcion)?.id ?? `?${i.descripcion}`, i]));

  // 1. Oficio principal. La IA responde con la categoría del catálogo ("Pintura"); los casos usan el slug.
  const oficios = Array.isArray(c.esperado.oficio) ? c.esperado.oficio : [c.esperado.oficio];
  add("oficio", oficios.map(categoriaKey).includes(categoriaKey(q.trabajo.oficio)), q.trabajo.oficio);

  // 2. Conceptos esperados presentes y sin conceptos de más.
  const fl = q.faltantes ?? [];
  const nombre = (id: string) => CATALOG.find((p) => p.id === id)?.concepto ?? id;
  const anotado = (id: string) => fl.some((f) => f.includes(nombre(id)));
  const faltan = c.esperado.conceptos
    .filter((e) => !got.has(e.id) && !(e.porConfirmar && anotado(e.id)))
    .map((e) => e.id);
  const permitidos = new Set([...c.esperado.conceptos.map((e) => e.id), ...(c.esperado.opcionales ?? [])]);
  const sobran = [...got.keys()].filter((id) => !permitidos.has(id));
  add(
    "conceptos",
    faltan.length === 0 && sobran.length === 0,
    [faltan.length ? `faltan ${faltan.join(", ")}` : "", sobran.length ? `sobran ${sobran.join(", ")}` : ""]
      .filter(Boolean)
      .join("; ") || [...got.keys()].join(", ")
  );

  // 3. Cantidades dentro de la tolerancia.
  const malas: string[] = [];
  for (const e of c.esperado.conceptos) {
    const item = got.get(e.id);
    if (!item || e.cantidad === undefined) continue;
    const tol = e.tolerancia ?? TOL;
    if (Math.abs(item.cantidad - e.cantidad) > Math.max(tol * e.cantidad, 0.01)) {
      malas.push(`${e.id}: ${item.cantidad} (esperado ${e.cantidad})`);
    }
  }
  add("cantidades", malas.length === 0, malas.join("; "));

  // 4. Faltantes esperados.
  const sinAviso = (c.esperado.faltantes ?? []).filter((re) => !fl.some((f) => re.test(f)));
  add("faltantes", sinAviso.length === 0, sinAviso.length ? `sin ${sinAviso.join(", ")}` : `${fl.length} anotados`);

  // 5. Ningún precio fuera del catálogo y aritmética correcta (IVA 16 %, anticipo 50 %).
  const precios: string[] = [];
  for (const i of q.items) {
    const p = byConcept.get(i.descripcion);
    if (!p) precios.push(`no existe en catálogo: ${i.descripcion}`);
    else if (p.precio !== i.precioUnitario || p.unidad !== i.unidad) precios.push(`precio o unidad cambiados: ${i.descripcion}`);
    if (Math.abs(i.total - round2(i.cantidad * i.precioUnitario)) > 0.01) precios.push(`total mal: ${i.descripcion}`);
  }
  const subtotal = round2(q.items.reduce((s, i) => s + i.total, 0));
  if (q.subtotal !== subtotal) precios.push("subtotal");
  if (q.iva !== round2(subtotal * 0.16)) precios.push("iva");
  if (q.anticipo !== round2(q.total * 0.5)) precios.push("anticipo");
  if (/\$\s?\d/.test(q.mensaje)) precios.push("el WhatsApp lleva cifras de dinero");
  add("precios", precios.length === 0, precios.join("; "));

  return { id: c.id, ok: checks.every((x) => x.ok), checks };
}

/** Tabla en markdown con una fila por caso. */
export function table(results: CaseResult[]): string {
  const cols = ["oficio", "conceptos", "cantidades", "faltantes", "precios"];
  const head = `| caso | ${cols.join(" | ")} | resultado |\n|---|${cols.map(() => ":-:").join("|")}|:-:|`;
  const rows = results.map((r) => {
    const cell = (n: string) => (r.checks.find((c) => c.nombre === n)?.ok ? "✓" : "✗");
    return `| ${r.id} | ${cols.map(cell).join(" | ")} | ${r.ok ? "**pasa**" : "falla"} |`;
  });
  const ok = results.filter((r) => r.ok).length;
  return `${head}\n${rows.join("\n")}\n\n${ok}/${results.length} casos pasan.`;
}

/** Detalle de los checks que fallaron, para depurar. */
export function failures(results: CaseResult[]): string {
  return results
    .flatMap((r) => r.checks.filter((c) => !c.ok).map((c) => `- ${r.id} · ${c.nombre}: ${c.detalle}`))
    .join("\n");
}
