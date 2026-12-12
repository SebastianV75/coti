import { randomBytes } from "crypto";
import { promises as fs, type BigIntStats } from "fs";
import type { FileHandle } from "fs/promises";
import path from "path";
import { ESTADOS_SIN_COMPLETAR, quitarFaltantes } from "./cliente";
import { aplicarPartidas, partidasEditables } from "./editar-partidas";
import type { PartidaEditada } from "./schemas";
import { securityConfig } from "./security/config";
import { isSeedQuote } from "./security/seed-guard";
import { DIAS_SEGUIMIENTO, DIAS_SEGUIMIENTO_ACEPTADA, ESTADOS_SEGUIMIENTO, sumarDias } from "./seguimiento";
import { STATUSES, type PriceEntry, type Quote } from "./types";

/** Carpeta de datos: COTI_DATA_DIR si existe; si no, `data/` en el cwd. Se lee en cada llamada para poder cambiarla en pruebas. */
export function dataDir(): string {
  const custom = process.env.COTI_DATA_DIR?.trim();
  return custom ? path.resolve(custom) : path.join(process.cwd(), "data");
}

export function dbFile(): string {
  return path.join(dataDir(), "quotes.json");
}

/**
 * Cola en proceso: toda operación (lectura o escritura) se serializa, así
 * dos peticiones simultáneas nunca se pisan el read-modify-write. Si una
 * operación falla, la cola sigue funcionando para la siguiente.
 */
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
      cliente: { nombre: "Laura Mendoza", telefono: "5213300000001", direccion: "Av. Guadalupe 1420, Chapalita" },
      trabajo: {
        oficio: "impermeabilizacion",
        descripcion: "Impermeabilización de azotea de 78 m² con acabado blanco",
        areaM2: 78,
        notas: "Grietas en dos paños y filtración junto al tinaco.",
        cuando: "Esta semana",
      },
      items: [
        { descripcion: "Limpieza y preparación de superficie", cantidad: 78, unidad: "m²", precioUnitario: 35, total: 2730, calculo: "6 × 13 = 78 m²", fuente: "nota" },
        { descripcion: "Sellado de grietas y fisuras", cantidad: 12, unidad: "ml", precioUnitario: 180, total: 2160, calculo: "2 grietas de 6 m = 12 ml", fuente: "foto" },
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
      createdAt: daysAgo(5),
      status: "enviada",
      cliente: { nombre: "Roberto Salas", telefono: "5213300000002", direccion: "Calle Volcán Vesubio 88, Jardines del Sur" },
      trabajo: { oficio: "pintura", descripcion: "Pintura de casa completa por dentro", areaM2: 210, notas: "Incluye resane de muros en sala.", cuando: "En dos semanas" },
      items: [
        { descripcion: "Resane y plastecido de muros", cantidad: 48, unidad: "m²", precioUnitario: 120, total: 5760, fuente: "estimado" },
        { descripcion: "Pintura vinílica interior (2 manos)", cantidad: 210, unidad: "m²", precioUnitario: 95, total: 19950 },
      ],
      subtotal: 25710,
      iva: 4113.6,
      total: 29823.6,
      anticipo: 14911.8,
      transcripcion: "Roberto quiere pintar toda la casa por dentro, son como 210 metros y hay que resanar la sala.",
      mensaje: "Hola Roberto, aquí está la cotización de la pintura.",
      steps: [],
      // Enviada hace 5 días y con el seguimiento ya vencido: así "Seguimiento de hoy" no sale vacío en la demo.
      enviadaAt: daysAgo(5),
      followUpAt: daysAgo(2),
      fotos: 2,
      origen: "agente",
    },
    {
      id: "seed-3",
      folio: "COT-2026-0118",
      createdAt: daysAgo(8),
      status: "aceptada",
      cliente: { nombre: "Casa Ferretera del Sur", telefono: "5213300000003", direccion: "Av. Colón 640, Centro" },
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
      cliente: { nombre: "Ana Karen Ríos", telefono: "5213300000004", direccion: "Paseo de los Virreyes 231" },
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

const FECHAS_SEED = ["createdAt", "enviadaAt", "followUpAt", "pagadoAt"] as const;

/**
 * Los ejemplos protegidos se guardan una sola vez en el volumen y con los días quedaban
 * vencidos. Sus fechas se recalculan al leer; como nadie puede editarlos, no se pierde nada.
 */
function conFechasVigentes(quotes: Quote[]): Quote[] {
  if (!securityConfig().protectSeeds) return quotes;
  const fresh = new Map(seed().map((q) => [q.id, q]));
  return quotes.map((q) => {
    const base = isSeedQuote(q.id) ? fresh.get(q.id) : undefined;
    if (!base) return q;
    const fechas = Object.fromEntries(FECHAS_SEED.filter((k) => base[k]).map((k) => [k, base[k]]));
    return { ...q, ...fechas };
  });
}

const isObject = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === "object" && !Array.isArray(v);

/**
 * Forma mínima que el tablero, el detalle, la página de pago y el PDF leen sin revisar:
 * un registro sin `cliente`, `trabajo` o `items` (editado a mano o de otra versión)
 * tumbaba todas las páginas con un 500.
 */
function isQuoteLike(q: unknown): q is Quote {
  if (!isObject(q)) return false;
  return (
    typeof q.id === "string" &&
    typeof q.folio === "string" &&
    typeof q.createdAt === "string" &&
    (STATUSES as readonly unknown[]).includes(q.status) &&
    isObject(q.cliente) &&
    isObject(q.trabajo) &&
    Array.isArray(q.items) &&
    q.items.every(isObject) &&
    typeof q.total === "number"
  );
}

/** Guarda una copia del archivo antes de descartar registros que no se pueden leer: no se pierde nada. */
async function backupBeforeDropping(file: string, dropped: number): Promise<void> {
  const dest = file.replace(/\.json$/, "") + `.corrupt-${Date.now()}.json`;
  try {
    await fs.copyFile(file, dest);
    console.error(`[coti] quotes.json tenía ${dropped} registro(s) incompleto(s); se omiten y la copia completa queda en ${dest}.`);
  } catch {
    /* sin copia: los registros se omiten igual para que la app siga funcionando */
  }
}

/** Guarda el archivo dañado junto al original para no perder nada y deja pasar a la app. */
async function quarantine(file: string): Promise<void> {
  const dest = file.replace(/\.json$/, "") + `.corrupt-${Date.now()}.json`;
  try {
    await fs.rename(file, dest);
    console.error(`[coti] quotes.json dañado; copia guardada en ${dest}. Se recrea con los datos de ejemplo.`);
  } catch {
    /* si ni eso se puede, writeAll lo sobrescribe igual */
  }
}

/**
 * Copia en memoria de la base. Se reutiliza mientras el archivo no cambie
 * (mismo inodo, tamaño y mtime en nanosegundos), así leer el tablero no vuelve
 * a leer ni a parsear cientos de cotizaciones en cada petición. Si otro proceso
 * edita el archivo, la huella cambia y se vuelve a leer.
 *
 * El arreglo y los objetos de la copia son compartidos: quien escribe debe
 * hacer `[...await readAll()]` y reemplazar objetos, nunca mutarlos.
 */
type Snapshot = { file: string; stamp: string; quotes: Quote[] };
let snapshot: Snapshot | null = null;
const sortedMemo = new WeakMap<Quote[], Quote[]>();

const stampOf = (st: BigIntStats) => `${st.ino}:${st.size}:${st.mtimeNs}`;

async function statStamp(file: string): Promise<string | null> {
  try {
    return stampOf(await fs.stat(file, { bigint: true }));
  } catch {
    return null;
  }
}

/** Lee la base. Nunca lanza por archivo ausente, vacío o corrupto: lo recrea con los datos de ejemplo. */
async function readAll(): Promise<Quote[]> {
  const file = dbFile();
  const stamp = await statStamp(file);
  if (stamp && snapshot && snapshot.file === file && snapshot.stamp === stamp) return snapshot.quotes;

  let raw: string | null = null;
  try {
    raw = await fs.readFile(file, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
  }

  if (raw !== null && raw.trim() !== "") {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const validas = parsed.filter(isQuoteLike);
        if (validas.length < parsed.length) await backupBeforeDropping(file, parsed.length - validas.length);
        const quotes = conFechasVigentes(validas);
        // La huella es la de antes de leer: si el archivo cambió mientras tanto, la próxima lectura lo detecta.
        snapshot = stamp ? { file, stamp, quotes } : null;
        return quotes;
      }
      throw new Error("la base no es una lista");
    } catch {
      await quarantine(file);
    }
  }

  const initial = seed();
  await writeAll(initial);
  return initial;
}

