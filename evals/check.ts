import { CATALOG, categoryKey } from "@/lib/catalog";
import type { NewQuoteInput } from "@/lib/quote-store";
import type { EvalCase } from "./cases";

export type Check = { name: string; ok: boolean; detail: string };
export type CaseResult = { id: string; ok: boolean; checks: Check[] };

/** Default relative tolerance for quantities. */
const TOL = 0.05;
const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Grades a quote against what is expected in a case. The same rules serve
 * the real run and the unit version.
 */
export function checkCase(c: EvalCase, q: NewQuoteInput): CaseResult {
  const checks: Check[] = [];
  const add = (name: string, ok: boolean, detail = "") => checks.push({ name, ok, detail });
  const byConcept = new Map(CATALOG.map((p) => [p.concept, p]));
  const got = new Map(q.items.map((i) => [byConcept.get(i.description)?.id ?? `?${i.description}`, i]));

  // 1. Main trade. The AI answers with the catalog category ("Pintura"); the cases use the slug.
  const trades = Array.isArray(c.expected.trade) ? c.expected.trade : [c.expected.trade];
  add("trade", trades.map(categoryKey).includes(categoryKey(q.job.trade)), q.job.trade);

  // 2. Expected concepts present and no extra concepts.
  const fl = q.missing ?? [];
  const name = (id: string) => CATALOG.find((p) => p.id === id)?.concept ?? id;
  const annotated = (id: string) => fl.some((f) => f.includes(name(id)));
  const missingCount = c.expected.concepts
    .filter((e) => !got.has(e.id) && !(e.toConfirm && annotated(e.id)))
    .map((e) => e.id);
  const allowed = new Set([...c.expected.concepts.map((e) => e.id), ...(c.expected.optionals ?? [])]);
  const extras = [...got.keys()].filter((id) => !allowed.has(id));
  add(
    "concepts",
    missingCount.length === 0 && extras.length === 0,
    [missingCount.length ? `missing ${missingCount.join(", ")}` : "", extras.length ? `extra ${extras.join(", ")}` : ""]
      .filter(Boolean)
      .join("; ") || [...got.keys()].join(", ")
  );

  // 3. Quantities within tolerance.
  const invalidKeys: string[] = [];
  for (const e of c.expected.concepts) {
    const item = got.get(e.id);
    if (!item || e.quantity === undefined) continue;
    const tol = e.tolerance ?? TOL;
    if (Math.abs(item.quantity - e.quantity) > Math.max(tol * e.quantity, 0.01)) {
      invalidKeys.push(`${e.id}: ${item.quantity} (expected ${e.quantity})`);
    }
  }
  add("quantities", invalidKeys.length === 0, invalidKeys.join("; "));

  // 4. Expected missing items.
  const noNotice = (c.expected.missing ?? []).filter((re) => !fl.some((f) => re.test(f)));
  add("missing", noNotice.length === 0, noNotice.length ? `without ${noNotice.join(", ")}` : `${fl.length} noted`);

  // 5. No price outside the catalog and correct arithmetic (IVA 16 %, deposit 50 %).
  const prices: string[] = [];
  for (const i of q.items) {
    const p = byConcept.get(i.description);
    if (!p) prices.push(`not in the catalog: ${i.description}`);
    else if (p.price !== i.unitPrice || p.unit !== i.unit) prices.push(`price or unit changed: ${i.description}`);
    if (Math.abs(i.total - round2(i.quantity * i.unitPrice)) > 0.01) prices.push(`wrong total: ${i.description}`);
  }
  const subtotal = round2(q.items.reduce((s, i) => s + i.total, 0));
  if (q.subtotal !== subtotal) prices.push("subtotal");
  if (q.iva !== round2(subtotal * 0.16)) prices.push("iva");
  if (q.deposit !== round2(q.total * 0.5)) prices.push("deposit");
  if (/\$\s?\d/.test(q.message)) prices.push("the WhatsApp message contains amounts of money");
  add("prices", prices.length === 0, prices.join("; "));

  return { id: c.id, ok: checks.every((x) => x.ok), checks };
}

/** Markdown table with one row per case. */
export function table(results: CaseResult[]): string {
  const cols = ["trade", "concepts", "quantities", "missing", "prices"];
  const head = `| case | ${cols.join(" | ")} | result |\n|---|${cols.map(() => ":-:").join("|")}|:-:|`;
  const rows = results.map((r) => {
    const cell = (n: string) => (r.checks.find((c) => c.name === n)?.ok ? "✓" : "✗");
    return `| ${r.id} | ${cols.map(cell).join(" | ")} | ${r.ok ? "**pass**" : "fail"} |`;
  });
  const ok = results.filter((r) => r.ok).length;
  return `${head}\n${rows.join("\n")}\n\n${ok}/${results.length} cases pass.`;
}

/** Detail of the checks that failed, for debugging. */
export function failures(results: CaseResult[]): string {
  return results
    .flatMap((r) => r.checks.filter((c) => !c.ok).map((c) => `- ${r.id} · ${c.name}: ${c.detail}`))
    .join("\n");
}
