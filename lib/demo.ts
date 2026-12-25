import { CATALOG, tradeLabel } from "./catalog";
import type { AgentRead } from "./ai";
import { canonUnit, conceptInText, OUTSIDE_CATALOG, matchByText, norm, roots, standardMessage, type ParsedConcept } from "./pricing";
import { greetingName } from "./follow-up";
import type { PriceEntry } from "./types";
import { DEMO_MARK } from "./client-details";

/**
 * Demo mode (no AI key). Without a note it returns the usual sample quote.
 * With a written note it reads it with simple, deterministic rules (no AI): trade by
 * keywords, area ("8 por 12", "unos 90 metros"), client and phone. Whatever the note
 * does not say goes into missing instead of being made up. It also recognizes in the note
 * the other concepts of "Mis precios" (by their words).
 *
 * The rules and the sample name concepts with the ids of `CATALOG`. Each business stores
 * its own with other ids, so `ofBusiness` looks them up by name in its list.
 */

const SAMPLE: AgentRead = {
  transcript:
    "Es para la señora Laura Mendoza, en Chapalita, Av. Guadalupe 1420. La azotea tiene como 78 metros cuadrados, está blanca pero tiene unas grietas y se está filtrando por la esquina del tinaco. Quiere que quede blanco otra vez y que aguante, para la próxima semana.",
  client: {
    name: "Laura Mendoza",
    phone: "5213300000001",
    address: "Av. Guadalupe 1420, Col. Chapalita, Guadalajara",
  },
  job: {
    trade: "impermeabilizacion",
    description: "Impermeabilización de azotea de 78 m² con acabado blanco",
    areaM2: 78,
    notes: "Grietas en dos paños y filtración en la esquina del tinaco.",
    timing: "Próxima semana",
  },
  concepts: [
    { id: "imp-limpieza", quantity: 78, unit: "m²", source: "note" },
    { id: "imp-grietas", quantity: 12, unit: "ml", source: "photo" },
    { id: "imp-acrilico-5", quantity: 78, unit: "m²", source: "note" },
    { id: "imp-refuerzo-tinaco", quantity: 1, unit: "servicio", source: "note" },
  ],
  missing: ["Confirmar los metros lineales de grieta en la visita."],
  findings: [
    "Azotea de concreto con impermeabilizante blanco viejo",
    "Grietas largas en dos paños",
    "Mancha de humedad junto al tinaco",
  ],
  message:
    "Hola Laura, gracias por la confianza. Le comparto la cotización de la impermeabilización de la azotea, con limpieza, sellado de grietas y el refuerzo junto al tinaco. Quedo pendiente de cualquier duda.",
};

const plain = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");

/** Words that give away each trade; the one that appears most wins. */
const KEYWORDS: Record<string, RegExp> = {
  impermeabilizacion: /impermeab|azotea|gotera|filtra|goteando|techo|losa/g,
  pintura: /pint|fachada|resan|plaste|esmalte|vinilica/g,
  plomeria: /fuga|llave|mezcladora|tuberia|plomer|drenaje|wc|excusado|lavabo/g,
  electricidad: /contacto|apagador|centro de carga|electric|pastilla|cableado|lampara/g,
  albanileria: /block|firme|barda|albanil|muro nuevo|levantar (un )?muro|colado/g,
};

/** Trades mentioned in the note, from most to least mentioned. */
export function detectTrades(note: string): string[] {
  const t = plain(note);
  return Object.entries(KEYWORDS)
    .map(([trade, re]) => ({ trade, n: t.match(re)?.length ?? 0, at: t.search(re) }))
    .filter((o) => o.n > 0)
    .sort((a, b) => b.n - a.n || a.at - b.at)
    .map((o) => o.trade);
}

const NUM = String.raw`(\d+(?:[.,]\d+)?)`;

