import { createHash } from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { calculateDeposit } from "./anticipo";
import { termsOf } from "./business";
import { INCOMPLETE_STATUSES, removeMissing } from "./cliente";
import { getDb, type Executor } from "./db/cliente";
import { quotes, businesses } from "./db/esquema";
import { applyDetails } from "./editar-datos";
import { applyLineItems, editableLineItems } from "./editar-partidas";
import { AppError } from "./errors";
import { forClient } from "./ganancia";
import { money2 } from "./format";
import type { QuoteSummary } from "./quote-listado";
import type { EditQuoteBody } from "./schemas";
import { FOLLOW_UP_DAYS, FOLLOW_UP_DAYS_ACCEPTED, FOLLOW_UP_STATUSES, isOverdue, addDays, alreadyExpired } from "./seguimiento";
import { statusOnReopen, type DepositRule, type Terms, type PriceEntry, type Quote } from "./types";

/**
 * Cotizaciones en Postgres. Todas las funciones piden el negocio: la cotización de otro
 * negocio se comporta como si no existiera. La excepción es `getQuotePublica`, para el
 * link del cliente, donde el id (un UUID al azar) es el permiso.
 */

type Row = typeof quotes.$inferSelect;

/** Cotización recién armada: el folio lo pone la base al guardarla. */
export type NewQuoteInput = Omit<Quote, "folio">;

export type ChangedValue =
  | { ok: true; quote: Quote }
  | { ok: false; reason: "not_found" | "invalid" | "no_concepts" | "change"; from?: Quote["status"] };

function aQuote(f: Row): Quote {
  return {
    id: f.id,
    folio: f.folio,
    createdAt: f.createdAt.toISOString(),
    status: f.status,
    client: f.client,
    job: f.job,
    items: f.items,
    subtotal: f.subtotal,
    iva: f.iva,
    total: f.total,
    deposit: f.deposit,
    depositRule: f.depositRule,
    ...(f.terms ? { terms: f.terms } : {}),
    transcript: f.transcript,
    message: f.message,
    steps: f.steps,
    ...(f.missing ? { missing: f.missing } : {}),
    followUpAt: f.followUpAt.toISOString(),
    ...(f.sentAt ? { sentAt: f.sentAt.toISOString() } : {}),
    ...(f.acceptedAt ? { acceptedAt: f.acceptedAt.toISOString() } : {}),
    ...(f.acceptedByClient ? { acceptedByClient: true } : {}),
    ...(f.paidAt ? { paidAt: f.paidAt.toISOString() } : {}),
    photos: f.photos,
    origin: f.origin,
  };
}

/**
 * Postgres no guarda el carácter nulo ni medio emoji (lo que deja un `slice` a la mitad).
 * Uno solo en la nota o en la respuesta de la IA haría fallar el guardado completo.
 */
export function savableText<T>(v: T): T {
  if (typeof v === "string") return v.replace(/\u0000/g, "").replace(/\p{Surrogate}/gu, "") as T;
  if (Array.isArray(v)) return v.map(savableText) as T;
  if (v && typeof v === "object") {
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, savableText(x)])) as T;
  }
  return v;
}

const toDate = (iso: string | undefined) => (iso ? new Date(iso) : null);

function toRow(q: Quote, businessId: string): typeof quotes.$inferInsert {
  const clean = savableText(q);
  return {
    id: clean.id,
    businessId,
    folio: clean.folio,
    status: clean.status,
    createdAt: new Date(clean.createdAt),
    sentAt: toDate(clean.sentAt),
    followUpAt: new Date(clean.followUpAt),
    acceptedAt: toDate(clean.acceptedAt),
    acceptedByClient: clean.acceptedByClient ?? false,
    paidAt: toDate(clean.paidAt),
    client: clean.client,
    job: clean.job,
    items: clean.items,
    steps: clean.steps,
    missing: clean.missing?.length ? clean.missing : null,
    subtotal: clean.subtotal,
    iva: clean.iva,
    total: clean.total,
    deposit: clean.deposit,
    depositRule: clean.depositRule,
    terms: clean.terms ?? null,
    transcript: clean.transcript,
    message: clean.message,
    photos: clean.photos,
    origin: clean.origin,
  };
}

