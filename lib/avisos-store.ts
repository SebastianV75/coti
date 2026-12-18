import { and, desc, eq, inArray } from "drizzle-orm";
import type { Suscripcion } from "./avisos-input";
import { getDb } from "./db/cliente";
import { suscripcionesPush } from "./db/esquema";

/** Equipos que un negocio puede tener con avisos; al pasarse se sueltan los más viejos. */
export const MAX_EQUIPOS = 10;

export async function guardarSuscripcion(negocioId: string, { endpoint, keys }: Suscripcion): Promise<void> {
  const fila = { negocioId, p256dh: keys.p256dh, auth: keys.auth, createdAt: new Date() };
  await getDb()
    .insert(suscripcionesPush)
    .values({ endpoint, ...fila })
    .onConflictDoUpdate({ target: suscripcionesPush.endpoint, set: fila });
  const sobran = await getDb()
    .select({ endpoint: suscripcionesPush.endpoint })
    .from(suscripcionesPush)
    .where(eq(suscripcionesPush.negocioId, negocioId))
    .orderBy(desc(suscripcionesPush.createdAt))
    .offset(MAX_EQUIPOS);
  if (sobran.length) {
    await getDb().delete(suscripcionesPush).where(inArray(suscripcionesPush.endpoint, sobran.map((s) => s.endpoint)));
  }
}

export async function suscripcionesDe(negocioId: string) {
  return getDb().select().from(suscripcionesPush).where(eq(suscripcionesPush.negocioId, negocioId));
}

/** El dueño apaga los avisos en un equipo: solo puede borrar los de su negocio. */
export async function borrarSuscripcion(negocioId: string, endpoint: string): Promise<void> {
  await getDb()
    .delete(suscripcionesPush)
    .where(and(eq(suscripcionesPush.negocioId, negocioId), eq(suscripcionesPush.endpoint, endpoint)));
}

/** El servicio push dijo que ese equipo ya no existe. */
export async function borrarSuscripcionMuerta(endpoint: string): Promise<void> {
  await getDb().delete(suscripcionesPush).where(eq(suscripcionesPush.endpoint, endpoint));
}
