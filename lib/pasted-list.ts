import { categoryKey } from "./catalog";
import {
  CATALOG_LIMITS,
  DEFAULT_CATEGORY,
  conceptInputSchema,
  parseAmount,
  type ConceptInput,
} from "./catalog-input";

/**
 * Reads a table pasted from Excel or Google Sheets (TSV) or a CSV (comma or semicolon).
 * Columns: concept, unit, price and, optionally, category and cost. If the first row
 * has column names they are used to locate each value; if not, it goes in that order.
 * No Node dependencies: it runs in the browser for the preview and on the server when importing.
 */

export type Separator = "tab" | "coma" | "punto y coma";

export type ListRow =
  | { row: number; ok: true; details: ConceptInput }
  /** `duplicate`: the row is valid, but that concept is already in the list. */
  | { row: number; ok: false; reason: string; text: string; duplicate?: ConceptInput };

export type PastedList = {
  rows: ListRow[];
  valid: ConceptInput[];
  header: boolean;
  separator: Separator;
};

type FieldKey = "concept" | "unit" | "price" | "category" | "cost";

const ORDER: FieldKey[] = ["concept", "unit", "price", "category", "cost"];

const plan = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Column name → field. Cost is checked before price ("precio de costo" is cost). */
function headerField(cell: string): FieldKey | null {
  const t = plan(cell);
  if (!t) return null;
  if (/\bcosto\b|\bcompra\b/.test(t)) return "cost";
  if (/\bprecio\b|\bventa\b|\bimporte\b|\btarifa\b|^p ?u$|\bmonto\b/.test(t)) return "price";
  if (/\bunidad\b|^u ?m$|^um$|^u$|\bmedida\b/.test(t)) return "unit";
  if (/\bcategoria\b|\boficio\b|\brubro\b|\btipo\b|\bfamilia\b|\bgrupo\b/.test(t)) return "category";
  if (/\bconcepto\b|\bdescripcion\b|\bnombre\b|\bservicio\b|\bproducto\b|\btrabajo\b|\bpartida\b/.test(t)) return "concept";
  return null;
}

function detectSeparator(lines: string[]): Separator {
  if (lines.some((l) => l.includes("\t"))) return "tab";
  const sample = lines.slice(0, 10).join("\n");
  const outside = sample.replace(/"[^"]*"/g, "");
  const pc = (outside.match(/;/g) ?? []).length;
  const c = (outside.match(/,/g) ?? []).length;
  return pc > 0 && pc >= c / 2 ? "punto y coma" : "coma";
}

/** Splits a line respecting double quotes ("Tubo 1/2"", con coma"). */
function cells(line: string, sep: Separator): string[] {
  if (sep === "tab") return line.split("\t").map((c) => c.trim().replace(/^"(.*)"$/s, "$1").replace(/""/g, '"'));
  const delim = sep === "coma" ? "," : ";";
  const out: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        quoted = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"' && cur.trim() === "") {
      quoted = true;
      cur = "";
    } else if (ch === delim) {
      out.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

export function parsePastedList(
  text: string,
  opts: { existing?: readonly { concept: string; category: string }[] } = {}
): PastedList {
  const lines = (text ?? "")
    .slice(0, CATALOG_LIMITS.maxImportText)
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((l, i) => ({ l, n: i + 1 }))
    .filter(({ l }) => l.trim() !== "");
  const separator = detectSeparator(lines.map(({ l }) => l));
  const table = lines.map(({ l, n }) => ({ n, c: cells(l, separator), l }));

  // Header: the first row names at least two known columns and has no amounts.
  let columns: Partial<Record<FieldKey, number>> = {};
  let header = false;
  if (table.length) {
    const first = table[0].c;
    const fields = first.map(headerField);
    const known = fields.filter(Boolean).length;
    const hasAmount = first.some((c) => /\d/.test(c) && parseAmount(c) !== null);
    if (known >= 2 && !hasAmount && fields.includes("concept")) {
      header = true;
      fields.forEach((field, i) => {
        if (field && columns[field] === undefined) columns[field] = i;
      });
    }
  }
  if (!header) columns = Object.fromEntries(ORDER.map((c, i) => [c, i]));

  const existing = new Set(
    (opts.existing ?? []).map((e) => `${categoryKey(e.category)}|${plan(e.concept)}`)
  );
  const seenItems = new Set<string>();
  const rows: ListRow[] = [];
  const valid: ConceptInput[] = [];
  const body = header ? table.slice(1) : table;

  for (const [i, { n, c, l }] of body.entries()) {
    const text = l.trim().slice(0, 200);
    if (i >= CATALOG_LIMITS.maxImportRows) {
      rows.push({ row: n, ok: false, reason: `Pasa del máximo de ${CATALOG_LIMITS.maxImportRows} filas por importación.`, text });
      continue;
    }
    const get = (field: FieldKey) => {
      const idx = columns[field];
      return idx === undefined ? "" : (c[idx] ?? "").trim();
    };
    const raw = {
      concept: get("concept"),
      unit: get("unit"),
      price: get("price"),
      category: get("category") || DEFAULT_CATEGORY,
      cost: get("cost") || undefined,
    };
    if (!raw.price) {
      let reason = raw.concept ? "Falta el precio." : "Faltan columnas: concepto, unidad y precio.";
      // A single cell: the columns came separated by spaces, or by something that is not read.
      if (c.length === 1) reason = "No se distinguen las columnas. Sepáralas con coma, punto y coma o tabulador: Codo, pieza, 35.";
      rows.push({ row: n, ok: false, reason, text });
      continue;
    }
    const r = conceptInputSchema.safeParse(raw);
    if (!r.success) {
      rows.push({ row: n, ok: false, reason: r.error.issues[0]?.message ?? "Fila inválida.", text });
      continue;
    }
    const key = `${categoryKey(r.data.category)}|${plan(r.data.concept)}`;
    if (existing.has(key)) {
      rows.push({ row: n, ok: false, reason: `Ya está en tu lista: «${r.data.concept}» en ${r.data.category}.`, text, duplicate: r.data });
      continue;
    }
    if (seenItems.has(key)) {
      rows.push({ row: n, ok: false, reason: "Repetido: ya viene más arriba en lo que pegaste.", text });
      continue;
    }
    seenItems.add(key);
    rows.push({ row: n, ok: true, details: r.data });
    valid.push(r.data);
  }

  return { rows, valid, header, separator };
}
