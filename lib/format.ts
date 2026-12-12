const DASH = "—";

function toDate(iso: string): Date | null {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function money(n: number, compact = false): string {
  if (!Number.isFinite(n)) return DASH;
  if (compact && Math.abs(n) >= 1000) {
    return `$${(n / 1000).toLocaleString("es-MX", { maximumFractionDigits: 1 })}k`;
  }
  return new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(n);
}

export function money2(n: number): string {
  if (!Number.isFinite(n)) return DASH;
  return new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
    minimumFractionDigits: 2,
  }).format(n);
}

/** Las fechas se muestran en hora de México, aunque el servidor corra en UTC. */
const TZ = "America/Mexico_City";

export function shortDate(iso: string): string {
  const d = toDate(iso);
  if (!d) return DASH;
  return new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", timeZone: TZ }).format(d);
}

export function longDate(iso: string): string {
  const d = toDate(iso);
  if (!d) return DASH;
  return new Intl.DateTimeFormat("es-MX", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: TZ,
  }).format(d);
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

export function inDays(iso: string): number {
  const d = toDate(iso);
  if (!d) return 0;
  return Math.ceil((d.getTime() - Date.now()) / 86400000);
}

const FUENTE_TEXTO = {
  nota: "de la nota",
  foto: "de la foto",
  estimado: "estimado, confirmar en la visita",
} as const;

/**
 * Línea discreta bajo un concepto: cómo se sacó la cantidad y de dónde.
 * "8 × 12 = 96 m² · de la foto", "estimado, confirmar en la visita". Null si no hay nada que decir.
 * Lo dicho en la nota sin cálculo no se anota: es lo esperado y solo haría ruido.
 */
export function calculoTexto(it: {
  calculo?: string;
  fuente?: "nota" | "foto" | "estimado";
  conversion?: string;
}): string | null {
  const partes: string[] = [];
  if (it.calculo) partes.push(it.calculo);
  if (it.conversion) partes.push(it.conversion);
  if (it.fuente && (it.fuente !== "nota" || it.calculo)) partes.push(FUENTE_TEXTO[it.fuente]);
  return partes.length ? partes.join(" · ") : null;
}
