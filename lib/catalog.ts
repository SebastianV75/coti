import type { PriceEntry } from "./types";

/**
 * "Mis precios": tabla que Coti usa para cotizar. En producción se aprende de
 * las cotizaciones históricas; aquí viene sembrada con precios de mercado de
 * Guadalajara para el demo (jul-dic 2026) y se puede editar en el panel.
 */
export const CATALOG: PriceEntry[] = [
  { id: "imp-limpieza", oficio: "impermeabilizacion", concepto: "Limpieza y preparación de superficie", unidad: "m²", precio: 35 },
  { id: "imp-grietas", oficio: "impermeabilizacion", concepto: "Sellado de grietas y fisuras", unidad: "ml", precio: 180 },
  { id: "imp-acrilico-5", oficio: "impermeabilizacion", concepto: "Impermeabilizante acrílico 5 años (3 capas)", unidad: "m²", precio: 210 },
  { id: "imp-refuerzo-tinaco", oficio: "impermeabilizacion", concepto: "Refuerzo en zona de tinaco o bajada", unidad: "servicio", precio: 1450 },
  { id: "imp-prefabricado-10", oficio: "impermeabilizacion", concepto: "Impermeabilizante prefabricado 10 años", unidad: "m²", precio: 265 },
  { id: "pin-vinilica", oficio: "pintura", concepto: "Pintura vinílica interior (2 manos)", unidad: "m²", precio: 95 },
  { id: "pin-resane", oficio: "pintura", concepto: "Resane y plastecido de muros", unidad: "m²", precio: 120 },
  { id: "pin-esmalte-herreria", oficio: "pintura", concepto: "Pintura de esmalte en herrería", unidad: "m²", precio: 150 },
  { id: "plo-visita", oficio: "plomeria", concepto: "Visita y diagnóstico", unidad: "servicio", precio: 450 },
  { id: "plo-llave", oficio: "plomeria", concepto: "Cambio de llave o mezcladora", unidad: "servicio", precio: 850 },
  { id: "plo-fuga-muro", oficio: "plomeria", concepto: "Reparación de fuga en muro", unidad: "servicio", precio: 1650 },
  { id: "ele-contacto", oficio: "electricidad", concepto: "Salida nueva de contacto", unidad: "punto", precio: 780 },
  { id: "ele-centro-carga", oficio: "electricidad", concepto: "Cambio de centro de carga", unidad: "servicio", precio: 2800 },
  { id: "alb-muro-block", oficio: "albanileria", concepto: "Muro de block (12 cm)", unidad: "m²", precio: 620 },
  { id: "alb-firme", oficio: "albanileria", concepto: "Firme de concreto de 10 cm", unidad: "m²", precio: 540 },
];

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

export function priceFor(oficio: string, concepto: string): PriceEntry | undefined {
  return CATALOG.find(
    (p) =>
      p.oficio === oficio &&
      p.concepto.toLowerCase() === concepto.toLowerCase()
  );
}
