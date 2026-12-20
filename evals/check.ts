import { CATALOG, categoryKey } from "@/lib/catalog";
import type { NewQuoteInput } from "@/lib/quote-store";
import type { EvalCase } from "./cases";

export type Check = { name: string; ok: boolean; detailText: string };
export type CaseResult = { id: string; ok: boolean; checks: Check[] };

/** Tolerancia relativa por defecto para cantidades. */
const TOL = 0.05;
const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Califica una cotización contra lo esperado en un caso. Las mismas reglas sirven
 * para la corrida real y para la versión unitaria.
 */
export function checkCase(c: EvalCase, q: NewQuoteInput): CaseResult {
  const checks: Check[] = [];
  const add = (name: string, ok: boolean, detailText = "") => checks.push({ name, ok, detailText });
  const byConcept = new Map(CATALOG.map((p) => [p.concept, p]));
  const got = new Map(q.items.map((i) => [byConcept.get(i.description)?.id ?? `?${i.description}`, i]));

  // 1. Oficio principal. La IA responde con la categoría del catálogo ("Pintura"); los casos usan el slug.
  const trades = Array.isArray(c.expected.trade) ? c.expected.trade : [c.expected.trade];
  add("oficio", trades.map(categoryKey).includes(categoryKey(q.job.trade)), q.job.trade);

  // 2. Conceptos esperados presentes y sin conceptos de más.
  const fl = q.missing ?? [];
  const name = (id: string) => CATALOG.find((p) => p.id === id)?.concept ?? id;
  const annotated = (id: string) => fl.some((f) => f.includes(name(id)));
  const missingCount = c.expected.concepts
    .filter((e) => !got.has(e.id) && !(e.toConfirm && annotated(e.id)))
    .map((e) => e.id);
  const allowed = new Set([...c.expected.concepts.map((e) => e.id), ...(c.expected.optionals ?? [])]);
  const extras = [...got.keys()].filter((id) => !allowed.has(id));
  add(
    "conceptos",
    missingCount.length === 0 && extras.length === 0,
    [missingCount.length ? `faltan ${missingCount.join(", ")}` : "", extras.length ? `sobran ${extras.join(", ")}` : ""]
      .filter(Boolean)
      .join("; ") || [...got.keys()].join(", ")
  );

  // 3. Cantidades dentro de la tolerancia.
  const badOnes: string[] = [];
  for (const e of c.expected.concepts) {
    const item = got.get(e.id);
    if (!item || e.quantity === undefined) continue;
    const tol = e.tolerance ?? TOL;
    if (Math.abs(item.quantity - e.quantity) > Math.max(tol * e.quantity, 0.01)) {
      badOnes.push(`${e.id}: ${item.quantity} (esperado ${e.quantity})`);
    }
  }
  add("cantidades", badOnes.length === 0, badOnes.join("; "));

  // 4. Faltantes esperados.
  const noNotice = (c.expected.missing ?? []).filter((re) => !fl.some((f) => re.test(f)));
  add("faltantes", noNotice.length === 0, noNotice.length ? `sin ${noNotice.join(", ")}` : `${fl.length} anotados`);

  // 5. Ningún precio fuera del catálogo y aritmética correcta (IVA 16 %, anticipo 50 %).
  const prices: string[] = [];
  for (const i of q.items) {
    const p = byConcept.get(i.description);
    if (!p) prices.push(`no existe en catálogo: ${i.description}`);
    else if (p.price !== i.unitPrice || p.unit !== i.unit) prices.push(`precio o unidad cambiados: ${i.description}`);
    if (Math.abs(i.total - round2(i.quantity * i.unitPrice)) > 0.01) prices.push(`total mal: ${i.description}`);
  }
  const subtotal = round2(q.items.reduce((s, i) => s + i.total, 0));
  if (q.subtotal !== subtotal) prices.push("subtotal");
  if (q.iva !== round2(subtotal * 0.16)) prices.push("iva");
  if (q.deposit !== round2(q.total * 0.5)) prices.push("anticipo");
  if (/\$\s?\d/.test(q.message)) prices.push("el WhatsApp lleva cifras de dinero");
  add("precios", prices.length === 0, prices.join("; "));

  return { id: c.id, ok: checks.every((x) => x.ok), checks };
}

/** Tabla en markdown con una fila por caso. */
export function table(results: CaseResult[]): string {
  const cols = ["oficio", "conceptos", "cantidades", "faltantes", "precios"];
  const head = `| caso | ${cols.join(" | ")} | resultado |\n|---|${cols.map(() => ":-:").join("|")}|:-:|`;
  const rows = results.map((r) => {
    const cell = (n: string) => (r.checks.find((c) => c.name === n)?.ok ? "✓" : "✗");
    return `| ${r.id} | ${cols.map(cell).join(" | ")} | ${r.ok ? "**pasa**" : "falla"} |`;
  });
  const ok = results.filter((r) => r.ok).length;
  return `${head}\n${rows.join("\n")}\n\n${ok}/${results.length} casos pasan.`;
}

/** Detalle de los checks que fallaron, para depurar. */
export function failures(results: CaseResult[]): string {
  return results
    .flatMap((r) => r.checks.filter((c) => !c.ok).map((c) => `- ${r.id} · ${c.name}: ${c.detailText}`))
    .join("\n");
}
