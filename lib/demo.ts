import { CATALOG, etiquetaOficio } from "./catalog";
import type { AgentRead } from "./ai";
import { canonUnit, conceptoEnTexto, FUERA_DE_CATALOGO, matchByText, norm, raices, type ConceptoLeido } from "./pricing";
import type { PriceEntry } from "./types";
import { MARCA_DEMO } from "./cliente";

/**
 * Modo demo (sin llave de IA). Sin nota devuelve la cotización de ejemplo de siempre.
 * Con nota escrita la lee con reglas simples y deterministas (sin IA): oficio por
 * palabras clave, área ("8 por 12", "unos 90 metros"), cliente y teléfono. Lo que no
 * viene en la nota se anota en faltantes en vez de inventarse. También reconoce en la nota
 * los demás conceptos de Mis precios (por sus palabras).
 *
 * Las reglas y el ejemplo nombran los conceptos con los ids de `CATALOG`. Cada negocio guarda
 * los suyos con otros ids, así que `delNegocio` los busca por nombre en su lista.
 */

const SAMPLE: AgentRead = {
  transcripcion:
    "Es para la señora Laura Mendoza, en Chapalita, Av. Guadalupe 1420. La azotea tiene como 78 metros cuadrados, está blanca pero tiene unas grietas y se está filtrando por la esquina del tinaco. Quiere que quede blanco otra vez y que aguante, para la próxima semana.",
  cliente: {
    nombre: "Laura Mendoza",
    telefono: "5213300000001",
    direccion: "Av. Guadalupe 1420, Col. Chapalita, Guadalajara",
  },
  trabajo: {
    oficio: "impermeabilizacion",
    descripcion: "Impermeabilización de azotea de 78 m² con acabado blanco",
    areaM2: 78,
    notas: "Grietas en dos paños y filtración en la esquina del tinaco.",
    cuando: "Próxima semana",
  },
  conceptos: [
    { id: "imp-limpieza", cantidad: 78, unidad: "m²", fuente: "nota" },
    { id: "imp-grietas", cantidad: 12, unidad: "ml", fuente: "foto" },
    { id: "imp-acrilico-5", cantidad: 78, unidad: "m²", fuente: "nota" },
    { id: "imp-refuerzo-tinaco", cantidad: 1, unidad: "servicio", fuente: "nota" },
  ],
  faltantes: ["Confirmar los metros lineales de grieta en la visita."],
  hallazgos: [
    "Azotea de concreto con impermeabilizante blanco viejo",
    "Grietas largas en dos paños",
    "Mancha de humedad junto al tinaco",
  ],
  mensaje:
    "Hola Laura, gracias por la confianza. Le comparto la cotización de la impermeabilización de la azotea, con limpieza, sellado de grietas y el refuerzo junto al tinaco. Quedo pendiente de cualquier duda.",
};

const plain = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");

/** Palabras que delatan cada oficio; gana el que más aparece. */
const KEYWORDS: Record<string, RegExp> = {
  impermeabilizacion: /impermeab|azotea|gotera|filtra|goteando|techo|losa/g,
  pintura: /pint|fachada|resan|plaste|esmalte|vinilica/g,
  plomeria: /fuga|llave|mezcladora|tuberia|plomer|drenaje|wc|excusado|lavabo/g,
  electricidad: /contacto|apagador|centro de carga|electric|pastilla|cableado|lampara/g,
  albanileria: /block|firme|barda|albanil|muro nuevo|levantar (un )?muro|colado/g,
};

/** Oficios mencionados en la nota, del más al menos mencionado. */
export function detectOficios(note: string): string[] {
  const t = plain(note);
  return Object.entries(KEYWORDS)
    .map(([oficio, re]) => ({ oficio, n: t.match(re)?.length ?? 0, at: t.search(re) }))
    .filter((o) => o.n > 0)
    .sort((a, b) => b.n - a.n || a.at - b.at)
    .map((o) => o.oficio);
}

const NUM = String.raw`(\d+(?:[.,]\d+)?)`;

/** Área en m² escrita en la nota: "8 por 12", "8x12 m", "90 m2", "unos 90 metros". */
export function parseArea(note: string): number | null {
  const t = plain(note).replace(/(\d),(\d)/g, "$1.$2");
  const dims = t.match(new RegExp(`${NUM}\\s*(?:m(?:ts|etros)?\\s*)?(?:por|x|×|\\*)\\s*${NUM}`));
  if (dims) return Math.round(Number(dims[1]) * Number(dims[2]) * 100) / 100;
  const area = t.match(new RegExp(`${NUM}\\s*(?:m2|m²|mts2|metros cuadrados|metros|mts|m)\\b(?!\\s*(?:de|en)\\s+(?:grieta|fisura))`));
  return area ? Number(area[1]) : null;
}

