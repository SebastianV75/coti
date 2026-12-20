import { categoryKey } from "./catalog";
import type { ConceptInput } from "./catalog-input";
import type { PriceEntry } from "./types";

/**
 * Starter lists per trade for /bienvenida. The prices are for reference, with no market
 * source behind them: the contractor reviews and changes them before saving. They carry no
 * cost because the estimated profit would come from a made-up number.
 *
 * `note` is the /nueva example: it mentions concepts from the same list.
 */
export type Template = {
  trade: string;
  concepts: readonly Pick<ConceptInput, "concept" | "unit" | "price">[];
  note: string;
};

const c = (concept: string, unit: ConceptInput["unit"], price: number) => ({ concept, unit, price });

export const TEMPLATES: readonly Template[] = [
  {
    trade: "Impermeabilización",
    concepts: [
      c("Limpieza y preparación de superficie", "m²", 35),
      c("Sellado de grietas y fisuras", "ml", 180),
      c("Impermeabilizante acrílico 5 años (3 capas)", "m²", 210),
      c("Refuerzo en zona de tinaco o bajada", "servicio", 1450),
      c("Impermeabilizante prefabricado 10 años", "m²", 265),
    ],
    note: "Es para Ricardo Ortega, su celular es 33 1234 5678. La azotea mide 8 por 12, tiene grietas y se filtra junto al tinaco. La quiere para la próxima semana.",
  },
  {
    trade: "Pintura",
    concepts: [
      c("Pintura vinílica interior (2 manos)", "m²", 95),
      c("Pintura vinílica exterior (2 manos)", "m²", 115),
      c("Resane y plastecido de muros", "m²", 120),
      c("Pintura de esmalte en herrería", "m²", 150),
    ],
    note: "Es para Ricardo Ortega, su celular es 33 1234 5678. Son 60 metros de pintura vinílica interior en la sala, con resane en 10 metros. La quiere para el viernes.",
  },
  {
    trade: "Plomería",
    concepts: [
      c("Visita y diagnóstico de plomería", "servicio", 450),
      c("Cambio de llave o mezcladora", "servicio", 850),
      c("Reparación de fuga en muro", "servicio", 1650),
      c("Destape de drenaje", "servicio", 1200),
      c("Instalación de calentador", "servicio", 1800),
    ],
    note: "Es para Ricardo Ortega, su celular es 33 1234 5678. Hay que cambiar 2 mezcladoras y reparar una fuga en el muro del baño. Lo quiere mañana.",
  },
  {
    trade: "Electricidad",
    concepts: [
      c("Salida nueva de contacto", "punto", 780),
      c("Salida nueva de iluminación", "punto", 720),
      c("Instalación de lámpara o ventilador", "pieza", 450),
      c("Cambio de centro de carga", "servicio", 2800),
    ],
    note: "Es para Ricardo Ortega, su celular es 33 1234 5678. Quiere 4 contactos nuevos en la cocina y el cambio del centro de carga. Para la próxima semana.",
  },
  {
    trade: "Albañilería",
    concepts: [
      c("Muro de block (12 cm)", "m²", 620),
      c("Firme de concreto de 10 cm", "m²", 540),
      c("Aplanado de mezcla en muro", "m²", 260),
      c("Demolición de muro", "m²", 220),
      c("Retiro de escombro", "viaje", 1500),
    ],
    note: "Es para Ricardo Ortega, su celular es 33 1234 5678. Es un muro de block de 6 por 2.5 y un firme de concreto de 20 metros. Lo quiere para el lunes.",
  },
  {
    trade: "Climas",
    concepts: [
      c("Instalación de minisplit de 1 tonelada", "servicio", 2800),
      c("Instalación de minisplit de 2 toneladas", "servicio", 3400),
      c("Mantenimiento de minisplit", "servicio", 850),
      c("Recarga de gas refrigerante", "servicio", 1300),
      c("Tubería adicional de cobre", "ml", 380),
    ],
    note: "Es para Ricardo Ortega, su celular es 33 1234 5678. Quiere la instalación de 1 minisplit de 1 tonelada, con 3 metros de tubería adicional de cobre. Para el sábado.",
  },
  {
    trade: "Carpintería",
    concepts: [
      c("Puerta de tambor con instalación", "pieza", 3200),
      c("Clóset de melamina", "m²", 3800),
      c("Cocina integral de melamina", "ml", 5500),
      c("Ajuste o cambio de bisagras", "pieza", 250),
    ],
    note: "Es para Ricardo Ortega, su celular es 33 1234 5678. Es un clóset de melamina de 2 por 2.4 metros y 2 puertas de tambor con instalación. Para fin de mes.",
  },
  {
    trade: "Herrería",
    concepts: [
      c("Protección para ventana", "m²", 1600),
      c("Portón de herrería", "m²", 2900),
      c("Barandal", "ml", 1500),
      c("Reparación con soldadura", "servicio", 700),
    ],
    note: "Es para Ricardo Ortega, su celular es 33 1234 5678. Quiere un portón de herrería de 3 por 2.2 y 4 metros de barandal. Para la próxima semana.",
  },
  {
    trade: "Tablaroca",
    concepts: [
      c("Muro de tablaroca a dos caras", "m²", 480),
      c("Plafón corrido de tablaroca", "m²", 420),
      c("Cajillo de tablaroca", "ml", 320),
      c("Reparación de hueco en tablaroca", "servicio", 650),
    ],
    note: "Es para Ricardo Ortega, su celular es 33 1234 5678. Son 18 metros de plafón corrido de tablaroca y 6 metros de cajillo. Para el jueves.",
  },
  {
    trade: "Pisos",
    concepts: [
      c("Colocación de piso cerámico o porcelanato", "m²", 280),
      c("Retiro de piso existente", "m²", 130),
      c("Colocación de piso laminado", "m²", 190),
      c("Colocación de zoclo", "ml", 70),
    ],
    note: "Es para Ricardo Ortega, su celular es 33 1234 5678. Hay que hacer el retiro de piso de 24 metros y la colocación de piso cerámico en los mismos 24. Para la próxima semana.",
  },
  {
    trade: "Cancelería",
    concepts: [
      c("Ventana corrediza de aluminio con vidrio", "m²", 2300),
      c("Cancel de baño de vidrio templado", "m²", 2600),
      c("Cambio de vidrio", "m²", 750),
      c("Mosquitero", "pieza", 550),
    ],
    note: "Es para Ricardo Ortega, su celular es 33 1234 5678. Quiere un cancel de baño de 1.5 por 2 y 3 mosquiteros. Para el viernes.",
  },
  {
    trade: "Jardinería",
    concepts: [
      c("Mantenimiento de jardín", "m²", 18),
      c("Pasto en rollo con colocación", "m²", 130),
      c("Poda de árbol", "pieza", 1100),
      c("Sistema de riego por aspersión", "punto", 650),
    ],
    note: "Es para Ricardo Ortega, su celular es 33 1234 5678. Son 40 metros de pasto en rollo con colocación y la poda de 2 árboles. Para el sábado.",
  },
  {
    trade: "Limpieza",
    concepts: [
      c("Limpieza profunda de casa u oficina", "m²", 35),
      c("Limpieza fina después de obra", "m²", 48),
      c("Lavado de sala o colchón", "pieza", 750),
      c("Limpieza de vidrios", "m²", 30),
    ],
    note: "Es para Ricardo Ortega, su celular es 33 1234 5678. Es una limpieza profunda de un departamento de 80 metros y el lavado de 1 sala. Para mañana.",
  },
];

export type NewQuoteExample = {
  note: string;
  /** Sample photo and voice: only the flat roof has them. */
  withMedia: boolean;
};

/**
 * Example for /nueva that can actually be quoted with the business's prices: if the example
 * talked about another trade, the first quote would come out empty. Without prices there is no example.
 */
export function exampleFor(catalog: readonly Pick<PriceEntry, "category" | "concept" | "unit">[]): NewQuoteExample | null {
  const keys = new Set(catalog.map((p) => categoryKey(p.category)));
  const template = TEMPLATES.find(
    (p) =>
      keys.has(categoryKey(p.trade)) &&
      p.concepts.some((x) => catalog.some((y) => categoryKey(y.concept) === categoryKey(x.concept)))
  );
  if (template) return { note: template.note, withMedia: template.trade === "Impermeabilización" };
  const firstItem = catalog[0];
  if (!firstItem) return null;
  return {
    note: `Es para Ricardo Ortega, su celular es 33 1234 5678. Necesita 2 de ${firstItem.concept} (${firstItem.unit}). Lo quiere para la próxima semana.`,
    withMedia: false,
  };
}
