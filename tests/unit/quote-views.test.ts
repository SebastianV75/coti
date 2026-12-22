import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import * as visitRoute from "@/app/api/pagar/[id]/visita/route";
import { getDb } from "@/lib/db/client";
import { quotes } from "@/lib/db/schema";
import { pendingFollowUps, reminderMessage } from "@/lib/follow-up";
import { forClient } from "@/lib/profit";
import { adviceFor, adviceText, viewsText, VISIT_WINDOW_MS } from "@/lib/quote-views";
import { clientVersion, getPublicQuote, listSummaries, postponeFollowUp, recordVisit, renewValidity, transitionQuote } from "@/lib/quote-store";
import { canTransition } from "@/lib/schemas";
import { isBot } from "@/lib/security/bots";
import { telLink } from "@/lib/whatsapp";
import { acceptAsClient, account, createAccount, ctxId, makeQuote, readStored, request, save, setupDb } from "./helpers";

setupDb();

const PHONE = "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36";
const T0 = new Date("2026-12-10T16:00:00Z");
const after = (ms: number) => new Date(T0.getTime() + ms);
const sent = (over: Record<string, unknown> = {}) =>
  save(makeQuote({ id: "sent", status: "sent", sentAt: "2026-12-09T16:00:00.000Z", ...over }));
const visit = (id: string, { cookie = "", ua = PHONE }: { cookie?: string; ua?: string } = {}) =>
  visitRoute.POST(request(`/api/pagar/${id}/visita`, { method: "POST", cookie, headers: ua ? { "user-agent": ua } : {} }), ctxId(id));
const count = async (id = "sent") => (await readStored(id))?.views?.count;

describe("the visit counter", () => {
  it("keeps the first one, the last one and how many", async () => {
    await sent();
    expect((await readStored("sent"))?.views).toEqual({ count: 0 });
    expect(await recordVisit("sent", undefined, T0)).toMatchObject({ first: true, businessId: account().businessId });
    const second = after(VISIT_WINDOW_MS + 1);
    expect(await recordVisit("sent", undefined, second)).toMatchObject({ first: false });
    const views = { count: 2, firstAt: T0.toISOString(), lastAt: second.toISOString() };
    expect((await readStored("sent"))?.views).toEqual(views);
    expect((await listSummaries(account().businessId))[0].views).toEqual(views);
  });

  it("reloading or coming back within the window is the same visit, also with several requests at once", async () => {
    await sent();
    // Also in the same millisecond: only one is the first, so the owner gets one notice.
    const all = await Promise.all([0, 0, 0, 1, 2].map((ms) => recordVisit("sent", undefined, after(ms))));
    expect(all.filter((v) => v?.first)).toHaveLength(1);
    expect(await recordVisit("sent", undefined, after(VISIT_WINDOW_MS - 1000))).toMatchObject({ first: false });
    expect(await count()).toBe(1);
    // The window counts from the last time it was seen, not from the first.
    await recordVisit("sent", undefined, after(VISIT_WINDOW_MS + 60_000));
    expect(await count()).toBe(1);
  });

  it("the owner's visits do not count; those of someone with another account do", async () => {
    await sent();
    expect((await visit("sent", { cookie: account().cookie })).status).toBe(204);
    expect(await count()).toBe(0);
    const other = await createAccount("vecino@ejemplo.mx", { prices: false });
    await visit("sent", { cookie: other.cookie });
    expect(await count()).toBe(1);
  });

  it("previews and bots do not count, and the answer does not tell", async () => {
    await sent();
    for (const ua of ["WhatsApp/2.24.20.89 A", "facebookexternalhit/1.1 Facebot Twitterbot/1.0", "TelegramBot (like TwitterBot)", "Mozilla/5.0 (compatible; Googlebot/2.1)", ""]) {
      expect((await visit("sent", { ua })).status, ua).toBe(204);
    }
    expect(await count()).toBe(0);
    for (const ua of [PHONE, "Mozilla/5.0 (Linux; Android 13; CUBOT) Chrome/120 Mobile", "Mozilla/5.0 (iPhone) Mobile/15E148 [FBAN/FBIOS;FBAV/450]"]) {
      expect(isBot(ua), ua).toBe(false);
    }
  });

  it("a draft or an unknown quote records nothing", async () => {
    await save(makeQuote({ id: "draft" }));
    expect((await visit("draft")).status).toBe(204);
    expect((await visit("no-existe")).status).toBe(204);
    expect((await readStored("draft"))?.views).toBeUndefined();
  });

  it("saving a change does not touch it, and a visit does not stop the client from accepting", async () => {
    await sent({ createdAt: new Date().toISOString() });
    const { quote } = (await getPublicQuote("sent"))!;
    const version = clientVersion(quote);
    await visit("sent");
    await postponeFollowUp(account().businessId, "sent", 2);
    expect(await count()).toBe(1);
    expect((await acceptAsClient("sent", { version })).status).toBe(200);
    expect(await count()).toBe(1);
  });

  it("the client never receives their own visits", async () => {
    await sent();
    await visit("sent");
    expect(JSON.stringify(forClient((await getPublicQuote("sent"))!.quote))).not.toMatch(/views|lastAt/);
  });

  it("sent before visits were recorded: it is not known, and the first visit starts the count", async () => {
    await sent();
    await getDb().update(quotes).set({ viewCount: null }).where(eq(quotes.id, "sent"));
    const old = (await readStored("sent"))!;
    expect(old.views).toBeUndefined();
    expect([viewsText(old), adviceText(old), adviceFor(old)]).toEqual([null, null, "remind"]);
    await visit("sent");
    expect(await count()).toBe(1);
  });

  it("sending a draft starts at zero", async () => {
    await save(makeQuote({ id: "draft" }));
    await transitionQuote(account().businessId, "draft", "sent", canTransition);
    expect((await readStored("draft"))?.views).toEqual({ count: 0 });
  });

  it("renewing starts the count again, without a second first-visit notice", async () => {
    const opened = new Date();
    await sent({ createdAt: "2026-01-01T16:00:00.000Z", sentAt: "2026-01-01T16:00:00.000Z" });
    await getDb().update(quotes).set({ viewCount: 4, firstViewedAt: T0, lastViewedAt: opened }).where(eq(quotes.id, "sent"));
    expect((await renewValidity(account().businessId, "sent")).ok).toBe(true);
    expect(await count()).toBe(0);
    // A minute later: the visit from before the renewal does not absorb it.
    expect(await recordVisit("sent", undefined, new Date(opened.getTime() + 60_000))).toMatchObject({ first: false });
    const renewed = (await readStored("sent"))!;
    expect([renewed.views?.count, adviceFor(renewed)]).toEqual([1, "remind"]);
  });
});

