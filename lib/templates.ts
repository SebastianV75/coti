import { categoryKey } from "./catalog";
import type { ConceptInput } from "./catalog-input";
import type { PriceEntry } from "./types";

/**
 * Starter lists per trade for /bienvenida. They are examples: the contractor reviews and changes
 * them before saving. Every price has the public `source` it was checked against (issue #23,
 * December 2026); a price without one does not belong here. They carry no cost because the
 * estimated profit would come from a made-up number.
 *
 * `note` is the /nueva example: it mentions concepts from the same list.
 */
export type Template = {
  trade: string;
  concepts: readonly (Pick<ConceptInput, "concept" | "unit" | "price"> & { source: string })[];
  note: string;
};

const c = (concept: string, unit: ConceptInput["unit"], price: number, source: string) => ({ concept, unit, price, source });

const habitissimo = (page: string) => `https://www.habitissimo.com.mx/presupuesto/${page}`;
const soytutti = (page: string) => `https://soytutti.com/mx/guias/${page}`;
/** Public-works unit prices of Mexico City, November 2026, with indirect costs. */
const TABULATOR =
  "https://obras.cdmx.gob.mx/storage/app/media/Tabulador%20de%20precios%20unitarios%20noviembre%202026/tabulador-general-de-precios-unitarios-del-gobierno-de-la-ciudad-de-mexico-actualizacion-de-noviembre-2026.pdf";
const PROFECO =
  "https://www.gob.mx/cms/uploads/attachment/file/831746/Sondeo_telefonico_sobre_el_servicio_de_impermeabilizacion_de_losa_en_casa_habitacion.pdf";
const IRONWORK = "https://herreria.icu/herreria-residencial-ecatepec/";