/** Metros lineales de grieta si la nota los dice ("5 metros de grieta"). */
function parseGrieta(note: string): number | null {
  const m = plain(note).match(new RegExp(`${NUM}\\s*(?:ml|metros?|mts|m)\\s*(?:lineales\\s*)?(?:de|en)\\s+(?:grieta|fisura)`));
  return m ? Number(m[1].replace(",", ".")) : null;
}

/** Número antes de una palabra: "6 contactos" → 6. */
function countOf(note: string, word: RegExp): number | null {
  const m = plain(note).match(new RegExp(`(\\d+)\\s+(?:${word.source})`));
  return m ? Number(m[1]) : null;
}

const NAME = /(?:para|de|cliente|con)\s+(?:la\s+|el\s+|don\s+|dona\s+|doña\s+)?(?:(?:señora|senora|señor|senor|sra\.?|sr\.?|ing\.?|ingeniero|licenciado|lic\.?|don|doña|dona)\s+)?([A-ZÁÉÍÓÚÑ][a-záéíóúñ]+(?:\s+[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+)?)/;

export function parseCliente(note: string): { nombre: string; telefono: string } {
  const nombre = note.match(NAME)?.[1] ?? "";
  const tel = note.match(/(?:\+?52\s?)?(?:\d[\s-]?){10}/)?.[0]?.replace(/\D/g, "") ?? "";
  return { nombre, telefono: tel.length >= 10 ? tel : "" };
}

/** Dirección si la nota trae calle y número: "Avenida Patria 1200, en Zapopan". */
export function parseDireccion(note: string): string {
  const m = note.match(/\b(?:Av\.?|Avenida|Calle|Calzada|Calz\.?|Boulevard|Blvd\.?|Privada|Prol\.?|Paseo)\s+[^.,\n]*?\d+(?:[^.\n]*)?/);
  return m ? m[0].trim().replace(/[,\s]+$/, "") : "";
}

const LUGAR = /\b(azotea|techo|losa|sala|recamara|recámara|cocina|baño|bano|fachada|cochera|barda|patio|bodega|oficina|comedor|departamento|casa)\b/i;

/** Área de ejemplo del demo cuando la nota no la trae (se avisa en faltantes). */
const AREA_EJEMPLO: Record<string, number> = { impermeabilizacion: 78, pintura: 40, albanileria: 12 };

function conceptosDemo(oficio: string, note: string, area: number | null): ConceptoLeido[] {
  const t = plain(note);
  const m2 = (id: string): ConceptoLeido => ({ id, cantidad: area, unidad: "m²", fuente: "nota" });
  const has = (re: RegExp) => re.test(t);
  switch (oficio) {
    case "impermeabilizacion": {
      const out = [m2("imp-limpieza"), m2(has(/prefabricad|10 anos|diez anos/) ? "imp-prefabricado-10" : "imp-acrilico-5")];
      if (has(/griet|fisur/)) out.push({ id: "imp-grietas", cantidad: parseGrieta(note), unidad: "ml", fuente: "nota" });
      if (has(/tinaco|bajada/)) out.push({ id: "imp-refuerzo-tinaco", cantidad: 1, unidad: "servicio", fuente: "nota" });
      return out;
    }
    case "pintura": {
      const out: ConceptoLeido[] = [];
      if (has(/resan|plaste|salitre|grieta|humedad/)) out.push(m2("pin-resane"));
      if (has(/herreria|reja|porton|barandal|esmalte/)) {
        out.push({ id: "pin-esmalte-herreria", cantidad: null, unidad: "m²", fuente: "nota" });
        if (!has(/sala|recamara|cuarto|muro|pared|interior|fachada|comedor|cocina/)) return out;
      }
      out.push(m2("pin-vinilica"));
      return out;
    }
    case "plomeria": {
      const out: ConceptoLeido[] = [{ id: "plo-visita", cantidad: 1, unidad: "servicio", fuente: "nota" }];
      if (has(/fuga/)) out.push({ id: "plo-fuga-muro", cantidad: 1, unidad: "servicio", fuente: "nota" });
      if (has(/llave|mezcladora/)) out.push({ id: "plo-llave", cantidad: countOf(note, /llaves?|mezcladoras?/) ?? 1, unidad: "servicio", fuente: "nota" });
      return out;
    }
    case "electricidad": {
      const out: ConceptoLeido[] = [];
      if (has(/contacto/)) out.push({ id: "ele-contacto", cantidad: countOf(note, /contactos?|salidas?/), unidad: "punto", fuente: "nota" });
      if (has(/centro de carga|pastilla/)) out.push({ id: "ele-centro-carga", cantidad: 1, unidad: "servicio", fuente: "nota" });
      return out;
    }
    case "albanileria":
      return [m2(has(/firme|piso|concreto|colado/) && !has(/block|barda|muro/) ? "alb-firme" : "alb-muro-block")];
    default:
      return [];
  }
}

const AREA = new Set(["m²", "m³"]);

/** Cantidad dicha justo antes del concepto: "2 minisplits" → 2, "un minisplit" → 1. */
function cantidadAntes(note: string, entry: PriceEntry, area: number | null): number | null {
  const canon = canonUnit(entry.unidad);
  if (canon && AREA.has(canon)) return canon === "m²" ? area : null;
  const t = plain(note);
  for (const raiz of raices(entry.concepto)) {
    const num = t.match(new RegExp(`(\\d+(?:[.,]\\d+)?)\\s+(?:de\\s+)?(?:\\w+\\s+)?${raiz}`));
    if (num) return Number(num[1].replace(",", "."));
    if (new RegExp(`\\b(?:un|una|el|la)\\s+(?:\\w+\\s+)?${raiz}`).test(t)) return 1;
  }
  return null;
}

/** El mismo concepto en la lista del negocio; si no lo tiene, queda fuera de catálogo con su nombre. */
function delNegocio(leido: ConceptoLeido, catalog: readonly PriceEntry[]): ConceptoLeido {
  if (catalog.some((p) => p.id === leido.id)) return leido;
  const base = CATALOG.find((p) => p.id === leido.id);
  if (!base) return leido;
  const entry =
    catalog.find((p) => norm(p.concepto) === norm(base.concepto)) ?? matchByText(base.concepto, base.categoria, catalog);
  return entry ? { ...leido, id: entry.id } : { ...leido, id: FUERA_DE_CATALOGO, descripcion: base.concepto };
}

/** Conceptos del negocio que la nota menciona. */
function conceptosPropios(note: string, catalog: readonly PriceEntry[], area: number | null): { entry: PriceEntry; leido: ConceptoLeido }[] {
  return catalog
    .filter((p) => conceptoEnTexto(p.concepto, note))
    .map((entry) => ({
      entry,
      leido: { id: entry.id, cantidad: cantidadAntes(note, entry, area), unidad: entry.unidad, fuente: "nota", descripcion: entry.concepto },
    }));
}

/** Lectura del modo demo. Determinista: la misma nota da siempre la misma cotización. */
export function demoRead(note?: string, catalog: readonly PriceEntry[] = CATALOG): AgentRead {
  const text = note?.trim() ?? "";
  if (!text) {
    const sample = structuredClone(SAMPLE);
    return { ...sample, conceptos: sample.conceptos.map((c) => delNegocio(c, catalog)) };
  }

  const faltantes: string[] = [];
  const oficios = detectOficios(text);
  const propios = conceptosPropios(text, catalog, parseArea(text));
  const oficio = oficios[0] ?? propios[0]?.entry.categoria ?? SAMPLE.trabajo.oficio;
  if (!oficios.length && !propios.length) faltantes.push("La nota no dice qué trabajo es: confirma el oficio.");
  for (const otro of oficios.slice(1)) {
    faltantes.push(`También mencionaste ${etiquetaOficio(otro).toLowerCase()}: cotízalo aparte o confírmalo en la visita.`);
  }

  let area = parseArea(text);
  const usaArea = oficio in AREA_EJEMPLO;
  if (area === null && usaArea) {
    area = AREA_EJEMPLO[oficio];
    faltantes.push(`La nota no trae medidas: usé ${area} m² ${MARCA_DEMO}. Mide en la visita.`);
  }

  const parsed = parseCliente(text);
  const mismoCliente = parsed.nombre && parsed.nombre.split(" ")[0] === SAMPLE.cliente.nombre.split(" ")[0];
  const cliente = mismoCliente ? { ...SAMPLE.cliente } : { ...parsed, direccion: parseDireccion(text) };
  if (!cliente.nombre) faltantes.push("Falta el nombre del cliente.");
  if (!cliente.telefono) faltantes.push("Falta el teléfono del cliente para mandarle la cotización.");

  const lugar = text.match(LUGAR)?.[1]?.toLowerCase();
  const descripcion = [
    etiquetaOficio(oficio),
    lugar ? `de ${lugar === "bano" ? "baño" : lugar === "recamara" ? "recámara" : lugar}` : "",
    usaArea && area ? `de ${area} m²` : "",
  ]
    .filter(Boolean)
    .join(" ");

  const reglas = oficios.length || !propios.length ? conceptosDemo(oficio, text, area).map((c) => delNegocio(c, catalog)) : [];
  // Lo que ya reconocieron las reglas no se repite: las cantidades se sumarían.
  const yaLeidos = new Set(reglas.map((c) => c.id));

  const nombre = cliente.nombre.split(" ")[0];
  return {
    transcripcion: text,
    cliente,
    trabajo: { oficio, descripcion, areaM2: usaArea ? area : null, notas: "", cuando: "" },
    conceptos: [
      ...reglas,
      ...propios.map((p) => p.leido).filter((c) => !yaLeidos.has(c.id)),
    ],
    faltantes,
    hallazgos: [],
    mensaje: `Hola${nombre ? ` ${nombre}` : ""}, gracias por la confianza. Le comparto la cotización de ${descripcion.charAt(0).toLowerCase()}${descripcion.slice(1)}. Quedo pendiente de cualquier duda.`,
  };
}