describe("what to do next", () => {
  // December 12, 2026, 10:00 in Mexico.
  const NOW = new Date("2026-12-12T16:00:00Z");
  const q = (views: unknown, over: Record<string, unknown> = {}) =>
    makeQuote({ status: "sent", sentAt: "2026-12-11T16:00:00.000Z", followUpAt: "2026-12-14T16:00:00.000Z", views, ...over });
  const seen = (n: number, lastAt = "2026-12-12T01:40:00.000Z") => ({ count: n, firstAt: lastAt, lastAt });

  it("opened several times: call; not opened: resend; opened once: remind", () => {
    expect([adviceFor(q(seen(3)), NOW), adviceText(q(seen(3)), NOW)]).toEqual(["call", "La abrió 3 veces y no acepta: llámale."]);
    expect([adviceFor(q({ count: 0 }), NOW), adviceText(q({ count: 0 }), NOW)]).toEqual(["resend", "No la ha abierto: reenvíale el link."]);
    expect([adviceFor(q(seen(1)), NOW), adviceText(q(seen(1)), NOW)]).toEqual(["remind", "La abrió ayer 19:40 y no ha respondido."]);
  });

  it("the call link keeps the country code, also of a foreign number", () => {
    expect(["311 123 4567", "+52 1 311 123 4567", "+44 20 7946 0958", "123 45"].map(telLink)).toEqual([
      "tel:+523111234567",
      "tel:+523111234567",
      "tel:+442079460958",
      "tel:12345",
    ]);
  });

  it("sent today: too early to say it did not arrive", () => {
    const today = q({ count: 0 }, { sentAt: "2026-12-12T15:00:00.000Z" });
    expect([adviceFor(today, NOW), adviceText(today, NOW)]).toEqual(["remind", "Todavía no la abre."]);
  });

  it("renewed: only what was opened since then counts", () => {
    const renewed = q(seen(4, "2026-12-01T16:00:00.000Z"));
    expect(adviceFor(renewed, NOW)).toBe("resend");
    expect(viewsText(renewed, NOW)).toBe("No la ha abierto desde que la renovaste");
  });

  it("says when, in Mexico time", () => {
    expect(viewsText(q(seen(3)), NOW)).toBe("La abrió 3 veces · ayer 19:40");
    expect(viewsText(q(seen(1, "2026-12-12T15:05:00.000Z")), NOW)).toBe("La abrió hoy 09:05");
    expect(viewsText(q(seen(2, "2026-12-08T16:00:00.000Z"), { sentAt: "2026-12-07T16:00:00.000Z" }), NOW)).toBe("La abrió 2 veces · hace 4 días");
    expect(viewsText(q({ count: 0 }), NOW)).toBe("No la ha abierto");
  });

  it("whoever is deciding now is followed up before the date and goes first, unless it was postponed", () => {
    const deciding = q(seen(3), { id: "deciding" });
    const overdue = q({ count: 0 }, { id: "overdue", sentAt: "2026-12-05T16:00:00.000Z", followUpAt: "2026-12-08T16:00:00.000Z" });
    const early = q(seen(2), { id: "early" });
    const postponed = q(seen(3), { id: "postponed", followUpAt: "2026-12-15T10:00:00.000Z" });
    const cold = q(seen(3, "2026-12-10T17:00:00.000Z"), { id: "cold", sentAt: "2026-12-10T16:00:00.000Z", followUpAt: "2026-12-13T16:00:00.000Z" });
    expect(pendingFollowUps([overdue, early, postponed, cold, deciding], NOW).map((p) => p.quote.id)).toEqual(["deciding", "overdue"]);
  });

  it("the message to whoever has not opened it sends the link again and does not reveal the tracking", () => {
    const url = "https://coti.mx/pagar/x";
    const resend = reminderMessage(q({ count: 0 }), url, NOW);
    expect(resend).toContain("por si no le llegó");
    expect(resend).toContain(url);
    const call = reminderMessage(q(seen(3)), url, NOW);
    expect(call).toContain("si pudo revisar");
    expect(resend + call).not.toMatch(/abri[óo]|veces/);
  });
});
