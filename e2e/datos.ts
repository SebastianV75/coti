import { eq } from "drizzle-orm";
import { CATALOG } from "../lib/catalog";
import { getDb } from "../lib/db/cliente";
import { concepts, quotes, businesses, user } from "../lib/db/esquema";
import type { Quote } from "../lib/types";
import { OWNER_EMAIL, DATABASE_URL } from "./entorno";
import { SEED } from "./seed";

// Las pruebas escriben directo en la base de la suite solo para lo que la API no permite
// (datos conocidos y fechas pasadas); lo demás pasa por la app.
process.env.DATABASE_URL = DATABASE_URL;

const toDate = (iso?: string) => (iso ? new Date(iso) : null);

export async function ownerBusiness(): Promise<string> {
  const [row] = await getDb()
    .select({ id: businesses.id })
    .from(businesses)
    .innerJoin(user, eq(user.id, businesses.userId))
    .where(eq(user.email, OWNER_EMAIL));
  if (!row) throw new Error("La cuenta de la suite no tiene negocio: revisa e2e/global-setup.ts");
  return row.id;
}

/** Vuelve a los datos conocidos: las cotizaciones de `SEED` y los 15 conceptos de ejemplo. La sesión sigue abierta. */
export async function resetData(): Promise<void> {
  const businessId = await ownerBusiness();
  const db = getDb();
  await db.delete(quotes).where(eq(quotes.businessId, businessId));
  await db.delete(concepts).where(eq(concepts.businessId, businessId));
  await db.insert(concepts).values(CATALOG.map((p) => ({ ...p, businessId })));
  await db.insert(quotes).values(
    SEED.map((q) => ({
      ...q,
      businessId,
      createdAt: new Date(q.createdAt),
      followUpAt: new Date(q.followUpAt),
      sentAt: toDate(q.sentAt),
      acceptedAt: toDate(q.acceptedAt),
      paidAt: toDate(q.paidAt),
    }))
  );
  // Los folios de las pruebas siguen después de los del seed (0101 a 0105).
  await db.update(businesses).set({ lastFolio: 105 }).where(eq(businesses.id, businessId));
}

/** Cambia el nombre del negocio de la suite y regresa el anterior para dejarlo como estaba. */
export async function renameBusiness(name: string): Promise<string> {
  const id = await ownerBusiness();
  const [before] = await getDb().select({ name: businesses.name }).from(businesses).where(eq(businesses.id, id));
  await getDb().update(businesses).set({ name }).where(eq(businesses.id, id));
  return before.name;
}

/** Cambia lo que haga falta de una cotización sin pasar por las reglas de la API. */
async function applyChange(id: string, set: Partial<typeof quotes.$inferInsert>): Promise<void> {
  const rows = await getDb().update(quotes).set(set).where(eq(quotes.id, id)).returning({ id: quotes.id });
  if (!rows.length) throw new Error(`No existe la cotización ${id} en la base de la suite`);
}

const daysAgoText = (n: number) => new Date(Date.now() - n * 86_400_000);

/** El estado cambia sin que esta pantalla se entere, como cuando el cliente acepta desde su link. */
export async function changeFromElsewhere(id: string, status: Quote["status"]): Promise<void> {
  await applyChange(id, { status });
}

/** Deja vencido el seguimiento de una cotización: la API no permite fechas pasadas. */
export async function expireFollowUp(id: string, status: Quote["status"] = "sent", daysAgo = 1): Promise<void> {
  await applyChange(id, { status, sentAt: daysAgoText(daysAgo + 3), followUpAt: daysAgoText(daysAgo) });
}

/** La cotización como si se hubiera hecho hace `dias`: sus precios ya vencieron (la vigencia es de 15). */
export async function age(id: string, days: number): Promise<void> {
  await applyChange(id, { createdAt: daysAgoText(days) });
}
