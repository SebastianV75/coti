import { eq } from "drizzle-orm";
import { CATALOG } from "../lib/catalog";
import { getDb } from "../lib/db/cliente";
import { conceptos, cotizaciones, negocios, user } from "../lib/db/esquema";
import type { Quote } from "../lib/types";
import { CORREO_DUENO, DATABASE_URL } from "./entorno";
import { SEED } from "./seed";

// Las pruebas escriben directo en la base de la suite solo para lo que la API no permite
// (datos conocidos y fechas pasadas); lo demás pasa por la app.
process.env.DATABASE_URL = DATABASE_URL;

const aFecha = (iso?: string) => (iso ? new Date(iso) : null);

export async function negocioDelDueno(): Promise<string> {
  const [fila] = await getDb()
    .select({ id: negocios.id })
    .from(negocios)
    .innerJoin(user, eq(user.id, negocios.userId))
    .where(eq(user.email, CORREO_DUENO));
  if (!fila) throw new Error("La cuenta de la suite no tiene negocio: revisa e2e/global-setup.ts");
  return fila.id;
}

/** Vuelve a los datos conocidos: las cotizaciones de `SEED` y los 15 conceptos de ejemplo. La sesión sigue abierta. */
export async function resetData(): Promise<void> {
  const negocioId = await negocioDelDueno();
  const db = getDb();
  await db.delete(cotizaciones).where(eq(cotizaciones.negocioId, negocioId));
  await db.delete(conceptos).where(eq(conceptos.negocioId, negocioId));
  await db.insert(conceptos).values(CATALOG.map((p) => ({ ...p, negocioId })));
  await db.insert(cotizaciones).values(
    SEED.map((q) => ({
      ...q,
      negocioId,
      createdAt: new Date(q.createdAt),
      followUpAt: new Date(q.followUpAt),
      enviadaAt: aFecha(q.enviadaAt),
      aceptadaAt: aFecha(q.aceptadaAt),
      pagadoAt: aFecha(q.pagadoAt),
    }))
  );
  // Los folios de las pruebas siguen después de los del seed (0101 a 0105).
  await db.update(negocios).set({ ultimoFolio: 105 }).where(eq(negocios.id, negocioId));
}

/** Cambia el nombre del negocio de la suite y regresa el anterior para dejarlo como estaba. */
export async function renombrarNegocio(nombre: string): Promise<string> {
  const id = await negocioDelDueno();
  const [antes] = await getDb().select({ nombre: negocios.nombre }).from(negocios).where(eq(negocios.id, id));
  await getDb().update(negocios).set({ nombre }).where(eq(negocios.id, id));
  return antes.nombre;
}

/** Cambia lo que haga falta de una cotización sin pasar por las reglas de la API. */
async function cambiar(id: string, set: Partial<typeof cotizaciones.$inferInsert>): Promise<void> {
  const filas = await getDb().update(cotizaciones).set(set).where(eq(cotizaciones.id, id)).returning({ id: cotizaciones.id });
  if (!filas.length) throw new Error(`No existe la cotización ${id} en la base de la suite`);
}

const haceDias = (n: number) => new Date(Date.now() - n * 86_400_000);

/** El estado cambia sin que esta pantalla se entere, como cuando el cliente acepta desde su link. */
export async function cambiarDesdeOtroLado(id: string, status: Quote["status"]): Promise<void> {
  await cambiar(id, { status });
}

/** Deja vencido el seguimiento de una cotización: la API no permite fechas pasadas. */
export async function vencerSeguimiento(id: string, status: Quote["status"] = "enviada", diasAtras = 1): Promise<void> {
  await cambiar(id, { status, enviadaAt: haceDias(diasAtras + 3), followUpAt: haceDias(diasAtras) });
}

/** La cotización como si se hubiera hecho hace `dias`: sus precios ya vencieron (la vigencia es de 15). */
export async function envejecer(id: string, dias: number): Promise<void> {
  await cambiar(id, { createdAt: haceDias(dias) });
}