/** Escritura atómica: archivo temporal único + fsync + rename. Un corte a medias nunca deja un JSON truncado. */
async function writeAll(quotes: Quote[]): Promise<void> {
  const file = dbFile();
  await fs.mkdir(dataDir(), { recursive: true });
  const tmp = `${file}.${process.pid}.${randomBytes(6).toString("hex")}.tmp`;
  let handle: FileHandle | undefined;
  try {
    handle = await fs.open(tmp, "w");
    await handle.writeFile(JSON.stringify(quotes, null, 2), "utf8");
    await handle.sync();
    await handle.close();
    handle = undefined;
    await fs.rename(tmp, file);
    const stamp = await statStamp(file);
    snapshot = stamp ? { file, stamp, quotes } : null;
  } catch (err) {
    snapshot = null;
    await handle?.close().catch(() => undefined);
    await fs.rm(tmp, { force: true }).catch(() => undefined);
    throw err;
  }
}

export async function listQuotes(): Promise<Quote[]> {
  const all = await chain(readAll);
  let sorted = sortedMemo.get(all);
  if (!sorted) {
    sorted = [...all].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    sortedMemo.set(all, sorted);
  }
  return [...sorted];
}

export async function getQuote(id: string): Promise<Quote | undefined> {
  const all = await chain(readAll);
  return all.find((q) => q.id === id);
}