const belongsTo = (businessId: string, id: string) => and(eq(quotes.businessId, businessId), eq(quotes.id, id));

export function folioOf(number: number, date = new Date()): string {
  return `COT-${date.getFullYear()}-${String(number).padStart(4, "0")}`;
}

/** Texto de una llave de un jsonb; vacío si falta. */
const textOf = (column: AnyPgColumn, key: string) => sql<string>`coalesce(${column}->>${key}, '')`;

/**
 * Las cotizaciones del negocio para el tablero y `GET /api/quotes`, de la más nueva a la más vieja.
 * Solo el resumen: las partidas, los pasos, la transcripción y el mensaje (las dos terceras partes
 * de cada fila) se quedan en la base.
 */
export async function listSummaries(businessId: string): Promise<QuoteSummary[]> {
  const rows = await getDb()
    .select({
      id: quotes.id,
      folio: quotes.folio,
      createdAt: quotes.createdAt,
      status: quotes.status,
      name: textOf(quotes.client, "name"),
      phone: textOf(quotes.client, "phone"),
      trade: textOf(quotes.job, "trade"),
      description: textOf(quotes.job, "description"),
      subtotal: quotes.subtotal,
      iva: quotes.iva,
      total: quotes.total,
      deposit: quotes.deposit,
      followUpAt: quotes.followUpAt,
      sentAt: quotes.sentAt,
      paidAt: quotes.paidAt,
      // La vigencia congelada al mandarla o, si no hay copia, la del negocio (como condicionesDe).
      validityDays: sql<number>`coalesce((${quotes.terms}->>'validityDays')::int, (select ${businesses.validityDays} from ${businesses} where ${businesses.id} = ${quotes.businessId}))`,
    })
    .from(quotes)
    .where(eq(quotes.businessId, businessId))
    .orderBy(desc(quotes.createdAt));
  return rows.map((f) => ({
    id: f.id,
    folio: f.folio,
    createdAt: f.createdAt.toISOString(),
    status: f.status,
    client: { name: f.name, phone: f.phone },
    job: { trade: f.trade, description: f.description },
    subtotal: f.subtotal,
    iva: f.iva,
    total: f.total,
    deposit: f.deposit,
    followUpAt: f.followUpAt.toISOString(),
    ...(f.sentAt ? { sentAt: f.sentAt.toISOString() } : {}),
    ...(f.paidAt ? { paidAt: f.paidAt.toISOString() } : {}),
    ...(isOverdue(f.status, f.createdAt.toISOString(), Number(f.validityDays)) ? { overdue: true as const } : {}),
  }));
}

export async function getQuote(businessId: string, id: string): Promise<Quote | undefined> {
  const [f] = await getDb().select().from(quotes).where(belongsTo(businessId, id)).limit(1);
  return f && aQuote(f);
}

/** Para el link del cliente, el PDF y sus imágenes: basta el id. Devuelve también de qué negocio es. */
export async function getPublicQuote(id: string): Promise<{ quote: Quote; businessId: string } | undefined> {
  const [f] = await getDb().select().from(quotes).where(eq(quotes.id, id)).limit(1);
  return f && { quote: aQuote(f), businessId: f.businessId };
}

