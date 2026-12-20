import type { PriceEntry } from "./types";

/**
 * Lista de ejemplo, con precios de mercado de Guadalajara (jul-dic 2026). La usan el modo
 * demo (sus reglas nombran estos conceptos), los evals y las pruebas. Cada negocio cotiza con
 * la suya, que carga en /bienvenida y cambia en /precios (ver lib/catalog-store.ts).
 * Los costos son de ejemplo (ganancia de 30 a 45 % del precio) para que cada cotización muestre la ganancia
 * estimada. Nunca llegan al cliente (`paraCliente` y `sinCostos` en lib/ganancia.ts) ni al modelo
 * (`catalogContext` en lib/ai.ts solo manda id, categoría, concepto y unidad).
 */
export const CATALOG: PriceEntry[] = [
  { id: "imp-limpieza", category: "Impermeabilización", concept: "Limpieza y preparación de superficie", unit: "m²", price: 35, cost: 22 },
  { id: "imp-grietas", category: "Impermeabilización", concept: "Sellado de grietas y fisuras", unit: "ml", price: 180, cost: 110 },
  { id: "imp-acrilico-5", category: "Impermeabilización", concept: "Impermeabilizante acrílico 5 años (3 capas)", unit: "m²", price: 210, cost: 135 },
  { id: "imp-refuerzo-tinaco", category: "Impermeabilización", concept: "Refuerzo en zona de tinaco o bajada", unit: "servicio", price: 1450, cost: 880 },
  { id: "imp-prefabricado-10", category: "Impermeabilización", concept: "Impermeabilizante prefabricado 10 años", unit: "m²", price: 265, cost: 175 },
  { id: "pin-vinilica", category: "Pintura", concept: "Pintura vinílica interior (2 manos)", unit: "m²", price: 95, cost: 58 },
  { id: "pin-resane", category: "Pintura", concept: "Resane y plastecido de muros", unit: "m²", price: 120, cost: 72 },
  { id: "pin-esmalte-herreria", category: "Pintura", concept: "Pintura de esmalte en herrería", unit: "m²", price: 150, cost: 95 },
  { id: "plo-visita", category: "Plomería", concept: "Visita y diagnóstico", unit: "servicio", price: 450, cost: 260 },
  { id: "plo-llave", category: "Plomería", concept: "Cambio de llave o mezcladora", unit: "servicio", price: 850, cost: 520 },
  { id: "plo-fuga-muro", category: "Plomería", concept: "Reparación de fuga en muro", unit: "servicio", price: 1650, cost: 1050 },
  { id: "ele-contacto", category: "Electricidad", concept: "Salida nueva de contacto", unit: "punto", price: 780, cost: 470 },
  { id: "ele-centro-carga", category: "Electricidad", concept: "Cambio de centro de carga", unit: "servicio", price: 2800, cost: 1850 },
  { id: "alb-muro-block", category: "Albañilería", concept: "Muro de block (12 cm)", unit: "m²", price: 620, cost: 420 },
  { id: "alb-firme", category: "Albañilería", concept: "Firme de concreto de 10 cm", unit: "m²", price: 540, cost: 360 },
];

/** Oficios de las primeras versiones. Las cotizaciones viejas guardan estos slugs en `trabajo.oficio`. */
export const TRADE_LABEL: Record<string, string> = {
  impermeabilizacion: "Impermeabilización",
  pintura: "Pintura",
  plomeria: "Plomería",
  electricidad: "Electricidad",
  albanileria: "Albañilería",
};

/**
 * Clave para comparar categorías sin importar acentos, mayúsculas ni espacios:
 * "Impermeabilización" y "impermeabilizacion" dan la misma clave (la de los oficios viejos).
 */
export function categoryKey(s: string): string {
  return (s ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/ /g, "-");
}

/** Texto para mostrar el oficio de una cotización: los slugs viejos con su etiqueta; lo demás tal cual. */
export function tradeLabel(trade: string): string {
  return TRADE_LABEL[trade] || trade;
}

/** Categorías de un catálogo, sin repetir y en el orden en que aparecen. */
export function categoriesOf(catalog: readonly PriceEntry[]): string[] {
  const seen = new Map<string, string>();
  for (const p of catalog) {
    const k = categoryKey(p.category);
    if (k && !seen.has(k)) seen.set(k, p.category);
  }
  return [...seen.values()];
}