export const TEMPLATES: readonly Template[] = [
  {
    trade: "Impermeabilización",
    concepts: [
      c("Sellado de grietas y fisuras", "ml", 180, TABULATOR),
      c("Impermeabilizante acrílico 5 años (3 capas)", "m²", 210, PROFECO),
      c("Impermeabilizante prefabricado de 3 mm", "m²", 339, TABULATOR),
    ],
    note: "Es para Ricardo Ortega, su celular es 33 1234 5678. La azotea mide 8 por 12, tiene grietas y se filtra junto al tinaco. La quiere para la próxima semana.",
  },
  {
    trade: "Pintura",
    concepts: [
      c("Pintura vinílica interior (2 manos)", "m²", 95, habitissimo("pintores")),
      c("Pintura vinílica exterior (2 manos)", "m²", 115, TABULATOR),
      c("Pintura de esmalte en herrería", "m²", 150, TABULATOR),
    ],
    note: "Es para Ricardo Ortega, su celular es 33 1234 5678. Son 60 metros de pintura vinílica interior en la sala. La quiere para el viernes.",
  },
  {
    trade: "Plomería",
    concepts: [
      c("Visita y diagnóstico de plomería", "servicio", 300, soytutti("cuanto-cobra-plomero")),
      c("Cambio de llave o mezcladora", "pieza", 600, soytutti("cuanto-cobra-plomero")),
      c("Reparación de fuga en muro", "servicio", 1650, habitissimo("plomeros")),
      c("Destape de drenaje", "servicio", 1200, soytutti("cuanto-cobra-plomero")),
      c("Instalación de calentador", "servicio", 1500, soytutti("cuanto-cobra-plomero")),
    ],
    note: "Es para Ricardo Ortega, su celular es 33 1234 5678. Hay que cambiar 2 mezcladoras y reparar una fuga en el muro del baño. Lo quiere mañana.",
  },
  {
    trade: "Electricidad",
    concepts: [
      c("Salida nueva de contacto", "punto", 700, soytutti("cuanto-cobra-electricista")),
      c("Salida nueva de iluminación", "punto", 700, soytutti("cuanto-cobra-electricista")),
      c("Instalación de lámpara o ventilador", "pieza", 450, soytutti("cuanto-cobra-electricista")),
      c("Cambio de centro de carga", "servicio", 2800, soytutti("cuanto-cobra-electricista")),
    ],
    note: "Es para Ricardo Ortega, su celular es 33 1234 5678. Quiere 4 contactos nuevos en la cocina y el cambio del centro de carga. Para la próxima semana.",
  },
  {
    trade: "Albañilería",
    concepts: [
      c("Muro de block (12 cm)", "m²", 620, TABULATOR),
      c("Firme de concreto de 10 cm", "m²", 443, TABULATOR),
      c("Aplanado de mezcla en muro", "m²", 260, TABULATOR),
    ],
    note: "Es para Ricardo Ortega, su celular es 33 1234 5678. Es un muro de block de 6 por 2.5 y un firme de concreto de 20 metros. Lo quiere para el lunes.",
  },
  {
    trade: "Climas",
    concepts: [
      c("Instalación de minisplit de 1 tonelada", "servicio", 2800, "https://grupoaer.com/instalacion-de-minisplit-precio/"),
      c("Mantenimiento de minisplit", "servicio", 850, habitissimo("mantenimiento-aire-acondicionado")),
      c("Recarga de gas refrigerante", "servicio", 1300, soytutti("cuanto-cobra-tecnico-aires")),
      c("Tubería adicional de cobre", "ml", 380, "https://images.samsung.com/is/content/samsung/p5/mx/offer/20170401_nosotrosloinstalamos/tabla_precios_extras_03.pdf"),
    ],
    note: "Es para Ricardo Ortega, su celular es 33 1234 5678. Quiere la instalación de 1 minisplit de 1 tonelada, con 3 metros de tubería adicional de cobre. Para el sábado.",
  },
  {
    trade: "Carpintería",
    concepts: [
      c("Puerta a la medida", "pieza", 3305, habitissimo("carpinteros")),
      c("Clóset a la medida", "pieza", 12500, habitissimo("carpinteros")),
      c("Cocina a la medida", "servicio", 14740, habitissimo("carpinteros")),
    ],
    note: "Es para Ricardo Ortega, su celular es 33 1234 5678. Quiere un clóset a la medida y 2 puertas a la medida. Para fin de mes.",
  },
  {
    trade: "Herrería",
    concepts: [
      c("Protección para ventana", "m²", 1600, IRONWORK),
      c("Portón de herrería", "pieza", 8000, soytutti("nota-remision-herrero")),
      c("Barandal", "ml", 1500, IRONWORK),
    ],
    note: "Es para Ricardo Ortega, su celular es 33 1234 5678. Quiere un portón de herrería y 4 metros de barandal. Para la próxima semana.",
  },
  {
    trade: "Tablaroca",
    concepts: [
      c("Muro de tablaroca a dos caras", "m²", 480, TABULATOR),
      c("Plafón corrido de tablaroca", "m²", 420, TABULATOR),
      c("Cajillo de tablaroca", "ml", 320, TABULATOR),
    ],
    note: "Es para Ricardo Ortega, su celular es 33 1234 5678. Son 18 metros de plafón corrido de tablaroca y 6 metros de cajillo. Para el jueves.",
  },
  {
    trade: "Pisos",
    concepts: [
      c("Colocación de piso cerámico o porcelanato", "m²", 280, habitissimo("instalar-piso-de-porcelanato")),
      c("Colocación de zoclo", "ml", 70, TABULATOR),
    ],
    note: "Es para Ricardo Ortega, su celular es 33 1234 5678. Hay que hacer la colocación de piso cerámico en 24 metros. Para la próxima semana.",
  },
  {
    trade: "Cancelería",
    concepts: [
      c("Ventana corrediza de aluminio con vidrio", "m²", 2300, habitissimo("canceleria-aluminio")),
      c("Cancel de baño de vidrio templado", "pieza", 4000, "https://starhouse.mx/cuanto-cuesta-poner-un-cancel-de-bano/"),
      c("Cambio de vidrio", "m²", 750, habitissimo("instalar-vidrios")),
      c("Mosquitero corredizo", "m²", 550, "https://manoexperta.com/guias/cancelero/diferencia-mosquiteros-fijos-corredizos"),
    ],
    note: "Es para Ricardo Ortega, su celular es 33 1234 5678. Quiere un cancel de baño de vidrio templado y 3 metros cuadrados de mosquitero corredizo. Para el viernes.",
  },
  {
    trade: "Jardinería",
    concepts: [
      c("Mantenimiento de jardín (mensual)", "servicio", 2200, habitissimo("jardineros")),
      c("Pasto en rollo con colocación", "m²", 89, TABULATOR),
      c("Poda de árbol", "pieza", 1100, TABULATOR),
    ],
    note: "Es para Ricardo Ortega, su celular es 33 1234 5678. Son 40 metros de pasto en rollo con colocación y la poda de 2 árboles. Para el sábado.",
  },
  {
    trade: "Limpieza",
    concepts: [
      c("Limpieza de departamento", "servicio", 1719, habitissimo("limpieza-de-departamento")),
      c("Lavado de colchón", "pieza", 750, "https://corporativolimpio.com/limpieza-de-salas/"),
      c("Limpieza de vidrios", "m²", 30, TABULATOR),
    ],
    note: "Es para Ricardo Ortega, su celular es 33 1234 5678. Es la limpieza de un departamento y el lavado de 1 colchón. Para mañana.",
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