/** Guarda la cotización con el siguiente folio del negocio. Dos simultáneas nunca comparten folio. */
export async function insertQuote(businessId: string, newQuote: NewQuoteInput): Promise<Quote> {
  return getDb().transaction(async (tx) => {
    const [n] = await tx
      .update(businesses)
      .set({ lastFolio: sql`${businesses.lastFolio} + 1` })
      .where(eq(businesses.id, businessId))
      .returning({ folio: businesses.lastFolio });
    if (!n) throw new Error(`El negocio ${businessId} no existe`);
    const [f] = await tx
      .insert(quotes)
      .values(toRow({ ...newQuote, folio: folioOf(n.folio) }, businessId))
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
async function withLock(
  where: ReturnType<typeof belongsTo>,
  applyChange: (q: Quote, terms: Terms, businessId: string) => Partial<Quote> | "no_concepts" | "change" | null
): Promise<ChangedValue> {
  return getDb().transaction(async (tx: Executor) => {
    const [f] = await tx.select().from(quotes).where(where).limit(1).for("update");
    if (!f) return { ok: false as const, reason: "not_found" as const };
    const current = aQuote(f);
    const [business] = await tx
      .select({ validityDays: businesses.validityDays, paymentTerms: businesses.paymentTerms, warranty: businesses.warranty })
      .from(businesses)
      .where(eq(businesses.id, f.businessId));
    const terms = termsOf(current, business);
    const changes = applyChange(current, terms, f.businessId);
    if (!changes) return { ok: false as const, reason: "invalid" as const, from: current.status };
    if (changes === "no_concepts" || changes === "change") return { ok: false as const, reason: changes, from: current.status };
    if (!Object.keys(changes).length) return { ok: true as const, quote: current };
    const newQuote: Quote = { ...current, ...changes };
    newQuote.terms = newQuote.status === "draft" ? undefined : terms;
    const [g] = await tx
      .update(quotes)
      .set(toRow(newQuote, f.businessId))
      .where(eq(quotes.id, f.id))
      .returning();
    return { ok: true as const, quote: aQuote(g) };
  });
}

/** Una cotización en $0.00 no se manda ni se acepta: primero lleva al menos un concepto. */
const ASK_CONCEPTS: readonly Quote["status"][] = ["sent", "accepted", "deposit_paid"];

/** Cambia el estado si `allow` lo permite. El mismo estado es idempotente. */
export async function transitionQuote(
  businessId: string,
  id: string,
  next: Quote["status"],
  allow: (from: Quote["status"], to: Quote["status"]) => boolean
): Promise<ChangedValue> {
  return withLock(belongsTo(businessId, id), (q) => {
    if (!allow(q.status, next)) return null;
    if (q.status === next) return {};
    const reopens = q.status === "lost";
    if (reopens && next !== statusOnReopen(q)) return null;
    if (ASK_CONCEPTS.includes(next) && !q.items.length) return "no_concepts";
    const now = new Date();
    return {
      status: next,
      ...(next === "deposit_paid" ? { paidAt: now.toISOString() } : {}),
      // El seguimiento cuenta desde que se manda y, de nuevo, desde que se acepta.
      // Reabrir no la vuelve a mandar: conserva las fechas que tenía.
      ...(next === "sent" && !reopens
        ? { sentAt: now.toISOString(), followUpAt: addDays(now, FOLLOW_UP_DAYS).toISOString() }
        : {}),
      ...(next === "accepted"
        ? { acceptedAt: now.toISOString(), followUpAt: addDays(now, FOLLOW_UP_DAYS_ACCEPTED).toISOString() }
        : {}),
      // Se reabrió: la aceptación anterior ya no cuenta.
      ...(next === "draft" || next === "sent" ? { acceptedAt: undefined, acceptedByClient: undefined } : {}),
    };
  });
}

/**
 * Huella de lo que ve el cliente en su link (conceptos, montos, anticipo, descripción). La página
 * la manda al aceptar: si el negocio cambió la cotización mientras tanto, ya no coincide.
 */
export function clientVersion(q: Quote): string {
  return createHash("sha256").update(JSON.stringify({ ...forClient(q), status: undefined })).digest("base64url");
}

/**
 * El cliente acepta desde su link. Repetirlo (doble toque, volver a abrir) no cambia nada.
 * Solo se acepta una cotización enviada, vigente y en la versión que vio el cliente (`version`,
 * ver versionCliente): un borrador o una cotización que el negocio cambió después no.
 * Ya aceptada, el negocio no puede cambiar partidas ni anticipo, así que lo guardado es lo aceptado.
 *
 * `avisarA` es el negocio al que hay que avisarle: solo viene cuando la aceptó esta llamada.
 */
export async function acceptByClient(id: string, version: string): Promise<ChangedValue & { notifyTo?: string }> {
  let notifyTo: string | undefined;
  const change = await withLock(eq(quotes.id, id), (q, { validityDays }, businessId) => {
    if (q.status === "accepted" || q.status === "deposit_paid") return {};
    if (q.status === "lost" || alreadyExpired(q.createdAt, validityDays)) return null;
    // Borrador o sin conceptos: el negocio todavía la prepara.
    if (q.status !== "sent" || !q.items.length) return "no_concepts";
    if (version !== clientVersion(q)) return "change";
    notifyTo = businessId;
    const now = new Date();
    return {
      status: "accepted",
      acceptedAt: now.toISOString(),
      acceptedByClient: true,
      followUpAt: addDays(now, FOLLOW_UP_DAYS_ACCEPTED).toISOString(),
    };
  });
  return { ...change, notifyTo };
}

/** Borra una cotización que no se ha mandado. Las demás ya las vio el cliente y se conservan. */
export async function deleteDraft(businessId: string, id: string): Promise<{ ok: true } | { ok: false; reason: "not_found" | "invalid" }> {
  const [f] = await getDb()
    .delete(quotes)
    .where(and(belongsTo(businessId, id), eq(quotes.status, "draft")))
    .returning({ id: quotes.id });
  if (f) return { ok: true };
  return { ok: false, reason: (await getQuote(businessId, id)) ? "invalid" : "not_found" };
}

/** Mueve el seguimiento `dias` días a partir de ahora. Solo si espera respuesta o anticipo. */
export async function postponeFollowUp(businessId: string, id: string, days: number): Promise<ChangedValue> {
  return withLock(belongsTo(businessId, id), (q) =>
    FOLLOW_UP_STATUSES.includes(q.status) ? { followUpAt: addDays(new Date(), days).toISOString() } : null
  );
}

/**
 * Renueva una cotización enviada que ya venció: queda fechada hoy, con la misma vigencia y las
 * mismas condiciones, y el seguimiento vuelve a contar desde hoy. El cliente puede aceptarla otra vez.
 */
export async function renewValidity(businessId: string, id: string): Promise<ChangedValue> {
  return withLock(belongsTo(businessId, id), (q, { validityDays }) => {
    if (!isOverdue(q.status, q.createdAt, validityDays)) return null;
    const now = new Date();
    return {
      createdAt: now.toISOString(),
      sentAt: now.toISOString(),
      followUpAt: addDays(now, FOLLOW_UP_DAYS).toISOString(),
    };
  });
}

/**
 * Guarda el nombre y/o el teléfono del cliente que la nota no traía y quita de `faltantes`
 * las frases que los pedían. No aplica a cotizaciones con anticipo pagado ni perdidas.
 * Los datos ya deben venir validados y normalizados (ver completarDatosBodySchema).
 */
export async function completeClientDetails(
  businessId: string,
  id: string,
  details: { name?: string; phone?: string }
): Promise<ChangedValue> {
  return withLock(belongsTo(businessId, id), (q) => {
    if (INCOMPLETE_STATUSES.includes(q.status)) return null;
    return {
      client: {
        ...q.client,
        ...(details.name !== undefined ? { name: details.name } : {}),
        ...(details.phone !== undefined ? { phone: details.phone } : {}),
      },
      missing: removeMissing(q.missing, {
        name: details.name !== undefined,
        phone: details.phone !== undefined,
      }),
    };
  });
}

/**
 * Guarda lo que corrigió el dueño: las partidas, con sus totales (lib/editar-partidas.ts), y los
 * datos del cliente y del trabajo (lib/editar-datos.ts). Todo o nada. Solo en borrador o enviada:
 * aceptada ya es un acuerdo. Los datos inválidos lanzan AppError 400.
 */
export async function editQuote(
  businessId: string,
  id: string,
  { lineItems, details }: EditQuoteBody,
  catalog: readonly PriceEntry[]
): Promise<ChangedValue> {
  return withLock(belongsTo(businessId, id), (q) => {
    if (!editableLineItems(q.status)) return null;
    const withDetails = details ? applyDetails(q, details) : {};
    return { ...withDetails, ...(lineItems ? applyLineItems({ ...q, ...withDetails }, lineItems, catalog) : {}) };
  });
}

/** Cambia cuánto se pide de anticipo. Mismos estados que las partidas: aceptada ya tiene un monto acordado. */
export async function changeDeposit(businessId: string, id: string, rule: DepositRule): Promise<ChangedValue> {
  return withLock(belongsTo(businessId, id), (q) => {
    if (!editableLineItems(q.status)) return null;
    if (rule.type === "amount" && rule.value > q.total) {
      throw new AppError(`El anticipo no puede pasar del total (${money2(q.total)}).`, 400);
    }
    return { depositRule: rule, deposit: calculateDeposit(q.total, rule) };
  });
}