/**
 * Inserta la cotización. El folio se reasigna dentro del lock si ya existe,
 * para que dos cotizaciones simultáneas nunca compartan folio.
 */
export async function insertQuote(quote: Quote): Promise<Quote> {
  return chain(async () => {
    const all = [...(await readAll())];
    const toSave =
      all.some((q) => q.folio === quote.folio) ? { ...quote, folio: nextFolio(all) } : quote;
    all.push(toSave);
    await writeAll(all);
    return toSave;
  });
}

export async function updateQuote(
  id: string,
  patch: Partial<Quote>
): Promise<Quote | undefined> {
  return chain(async () => {
    const all = [...(await readAll())];
    const i = all.findIndex((q) => q.id === id);
    if (i < 0) return undefined;
    all[i] = { ...all[i], ...patch, id: all[i].id };
    await writeAll(all);
    return all[i];
  });
}

/**
 * Cambia el estado dentro del lock: la validación de la transición y la
 * escritura son una sola operación (sin carrera entre leer y escribir).
 * `allow` decide si el cambio es válido; si no, devuelve `{ ok: false }`.
 */
export async function transitionQuote(
  id: string,
  next: Quote["status"],
  allow: (from: Quote["status"], to: Quote["status"]) => boolean
): Promise<{ ok: true; quote: Quote } | { ok: false; reason: "not_found" | "invalid"; from?: Quote["status"] }> {
  return chain(async () => {
    const all = [...(await readAll())];
    const i = all.findIndex((q) => q.id === id);
    if (i < 0) return { ok: false as const, reason: "not_found" as const };
    const from = all[i].status;
    if (!allow(from, next)) return { ok: false as const, reason: "invalid" as const, from };
    if (from === next) return { ok: true as const, quote: all[i] };
    const now = new Date();
    all[i] = {
      ...all[i],
      status: next,
      ...(next === "anticipo_pagado" ? { pagadoAt: now.toISOString() } : {}),
      // El seguimiento cuenta desde que se manda y, de nuevo, desde que se acepta.
      ...(next === "enviada"
        ? { enviadaAt: now.toISOString(), followUpAt: sumarDias(now, DIAS_SEGUIMIENTO).toISOString() }
        : {}),
      ...(next === "aceptada" ? { followUpAt: sumarDias(now, DIAS_SEGUIMIENTO_ACEPTADA).toISOString() } : {}),
    };
    await writeAll(all);
    return { ok: true as const, quote: all[i] };
  });
}

