import { eq } from "drizzle-orm";
import nodemailer from "nodemailer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as avisosRoute from "@/app/api/avisos/route";
import * as acceptRoute from "@/app/api/pagar/[id]/aceptar/route";
import * as receiptRoute from "@/app/api/pagar/[id]/comprobante/route";
import { businessOfUser, saveBusiness } from "@/lib/business-store";
import { getDb } from "@/lib/db/client";
import { businesses, quotes, user } from "@/lib/db/schema";
import { acceptedEmail, depositReportedEmail } from "@/lib/owner-email";
import { NOTICE_EMAIL_QUOTAS } from "@/lib/owner-notices";
import { clientVersion, transitionQuote } from "@/lib/quote-store";
import { canTransition } from "@/lib/schemas";
import { BUSINESS, acceptAsClient, account, createAccount, ctxId, makeQuote, readStored, request, save, setupDb } from "./helpers";

// Next's `after` only exists inside a real request: here the tasks are collected to wait for them.
const pending: (() => Promise<unknown>)[] = [];
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: (task: () => Promise<unknown>) => void pending.push(task),
}));
const finishPending = async () => void (await Promise.all(pending.splice(0).map((t) => t())));

setupDb();

type Sent = { from: string; to: string[]; subject: string; text: string; html: string };
const post = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
const emails = () => post.mock.calls.map(([, init]) => JSON.parse(String(init.body)) as Sent);

