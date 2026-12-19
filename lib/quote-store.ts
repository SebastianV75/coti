import { createHash } from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { calcularAnticipo } from "./anticipo";
import { condicionesDe } from "./business";
import { ESTADOS_SIN_COMPLETAR, quitarFaltantes } from "./cliente";
import { getDb, type Ejecutor } from "./db/cliente";
import { cotizaciones, negocios } from "./db/esquema";
import { aplicarDatos } from "./editar-datos";
import { aplicarPartidas, partidasEditables } from "./editar-partidas";
import { AppError } from "./errors";
import { paraCliente } from "./ganancia";
import { money2 } from "./format";
import type { QuoteResumen } from "./quote-listado";
import type { EditarCotizacionBody } from "./schemas";
import { DIAS_SEGUIMIENTO, DIAS_SEGUIMIENTO_ACEPTADA, ESTADOS_SEGUIMIENTO, estaVencida, sumarDias, yaVencio } from "./seguimiento";
import { estadoAlReabrir, type AnticipoRegla, type Condiciones, type PriceEntry, type Quote } from "./types";

/**
 * Cotizaciones en Postgres. Todas las funciones piden el negocio: la cotización de otro
 * negocio se comporta como si no existiera. La excepción es `getQuotePublica`, para el
 * link del cliente, donde el id (un UUID al azar) es el permiso.
 */

type Fila = typeof cotizaciones.$inferSelect;

/** Cotización recién armada: el folio lo pone la base al guardarla. */
export type QuoteNueva = Omit<Quote, "folio">;

export type Cambio =
  | { ok: true; quote: Quote }
  | { ok: false; reason: "not_found" | "invalid" | "sin_conceptos" | "cambio"; from?: Quote["status"] };

function aQuote(f: Fila): Quote {
  return {
    id: f.id,
    folio: f.folio,
    createdAt: f.createdAt.toISOString(),
    status: f.status,
    cliente: f.cliente,
    trabajo: f.trabajo,
    items: f.items,
    subtotal: f.subtotal,
    iva: f.iva,
    total: f.total,
    anticipo: f.anticipo,
    anticipoRegla: f.anticipoRegla,
    ...(f.condiciones ? { condiciones: f.condiciones } : {}),
    transcripcion: f.transcripcion,
    mensaje: f.mensaje,
    steps: f.steps,
    ...(f.faltantes ? { faltantes: f.faltantes } : {}),
    followUpAt: f.followUpAt.toISOString(),
    ...(f.enviadaAt ? { enviadaAt: f.enviadaAt.toISOString() } : {}),
    ...(f.aceptadaAt ? { aceptadaAt: f.aceptadaAt.toISOString() } : {}),
    ...(f.aceptadaPorCliente ? { aceptadaPorCliente: true } : {}),
    ...(f.pagadoAt ? { pagadoAt: f.pagadoAt.toISOString() } : {}),
    fotos: f.fotos,
    origen: f.origen,
  };
}

/**
 * Postgres no guarda el carácter nulo ni medio emoji (lo que deja un `slice` a la mitad).
 * Uno solo en la nota o en la respuesta de la IA haría fallar el guardado completo.
 */
export function textoGuardable<T>(v: T): T {
  if (typeof v === "string") return v.replace(/\u0000/g, "").replace(/\p{Surrogate}/gu, "") as T;
  if (Array.isArray(v)) return v.map(textoGuardable) as T;
  if (v && typeof v === "object") {
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, textoGuardable(x)])) as T;
  }
  return v;
}

const aFecha = (iso: string | undefined) => (iso ? new Date(iso) : null);

function aFila(q: Quote, negocioId: string): typeof cotizaciones.$inferInsert {
  const limpia = textoGuardable(q);
  return {
    id: limpia.id,
    negocioId,
    folio: limpia.folio,
    status: limpia.status,
    createdAt: new Date(limpia.createdAt),
    enviadaAt: aFecha(limpia.enviadaAt),
    followUpAt: new Date(limpia.followUpAt),
    aceptadaAt: aFecha(limpia.aceptadaAt),
    aceptadaPorCliente: limpia.aceptadaPorCliente ?? false,
    pagadoAt: aFecha(limpia.pagadoAt),
    cliente: limpia.cliente,
    trabajo: limpia.trabajo,
    items: limpia.items,
    steps: limpia.steps,
    faltantes: limpia.faltantes?.length ? limpia.faltantes : null,
    subtotal: limpia.subtotal,
    iva: limpia.iva,
    total: limpia.total,
    anticipo: limpia.anticipo,
    anticipoRegla: limpia.anticipoRegla,
    condiciones: limpia.condiciones ?? null,
    transcripcion: limpia.transcripcion,
    mensaje: limpia.mensaje,
    fotos: limpia.fotos,
    origen: limpia.origen,
  };
}

