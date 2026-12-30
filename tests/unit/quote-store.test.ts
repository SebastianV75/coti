import { describe, expect, it } from "vitest";
import { todayList } from "@/lib/follow-up";
import { canTransition } from "@/lib/schemas";
import {
  completeClientDetails,
  folioOf,
  getPublicQuote,
  getPublicQuoteOg,
  getPublicQuoteWithBusiness,
  insertQuote,
  listSummaries,
  postponeFollowUp,
  renewValidity,
  savableText,
  transitionQuote,
} from "@/lib/quote-store";
import { acceptAsClient, createAccount, account, save, readStored, makeQuote, setupDb } from "./helpers";

setupDb();

const me = () => account().businessId;
const number = (folio: string) => Number(folio.split("-")[2]);

describe("save and read", () => {
  it("what is saved comes back the same, with the folio the database assigns", async () => {
    const q = makeQuote({ missing: ["Mide en la visita."], photos: 2 });
    const saved = await insertQuote(me(), q);
    expect(saved).toEqual({ ...q, folio: folioOf(1) });
    expect(await readStored(q.id)).toEqual(saved);
    expect(await readStored("no-existe")).toBeUndefined();
  });

  it("listResumen orders from newest to oldest", async () => {
    await save(makeQuote({ id: "vieja", createdAt: "2026-01-01T00:00:00.000Z" }));
    await save(makeQuote({ id: "nueva", createdAt: "2026-03-01T00:00:00.000Z" }));
    await save(makeQuote({ id: "media", createdAt: "2026-02-01T00:00:00.000Z" }));
    expect((await listSummaries(me())).map((q) => q.id)).toEqual(["nueva", "media", "vieja"]);
  });

  it("listResumen brings from the row the same as the full quote, and nothing else", async () => {
    const sent = await insertQuote(
      me(),
      makeQuote({ id: "sent", status: "sent", sentAt: "2026-02-02T10:00:00.000Z", photos: 2 })
    );
    const paid = await insertQuote(me(), makeQuote({ id: "pagada", status: "deposit_paid", paidAt: "2026-02-03T10:00:00.000Z" }));
    const expected = (q: typeof sent) => ({
      id: q.id,
      folio: q.folio,
      createdAt: q.createdAt,
      status: q.status,
      client: { name: q.client.name, phone: q.client.phone },
      job: { trade: q.job.trade, description: q.job.description },
      subtotal: q.subtotal,
      iva: q.iva,
      total: q.total,
      extrasTotal: 0,
      deposit: q.deposit,
      followUpAt: q.followUpAt,
      ...(q.sentAt ? { sentAt: q.sentAt } : {}),
      ...(q.paidAt ? { paidAt: q.paidAt } : {}),
      ...(q.sentAt ? { views: { count: 0 } } : {}),
    });
    const list = await listSummaries(me());
    // toStrictEqual: no extra keys appear either, not even with undefined.
    expect(list.find((q) => q.id === "sent")).toStrictEqual(expected(sent));
    expect(list.find((q) => q.id === "pagada")).toStrictEqual(expected(paid));
  });

  it("a null character or half an emoji do not make the save fail", async () => {
    const middle = "😀".slice(0, 1);
    expect(savableText({ a: [`x\u0000y${middle}`], n: 3, nothing: null })).toEqual({ a: ["xy"], n: 3, nothing: null });
    expect(savableText("Listo 😀")).toBe("Listo 😀");
    await save(makeQuote({ id: "raro", message: `Hola\u0000 ${middle}😀` }));
    expect((await readStored("raro"))?.message).toBe("Hola 😀");
  });
});

describe("folios", () => {
  it("the year is Mexico's, not the server's", () => {
    expect(folioOf(7, new Date("2027-01-01T04:00:00Z"))).toBe("COT-2026-0007");
    expect(folioOf(8, new Date("2027-01-01T06:00:00Z"))).toBe("COT-2027-0008");
  });

  it("they are consecutive per business", async () => {
    const { businessId: other } = await createAccount("vecino@ejemplo.mx", { prices: false });
    const folios = [
      (await insertQuote(me(), makeQuote({ id: "a" }))).folio,
      (await insertQuote(me(), makeQuote({ id: "b" }))).folio,
      (await insertQuote(other, makeQuote({ id: "c" }))).folio,
    ];
    expect(folios.map(number)).toEqual([1, 2, 1]);
  });

  it("saving several at once does not repeat or skip folios", async () => {
    const all = await Promise.all(Array.from({ length: 12 }, (_, i) => insertQuote(me(), makeQuote({ id: `c-${i}` }))));
    expect(all.map((q) => number(q.folio)).sort((a, b) => a - b)).toEqual(Array.from({ length: 12 }, (_, i) => i + 1));
  });

  it("if the save fails, the folio is not used up", async () => {
    await insertQuote(me(), makeQuote({ id: "a" }));
    await expect(insertQuote(me(), makeQuote({ id: "a" }))).rejects.toThrow();
    expect(number((await insertQuote(me(), makeQuote({ id: "b" }))).folio)).toBe(2);
  });
});

