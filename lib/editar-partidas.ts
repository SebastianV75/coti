import { AppError } from "./errors";
import { calcularTotales, limiteCantidad, norm, totalPartida } from "./pricing";
import { unidadPlural } from "./format";
import type { PartidaEditada } from "./schemas";
import type { LineItem, PriceEntry, Quote } from "./types";

/**
 * El dueño corrige las partidas que armó Coti: cambia cantidades, quita partidas o agrega
 * conceptos de Mis precios. Los precios nunca vienen del navegador: lo que ya estaba conserva
 * su precio y su costo guardados; lo agregado toma los del catálogo vigente. Los totales
 * salen de `calcularTotales`, la misma cuenta que usa el agente.
 */

/** Estados en los que todavía se pueden corregir las partidas. */
export const ESTADOS_EDITABLES: readonly Quote["status"][] = ["borrador", "enviada"];

export function partidasEditables(status: Quote["status"]): boolean {
  return ESTADOS_EDITABLES.includes(status);
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const fmt = (n: number) => n.toLocaleString("es-MX", { maximumFractionDigits: 2 });

function revisarCantidad(cantidad: number, descripcion: string, unidad: string): number {
  const c = round2(cantidad);
  const limite = limiteCantidad(unidad);
  if (c > limite) {
    throw new AppError(`La cantidad de «${descripcion}» no puede pasar de ${fmt(limite)} ${unidadPlural(limite, unidad)}.`, 400);
  }
  return c;
}

/**
 * Frases de `faltantes` que pedían la cantidad de un concepto. Las escribe lib/pricing.ts
 * siempre con el nombre del concepto entre comillas, así se emparejan sin adivinar.
 */
const PIDE_CANTIDAD = [
  "Falta la cantidad de ",
  "Revisar ",
  "Cantidad fuera de lo normal en ",
  "Confirmar en la visita: ",
];
const SIN_CONCEPTOS = "No encontré conceptos de tu catálogo para este trabajo";

/**
 * Quita los faltantes resueltos: los que pedían la cantidad de un concepto que el dueño
 * acaba de poner (agregado o con cantidad cambiada) y el aviso de "sin conceptos" si ya hay
 * partidas. Los demás se quedan: sin un emparejamiento seguro no se borra nada.
 */
export function quitarFaltantesResueltos(
  faltantes: readonly string[] | undefined,
  resueltos: readonly string[],
  hayPartidas: boolean
): string[] {
  return (faltantes ?? []).filter((f) => {
    if (hayPartidas && f.startsWith(SIN_CONCEPTOS)) return false;
    return !resueltos.some((d) => PIDE_CANTIDAD.some((p) => f.startsWith(p)) && f.includes(`"${d}"`));
  });
}

/** Cantidad que Coti puede preguntar: un faltante "Falta la cantidad de" con su concepto de Mis precios. */
export type PreguntaCantidad = {
  /** La frase de `faltantes` que esta pregunta resuelve. */
  faltante: string;
  conceptoId: string;
  concepto: string;
  unidad: string;
  /** Tope de la unidad (ver limiteCantidad); null si no tiene. */
  limite: number | null;
};

const FALTA_CANTIDAD = /^Falta la cantidad de "(.+)" \((.+)\): medir en la visita\.$/;

/**
 * Faltantes de cantidad que se pueden preguntar: los que nombran un concepto que sigue en
 * Mis precios y que todavía no es partida. Los demás se quedan en la lista de la visita.
 */
export function preguntasDeCantidad(
  faltantes: readonly string[] | undefined,
  catalog: readonly Pick<PriceEntry, "id" | "concepto" | "unidad">[],
  items: readonly Pick<LineItem, "descripcion">[]
): PreguntaCantidad[] {
  const enCotizacion = new Set(items.map((it) => norm(it.descripcion)));
  const vistos = new Set<string>();
  const out: PreguntaCantidad[] = [];
  for (const f of faltantes ?? []) {
    const m = FALTA_CANTIDAD.exec(f);
    if (!m) continue;
    const entry = catalog.find((e) => e.concepto === m[1] && e.unidad === m[2]);
    if (!entry || vistos.has(entry.id) || enCotizacion.has(norm(entry.concepto))) continue;
    vistos.add(entry.id);
    const limite = limiteCantidad(entry.unidad);
    out.push({
      faltante: f,
      conceptoId: entry.id,
      concepto: entry.concepto,
      unidad: entry.unidad,
      limite: Number.isFinite(limite) ? limite : null,
    });
  }
  return out;
}

export type PartidasEditadas = Pick<Quote, "items" | "subtotal" | "iva" | "total" | "anticipo" | "faltantes">;

/**
 * Aplica la edición a una cotización y devuelve lo que cambia. Lanza AppError 400 si una
 * partida o un concepto no existe, si se repite o si una cantidad rebasa el tope de su unidad.
 * No revisa el estado: eso lo hace quien guarda (ver editarPartidas en lib/db.ts).
 */
export function aplicarPartidas(
  quote: Pick<Quote, "items" | "faltantes">,
  partidas: readonly PartidaEditada[],
  catalog: readonly PriceEntry[]
): PartidasEditadas {
  const items: LineItem[] = [];
  const resueltos: string[] = [];
  const usadas = new Set<number>();
  const agregados = new Set<string>();

  for (const p of partidas) {
    if (p.partida !== undefined) {
      const prev = quote.items[p.partida];
      if (!prev) throw new AppError("Esa partida ya no está en la cotización. Recarga la página.", 400);
      if (usadas.has(p.partida)) throw new AppError(`«${prev.descripcion}» viene dos veces.`, 400);
      usadas.add(p.partida);
      const cantidad = revisarCantidad(p.cantidad, prev.descripcion, prev.unidad);
      if (cantidad === prev.cantidad) {
        items.push(prev);
        continue;
      }
      // La cantidad la puso el dueño: el cálculo, la fuente y la conversión de Coti ya no aplican.
      const nueva: LineItem = { ...prev, cantidad, total: totalPartida(cantidad, prev.precioUnitario) };
      delete nueva.calculo;
      delete nueva.fuente;
      delete nueva.conversion;
      items.push(nueva);
      resueltos.push(prev.descripcion);
      continue;
    }

    const entry = catalog.find((e) => e.id === p.conceptoId);
    if (!entry) throw new AppError("Ese concepto ya no está en Mis precios. Recarga la página.", 400);
    if (agregados.has(entry.id)) throw new AppError(`«${entry.concepto}» viene dos veces.`, 400);
    agregados.add(entry.id);
    const cantidad = revisarCantidad(p.cantidad, entry.concepto, entry.unidad);
    items.push({
      descripcion: entry.concepto,
      cantidad,
      unidad: entry.unidad,
      precioUnitario: entry.precio,
      total: totalPartida(cantidad, entry.precio),
      // Copia del costo, igual que al cotizar: la ganancia de esta cotización no se mueve después.
      ...(typeof entry.costo === "number" && Number.isFinite(entry.costo) ? { costoUnitario: entry.costo } : {}),
    });
    resueltos.push(entry.concepto);
  }

  // Un concepto agregado que ya era partida se duplicaría: se corrige la cantidad de la que ya está.
  const vistos = new Set<string>();
  for (const it of items) {
    const k = norm(it.descripcion);
    if (vistos.has(k)) throw new AppError(`«${it.descripcion}» ya está en la cotización: cambia su cantidad.`, 400);
    vistos.add(k);
  }

  const faltantes = quitarFaltantesResueltos(quote.faltantes, resueltos, items.length > 0);
  return { items, ...calcularTotales(items), faltantes };
}
