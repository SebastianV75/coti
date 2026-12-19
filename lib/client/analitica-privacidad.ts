/**
 * Lo que se quita antes de mandar algo a PostHog desde el navegador. Sin dependencias del DOM:
 * se prueba en tests/unit/analitica.test.ts.
 */

// El id de una cotización abre su link público (/pagar/<id>): no sale de Coti.
const RUTA_CON_ID = /(\/(?:cotizacion|pagar|quotes)\/)[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

export const sinIds = (texto: string) => texto.replace(RUTA_CON_ID, "$1:id");

// Cualquier UUID suelto (data-id, key, id de un elemento): en Coti casi siempre es el de una cotización.
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

/** Atributos que repiten texto de la pantalla (nombres de conceptos, totales en las metaetiquetas). */
const CON_TEXTO = new Set(["aria-label", "aria-description", "title", "alt", "content", "download"]);
const CON_URL = new Set(["href", "src", "action", "xlink:href"]);

/**
 * Para la grabación, que oculta texto pero no atributos. Los links que salen de Coti (WhatsApp,
 * correo, teléfono) llevan el número y el mensaje con los montos: se tapan enteros.
 */
export function ocultarAtributo(nombre: string, valor: string, origen: string): string {
  if (CON_TEXTO.has(nombre)) return "*";
  if (!CON_URL.has(nombre)) return valor.replace(UUID, ":id");
  try {
    return new URL(valor, origen).origin === origen ? sinIds(valor) : "*";
  } catch {
    return "*";
  }
}

/** Quita el título de la página (lleva el nombre del cliente) y los ids de cualquier URL. */
export function limpiarPropiedades<T>(valor: T): T {
  if (typeof valor === "string") return sinIds(valor) as T;
  if (Array.isArray(valor)) return valor.map(limpiarPropiedades) as T;
  if (!valor || Object.getPrototypeOf(valor) !== Object.prototype) return valor;
  return Object.fromEntries(
    Object.entries(valor)
      .filter(([clave]) => !/title$/i.test(clave))
      // Los mapas de calor usan la URL como clave.
      .map(([clave, v]) => [sinIds(clave), clave === "$snapshot_data" ? limpiarGrabacion(v) : limpiarPropiedades(v)])
  ) as T;
}

/**
 * La grabación ya viene oculta, pero sus eventos sin comprimir llevan la URL cruda: el meta
 * (`data.href`) y los eventos propios del SDK. Los comprimidos (`cv`) son el DOM ya oculto.
 */
function limpiarGrabacion<T>(eventos: T): T {
  if (!Array.isArray(eventos)) return eventos;
  return eventos.map((e) => (e && typeof e === "object" && !("cv" in e) ? limpiarPropiedades(e) : e)) as T;
}
