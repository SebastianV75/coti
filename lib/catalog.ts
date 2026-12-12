import type { PriceEntry } from "./types";

/**
 * "Mis precios": lista que Coti usa para cotizar. Cada negocio carga la suya desde
 * /precios (se guarda en `catalog.json`, ver lib/catalog-store.ts). Esta es la lista con
 * la que arranca la app: precios de mercado de Guadalajara (jul-dic 2026) para la demo.
 * Los costos son de ejemplo (margen de 30 a 45 %) para que cada cotización muestre la ganancia
 * estimada. Nunca llegan al cliente (`paraCliente` en lib/ganancia.ts) ni al modelo
 * (`catalogContext` en lib/ai.ts solo manda id, categoría, concepto y unidad).
 */
export const CATALOG: PriceEntry[] = [
  { id: "imp-limpieza", categoria: "Impermeabilización", concepto: "Limpieza y preparación de superficie", unidad: "m²", precio: 35, costo: 22 },
  { id: "imp-grietas", categoria: "Impermeabilización", concepto: "Sellado de grietas y fisuras", unidad: "ml", precio: 180, costo: 110 },
  { id: "imp-acrilico-5", categoria: "Impermeabilización", concepto: "Impermeabilizante acrílico 5 años (3 capas)", unidad: "m²", precio: 210, costo: 135 },
  { id: "imp-refuerzo-tinaco", categoria: "Impermeabilización", concepto: "Refuerzo en zona de tinaco o bajada", unidad: "servicio", precio: 1450, costo: 880 },
  { id: "imp-prefabricado-10", categoria: "Impermeabilización", concepto: "Impermeabilizante prefabricado 10 años", unidad: "m²", precio: 265, costo: 175 },
  { id: "pin-vinilica", categoria: "Pintura", concepto: "Pintura vinílica interior (2 manos)", unidad: "m²", precio: 95, costo: 58 },
  { id: "pin-resane", categoria: "Pintura", concepto: "Resane y plastecido de muros", unidad: "m²", precio: 120, costo: 72 },
  { id: "pin-esmalte-herreria", categoria: "Pintura", concepto: "Pintura de esmalte en herrería", unidad: "m²", precio: 150, costo: 95 },
  { id: "plo-visita", categoria: "Plomería", concepto: "Visita y diagnóstico", unidad: "servicio", precio: 450, costo: 260 },
  { id: "plo-llave", categoria: "Plomería", concepto: "Cambio de llave o mezcladora", unidad: "servicio", precio: 850, costo: 520 },
  { id: "plo-fuga-muro", categoria: "Plomería", concepto: "Reparación de fuga en muro", unidad: "servicio", precio: 1650, costo: 1050 },
  { id: "ele-contacto", categoria: "Electricidad", concepto: "Salida nueva de contacto", unidad: "punto", precio: 780, costo: 470 },
  { id: "ele-centro-carga", categoria: "Electricidad", concepto: "Cambio de centro de carga", unidad: "servicio", precio: 2800, costo: 1850 },
  { id: "alb-muro-block", categoria: "Albañilería", concepto: "Muro de block (12 cm)", unidad: "m²", precio: 620, costo: 420 },
  { id: "alb-firme", categoria: "Albañilería", concepto: "Firme de concreto de 10 cm", unidad: "m²", precio: 540, costo: 360 },
];

/** Ids de los conceptos sembrados: en la demo pública no se editan ni se borran. */
export const SEED_CONCEPT_IDS: ReadonlySet<string> = new Set(CATALOG.map((p) => p.id));

export function isSeedConcept(id: string): boolean {
  return SEED_CONCEPT_IDS.has(id);
}

/** Oficios de las primeras versiones. Las cotizaciones viejas guardan estos slugs en `trabajo.oficio`. */
export const OFICIOS = [
  "impermeabilizacion",
  "pintura",
  "plomeria",
  "electricidad",
  "albanileria",
] as const;

export const OFICIO_LABEL: Record<string, string> = {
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
export function categoriaKey(s: string): string {
  return (s ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/ /g, "-");
}

/** Texto para mostrar el oficio de una cotización: los slugs viejos con su etiqueta; lo demás tal cual. */
export function etiquetaOficio(oficio: string): string {
  return OFICIO_LABEL[oficio] || oficio;
}

/** Categorías de un catálogo, sin repetir y en el orden en que aparecen. */
export function categoriasDe(catalog: readonly PriceEntry[]): string[] {
  const seen = new Map<string, string>();
  for (const p of catalog) {
    const k = categoriaKey(p.categoria);
    if (k && !seen.has(k)) seen.set(k, p.categoria);
  }
  return [...seen.values()];
}

/** Busca un concepto por categoría (o slug de oficio viejo) y texto exacto, sin importar mayúsculas. */
export function priceFor(
  oficio: string,
  concepto: string,
  catalog: readonly PriceEntry[] = CATALOG
): PriceEntry | undefined {
  const key = categoriaKey(oficio);
  return catalog.find(
    (p) => categoriaKey(p.categoria) === key && p.concepto.toLowerCase() === concepto.toLowerCase()
  );
}
