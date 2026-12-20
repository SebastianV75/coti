import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as codigoRoute from "@/app/api/acceso/codigo/route";
import * as entrarRoute from "@/app/api/acceso/entrar/route";
import * as salirRoute from "@/app/api/acceso/salir/route";
import * as bienvenidaRoute from "@/app/api/bienvenida/route";
import * as negocioRoute from "@/app/api/negocio/route";
import * as quotesRoute from "@/app/api/quotes/route";
import { businessOfUser } from "@/lib/business-store";
import { listCatalog } from "@/lib/catalog-store";
import { getDb } from "@/lib/db/client";
import { user, verification } from "@/lib/db/schema";
import { signIn, request, setupDb } from "./helpers";

setupDb();

const emails: { to: string; subject: string; text: string }[] = [];
vi.mock("@/lib/email", async (original) => ({
  ...(await original<typeof import("@/lib/email")>()),
  sendEmail: vi.fn(async (c: (typeof emails)[number]) => void emails.push(c)),
}));

beforeEach(() => {
  emails.length = 0;
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());

const post = (route: string, body: unknown, cookie = "") =>
  request(route, { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" }, cookie });

const requestCode = (email: string) => codigoRoute.POST(post("/api/acceso/codigo", { email }));
const withCode = (email: string, code: string) => entrarRoute.POST(post("/api/acceso/entrar", { email, code }));
const codeOf = () => emails.at(-1)!.text.match(/\b\d{6}\b/)![0];
const cookieOf = (res: Response) => res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");

describe("sign in with a code", () => {
  it("new email: sends the code, creates the account and leads to the welcome page", async () => {
    expect((await requestCode(" Nueva@Ejemplo.MX ")).status).toBe(200);
    expect(emails[0].to).toBe("nueva@ejemplo.mx");

    const res = await withCode("nueva@ejemplo.mx", codeOf());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ target: "/bienvenida" });
    const cookie = res.headers.getSetCookie().join("\n");
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
  });

  it("someone who already finished the welcome goes straight to the dashboard, in the same account", async () => {
    await requestCode("dueno@ejemplo.mx");
    const res = await withCode("dueno@ejemplo.mx", codeOf());
    expect(await res.json()).toEqual({ target: "/" });
    expect(await getDb().select().from(user)).toHaveLength(1);
  });

  it("a code works only once", async () => {
    await requestCode("unavez@ejemplo.mx");
    const code = codeOf();
    expect((await withCode("unavez@ejemplo.mx", code)).status).toBe(200);
    expect((await withCode("unavez@ejemplo.mx", code)).status).toBe(410);
  });

  it("after three failed attempts the code stops working", async () => {
    await requestCode("intentos@ejemplo.mx");
    const code = codeOf();
    const badValue = code === "000000" ? "111111" : "000000";
    for (let i = 0; i < 3; i++) {
      const res = await withCode("intentos@ejemplo.mx", badValue);
      expect(res.status).toBe(400);
      expect((await res.json()).error).toMatch(/no es correcto/);
      expect(res.headers.getSetCookie()).toEqual([]);
    }
    // The 4th uses up the attempts; from the 5th on the code no longer exists, and even the right one does not get in.
    for (const [attempt, message] of [[badValue, /demasiados intentos.*Pide uno nuevo/], [badValue, /ya no sirve/], [code, /ya no sirve/]] as const) {
      const res = await withCode("intentos@ejemplo.mx", attempt);
      expect(res.status).toBe(410);
      expect((await res.json()).error).toMatch(message);
      expect(res.headers.getSetCookie()).toEqual([]);
    }
    await requestCode("intentos@ejemplo.mx");
    expect((await withCode("intentos@ejemplo.mx", codeOf())).status).toBe(200);
  });

  it("an expired code is rejected", async () => {
    await requestCode("tarde@ejemplo.mx");
    await getDb().update(verification).set({ expiresAt: new Date(Date.now() - 1000) });
    expect((await withCode("tarde@ejemplo.mx", codeOf())).status).toBe(410);
  });

  it("the code for one email does not open another account", async () => {
    await requestCode("uno@ejemplo.mx");
    expect((await withCode("dueno@ejemplo.mx", codeOf())).status).toBe(410);
  });

  it("the code is not stored in plain text", async () => {
    await requestCode("hash@ejemplo.mx");
    expect(JSON.stringify(await getDb().select().from(verification))).not.toContain(codeOf());
  });

  it("codes are not sent to the same email nonstop", async () => {
    for (let i = 0; i < 6; i++) expect((await requestCode("buzon@ejemplo.mx")).status).toBe(200);
    const res = await requestCode("buzon@ejemplo.mx");
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(emails).toHaveLength(6);
  });

  describe("code quota", () => {
    beforeEach(() => vi.stubEnv("COTI_TRUST_PROXY", "1"));
    afterEach(() => vi.unstubAllEnvs());
    const since = (ip: string, email: string) =>
      codigoRoute.POST(
        request("/api/acceso/codigo", {
          method: "POST",
          body: JSON.stringify({ email }),
          headers: { "content-type": "application/json", "x-real-ip": ip },
          cookie: "",
        })
      );

    it("a stranger who uses up their quota does not block the email owner's codes", async () => {
      for (let i = 0; i < 6; i++) expect((await since("203.0.113.9", "victima@ejemplo.mx")).status).toBe(200);
      expect((await since("203.0.113.9", "victima@ejemplo.mx")).status).toBe(429);
      expect((await since("198.51.100.7", "victima@ejemplo.mx")).status).toBe(200);
    });

    it("the same inbox has a cap even if requests come from many IPs", async () => {
      for (let i = 0; i < 20; i++) expect((await since(`203.0.113.${i}`, "buzon2@ejemplo.mx")).status).toBe(200);
      expect((await since("198.51.100.99", "buzon2@ejemplo.mx")).status).toBe(429);
    });

    it("Gmail +tag and dot aliases count as the same inbox, and the email goes to what was typed", async () => {
      const alias = ["v.ictima@gmail.com", "victima+1@gmail.com", "vic.tima+x@googlemail.com", "victima@gmail.com", "VICTIMA+2@gmail.com", "v.i.c.t.i.m.a@gmail.com"];
      for (const a of alias) expect((await since("203.0.113.50", a)).status).toBe(200);
      expect((await since("203.0.113.50", "victima+7@gmail.com")).status).toBe(429);
      expect(emails[1].to).toBe("victima+1@gmail.com");
    });
  });

  it("badly typed email or code → 400", async () => {
    expect((await requestCode("no-es-correo")).status).toBe(400);
    expect((await withCode("a@ejemplo.mx", "12")).status).toBe(400);
    expect(emails).toEqual([]);
  });

  it("signing out ends the session on the server, not just in the browser", async () => {
    const { cookie } = await signIn("dueno@ejemplo.mx");
    expect((await quotesRoute.GET(request("/api/quotes", { cookie }))).status).toBe(200);
    expect((await salirRoute.POST(post("/api/acceso/salir", {}, cookie))).status).toBe(200);
    expect((await quotesRoute.GET(request("/api/quotes", { cookie }))).status).toBe(401);
  });
});

describe("first steps of a new account", () => {
  const business = {
    name: "Pinturas Ríos",
    contactName: "Ana Ríos",
    phone: "33 1234 5678",
    city: "Zapopan, Jalisco",
    industry: "Pintura",
    paymentTerms: "50% de anticipo.",
    warranty: "6 meses.",
    validityDays: 15,
    depositPct: 30,
  };
  const concepts = [{ concept: "Pintura interior", category: "Pintura", unit: "m²", price: 95 }];

  it("business, prices and first quote", async () => {
    await requestCode("ana@ejemplo.mx");
    const cookie = cookieOf(await withCode("ana@ejemplo.mx", codeOf()));
    const { userId } = await signIn("ana@ejemplo.mx");

    // Before the business is saved, the other routes explain what is missing.
    expect((await quotesRoute.GET(request("/api/quotes", { cookie }))).status).toBe(409);
    expect((await bienvenidaRoute.POST(post("/api/bienvenida", { concepts }, cookie))).status).toBe(409);

    const put = request("/api/negocio", { method: "PUT", body: JSON.stringify(business), cookie });
    expect((await negocioRoute.PUT(put)).status).toBe(200);
    expect((await businessOfUser(userId))?.onboarding).toBe(false);

    const res = await bienvenidaRoute.POST(post("/api/bienvenida", { concepts }, cookie));
    expect(await res.json()).toEqual({ added: 1 });
    const n = (await businessOfUser(userId))!;
    expect(n.onboarding).toBe(true);
    expect(await listCatalog(n.id)).toHaveLength(1);

    const form = new FormData();
    form.append("note", "Pintura interior de la sala de Beto, 40 metros");
    const { quote } = await (await quotesRoute.POST(request("/api/quotes", { method: "POST", body: form, cookie }))).json();
    expect(quote.folio).toMatch(/-0001$/);
    expect(quote.subtotal).toBe(3800);
  });

  it("it can be finished without prices, and repeating it does not duplicate them", async () => {
    const { userId, cookie } = await signIn("beto@ejemplo.mx");
    await negocioRoute.PUT(request("/api/negocio", { method: "PUT", body: JSON.stringify(business), cookie }));
    expect((await bienvenidaRoute.POST(post("/api/bienvenida", { concepts: [] }, cookie))).status).toBe(200);
    for (let i = 0; i < 2; i++) await bienvenidaRoute.POST(post("/api/bienvenida", { concepts }, cookie));
    expect(await listCatalog((await businessOfUser(userId))!.id)).toHaveLength(1);
  });

  it("invalid prices → 400 and the welcome stays pending", async () => {
    const { userId, cookie } = await signIn("carla@ejemplo.mx");
    await negocioRoute.PUT(request("/api/negocio", { method: "PUT", body: JSON.stringify(business), cookie }));
    const badValue = { concepts: [{ ...concepts[0], price: -5 }] };
    expect((await bienvenidaRoute.POST(post("/api/bienvenida", badValue, cookie))).status).toBe(400);
    expect((await businessOfUser(userId))?.onboarding).toBe(false);
  });
});
