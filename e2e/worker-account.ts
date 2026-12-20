import { expect, request, type APIRequestContext } from "@playwright/test";
import { eq } from "drizzle-orm";
import { getDb } from "../lib/db/client";
import { businesses } from "../lib/db/schema";
import { ownerBusiness, resetData } from "./data";
import { BASE_URL, ownerEmail } from "./env";
import { codeFor } from "./code";

/**
 * Creates the current worker's account through the real path (code by email and business details),
 * leaves known data in its business and returns its session. The server is already up.
 */
export async function createWorkerAccount(): Promise<Awaited<ReturnType<APIRequestContext["storageState"]>>> {
  const email = ownerEmail();
  const api = await request.newContext({ baseURL: BASE_URL, extraHTTPHeaders: { Origin: BASE_URL } });
  expect((await api.post("/api/acceso/codigo", { data: { email } })).ok(), "request the code").toBe(true);
  const code = await codeFor(email);
  expect((await api.post("/api/acceso/entrar", { data: { email, code } })).ok(), "sign in").toBe(true);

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

  const state = await api.storageState();
  await api.dispose();
  return state;
}