const esDe = (negocioId: string, id: string) => and(eq(cotizaciones.negocioId, negocioId), eq(cotizaciones.id, id));

export function folioDe(numero: number, fecha = new Date()): string {
  return `COT-${fecha.getFullYear()}-${String(numero).padStart(4, "0")}`;
}

/** Texto de una llave de un jsonb; vacío si falta. */
const textoDe = (columna: AnyPgColumn, llave: string) => sql<string>`coalesce(${columna}->>${llave}, '')`;

/**
 * Las cotizaciones del negocio para el tablero y `GET /api/quotes`, de la más nueva a la más vieja.
 * Solo el resumen: las partidas, los pasos, la transcripción y el mensaje (las dos terceras partes
 * de cada fila) se quedan en la base.
 */
export async function listResumen(negocioId: string): Promise<QuoteResumen[]> {
  const filas = await getDb()
    .select({
      id: cotizaciones.id,
      folio: cotizaciones.folio,
      createdAt: cotizaciones.createdAt,
      status: cotizaciones.status,
      nombre: textoDe(cotizaciones.cliente, "nombre"),
      telefono: textoDe(cotizaciones.cliente, "telefono"),
      oficio: textoDe(cotizaciones.trabajo, "oficio"),
      descripcion: textoDe(cotizaciones.trabajo, "descripcion"),
      subtotal: cotizaciones.subtotal,
      iva: cotizaciones.iva,
      total: cotizaciones.total,
      anticipo: cotizaciones.anticipo,
      followUpAt: cotizaciones.followUpAt,
      enviadaAt: cotizaciones.enviadaAt,
      pagadoAt: cotizaciones.pagadoAt,
      // La vigencia congelada al mandarla o, si no hay copia, la del negocio (como condicionesDe).
      vigenciaDias: sql<number>`coalesce((${cotizaciones.condiciones}->>'vigenciaDias')::int, (select ${negocios.vigenciaDias} from ${negocios} where ${negocios.id} = ${cotizaciones.negocioId}))`,
    })
    .from(cotizaciones)
    .where(eq(cotizaciones.negocioId, negocioId))
    .orderBy(desc(cotizaciones.createdAt));
  return filas.map((f) => ({
    id: f.id,
    folio: f.folio,
    createdAt: f.createdAt.toISOString(),
    status: f.status,
    cliente: { nombre: f.nombre, telefono: f.telefono },
    trabajo: { oficio: f.oficio, descripcion: f.descripcion },
    subtotal: f.subtotal,
    iva: f.iva,
    total: f.total,
    anticipo: f.anticipo,
    followUpAt: f.followUpAt.toISOString(),
    ...(f.enviadaAt ? { enviadaAt: f.enviadaAt.toISOString() } : {}),
    ...(f.pagadoAt ? { pagadoAt: f.pagadoAt.toISOString() } : {}),
    ...(estaVencida(f.status, f.createdAt.toISOString(), Number(f.vigenciaDias)) ? { vencida: true as const } : {}),
  }));
}

export async function getQuote(negocioId: string, id: string): Promise<Quote | undefined> {
  const [f] = await getDb().select().from(cotizaciones).where(esDe(negocioId, id)).limit(1);
  return f && aQuote(f);
}

/** Para el link del cliente, el PDF y sus imágenes: basta el id. Devuelve también de qué negocio es. */
export async function getQuotePublica(id: string): Promise<{ quote: Quote; negocioId: string } | undefined> {
  const [f] = await getDb().select().from(cotizaciones).where(eq(cotizaciones.id, id)).limit(1);
  return f && { quote: aQuote(f), negocioId: f.negocioId };
}

/** Guarda la cotización con el siguiente folio del negocio. Dos simultáneas nunca comparten folio. */
export async function insertQuote(negocioId: string, nueva: QuoteNueva): Promise<Quote> {
  return getDb().transaction(async (tx) => {
    const [n] = await tx
      .update(negocios)
      .set({ ultimoFolio: sql`${negocios.ultimoFolio} + 1` })
      .where(eq(negocios.id, negocioId))
      .returning({ folio: negocios.ultimoFolio });
    if (!n) throw new Error(`El negocio ${negocioId} no existe`);
    const [f] = await tx
      .insert(cotizaciones)
      .values(aFila({ ...nueva, folio: folioDe(n.folio) }, negocioId))
      .returning();
    return aQuote(f);
  });
}

/**
 * Lee la cotización bloqueada, decide el cambio y lo guarda en una sola transacción: entre
 * revisar el estado y escribir no se cuela otro cambio. `cambiar` devuelve null si no procede.
 *
 * Aquí también se congelan las condiciones: al dejar de ser borrador la cotización se queda con
 * las que tiene el negocio en ese momento, y si vuelve a borrador las suelta.
 */
