import { promises as fs } from "fs";
import path from "path";
import type { Quote } from "./types";

const DATA_DIR = path.join(process.cwd(), "data");
const DB_FILE = path.join(DATA_DIR, "quotes.json");

let queue: Promise<unknown> = Promise.resolve();

function chain<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.catch(() => undefined);
  return run;
}

function daysAgo(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toISOString();
}

function daysFromNow(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.toISOString();
}

function seed(): Quote[] {
  return [
    {
      id: "seed-1",
      folio: "COT-2026-0114",
      createdAt: daysAgo(26),
      status: "anticipo_pagado",
      cliente: { nombre: "Laura Mendoza", telefono: "5213318425590", direccion: "Av. Guadalupe 1420, Chapalita" },
      trabajo: {
        oficio: "impermeabilizacion",
        descripcion: "Impermeabilización de azotea de 78 m² con acabado blanco",
        areaM2: 78,
        notas: "Grietas en dos paños y filtración junto al tinaco.",
        cuando: "Esta semana",
      },
      items: [
        { descripcion: "Limpieza y preparación de superficie", cantidad: 78, unidad: "m²", precioUnitario: 35, total: 2730 },
        { descripcion: "Sellado de grietas y fisuras", cantidad: 12, unidad: "ml", precioUnitario: 180, total: 2160 },
        { descripcion: "Impermeabilizante acrílico 5 años (3 capas)", cantidad: 78, unidad: "m²", precioUnitario: 210, total: 16380 },
        { descripcion: "Refuerzo en zona de tinaco o bajada", cantidad: 1, unidad: "servicio", precioUnitario: 1450, total: 1450 },
      ],
      subtotal: 22720,
      iva: 3635.2,
      total: 26355.2,
      anticipo: 13177.6,
      transcripcion: "Es para la señora Laura, en Chapalita. La azotea tiene como 78 metros, tiene unas grietas y se está filtrando por el tinaco.",
      mensaje: "Hola Laura, te comparto la cotización de la impermeabilización.",
      steps: [],
      followUpAt: daysAgo(24),
      pagadoAt: daysAgo(25),
      fotos: 3,
      origen: "agente",
    },
    {
      id: "seed-2",
      folio: "COT-2026-0121",
      createdAt: daysAgo(11),
      status: "enviada",
      cliente: { nombre: "Roberto Salas", telefono: "5213316772210", direccion: "Calle Volcán Vesubio 88, Jardines del Sur" },
      trabajo: { oficio: "pintura", descripcion: "Pintura de casa completa por dentro", areaM2: 210, notas: "Incluye resane de muros en sala.", cuando: "En dos semanas" },
      items: [
        { descripcion: "Resane y plastecido de muros", cantidad: 48, unidad: "m²", precioUnitario: 120, total: 5760 },
        { descripcion: "Pintura vinílica interior (2 manos)", cantidad: 210, unidad: "m²", precioUnitario: 95, total: 19950 },
      ],
      subtotal: 25710,
      iva: 4113.6,
      total: 29823.6,
      anticipo: 14911.8,
      transcripcion: "Roberto quiere pintar toda la casa por dentro, son como 210 metros y hay que resanar la sala.",
      mensaje: "Hola Roberto, aquí está la cotización de la pintura.",
      steps: [],
      followUpAt: daysFromNow(2),
      fotos: 2,
      origen: "agente",
    },
    {
      id: "seed-3",
      folio: "COT-2026-0118",
      createdAt: daysAgo(18),
      status: "aceptada",
      cliente: { nombre: "Casa Ferretera del Sur", telefono: "5213330109988", direccion: "Av. Colón 640, Centro" },
      trabajo: { oficio: "electricidad", descripcion: "Cambio de centro de carga y 6 contactos", areaM2: null, notas: "Local abierto, se trabaja después de las 7 pm.", cuando: "Esta semana" },
      items: [
        { descripcion: "Cambio de centro de carga", cantidad: 1, unidad: "servicio", precioUnitario: 2800, total: 2800 },
        { descripcion: "Salida nueva de contacto", cantidad: 6, unidad: "punto", precioUnitario: 780, total: 4680 },
      ],
      subtotal: 7480,
      iva: 1196.8,
      total: 8676.8,
      anticipo: 4338.4,
      transcripcion: "En la ferretería hay que cambiar el centro de carga y poner seis contactos nuevos.",
      mensaje: "Buen día, le comparto la cotización del trabajo eléctrico.",
      steps: [],
      followUpAt: daysFromNow(1),
      fotos: 2,
      origen: "agente",
    },
    {
      id: "seed-4",
      folio: "COT-2026-0124",
      createdAt: daysAgo(3),
      status: "perdida",
      cliente: { nombre: "Ana Karen Ríos", telefono: "5213315550012", direccion: "Paseo de los Virreyes 231" },
      trabajo: { oficio: "plomeria", descripcion: "Reparación de fuga en baño principal", areaM2: null, notas: "Fuga en el muro detrás del WC.", cuando: "Urgente" },
      items: [
        { descripcion: "Visita y diagnóstico", cantidad: 1, unidad: "servicio", precioUnitario: 450, total: 450 },
        { descripcion: "Reparación de fuga en muro", cantidad: 1, unidad: "servicio", precioUnitario: 1650, total: 1650 },
      ],
      subtotal: 2100,
      iva: 336,
      total: 2436,
      anticipo: 1218,
      transcripcion: "Se está filtrando el baño, detrás del excusado.",
      mensaje: "Hola Ana, te comparto la cotización de la reparación.",
      steps: [],
      followUpAt: daysAgo(1),
      fotos: 1,
      origen: "agente",
    },
  ];
}

async function readAll(): Promise<Quote[]> {
  try {
    const raw = await fs.readFile(DB_FILE, "utf8");
    const parsed = JSON.parse(raw) as Quote[];
    if (!Array.isArray(parsed)) throw new Error("bad db");
    return parsed;
  } catch {
    const initial = seed();
    await writeAll(initial);
    return initial;
  }
}

async function writeAll(quotes: Quote[]): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const tmp = DB_FILE + ".tmp";
  await fs.writeFile(tmp, JSON.stringify(quotes, null, 2), "utf8");
  await fs.rename(tmp, DB_FILE);
}

export async function listQuotes(): Promise<Quote[]> {
  const all = await readAll();
  return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function getQuote(id: string): Promise<Quote | undefined> {
  const all = await readAll();
  return all.find((q) => q.id === id);
}

export async function insertQuote(quote: Quote): Promise<Quote> {
  return chain(async () => {
    const all = await readAll();
    all.push(quote);
    await writeAll(all);
    return quote;
  });
}

export async function updateQuote(
  id: string,
  patch: Partial<Quote>
): Promise<Quote | undefined> {
  return chain(async () => {
    const all = await readAll();
    const i = all.findIndex((q) => q.id === id);
    if (i < 0) return undefined;
    all[i] = { ...all[i], ...patch };
    await writeAll(all);
    return all[i];
  });
}

export async function deleteQuote(id: string): Promise<boolean> {
  return chain(async () => {
    const all = await readAll();
    const next = all.filter((q) => q.id !== id);
    if (next.length === all.length) return false;
    await writeAll(next);
    return true;
  });
}

export function nextFolio(existing: Quote[]): string {
  const year = new Date().getFullYear();
  const nums = existing
    .map((q) => Number(q.folio.split("-").pop()))
    .filter((n) => Number.isFinite(n));
  const next = (nums.length ? Math.max(...nums) : 0) + 1;
  return `COT-${year}-${String(next).padStart(4, "0")}`;
}
