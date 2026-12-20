import type { PriceEntry } from "./types";

/**
 * Example list, with market prices from Guadalajara (Jul-Dec 2026). Used by demo
 * mode (its rules name these concepts), the evals and the tests. Each business quotes with
 * its own, which it loads in /bienvenida and changes in /precios (see lib/catalog-store.ts).
 * The costs are examples (profit of 30 to 45 % of the price) so each quote shows the estimated
 * profit. They never reach the client (`forClient` and `noCosts` in lib/profit.ts) or the model
 * (`catalogContext` in lib/ai.ts only sends id, category, concept and unit).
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

/** Trades from the first versions. Old quotes store these slugs in `job.trade`. */
export const TRADE_LABEL: Record<string, string> = {
  impermeabilizacion: "Impermeabilización",
  pintura: "Pintura",
  plomeria: "Plomería",
  electricidad: "Electricidad",
  albanileria: "Albañilería",
};

/**
 * Key to compare categories regardless of accents, case or spaces:
 * "Impermeabilización" and "impermeabilizacion" give the same key (the one of the old trades).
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

/** Text to display a quote's trade: old slugs with their label; anything else as is. */
export function tradeLabel(trade: string): string {
  return TRADE_LABEL[trade] || trade;
}

/** Categories of a catalog, without repeats and in the order they appear. */
export function categoriesOf(catalog: readonly PriceEntry[]): string[] {
  const seen = new Map<string, string>();
  for (const p of catalog) {
    const k = categoryKey(p.category);
    if (k && !seen.has(k)) seen.set(k, p.category);
  }
  return [...seen.values()];
}