/**
 * Mueve la fecha de seguimiento `dias` días a partir de ahora. Solo aplica a cotizaciones
 * que esperan respuesta o anticipo (enviada, aceptada); la validación va dentro del lock.
 */
export async function posponerSeguimiento(
  id: string,
  dias: number
): Promise<{ ok: true; quote: Quote } | { ok: false; reason: "not_found" | "invalid"; from?: Quote["status"] }> {
  return chain(async () => {
    const all = [...(await readAll())];
    const i = all.findIndex((q) => q.id === id);
    if (i < 0) return { ok: false as const, reason: "not_found" as const };
    const from = all[i].status;
    if (!ESTADOS_SEGUIMIENTO.includes(from)) return { ok: false as const, reason: "invalid" as const, from };
    all[i] = { ...all[i], followUpAt: sumarDias(new Date(), dias).toISOString() };
    await writeAll(all);
    return { ok: true as const, quote: all[i] };
  });
}

/**
 * Guarda el nombre y/o el teléfono del cliente que la nota no traía y quita de `faltantes`
 * las frases que los pedían. No aplica a cotizaciones con anticipo pagado ni perdidas.
 * Los datos ya deben venir validados y normalizados (ver completarDatosBodySchema).
 */
export async function completarDatosCliente(
  id: string,
  datos: { nombre?: string; telefono?: string }
): Promise<{ ok: true; quote: Quote } | { ok: false; reason: "not_found" | "invalid"; from?: Quote["status"] }> {
  // Revisar el estado y escribir en la misma operación de la cola: si entre las dos se
  // colara otro cambio (p. ej. a "perdida"), se guardarían datos en una cotización cerrada.
  return chain(async () => {
    const all = [...(await readAll())];
    const i = all.findIndex((q) => q.id === id);
    if (i < 0) return { ok: false as const, reason: "not_found" as const };
    const current = all[i];
    if (ESTADOS_SIN_COMPLETAR.includes(current.status)) {
      return { ok: false as const, reason: "invalid" as const, from: current.status };
    }
    const cliente = {
      ...current.cliente,
      ...(datos.nombre !== undefined ? { nombre: datos.nombre } : {}),
      ...(datos.telefono !== undefined ? { telefono: datos.telefono } : {}),
    };
    all[i] = {
      ...current,
      cliente,
      faltantes: quitarFaltantes(current.faltantes, {
        nombre: datos.nombre !== undefined,
        telefono: datos.telefono !== undefined,
      }),
    };
    await writeAll(all);
    return { ok: true as const, quote: all[i] };
  });
}

/**
 * Reemplaza las partidas (ver lib/editar-partidas.ts) y recalcula los totales. Solo en
 * borrador o enviada: aceptada ya tiene un monto acordado. La revisión del estado y la
 * escritura van dentro del lock. Los datos inválidos lanzan AppError 400.
 */
export async function editarPartidas(
  id: string,
  partidas: readonly PartidaEditada[],
  catalog: readonly PriceEntry[]
): Promise<{ ok: true; quote: Quote } | { ok: false; reason: "not_found" | "invalid"; from?: Quote["status"] }> {
  return chain(async () => {
    const all = [...(await readAll())];
    const i = all.findIndex((q) => q.id === id);
    if (i < 0) return { ok: false as const, reason: "not_found" as const };
    const from = all[i].status;
    if (!partidasEditables(from)) return { ok: false as const, reason: "invalid" as const, from };
    const { faltantes, ...cambios } = aplicarPartidas(all[i], partidas, catalog);
    const next: Quote = { ...all[i], ...cambios };
    if (faltantes && faltantes.length) next.faltantes = faltantes;
    else delete next.faltantes;
    all[i] = next;
    await writeAll(all);
    return { ok: true as const, quote: all[i] };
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
    .map((q) => Number(String(q.folio).split("-").pop()))
    .filter((n) => Number.isFinite(n));
  const next = (nums.length ? Math.max(...nums) : 0) + 1;
  return `COT-${year}-${String(next).padStart(4, "0")}`;
}