async function conCandado(
  donde: ReturnType<typeof esDe>,
  cambiar: (q: Quote, condiciones: Condiciones, negocioId: string) => Partial<Quote> | "sin_conceptos" | "cambio" | null
): Promise<Cambio> {
  return getDb().transaction(async (tx: Ejecutor) => {
    const [f] = await tx.select().from(cotizaciones).where(donde).limit(1).for("update");
    if (!f) return { ok: false as const, reason: "not_found" as const };
    const actual = aQuote(f);
    const [negocio] = await tx
      .select({ vigenciaDias: negocios.vigenciaDias, condicionesPago: negocios.condicionesPago, garantia: negocios.garantia })
      .from(negocios)
      .where(eq(negocios.id, f.negocioId));
    const condiciones = condicionesDe(actual, negocio);
    const cambios = cambiar(actual, condiciones, f.negocioId);
    if (!cambios) return { ok: false as const, reason: "invalid" as const, from: actual.status };
    if (cambios === "sin_conceptos" || cambios === "cambio") return { ok: false as const, reason: cambios, from: actual.status };
    if (!Object.keys(cambios).length) return { ok: true as const, quote: actual };
    const nueva: Quote = { ...actual, ...cambios };
    nueva.condiciones = nueva.status === "borrador" ? undefined : condiciones;
    const [g] = await tx
      .update(cotizaciones)
      .set(aFila(nueva, f.negocioId))
      .where(eq(cotizaciones.id, f.id))
      .returning();
    return { ok: true as const, quote: aQuote(g) };
  });
}

/** Una cotización en $0.00 no se manda ni se acepta: primero lleva al menos un concepto. */
const PIDEN_CONCEPTOS: readonly Quote["status"][] = ["enviada", "aceptada", "anticipo_pagado"];

/** Cambia el estado si `allow` lo permite. El mismo estado es idempotente. */
export async function transitionQuote(
  negocioId: string,
  id: string,
  next: Quote["status"],
  allow: (from: Quote["status"], to: Quote["status"]) => boolean
): Promise<Cambio> {
  return conCandado(esDe(negocioId, id), (q) => {
    if (!allow(q.status, next)) return null;
    if (q.status === next) return {};
    const reabre = q.status === "perdida";
    if (reabre && next !== estadoAlReabrir(q)) return null;
    if (PIDEN_CONCEPTOS.includes(next) && !q.items.length) return "sin_conceptos";
    const now = new Date();
    return {
      status: next,
      ...(next === "anticipo_pagado" ? { pagadoAt: now.toISOString() } : {}),
      // El seguimiento cuenta desde que se manda y, de nuevo, desde que se acepta.
      // Reabrir no la vuelve a mandar: conserva las fechas que tenía.
      ...(next === "enviada" && !reabre
        ? { enviadaAt: now.toISOString(), followUpAt: sumarDias(now, DIAS_SEGUIMIENTO).toISOString() }
        : {}),
      ...(next === "aceptada"
        ? { aceptadaAt: now.toISOString(), followUpAt: sumarDias(now, DIAS_SEGUIMIENTO_ACEPTADA).toISOString() }
        : {}),
      // Se reabrió: la aceptación anterior ya no cuenta.
      ...(next === "borrador" || next === "enviada" ? { aceptadaAt: undefined, aceptadaPorCliente: undefined } : {}),
    };
  });
}

/**
 * Huella de lo que ve el cliente en su link (conceptos, montos, anticipo, descripción). La página
 * la manda al aceptar: si el negocio cambió la cotización mientras tanto, ya no coincide.
 */
export function versionCliente(q: Quote): string {
  return createHash("sha256").update(JSON.stringify({ ...paraCliente(q), status: undefined })).digest("base64url");
}

/**
 * El cliente acepta desde su link. Repetirlo (doble toque, volver a abrir) no cambia nada.
 * Solo se acepta una cotización enviada, vigente y en la versión que vio el cliente (`version`,
 * ver versionCliente): un borrador o una cotización que el negocio cambió después no.
 * Ya aceptada, el negocio no puede cambiar partidas ni anticipo, así que lo guardado es lo aceptado.
 *
 * `avisarA` es el negocio al que hay que avisarle: solo viene cuando la aceptó esta llamada.
 */