beforeEach(() => {
  vi.stubEnv("SMTP_URL", "");
  vi.stubEnv("RESEND_API_KEY", "re_prueba");
  vi.stubEnv("COTI_CORREO_DE", "Coti <hola@ejemplo.mx>");
  vi.stubEnv("COTI_URL_PUBLICA", "https://coti.ejemplo.mx");
  vi.stubGlobal("fetch", post.mockReset().mockImplementation(async () => new Response("{}")));
  pending.length = 0;
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const report = (id = "sent", cookie = "") =>
  receiptRoute.POST(request(`/api/pagar/${id}/comprobante`, { method: "POST", cookie }), ctxId(id));
const move = (to: "sent" | "draft" | "lost" | "deposit_paid" | "accepted") =>
  transitionQuote(account().businessId, "sent", to, canTransition);
const reportedAt = async () =>
  (await getDb().select({ at: quotes.depositReportedAt }).from(quotes).where(eq(quotes.id, "sent")))[0].at;
const turn = (body: unknown, cookie?: string) =>
  avisosRoute.PATCH(request("/api/avisos", { method: "PATCH", body: JSON.stringify(body), cookie }));

describe("content", () => {
  const q = makeQuote({ id: "abc", folio: "COT-2026-0001" });

  it("the acceptance says who, folio, total, deposit and leads to the quote", () => {
    const m = acceptedEmail(q, "https://coti.ejemplo.mx");
    expect(m.subject).toBe("Cliente Prueba aceptó tu cotización · COT-2026-0001");
    for (const body of [m.text, m.html]) {
      for (const part of ["Cliente Prueba", "COT-2026-0001", "$4,408.00", "$2,204.00", "https://coti.ejemplo.mx/cotizacion/abc", "https://coti.ejemplo.mx/negocio#correos"]) {
        expect(body).toContain(part);
      }
    }
  });

  it("the deposit is what the client says, not something Coti knows", () => {
    const m = depositReportedEmail(q, "https://coti.ejemplo.mx");
    expect(m.subject).toBe("Cliente Prueba dice que ya depositó · COT-2026-0001");
    expect(m.text).toContain("Coti no ve tu banco: revisa que el depósito haya llegado y después confírmalo en Coti.");
  });

  it("escapes what people wrote and keeps the subject on one line", () => {
    const name = 'Ana\r\nBcc: x@y.mx\u202e <img src=x onerror="a"> & Co';
    for (const m of [acceptedEmail, depositReportedEmail].map((f) => f(makeQuote({ client: { name, phone: "", address: "" } }), ""))) {
      expect(m.subject).not.toMatch(/[\r\n\u202e]/);
      expect(m.html).not.toContain("<img");
      expect(m.html).toContain("&lt;img src=x onerror=&quot;a&quot;&gt; &amp; Co");
      expect(m.html).not.toContain("href");
    }
  });

  it("over SMTP a name with line breaks does not add headers", async () => {
    const name = "Ana\r\nBcc: x@y.mx";
    const transport = nodemailer.createTransport({ streamTransport: true, buffer: true });
    const { subject } = acceptedEmail(makeQuote({ client: { name, phone: "", address: "" } }), "");
    const { message, envelope } = await transport.sendMail({ from: "a@b.mx", to: "c@d.mx", subject, text: "x" });
    expect(envelope.to).toEqual(["c@d.mx"]);
    expect(String(message).split("\r\n\r\n")[0]).not.toMatch(/^Bcc:/im);
  });

  it("without a name it says 'Tu cliente', and costs never go out", () => {
    const items = [{ description: "Pintura", quantity: 1, unit: "m²", unitPrice: 95, total: 95, cost: 61.37 }];
    const m = acceptedEmail(makeQuote({ client: { name: " ", phone: "", address: "" }, items }), "");
    expect(m.subject).toMatch(/^Tu cliente aceptó/);
    expect(JSON.stringify(m)).not.toMatch(/61\.37|costo|ganancia|utilidad/i);
  });
});

describe("when the client accepts", () => {
  beforeEach(() => save(makeQuote({ id: "sent", status: "sent", sentAt: new Date().toISOString() })));

  it("answers first and emails the account once, even if tapped twice at the same time", async () => {
    await getDb().update(businesses).set({ email: "publico@ejemplo.mx" });
    const all = await Promise.all([acceptAsClient("sent"), acceptAsClient("sent")]);
    expect(all.map((r) => r.status)).toEqual([200, 200]);
    expect(post).not.toHaveBeenCalled();
    await finishPending();
    await acceptAsClient("sent");
    await finishPending();
    expect(emails().map((m) => m.to)).toEqual([[account().email]]);
    expect(emails()[0].subject).toContain("aceptó tu cotización");
  });

  it("accepting again after the owner reopened it is another event", async () => {
    await acceptAsClient("sent");
    await move("lost");
    await move("sent");
    await acceptAsClient("sent");
    await finishPending();
    expect(emails()).toHaveLength(2);
  });

  it("the owner on their own link gets nothing, and another signed-in contractor is a client", async () => {
    await acceptAsClient("sent", { cookie: account().cookie });
    await finishPending();
    expect(post).not.toHaveBeenCalled();
    await save(makeQuote({ id: "second", folio: "COT-2026-0002", status: "sent" }));
    await acceptAsClient("second", { cookie: (await createAccount("otra@ejemplo.mx")).cookie });
    await finishPending();
    expect(emails().map((m) => m.to)).toEqual([[account().email]]);
  });

  it("the owner in 'Vista del cliente' without their session gets nothing either", async () => {
    const version = clientVersion((await readStored("sent"))!);
    const body = JSON.stringify({ version, ownerPreview: true });
    const res = await acceptRoute.POST(request("/api/pagar/sent/aceptar", { method: "POST", body, cookie: "" }), ctxId("sent"));
    await finishPending();
    expect(res.status).toBe(200);
    expect(post).not.toHaveBeenCalled();
  });

  it("a failed email changes nothing for the client and leaves no personal data in the log", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    post.mockImplementation(async () => new Response(`{"message":"invalid <${account().email}>"}`, { status: 422 }));
    const res = await acceptAsClient("sent");
    await finishPending();
    expect(res.status).toBe(200);
    expect((await readStored("sent"))?.status).toBe("accepted");
    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls.join(" ")).toContain("422");
    expect(log.mock.calls.join(" ")).not.toMatch(/ejemplo\.mx|Cliente Prueba/);
  });

  it("does not write to an email nobody verified", async () => {
    await getDb().update(user).set({ emailVerified: false });
    await acceptAsClient("sent");
    await finishPending();
    expect(post).not.toHaveBeenCalled();
  });
});