describe("each business sees only its own", () => {
  it("reading and changing another's quote is as if it did not exist", async () => {
    await save(makeQuote({ id: "mia" }));
    const { businessId: other } = await createAccount("vecino@ejemplo.mx", { prices: false });
    expect(await listSummaries(other)).toEqual([]);
    expect(await transitionQuote(other, "mia", "sent", canTransition)).toMatchObject({ ok: false, reason: "not_found" });
    expect(await completeClientDetails(other, "mia", { name: "X" })).toMatchObject({ ok: false, reason: "not_found" });
    // The client's link does find it, and says which business it belongs to.
    expect((await getPublicQuote("mia"))?.businessId).toBe(me());
    const joined = await getPublicQuoteWithBusiness("mia");
    expect(joined?.quote.id).toBe("mia");
    expect(joined?.business.id).toBe(me());
    expect(await getPublicQuoteWithBusiness("no-existe")).toBeUndefined();
    expect(await getPublicQuoteOg("mia")).toEqual({
      folio: joined!.quote.folio,
      businessName: joined!.business.name,
      clientName: joined!.quote.client.name,
      total: joined!.quote.total,
      extrasTotal: 0,
      deposit: joined!.quote.deposit,
    });
    expect(await getPublicQuoteOg("no-existe")).toBeUndefined();
  });
});

describe("transitionQuote", () => {
  it("applies a valid transition and sets paidAt when paying", async () => {
    const q = makeQuote({ status: "accepted" });
    await save(q);
    const r = await transitionQuote(me(), q.id, "deposit_paid", canTransition);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.quote.status).toBe("deposit_paid");
      expect(r.quote.paidAt).toBeTruthy();
    }
  });

  it("is idempotent and does not rewrite paidAt", async () => {
    const q = makeQuote({ status: "deposit_paid", paidAt: "2026-01-01T00:00:00.000Z" });
    await save(q);
    const r = await transitionQuote(me(), q.id, "deposit_paid", canTransition);
    expect(r.ok && r.quote.paidAt).toBe("2026-01-01T00:00:00.000Z");
  });

  it("rejects invalid transitions and nonexistent ids", async () => {
    const q = makeQuote({ status: "deposit_paid" });
    await save(q);
    expect(await transitionQuote(me(), q.id, "draft", canTransition)).toMatchObject({ ok: false, reason: "invalid" });
    expect(await transitionQuote(me(), "nada", "sent", canTransition)).toMatchObject({ ok: false, reason: "not_found" });
    expect((await readStored(q.id))?.status).toBe("deposit_paid");
  });
});