/** Area in m² written in the note: "8 por 12", "8x12 m", "90 m2", "unos 90 metros". */
export function parseArea(note: string): number | null {
  const t = plain(note).replace(/(\d),(\d)/g, "$1.$2");
  const dims = t.match(new RegExp(`${NUM}\\s*(?:m(?:ts|etros)?\\s*)?(?:por|x|×|\\*)\\s*${NUM}`));
  if (dims) return Math.round(Number(dims[1]) * Number(dims[2]) * 100) / 100;
  const area = t.match(new RegExp(`${NUM}\\s*(?:m2|m²|mts2|metros cuadrados|metros|mts|m)\\b(?!\\s*(?:de|en)\\s+(?:grieta|fisura))`));
  return area ? Number(area[1]) : null;
}

/** Linear meters of crack if the note gives them ("5 metros de grieta"). */
function parseCrack(note: string): number | null {
  const m = plain(note).match(new RegExp(`${NUM}\\s*(?:ml|metros?|mts|m)\\s*(?:lineales\\s*)?(?:de|en)\\s+(?:grieta|fisura)`));
  return m ? Number(m[1].replace(",", ".")) : null;
}

/** Number before a word: "6 contactos" → 6. */
function countOf(note: string, word: RegExp): number | null {
  const m = plain(note).match(new RegExp(`(\\d+)\\s+(?:${word.source})`));
  return m ? Number(m[1]) : null;
}

/** How each title is saved. "Don" and "doña" go before a first name, which is enough on its own. */
const TITLES: Record<string, string> = {
  sr: "Sr.", señor: "Sr.", senor: "Sr.",
  sra: "Sra.", señora: "Sra.", senora: "Sra.",
  srta: "Srta.", señorita: "Srta.", senorita: "Srta.",
  ing: "Ing.", ingeniero: "Ing.", ingeniera: "Ing.",
  lic: "Lic.", licenciado: "Lic.", licenciada: "Lic.",
  arq: "Arq.", arquitecto: "Arq.", arquitecta: "Arq.",
  dr: "Dr.", doctor: "Dr.", dra: "Dra.", doctora: "Dra.",
  mtro: "Mtro.", mtra: "Mtra.",
  don: "", doña: "", dona: "",
};

// Only the first letter of the title may be either case: the name is recognized by its capital letter.
const TITLE = `(?:${Object.keys(TITLES).map((t) => `[${t[0].toUpperCase()}${t[0]}]${t.slice(1)}`).join("|")})`;
const WORD = "[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+";
const NOT_TITLE = `(?!${TITLE}(?![a-záéíóúñ]))`;
/** Start of a surname like "de la Torre" or "De León". A title after it is someone else: "de la Sra. Ruiz". */
const PARTICLE = String.raw`(?:[Dd]el|[Dd]e(?:\s+(?:[Ll]as?|[Ll]os))?)\s+${NOT_TITLE}`;
/**
 * After a whole "para", "de", "cliente" or "con" (not the end of "grande" or "lámpara"; `\b` takes "á" for a
 * separator): title, first word or surname with "de", and then a second word or a "de" with its word. Without a
 * title the surname needs its capital: "De León" is one, "el cliente de Zapopan" is not.
 */
const NAME = new RegExp(
  String.raw`(?:^|[^A-Za-zÁÉÍÓÚÜÑáéíóúüñ])(?:para|de|cliente|con)\s+(?:(?:la|el)\s+)?(?:(${TITLE})(?:\.\s*|\s+)|(?!d))${NOT_TITLE}((?:${PARTICLE})?${WORD})(?:(\s+${WORD})|(\s+${PARTICLE}${WORD}))?`
);

function parsePhone(note: string): string {
  const tel = note.match(/(?:\+?52\s?)?(?:\d[\s-]?){10}/)?.[0]?.replace(/\D/g, "") ?? "";
  return tel.length >= 10 ? tel : "";
}

export function parseClient(note: string): { name: string; phone: string } {
  const [, title = "", first = "", second = "", withDe = ""] = note.match(NAME) ?? [];
  // "el ingeniero de Grupo Alfa" works there; it is not a surname.
  const company = first.replace(/^del?\s+(?!l[ao]s?\s)/i, "") + second;
  if (company !== first + second && second && greetingName(company) === company) return { name: company, phone: parsePhone(note) };
  // "Torres del Valle" is one name; in "Roberto de la Colonia Americana" the "de" says something else.
  const isPlace = withDe && !title && greetingName(first + withDe) === first + withDe;
  const found = first + (isPlace ? withDe : second);
  // After "Sra.", one word or a "de la Torre" is usually a surname, and "Hola Mendoza" sounds curt: the title stays.
  const onlySurname = !second || /\s/.test(first);
  const prefix = onlySurname ? TITLES[title.toLowerCase()] : "";
  const name = prefix ? `${prefix} ${found}` : found;
  return { name, phone: parsePhone(note) };
}

