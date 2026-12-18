import { eq } from "drizzle-orm";
import type { BusinessProfile } from "./business";
import { getDb } from "./db/cliente";
import { negocios } from "./db/esquema";
import type { NegocioInput } from "./negocio-input";

/** Un negocio guardado: su perfil, de quién es y si ya terminó los primeros pasos. */
export type Negocio = BusinessProfile & { id: string; bienvenida: boolean };

type Fila = typeof negocios.$inferSelect;

function aNegocio(f: Fila): Negocio {
  return {
    id: f.id,
    bienvenida: f.bienvenidaAt !== null,
    nombre: f.nombre,
    responsable: f.responsable,
    telefono: f.telefono,
    ciudad: f.ciudad,
    giro: f.giro,
    rfc: f.rfc,
    correo: f.correo,
    vigenciaDias: f.vigenciaDias,
    anticipoPct: f.anticipoPct,
    condicionesPago: f.condicionesPago,
    garantia: f.garantia,
    banco: f.banco,
    clabe: f.clabe,
    titular: f.titular,
  };
}

export async function negocioDeUsuario(userId: string): Promise<Negocio | undefined> {
  const [f] = await getDb().select().from(negocios).where(eq(negocios.userId, userId)).limit(1);
  return f && aNegocio(f);
}

export async function negocioPorId(id: string): Promise<Negocio | undefined> {
  const [f] = await getDb().select().from(negocios).where(eq(negocios.id, id)).limit(1);
  return f && aNegocio(f);
}

/** Crea el negocio de la cuenta o actualiza el que ya tiene. `input` viene de `negocioInputSchema`. */
/** El usuario dueño de un negocio. */
export async function duenoDe(negocioId: string): Promise<string | undefined> {
  const [f] = await getDb().select({ userId: negocios.userId }).from(negocios).where(eq(negocios.id, negocioId)).limit(1);
  return f?.userId;
}

export async function saveBusiness(userId: string, input: NegocioInput): Promise<Negocio> {
  const [f] = await getDb()
    .insert(negocios)
    .values({ ...input, userId })
    .onConflictDoUpdate({ target: negocios.userId, set: input })
    .returning();
  return aNegocio(f);
}

export async function terminarBienvenida(negocioId: string): Promise<void> {
  await getDb().update(negocios).set({ bienvenidaAt: new Date() }).where(eq(negocios.id, negocioId));
}
