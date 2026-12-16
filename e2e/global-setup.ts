import { expect, request } from "@playwright/test";
import { eq } from "drizzle-orm";
import { getDb } from "../lib/db/cliente";
import { negocios } from "../lib/db/esquema";
import { negocioDelDueno, resetData } from "./datos";
import { BASE_URL, CORREO_DUENO, SESION } from "./entorno";
import { codigoPara } from "./codigo";

/**
 * Crea la cuenta del dueño por el camino real (código por correo y datos del negocio),
 * guarda su sesión y deja datos conocidos. El servidor ya está arriba y con la base vacía.
 */
export default async function globalSetup() {
  const api = await request.newContext({ baseURL: BASE_URL, extraHTTPHeaders: { Origin: BASE_URL } });
  expect((await api.post("/api/acceso/codigo", { data: { correo: CORREO_DUENO } })).ok(), "pedir el código").toBe(true);
  const codigo = await codigoPara(CORREO_DUENO);
  expect((await api.post("/api/acceso/entrar", { data: { correo: CORREO_DUENO, codigo } })).ok(), "entrar").toBe(true);

  const res = await api.put("/api/negocio", {
    data: {
      nombre: "Impermeabilizaciones Valenzuela",
      responsable: "Sebastián Valenzuela",
      telefono: "33 3615 2048",
      ciudad: "Guadalajara, Jalisco",
      giro: "",
      rfc: "",
      correo: "",
      vigenciaDias: 15,
      anticipoPct: 50,
      condicionesPago: "Anticipo del 50% para arrancar; el 50% restante al terminar.",
      garantia: "12 meses en mano de obra.",
      banco: "BBVA",
      clabe: "032180000118359719",
      titular: "",
    },
  });
  expect(res.ok(), await res.text()).toBe(true);
  await getDb().update(negocios).set({ bienvenidaAt: new Date() }).where(eq(negocios.id, await negocioDelDueno()));
  await resetData();

  await api.storageState({ path: SESION });
  await api.dispose();
}