/** Address if the note has a street and number: "Avenida Patria 1200, en Zapopan". */
export function parseAddress(note: string): string {
  const m = note.match(/\b(?:Av\.?|Avenida|Calle|Calzada|Calz\.?|Boulevard|Blvd\.?|Privada|Prol\.?|Paseo)\s+[^.,\n]*?\d+(?:[^.\n]*)?/);
  return m ? m[0].trim().replace(/[,\s]+$/, "") : "";
}

const PLACE = /\b(azotea|techo|losa|sala|recamara|recámara|cocina|baño|bano|fachada|cochera|barda|patio|bodega|oficina|comedor|departamento|casa)\b/i;

/** Demo sample area when the note does not give one (flagged in missing). */
const EXAMPLE_AREA: Record<string, number> = { impermeabilizacion: 78, pintura: 40, albanileria: 12 };

function demoConcepts(trade: string, note: string, area: number | null): ParsedConcept[] {
  const t = plain(note);
  const m2 = (id: string): ParsedConcept => ({ id, quantity: area, unit: "m²", source: "note" });
  const has = (re: RegExp) => re.test(t);
  switch (trade) {
    case "impermeabilizacion": {
      const out = [m2("imp-limpieza"), m2(has(/prefabricad|10 anos|diez anos/) ? "imp-prefabricado-10" : "imp-acrilico-5")];
      if (has(/griet|fisur/)) out.push({ id: "imp-grietas", quantity: parseCrack(note), unit: "ml", source: "note" });
      if (has(/tinaco|bajada/)) out.push({ id: "imp-refuerzo-tinaco", quantity: 1, unit: "servicio", source: "note" });
      return out;
    }
    case "pintura": {
      const out: ParsedConcept[] = [];
      if (has(/resan|plaste|salitre|grieta|humedad/)) out.push(m2("pin-resane"));
      if (has(/herreria|reja|porton|barandal|esmalte/)) {
        out.push({ id: "pin-esmalte-herreria", quantity: null, unit: "m²", source: "note" });
        if (!has(/sala|recamara|cuarto|muro|pared|interior|fachada|comedor|cocina/)) return out;
      }
      out.push(m2("pin-vinilica"));
      return out;
    }
    case "plomeria": {
      const out: ParsedConcept[] = [{ id: "plo-visita", quantity: 1, unit: "servicio", source: "note" }];
      if (has(/fuga/)) out.push({ id: "plo-fuga-muro", quantity: 1, unit: "servicio", source: "note" });
      if (has(/llave|mezcladora/)) out.push({ id: "plo-llave", quantity: countOf(note, /llaves?|mezcladoras?/) ?? 1, unit: "servicio", source: "note" });
      return out;
    }
    case "electricidad": {
      const out: ParsedConcept[] = [];
      if (has(/contacto/)) out.push({ id: "ele-contacto", quantity: countOf(note, /contactos?|salidas?/), unit: "punto", source: "note" });
      if (has(/centro de carga|pastilla/)) out.push({ id: "ele-centro-carga", quantity: 1, unit: "servicio", source: "note" });
      return out;
    }
    case "albanileria":
      return [m2(has(/firme|piso|concreto|colado/) && !has(/block|barda|muro/) ? "alb-firme" : "alb-muro-block")];
    default:
      return [];
  }
}

const AREA = new Set(["m²", "m³"]);

