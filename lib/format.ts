const DASH = "—";

function toDate(iso: string): Date | null {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Los formateadores se crean una sola vez: crear uno cuesta unas 50 veces más que usarlo
 * (22–48 µs contra 0,4–0,8 µs), y el tablero y el PDF formatean cientos de importes y fechas.
 */
const PESOS = new Intl.NumberFormat("es-MX", {
  style: "currency",
  currency: "MXN",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});
const PESOS_CENTS = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", minimumFractionDigits: 2 });
const THOUSANDS = new Intl.NumberFormat("es-MX", { maximumFractionDigits: 1 });
const QUANTITY = new Intl.NumberFormat("es-MX", { maximumFractionDigits: 2 });

export function money(n: number, compact = false): string {
  if (!Number.isFinite(n)) return DASH;
  if (compact && Math.abs(n) >= 1000) return `$${THOUSANDS.format(n / 1000)}k`;
  return PESOS.format(n);
}

export function money2(n: number): string {
  if (!Number.isFinite(n)) return DASH;
  return PESOS_CENTS.format(n);
}

/** Cantidad para leerla: miles con coma y hasta dos decimales. */
export function number(n: number): string {
  if (!Number.isFinite(n)) return DASH;
  return QUANTITY.format(n);
}

/** Redondeo a centavos: la única forma en que la app redondea importes y cantidades. */
export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Unidad en plural cuando la cantidad no es 1: "20 servicios", "3 puntos".
 * Las abreviaturas (m², ml, kg, pza) no cambian.
 */
const ABBREVIATIONS = new Set(["pza", "pzas", "lt", "lts", "gal", "hr", "hrs", "cm", "mm", "km", "kg", "ml", "ton"]);
export function unitPlural(quantity: number, unit: string): string {
  const u = (unit ?? "").trim();
  if (quantity === 1 || !/^[a-záéíóúñ]{3,}$/i.test(u) || ABBREVIATIONS.has(u.toLowerCase())) return u;
  if (/[aeiouáéó]$/i.test(u)) return `${u}s`;
  if (/[dlnrj]$/i.test(u)) return `${u}es`;
  return u;
}

/**
 * Teléfono mexicano para leerlo: "5213318425590" -> "33 1842 5590".
 * Si no es un número de 10 dígitos (con o sin lada 52 / 521) se deja como llegó.
 */
export function mxPhone(raw: string): string {
  let d = (raw ?? "").replace(/\D/g, "");
  if (d.length === 13 && d.startsWith("521")) d = d.slice(3);
  else if (d.length === 12 && d.startsWith("52")) d = d.slice(2);
  if (d.length !== 10) return (raw ?? "").trim();
  return /^(33|55|81)/.test(d) ? `${d.slice(0, 2)} ${d.slice(2, 6)} ${d.slice(6)}` : `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}`;
}

/** Los mismos textos en la página, el PDF y el cobro. */
export const TEXT = {
  balance: "Saldo al terminar el trabajo",
  noDate: "por definir",
  noAddress: "Dirección por confirmar",
} as const;

/** Las fechas se muestran en hora de México, aunque el servidor corra en UTC. */
const TZ = "America/Mexico_City";
const SHORT_DATE = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", timeZone: TZ });
const LONG_DATE = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "long", year: "numeric", timeZone: TZ });

export function shortDate(iso: string): string {
  const d = toDate(iso);
  return d ? SHORT_DATE.format(d) : DASH;
}

export function longDate(iso: string): string {
  const d = toDate(iso);
  return d ? LONG_DATE.format(d) : DASH;
}

export function relative(iso: string): string {
  const d = toDate(iso);
  if (!d) return DASH;
  const diff = Date.now() - d.getTime();
  const days = Math.floor(diff / 86400000);
  if (days <= 0) return "hoy";
  if (days === 1) return "ayer";
  if (days < 7) return `hace ${days} días`;
  if (days < 30) return `hace ${Math.floor(days / 7)} sem`;
  return `hace ${Math.floor(days / 30)} meses`;
}

const SOURCE_TEXT = {
  note: "de la nota",
  photo: "de la foto",
  estimate: "estimado, confirmar en la visita",
} as const;

/**
 * Línea discreta bajo un concepto: cómo se sacó la cantidad y de dónde.
 * "8 × 12 = 96 m² · de la foto", "estimado, confirmar en la visita". Null si no hay nada que decir.
 * Lo dicho en la nota sin cálculo no se anota: es lo esperado y solo haría ruido.
 */
export function calculationText(it: {
  calculation?: string;
  source?: "note" | "photo" | "estimate";
  conversion?: string;
}): string | null {
  const parts: string[] = [];
  if (it.calculation) parts.push(it.calculation);
  if (it.conversion) parts.push(it.conversion);
  if (it.source && (it.source !== "note" || it.calculation)) parts.push(SOURCE_TEXT[it.source]);
  return parts.length ? parts.join(" · ") : null;
}