describe("when the client says they made the deposit", () => {
  beforeEach(async () => {
    await save(makeQuote({ id: "sent", status: "sent", sentAt: new Date().toISOString() }));
    await acceptAsClient("sent", { cookie: account().cookie });
    await finishPending();
  });

  it("emails once with several taps at the same time, and does not mark it as paid", async () => {
    const all = await Promise.all([report(), report(), report()]);
    expect(all.map((r) => r.status)).toEqual([204, 204, 204]);
    expect(post).not.toHaveBeenCalled();
    await finishPending();
    await report();
    await finishPending();
    expect(emails()).toHaveLength(1);
    expect(emails()[0].subject).toContain("dice que ya depositó");
    const q = await readStored("sent");
    expect(q?.status).toBe("accepted");
    expect(q?.paidAt).toBeUndefined();
  });

  it("a new acceptance can be reported again; another change of the same one cannot", async () => {
    await report();
    await move("lost");
    expect(await reportedAt()).not.toBeNull();
    await move("sent");
    expect(await reportedAt()).toBeNull();
    await acceptAsClient("sent", { cookie: account().cookie });
    await report();
    await finishPending();
    expect(emails()).toHaveLength(2);
  });

  it("a mark left from before the acceptance does not silence it, and it is still reported once", async () => {
    await getDb().update(quotes).set({ acceptedAt: new Date(), depositReportedAt: new Date(Date.now() - 60_000) });
    await Promise.all([report(), report()]);
    await report();
    await finishPending();
    expect(emails()).toHaveLength(1);
  });

  it("the owner testing their link does not use up the client's notice", async () => {
    await report("sent", account().cookie);
    await finishPending();
    expect(post).not.toHaveBeenCalled();
    await report();
    await finishPending();
    expect(emails()).toHaveLength(1);
  });

  it("answers the same without telling anyone if it is not accepted, is already paid or does not exist", async () => {
    for (const status of ["draft", "sent", "lost", "deposit_paid"] as const) {
      await save(makeQuote({ id: status === "sent" ? "still-sent" : status, folio: `COT-2026-1${status}`, status }));
    }
    for (const id of ["draft", "still-sent", "lost", "deposit_paid", "nobody"]) expect((await report(id)).status, id).toBe(204);
    await finishPending();
    expect(post).not.toHaveBeenCalled();
  });

  it(`a business receives at most ${NOTICE_EMAIL_QUOTAS.byBusiness} per day`, async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    for (let i = 0; i < NOTICE_EMAIL_QUOTAS.byBusiness + 3; i++) {
      await getDb().update(quotes).set({ depositReportedAt: null });
      await report();
      await finishPending();
    }
    expect(emails()).toHaveLength(NOTICE_EMAIL_QUOTAS.byBusiness);
    expect(log.mock.calls.join(" ")).toContain("cap reached");
  });
});

describe("turning the emails off", () => {
  beforeEach(() => save(makeQuote({ id: "sent", status: "sent", sentAt: new Date().toISOString() })));

  it("they are on by default; off, nothing is sent, and saving the business does not turn them back on", async () => {
    expect((await businessOfUser(account().userId))?.emailNotices).toBe(true);
    expect((await turn({ email: false })).status).toBe(200);
    await saveBusiness(account().userId, BUSINESS);
    expect((await businessOfUser(account().userId))?.emailNotices).toBe(false);
    await acceptAsClient("sent");
    await report();
    await finishPending();
    expect(post).not.toHaveBeenCalled();
  });

  it("asks for a session and a boolean, and only changes the account's own business", async () => {
    expect((await turn({ email: false }, "")).status).toBe(401);
    expect((await turn({ email: "no" })).status).toBe(400);
    await turn({ email: false }, (await createAccount("otra@ejemplo.mx")).cookie);
    expect((await businessOfUser(account().userId))?.emailNotices).toBe(true);
  });
});
