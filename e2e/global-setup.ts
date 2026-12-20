import { expect, request } from "@playwright/test";
import { eq } from "drizzle-orm";
import { getDb } from "../lib/db/cliente";
import { businesses } from "../lib/db/esquema";
import { ownerBusiness, resetData } from "./datos";
import { BASE_URL, OWNER_EMAIL, SESSION } from "./entorno";
import { codeFor } from "./codigo";

/**
 * Crea la cuenta del dueño por el camino real (código por correo y datos del negocio),
 * guarda su sesión y deja datos conocidos. El servidor ya está arriba y con la base vacía.
 */
export default async function globalSetup() {
  const api = await request.newContext({ baseURL: BASE_URL, extraHTTPHeaders: { Origin: BASE_URL } });
  expect((await api.post("/api/acceso/codigo", { data: { email: OWNER_EMAIL } })).ok(), "pedir el código").toBe(true);
  const code = await codeFor(OWNER_EMAIL);
  expect((await api.post("/api/acceso/entrar", { data: { email: OWNER_EMAIL, code } })).ok(), "entrar").toBe(true);

  const res = await api.put("/api/negocio", {
    data: {
      name: "Impermeabilizaciones Valenzuela",
      contactName: "Sebastián Valenzuela",
      phone: "33 3615 2048",
      city: "Guadalajara, Jalisco",
      industry: "",
      rfc: "",
      email: "",
      validityDays: 15,
      depositPct: 50,
      paymentTerms: "Anticipo del 50% para arrancar; el 50% restante al terminar.",
      warranty: "12 meses en mano de obra.",
      bank: "BBVA",
      clabe: "032180000118359719",
      accountHolder: "",
    },
  });
  expect(res.ok(), await res.text()).toBe(true);
  await getDb().update(businesses).set({ onboardedAt: new Date() }).where(eq(businesses.id, await ownerBusiness()));
  await resetData();

  await api.storageState({ path: SESSION });
  await api.dispose();
}