describe("follow-up in the database", () => {
  it("when sending and when accepting the follow-up date is computed", async () => {
    const q = makeQuote({ id: "seg-1", status: "draft", followUpAt: "2020-01-01T00:00:00Z" });
    await save(q);
    const before = Date.now();
    const sent = await transitionQuote(me(), q.id, "sent", canTransition);
    if (!sent.ok) throw new Error("it should have moved to sent");
    expect(new Date(sent.quote.sentAt!).getTime()).toBeGreaterThanOrEqual(before);
    const daysSent = (new Date(sent.quote.followUpAt).getTime() - new Date(sent.quote.sentAt!).getTime()) / 86_400_000;
    expect(daysSent).toBeCloseTo(3, 5);

    const accepted = await transitionQuote(me(), q.id, "accepted", canTransition);
    if (!accepted.ok) throw new Error("it should have moved to accepted");
    const daysAccepted = (new Date(accepted.quote.followUpAt).getTime() - Date.now()) / 86_400_000;
    expect(daysAccepted).toBeGreaterThan(1.9);
    expect(daysAccepted).toBeLessThanOrEqual(2);
    // Accepting does not erase when it was sent.
    expect(accepted.quote.sentAt).toBe(sent.quote.sentAt);
  });

  it("repeating the same status does not move the follow-up date", async () => {
    const q = makeQuote({ id: "seg-2", status: "sent", followUpAt: "2026-01-01T00:00:00Z" });
    await save(q);
    const r = await transitionQuote(me(), q.id, "sent", canTransition);
    if (!r.ok) throw new Error("idempotente");
    expect(r.quote.followUpAt).toBe("2026-01-01T00:00:00.000Z");
  });

  it("postpone moves the date from today and only applies to sent and accepted ones", async () => {
    await save(makeQuote({ id: "seg-3", status: "sent", followUpAt: "2020-01-01T00:00:00Z" }));
    const r = await postponeFollowUp(me(), "seg-3", 2);
    if (!r.ok) throw new Error("it should have postponed");
    const days = (new Date(r.quote.followUpAt).getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(1.99);
    expect(days).toBeLessThanOrEqual(2);
    expect(r.quote.status).toBe("sent");

    await save(makeQuote({ id: "seg-4", status: "draft" }));
    expect(await postponeFollowUp(me(), "seg-4", 2)).toMatchObject({ ok: false, reason: "invalid", from: "draft" });
    expect(await postponeFollowUp(me(), "no-existe", 2)).toMatchObject({ ok: false, reason: "not_found" });
  });

  it("postponing a deposit moves its reminder, but it stays first in Hoy because it is still owed", async () => {
    await save(makeQuote({ id: "seg-5", status: "sent", followUpAt: "2020-01-01T00:00:00Z" }));
    await save(makeQuote({ id: "seg-6", status: "sent", followUpAt: "2020-01-01T00:00:00Z" }));
    const today = async () => todayList(await listSummaries(me())).map((i) => `${i.kind}:${i.quote.id}`);

    expect((await transitionQuote(me(), "seg-6", "accepted", canTransition)).ok).toBe(true);
    expect(await today()).toEqual(["deposit:seg-6", "follow-up:seg-5"]);

    const r = await postponeFollowUp(me(), "seg-6", 2);
    if (!r.ok) throw new Error("it should have postponed");
    expect(Date.parse(r.quote.followUpAt)).toBeGreaterThan(Date.now());
    // Its kind is what keeps "Posponer" off the row (TodayList): only "follow-up" offers it.
    expect(await today()).toEqual(["deposit:seg-6", "follow-up:seg-5"]);

    // A reply does respect the date.
    expect((await postponeFollowUp(me(), "seg-5", 2)).ok).toBe(true);
    expect(await today()).toEqual(["deposit:seg-6"]);
  });
});

describe("vencidas", () => {
  it("a draft older than its validity is dated today when sent, so the client can accept it", async () => {
    const old = new Date(Date.now() - 40 * 86_400_000).toISOString();
    await save(makeQuote({ id: "borrador-viejo", createdAt: old }));
    const r = await transitionQuote(me(), "borrador-viejo", "sent", canTransition);
    expect(r).toMatchObject({ ok: true, quote: { status: "sent" } });
    if (r.ok) expect(r.quote.createdAt).toBe(r.quote.sentAt);
    expect((await acceptAsClient("borrador-viejo")).status).toBe(200);
  });

  it("a draft still within its validity keeps its date when sent", async () => {
    const recent = new Date(Date.now() - 2 * 86_400_000).toISOString();
    await save(makeQuote({ id: "borrador-reciente", createdAt: recent }));
    const r = await transitionQuote(me(), "borrador-reciente", "sent", canTransition);
    expect(r).toMatchObject({ ok: true, quote: { createdAt: recent } });
  });

  const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
  const terms = { validityDays: 15, paymentTerms: "50% al iniciar", warranty: "12 meses" };

  it("listResumen marks as expired only the sent ones past their frozen validity", async () => {
    await save(makeQuote({ id: "vieja", status: "sent", createdAt: ago(40), terms }));
    await save(makeQuote({ id: "larga", status: "sent", createdAt: ago(40), terms: { ...terms, validityDays: 60 } }));
    await save(makeQuote({ id: "accepted", status: "accepted", createdAt: ago(40), terms }));
    await save(makeQuote({ id: "reciente", status: "sent", createdAt: ago(2), terms }));
    const overdueOnes = (await listSummaries(me())).filter((q) => q.overdue).map((q) => q.id);
    expect(overdueOnes).toEqual(["vieja"]);
  });

  it("without saved terms it uses the business's validity", async () => {
    await save(makeQuote({ id: "sin-copia", status: "sent", createdAt: ago(400) }));
    expect((await listSummaries(me()))[0].overdue).toBe(true);
    expect((await listSummaries(me(), 15))[0].overdue).toBe(true);
    expect((await listSummaries(me(), 500))[0].overdue).toBeUndefined();
  });

  it("renew sets the date to today, keeps the terms and makes it acceptable again", async () => {
    await save(makeQuote({ id: "ren", status: "sent", createdAt: ago(40), sentAt: ago(40), terms }));
    const r = await renewValidity(me(), "ren");
    if (!r.ok) throw new Error("it should have renewed");
    expect(Date.now() - Date.parse(r.quote.createdAt)).toBeLessThan(60_000);
    expect(r.quote.sentAt).toBe(r.quote.createdAt);
    expect(Date.parse(r.quote.followUpAt)).toBeGreaterThan(Date.now() + 2.9 * 86_400_000);
    expect(r.quote.terms).toEqual(terms);
    expect(r.quote.status).toBe("sent");
    expect((await listSummaries(me()))[0].overdue).toBeUndefined();
  });

  it("does not renew a valid one, one in another status or one that does not exist", async () => {
    await save(makeQuote({ id: "vigente", status: "sent", createdAt: ago(2), terms }));
    await save(makeQuote({ id: "lost", status: "lost", createdAt: ago(40), terms }));
    expect(await renewValidity(me(), "vigente")).toMatchObject({ ok: false, reason: "invalid" });
    expect(await renewValidity(me(), "lost")).toMatchObject({ ok: false, reason: "invalid" });
    expect(await renewValidity(me(), "no-existe")).toMatchObject({ ok: false, reason: "not_found" });
  });
});

describe("completarDatosCliente", () => {
  const missing = [
    "Falta el nombre del cliente.",
    "Falta el teléfono del cliente para mandarle la cotización.",
    "Mide en la visita.",
  ];
  const noDetails = { name: "", phone: "", address: "Calle 1" };

  it("saves name and phone, removes their missing items and respects the rest", async () => {
    await save(makeQuote({ id: "cd-1", client: noDetails, missing }));
    const r = await completeClientDetails(me(), "cd-1", { name: "Laura Mendoza", phone: "523312345678" });
    if (!r.ok) throw new Error("it should have saved");
    expect(r.quote.client).toEqual({ name: "Laura Mendoza", phone: "523312345678", address: "Calle 1" });
    expect(r.quote.missing).toEqual(["Mide en la visita."]);
    expect(r.quote.status).toBe("draft");
    // It was saved.
    expect((await readStored("cd-1"))?.client.phone).toBe("523312345678");
    expect((await readStored("cd-1"))?.missing).toEqual(["Mide en la visita."]);
  });

  it("completing only the phone leaves the name and its missing item", async () => {
    await save(makeQuote({ id: "cd-2", client: noDetails, missing }));
    const r = await completeClientDetails(me(), "cd-2", { phone: "523312345678" });
    if (!r.ok) throw new Error("it should have saved");
    expect(r.quote.client.name).toBe("");
    expect(r.quote.client.phone).toBe("523312345678");
    expect(r.quote.missing).toEqual([missing[0], missing[2]]);
  });

  it("without previous missing items it leaves the list empty", async () => {
    await save(makeQuote({ id: "cd-3", client: noDetails }));
    const r = await completeClientDetails(me(), "cd-3", { name: "Ana" });
    if (!r.ok) throw new Error("it should have saved");
    expect(r.quote.missing ?? []).toEqual([]);
  });

  it("works on sent and accepted, not on deposit paid or lost", async () => {
    for (const status of ["sent", "accepted"] as const) {
      await save(makeQuote({ id: `cd-${status}`, folio: `COT-2026-${status.length}00`, status, client: noDetails }));
      expect((await completeClientDetails(me(), `cd-${status}`, { name: "Ana" })).ok).toBe(true);
    }
    for (const status of ["deposit_paid", "lost"] as const) {
      await save(makeQuote({ id: `cd-${status}`, folio: `COT-2026-${status.length}01`, status, client: noDetails, missing }));
      expect(await completeClientDetails(me(), `cd-${status}`, { name: "Ana" })).toMatchObject({ ok: false, reason: "invalid", from: status });
      const after = await readStored(`cd-${status}`);
      expect(after?.client.name).toBe("");
      expect(after?.missing).toEqual(missing);
    }
  });

  it("two changes at once both apply, without one overwriting the other", async () => {
    await save(makeQuote({ id: "cd-race", client: noDetails, missing }));
    const [, t] = await Promise.all([
      completeClientDetails(me(), "cd-race", { name: "Ana" }),
      transitionQuote(me(), "cd-race", "sent", canTransition),
    ]);
    expect(t.ok).toBe(true);
    expect(await readStored("cd-race")).toMatchObject({ status: "sent", client: { name: "Ana" } });
  });

  it("nonexistent id → not_found", async () => {
    expect(await completeClientDetails(me(), "no-existe", { name: "Ana" })).toMatchObject({ ok: false, reason: "not_found" });
  });
});