export async function aceptarPorCliente(id: string, version: string): Promise<Cambio & { avisarA?: string }> {
  let avisarA: string | undefined;
  const cambio = await conCandado(eq(cotizaciones.id, id), (q, { vigenciaDias }, negocioId) => {
    if (q.status === "aceptada" || q.status === "anticipo_pagado") return {};
    if (q.status === "perdida" || yaVencio(q.createdAt, vigenciaDias)) return null;
    // Borrador o sin conceptos: el negocio todavía la prepara.
    if (q.status !== "enviada" || !q.items.length) return "sin_conceptos";
    if (version !== versionCliente(q)) return "cambio";
    avisarA = negocioId;
    const now = new Date();
    return {
      status: "aceptada",
      aceptadaAt: now.toISOString(),
      aceptadaPorCliente: true,
      followUpAt: sumarDias(now, DIAS_SEGUIMIENTO_ACEPTADA).toISOString(),
    };
  });
  return { ...cambio, avisarA };
}

/** Borra una cotización que no se ha mandado. Las demás ya las vio el cliente y se conservan. */
export async function borrarBorrador(negocioId: string, id: string): Promise<{ ok: true } | { ok: false; reason: "not_found" | "invalid" }> {
  const [f] = await getDb()
    .delete(cotizaciones)
    .where(and(esDe(negocioId, id), eq(cotizaciones.status, "borrador")))
    .returning({ id: cotizaciones.id });
  if (f) return { ok: true };
  return { ok: false, reason: (await getQuote(negocioId, id)) ? "invalid" : "not_found" };
}

/** Mueve el seguimiento `dias` días a partir de ahora. Solo si espera respuesta o anticipo. */
export async function posponerSeguimiento(negocioId: string, id: string, dias: number): Promise<Cambio> {
  return conCandado(esDe(negocioId, id), (q) =>
    ESTADOS_SEGUIMIENTO.includes(q.status) ? { followUpAt: sumarDias(new Date(), dias).toISOString() } : null
  );
}

/**
 * Renueva una cotización enviada que ya venció: queda fechada hoy, con la misma vigencia y las
 * mismas condiciones, y el seguimiento vuelve a contar desde hoy. El cliente puede aceptarla otra vez.
 */
export async function renovarVigencia(negocioId: string, id: string): Promise<Cambio> {
  return conCandado(esDe(negocioId, id), (q, { vigenciaDias }) => {
    if (!estaVencida(q.status, q.createdAt, vigenciaDias)) return null;
    const now = new Date();
    return {
      createdAt: now.toISOString(),
      enviadaAt: now.toISOString(),
      followUpAt: sumarDias(now, DIAS_SEGUIMIENTO).toISOString(),
    };
  });
}

/**
 * Guarda el nombre y/o el teléfono del cliente que la nota no traía y quita de `faltantes`
 * las frases que los pedían. No aplica a cotizaciones con anticipo pagado ni perdidas.
 * Los datos ya deben venir validados y normalizados (ver completarDatosBodySchema).
 */
export async function completarDatosCliente(
  negocioId: string,
  id: string,
  datos: { nombre?: string; telefono?: string }
): Promise<Cambio> {
  return conCandado(esDe(negocioId, id), (q) => {
    if (ESTADOS_SIN_COMPLETAR.includes(q.status)) return null;
    return {
      cliente: {
        ...q.cliente,
        ...(datos.nombre !== undefined ? { nombre: datos.nombre } : {}),
        ...(datos.telefono !== undefined ? { telefono: datos.telefono } : {}),
      },
      faltantes: quitarFaltantes(q.faltantes, {
        nombre: datos.nombre !== undefined,
        telefono: datos.telefono !== undefined,
      }),
    };
  });
}

/**
 * Guarda lo que corrigió el dueño: las partidas, con sus totales (lib/editar-partidas.ts), y los
 * datos del cliente y del trabajo (lib/editar-datos.ts). Todo o nada. Solo en borrador o enviada:
 * aceptada ya es un acuerdo. Los datos inválidos lanzan AppError 400.
 */
export async function editarCotizacion(
  negocioId: string,
  id: string,
  { partidas, datos }: EditarCotizacionBody,
  catalog: readonly PriceEntry[]
): Promise<Cambio> {
  return conCandado(esDe(negocioId, id), (q) => {
    if (!partidasEditables(q.status)) return null;
    const conDatos = datos ? aplicarDatos(q, datos) : {};
    return { ...conDatos, ...(partidas ? aplicarPartidas({ ...q, ...conDatos }, partidas, catalog) : {}) };
  });
}

/** Cambia cuánto se pide de anticipo. Mismos estados que las partidas: aceptada ya tiene un monto acordado. */
export async function cambiarAnticipo(negocioId: string, id: string, regla: AnticipoRegla): Promise<Cambio> {
  return conCandado(esDe(negocioId, id), (q) => {
    if (!partidasEditables(q.status)) return null;
    if (regla.tipo === "monto" && regla.valor > q.total) {
      throw new AppError(`El anticipo no puede pasar del total (${money2(q.total)}).`, 400);
    }
    return { anticipoRegla: regla, anticipo: calcularAnticipo(q.total, regla) };
  });
}
