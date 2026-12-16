import { categoriaKey } from "./catalog";
import type { ConceptoInput } from "./catalog-input";
import type { PriceEntry } from "./types";

/**
 * Listas de arranque por oficio para /bienvenida. Los precios son de referencia, sin una
 * fuente de mercado detrás: el contratista los revisa y cambia antes de guardarlos. No llevan
 * costo porque la ganancia estimada saldría de un número inventado.
 *
 * `nota` es el ejemplo de /nueva: menciona conceptos de la misma lista.
 */
export type Plantilla = {
  oficio: string;
  conceptos: readonly Pick<ConceptoInput, "concepto" | "unidad" | "precio">[];
  nota: string;
};

const c = (concepto: string, unidad: ConceptoInput["unidad"], precio: number) => ({ concepto, unidad, precio });

export const PLANTILLAS: readonly Plantilla[] = [
  {
    oficio: "Impermeabilización",
    conceptos: [
      c("Limpieza y preparación de superficie", "m²", 35),
      c("Sellado de grietas y fisuras", "ml", 180),
      c("Impermeabilizante acrílico 5 años (3 capas)", "m²", 210),
      c("Refuerzo en zona de tinaco o bajada", "servicio", 1450),
      c("Impermeabilizante prefabricado 10 años", "m²", 265),
    ],
    nota: "Es para Ricardo Ortega, su celular es 33 1234 5678. La azotea mide 8 por 12, tiene grietas y se filtra junto al tinaco. La quiere para la próxima semana.",
  },
  {
    oficio: "Pintura",
    conceptos: [
      c("Pintura vinílica interior (2 manos)", "m²", 95),
      c("Pintura vinílica exterior (2 manos)", "m²", 115),
      c("Resane y plastecido de muros", "m²", 120),
      c("Pintura de esmalte en herrería", "m²", 150),
    ],
    nota: "Es para Ricardo Ortega, su celular es 33 1234 5678. Son 60 metros de pintura vinílica interior en la sala, con resane en 10 metros. La quiere para el viernes.",
  },
  {
    oficio: "Plomería",
    conceptos: [
      c("Visita y diagnóstico de plomería", "servicio", 450),
      c("Cambio de llave o mezcladora", "servicio", 850),
      c("Reparación de fuga en muro", "servicio", 1650),
      c("Destape de drenaje", "servicio", 1200),
      c("Instalación de calentador", "servicio", 1800),
    ],
    nota: "Es para Ricardo Ortega, su celular es 33 1234 5678. Hay que cambiar 2 mezcladoras y reparar una fuga en el muro del baño. Lo quiere mañana.",
  },
  {
    oficio: "Electricidad",
    conceptos: [
      c("Salida nueva de contacto", "punto", 780),
      c("Salida nueva de iluminación", "punto", 720),
      c("Instalación de lámpara o ventilador", "pieza", 450),
      c("Cambio de centro de carga", "servicio", 2800),
    ],
    nota: "Es para Ricardo Ortega, su celular es 33 1234 5678. Quiere 4 contactos nuevos en la cocina y el cambio del centro de carga. Para la próxima semana.",
  },
  {
    oficio: "Albañilería",
    conceptos: [
      c("Muro de block (12 cm)", "m²", 620),
      c("Firme de concreto de 10 cm", "m²", 540),
      c("Aplanado de mezcla en muro", "m²", 260),
      c("Demolición de muro", "m²", 220),
      c("Retiro de escombro", "viaje", 1500),
    ],
    nota: "Es para Ricardo Ortega, su celular es 33 1234 5678. Es un muro de block de 6 por 2.5 y un firme de concreto de 20 metros. Lo quiere para el lunes.",
  },
  {
    oficio: "Climas",
    conceptos: [
      c("Instalación de minisplit de 1 tonelada", "servicio", 2800),
      c("Instalación de minisplit de 2 toneladas", "servicio", 3400),
      c("Mantenimiento de minisplit", "servicio", 850),
      c("Recarga de gas refrigerante", "servicio", 1300),
      c("Tubería adicional de cobre", "ml", 380),
    ],
    nota: "Es para Ricardo Ortega, su celular es 33 1234 5678. Quiere la instalación de 1 minisplit de 1 tonelada, con 3 metros de tubería adicional de cobre. Para el sábado.",
  },
  {
    oficio: "Carpintería",
    conceptos: [
      c("Puerta de tambor con instalación", "pieza", 3200),
      c("Clóset de melamina", "m²", 3800),
      c("Cocina integral de melamina", "ml", 5500),
      c("Ajuste o cambio de bisagras", "pieza", 250),
    ],
    nota: "Es para Ricardo Ortega, su celular es 33 1234 5678. Es un clóset de melamina de 2 por 2.4 metros y 2 puertas de tambor con instalación. Para fin de mes.",
  },
  {
    oficio: "Herrería",
    conceptos: [
      c("Protección para ventana", "m²", 1600),
      c("Portón de herrería", "m²", 2900),
      c("Barandal", "ml", 1500),
      c("Reparación con soldadura", "servicio", 700),
    ],
    nota: "Es para Ricardo Ortega, su celular es 33 1234 5678. Quiere un portón de herrería de 3 por 2.2 y 4 metros de barandal. Para la próxima semana.",
  },
  {
    oficio: "Tablaroca",
    conceptos: [
      c("Muro de tablaroca a dos caras", "m²", 480),
      c("Plafón corrido de tablaroca", "m²", 420),
      c("Cajillo de tablaroca", "ml", 320),
      c("Reparación de hueco en tablaroca", "servicio", 650),
    ],
    nota: "Es para Ricardo Ortega, su celular es 33 1234 5678. Son 18 metros de plafón corrido de tablaroca y 6 metros de cajillo. Para el jueves.",
  },
  {
    oficio: "Pisos",
    conceptos: [
      c("Colocación de piso cerámico o porcelanato", "m²", 280),
      c("Retiro de piso existente", "m²", 130),
      c("Colocación de piso laminado", "m²", 190),
      c("Colocación de zoclo", "ml", 70),
    ],
    nota: "Es para Ricardo Ortega, su celular es 33 1234 5678. Hay que hacer el retiro de piso de 24 metros y la colocación de piso cerámico en los mismos 24. Para la próxima semana.",
  },
  {
    oficio: "Cancelería",
    conceptos: [
      c("Ventana corrediza de aluminio con vidrio", "m²", 2300),
      c("Cancel de baño de vidrio templado", "m²", 2600),
      c("Cambio de vidrio", "m²", 750),
      c("Mosquitero", "pieza", 550),
    ],
    nota: "Es para Ricardo Ortega, su celular es 33 1234 5678. Quiere un cancel de baño de 1.5 por 2 y 3 mosquiteros. Para el viernes.",
  },
  {
    oficio: "Jardinería",
    conceptos: [
      c("Mantenimiento de jardín", "m²", 18),
      c("Pasto en rollo con colocación", "m²", 130),
      c("Poda de árbol", "pieza", 1100),
      c("Sistema de riego por aspersión", "punto", 650),
    ],
    nota: "Es para Ricardo Ortega, su celular es 33 1234 5678. Son 40 metros de pasto en rollo con colocación y la poda de 2 árboles. Para el sábado.",
  },
  {
    oficio: "Limpieza",
    conceptos: [
      c("Limpieza profunda de casa u oficina", "m²", 35),
      c("Limpieza fina después de obra", "m²", 48),
      c("Lavado de sala o colchón", "pieza", 750),
      c("Limpieza de vidrios", "m²", 30),
    ],
    nota: "Es para Ricardo Ortega, su celular es 33 1234 5678. Es una limpieza profunda de un departamento de 80 metros y el lavado de 1 sala. Para mañana.",
  },
];

export type EjemploNueva = {
  nota: string;
  /** Foto y voz de muestra: solo la azotea las tiene. */
  conMedios: boolean;
};

/**
 * Ejemplo para /nueva que sí se puede cotizar con los precios del negocio: si el ejemplo
 * hablara de otro oficio, la primera cotización saldría vacía. Sin precios no hay ejemplo.
 */
export function ejemploPara(catalogo: readonly Pick<PriceEntry, "categoria" | "concepto" | "unidad">[]): EjemploNueva | null {
  const claves = new Set(catalogo.map((p) => categoriaKey(p.categoria)));
  const plantilla = PLANTILLAS.find(
    (p) =>
      claves.has(categoriaKey(p.oficio)) &&
      p.conceptos.some((x) => catalogo.some((y) => categoriaKey(y.concepto) === categoriaKey(x.concepto)))
  );
  if (plantilla) return { nota: plantilla.nota, conMedios: plantilla.oficio === "Impermeabilización" };
  const primero = catalogo[0];
  if (!primero) return null;
  return {
    nota: `Es para Ricardo Ortega, su celular es 33 1234 5678. Necesita 2 de ${primero.concepto} (${primero.unidad}). Lo quiere para la próxima semana.`,
    conMedios: false,
  };
}
