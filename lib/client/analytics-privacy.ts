/**
 * Lo que se quita antes de mandar algo a PostHog desde el navegador. Sin dependencias del DOM:
 * se prueba en tests/unit/analytics.test.ts.
 */

// El id de una cotización abre su link público (/pagar/<id>): no sale de Coti.
const ROUTE_WITH_ID = /(\/(?:cotizacion|pagar|quotes)\/)[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

export const noIds = (text: string) => text.replace(ROUTE_WITH_ID, "$1:id");

// Cualquier UUID suelto (data-id, key, id de un elemento): en Coti casi siempre es el de una cotización.
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

/** Atributos que repiten texto de la pantalla (nombres de conceptos, totales en las metaetiquetas). */
const WITH_TEXT = new Set(["aria-label", "aria-description", "title", "alt", "content", "download"]);
const WITH_URL = new Set(["href", "src", "action", "xlink:href"]);

/**
 * Para la grabación, que oculta texto pero no atributos. Los links que salen de Coti (WhatsApp,
 * correo, teléfono) llevan el número y el mensaje con los montos: se tapan enteros.
 */
export function hideAttribute(name: string, value: string, origin: string): string {
  if (WITH_TEXT.has(name)) return "*";
  if (!WITH_URL.has(name)) return value.replace(UUID, ":id");
  try {
    return new URL(value, origin).origin === origin ? noIds(value) : "*";
  } catch {
    return "*";
  }
}

/** Quita el título de la página (lleva el nombre del cliente) y los ids de cualquier URL. */
export function cleanProperties<T>(value: T): T {
  if (typeof value === "string") return noIds(value) as T;
  if (Array.isArray(value)) return value.map(cleanProperties) as T;
  if (!value || Object.getPrototypeOf(value) !== Object.prototype) return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !/title$/i.test(key))
      // Los mapas de calor usan la URL como clave.
      .map(([key, v]) => [noIds(key), key === "$snapshot_data" ? clearRecording(v) : cleanProperties(v)])
  ) as T;
}

/**
 * La grabación ya viene oculta, pero sus eventos sin comprimir llevan la URL cruda: el meta
 * (`data.href`) y los eventos propios del SDK. Los comprimidos (`cv`) son el DOM ya oculto.
 */
function clearRecording<T>(events: T): T {
  if (!Array.isArray(events)) return events;
  return events.map((e) => (e && typeof e === "object" && !("cv" in e) ? cleanProperties(e) : e)) as T;
}
