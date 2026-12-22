import { describe, expect, it } from "vitest";
import { businessOfUser, businessById, saveBusiness, finishOnboarding } from "@/lib/business-store";
import { validClabe, businessInputSchema } from "@/lib/business-input";
import { account, signIn, setupDb } from "./helpers";

setupDb();

const details = (over: Record<string, unknown> = {}) =>
  businessInputSchema.parse({
    name: "Climas del Bajío",
    contactName: "Marta Ruiz",
    phone: "477 123 4567",
    city: "León, Guanajuato",
    industry: "Climas y refrigeración",
    paymentTerms: "50% de anticipo y 50% al terminar.",
    warranty: "6 meses en instalación.",
    validityDays: "20",
    depositPct: "30",
    ...over,
  });

describe("business data", () => {
  it("a new account has no business until it saves one, and the welcome stays unfinished", async () => {
    const { userId } = await signIn("nueva@ejemplo.mx");
    expect(await businessOfUser(userId)).toBeUndefined();

    const n = await saveBusiness(userId, details());
    expect(n).toMatchObject({ name: "Climas del Bajío", validityDays: 20, onboarding: false, clabe: "" });
    await finishOnboarding(n.id);
    expect((await businessById(n.id))?.onboarding).toBe(true);
  });

  it("saving again updates the same business and does not repeat the welcome", async () => {
    const { userId, businessId } = account();
    const n = await saveBusiness(userId, details({ name: "Climas del Bajío Norte" }));
    expect(n.id).toBe(businessId);
    expect(n.onboarding).toBe(true);
    expect((await businessOfUser(userId))?.name).toBe("Climas del Bajío Norte");
  });
});

describe("negocioInputSchema", () => {
  const validValue = (over: Record<string, unknown>) => businessInputSchema.safeParse({ ...details(), ...over }).success;

  it("validates phone, validity and required fields", () => {
    expect(validValue({ phone: "123" })).toBe(false);
    expect(validValue({ phone: "(33) 3615-2048 ext. 5" })).toBe(false);
    expect(validValue({ phone: "33 3615 2048" })).toBe(true);
    expect(validValue({ phone: "+52 33 3615 2048" })).toBe(true);
    expect(validValue({ phone: "+52 1 33 3615 2048" })).toBe(true);
    expect(validValue({ validityDays: 0 })).toBe(false);
    expect(validValue({ validityDays: 2.5 })).toBe(false);
    for (const depositPct of [0, 101, 33.3, ""]) expect(validValue({ depositPct }), String(depositPct)).toBe(false);
    expect(validValue({ name: " " })).toBe(false);
    expect(validValue({ industry: "", contactName: "" })).toBe(true);
  });

  it("accepts a CLABE with spaces and rejects one with a changed digit", () => {
    expect(details({ clabe: "0321 8000 0118 3597 19" }).clabe).toBe("032180000118359719");
    expect(validClabe("032180000118359719")).toBe(true);
    expect(validClabe("032180000118359718")).toBe(false);
    expect(validValue({ clabe: "032180000118359718" })).toBe(false);
    expect(validValue({ clabe: "12345" })).toBe(false);
    expect(validValue({ clabe: "" })).toBe(true);
  });

  it("checks the email and uppercases the RFC", () => {
    expect(validValue({ email: "no-es-correo" })).toBe(false);
    expect(details({ rfc: "ruma800101ab1" }).rfc).toBe("RUMA800101AB1");
  });

  it("says what is wrong with each field", () => {
    const msg = (over: Record<string, unknown>) =>
      businessInputSchema.safeParse({ ...details(), ...over }).error?.issues.map((i) => i.message) ?? [];
    expect(msg({ clabe: "ABCDEFGHIJKLMNOPQR" })).toEqual(["La CLABE lleva solo números, 18 en total."]);
    expect(msg({ clabe: "12345" })).toEqual(["La CLABE lleva 18 dígitos."]);
    expect(msg({ clabe: "032180000118359718" })).toEqual(["Esa CLABE no es válida. Revisa los dígitos."]);
    // Long enough for the cleaning to cut only the extension.
    expect(msg({ phone: "+52 (33) 3615-2048 ext. 123" })).toEqual([expect.stringMatching(/sin extensión/)]);
    expect(msg({ rfc: "XXX" })).toEqual([expect.stringMatching(/^Revisa el RFC/)]);
  });

  it("accepts the RFC of a person or a company, with or without hyphens", () => {
    expect(details({ rfc: "ruma-800101-ab1" }).rfc).toBe("RUMA800101AB1");
    expect(details({ rfc: "Ñ&A 991231 XY9" }).rfc).toBe("Ñ&A991231XY9");
    expect(details({ rfc: "" }).rfc).toBe("");
    for (const rfc of ["RUMA801301AB1", "RUMA800132AB1", "RU800101AB1", "RUMA800101AB12"]) expect(validValue({ rfc }), rfc).toBe(false);
  });
});