/** Quantity said right before the concept: "2 minisplits" → 2, "un minisplit" → 1. */
function quantityBefore(note: string, entry: PriceEntry, area: number | null): number | null {
  const canon = canonUnit(entry.unit);
  if (canon && AREA.has(canon)) return canon === "m²" ? area : null;
  const t = plain(note);
  for (const root of roots(entry.concept)) {
    const num = t.match(new RegExp(`(\\d+(?:[.,]\\d+)?)\\s+(?:de\\s+)?(?:\\w+\\s+)?${root}`));
    if (num) return Number(num[1].replace(",", "."));
    if (new RegExp(`\\b(?:un|una|el|la)\\s+(?:\\w+\\s+)?${root}`).test(t)) return 1;
  }
  return null;
}

/** The same concept in the business's list; if it does not have it, it stays outside the catalog with its name. */
function fromBusinessCatalog(readItem: ParsedConcept, catalog: readonly PriceEntry[]): ParsedConcept {
  if (catalog.some((p) => p.id === readItem.id)) return readItem;
  const base = CATALOG.find((p) => p.id === readItem.id);
  if (!base) return readItem;
  const entry =
    catalog.find((p) => norm(p.concept) === norm(base.concept)) ?? matchByText(base.concept, base.category, catalog);
  return entry ? { ...readItem, id: entry.id } : { ...readItem, id: OUTSIDE_CATALOG, description: base.concept };
}

/** Business concepts that the note mentions. */
function ownConcepts(note: string, catalog: readonly PriceEntry[], area: number | null): { entry: PriceEntry; readItem: ParsedConcept }[] {
  return catalog
    .filter((p) => conceptInText(p.concept, note))
    .map((entry) => ({
      entry,
      readItem: { id: entry.id, quantity: quantityBefore(note, entry, area), unit: entry.unit, source: "note", description: entry.concept },
    }));
}

/** Demo mode reading. Deterministic: the same note always gives the same quote. */
export function demoRead(note?: string, catalog: readonly PriceEntry[] = CATALOG): AgentRead {
  const text = note?.trim() ?? "";
  if (!text) {
    const sample = structuredClone(SAMPLE);
    return { ...sample, concepts: sample.concepts.map((c) => fromBusinessCatalog(c, catalog)) };
  }

  const missing: string[] = [];
  const trades = detectTrades(text);
  const ownItems = ownConcepts(text, catalog, parseArea(text));
  const trade = trades[0] ?? ownItems[0]?.entry.category ?? SAMPLE.job.trade;
  if (!trades.length && !ownItems.length) missing.push("La nota no dice qué trabajo es: confirma el oficio.");
  for (const other of trades.slice(1)) {
    missing.push(`También mencionaste ${tradeLabel(other).toLowerCase()}: cotízalo aparte o confírmalo en la visita.`);
  }

  let area = parseArea(text);
  const usesArea = trade in EXAMPLE_AREA;
  if (area === null && usesArea) {
    area = EXAMPLE_AREA[trade];
    missing.push(`La nota no trae medidas: usé ${area} m² ${DEMO_MARK}. Mide en la visita.`);
  }

  const parsed = parseClient(text);
  const sameClient = greetingName(parsed.name).replace(/^\S+\. /, "") === greetingName(SAMPLE.client.name);
  const client = sameClient ? { ...SAMPLE.client } : { ...parsed, address: parseAddress(text) };
  if (!client.name) missing.push("Falta el nombre del cliente.");
  if (!client.phone) missing.push("Falta el teléfono del cliente para mandarle la cotización.");

  const place = text.match(PLACE)?.[1]?.toLowerCase();
  const description = [
    tradeLabel(trade),
    place ? `de ${place === "bano" ? "baño" : place === "recamara" ? "recámara" : place}` : "",
    usesArea && area ? `de ${area} m²` : "",
  ]
    .filter(Boolean)
    .join(" ");

  const rules = trades.length || !ownItems.length ? demoConcepts(trade, text, area).map((c) => fromBusinessCatalog(c, catalog)) : [];
  // What the rules already recognized is not repeated: the quantities would add up.
  const alreadyRead = new Set(rules.map((c) => c.id));

  return {
    transcript: text,
    client,
    job: { trade, description, areaM2: usesArea ? area : null, notes: "", timing: "" },
    concepts: [
      ...rules,
      ...ownItems.map((p) => p.readItem).filter((c) => !alreadyRead.has(c.id)),
    ],
    missing,
    findings: [],
    message: standardMessage(client.name, description),
  };
}
