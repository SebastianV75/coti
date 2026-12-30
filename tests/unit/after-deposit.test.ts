import { beforeEach, describe, expect, it, vi } from "vitest";
import * as quoteRoute from "@/app/api/quotes/[id]/route";
import { dayText } from "@/lib/format";
import { followUpStatus, nextStep, pendingFollowUps, reminderMessage } from "@/lib/follow-up";
import { balanceOf, canErase, dayFromNow, daysToMonday, eventText, historyOf, receivedOf, startProblem, statusBefore } from "@/lib/job-progress";
import { forClient } from "@/lib/profit";
import { clientVersion, getPublicQuote, listSummaries, reportDeposit } from "@/lib/quote-store";
import type { Quote, QuoteStatus } from "@/lib/types";
import { acceptAsClient, account, createAccount, ctxId, makeQuote, readStored, request, save, setupDb } from "./helpers";

setupDb();
beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => undefined));

const DAY = 86_400_000;
const paid = (over: Partial<Quote> = {}) =>
  makeQuote({ id: "t-1", status: "deposit_paid", total: 15000, deposit: 7500, sentAt: "2026-12-01T10:00:00.000Z", acceptedAt: "2026-12-02T10:00:00.000Z", acceptedByClient: true, paidAt: "2026-12-03T10:00:00.000Z", ...over });

async function patch(body: unknown, { id = "t-1", cookie }: { id?: string; cookie?: string } = {}) {
  const res = await quoteRoute.PATCH(
    request(`/api/quotes/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body), cookie }),
    ctxId(id)
  );
  return { status: res.status, body: await res.json() };
}
const statuses = (q: Quote | null | undefined) => historyOf(q!).map((e) => ("status" in e ? `${e.status}${e.undo ? " (undo)" : ""}` : `start ${e.startsOn}`));

describe("from the deposit to the balance", () => {
  it("sets the start, finishes and closes with the balance in, and the history keeps the dates from before", async () => {
    await save(paid());
    const day = dayFromNow(5);
    expect((await patch({ startsOn: day })).body.quote.startsOn).toBe(day);
    expect((await patch({ status: "finished" })).status).toBe(200);
    const finished = (await readStored("t-1"))!;
    expect(finished).toMatchObject({ status: "finished", startsOn: day, total: 15000, deposit: 7500 });
    expect(finished.finishedAt).toBeTruthy();
    expect(Date.parse(finished.followUpAt) - Date.now()).toBeGreaterThan(1.9 * DAY);
    expect((await patch({ status: "closed" })).status).toBe(200);
    const closed = await readStored("t-1");
    expect(closed).toMatchObject({ status: "closed", paidAt: "2026-12-03T10:00:00.000Z" });
    expect(closed?.closedAt).toBeTruthy();
    expect(statuses(closed)).toEqual(["sent", "accepted", "deposit_paid", `start ${day}`, "finished", "closed"]);
  });

  it("does not skip steps and does not go back with a plain status change", async () => {
    await save(makeQuote({ id: "t-1", status: "accepted" }));
    for (const status of ["finished", "closed"]) expect((await patch({ status })).status).toBe(400);
    await patch({ status: "deposit_paid" });
    // A screen left open on the old status: "Me dijo que sí" must not take the deposit back.
    for (const status of ["accepted", "sent", "closed", "lost"]) expect((await patch({ status })).status).toBe(400);
    await patch({ status: "finished" });
    for (const status of ["deposit_paid", "accepted", "lost"]) expect((await patch({ status })).status).toBe(400);
    // Tapping twice changes nothing.
    const once = await readStored("t-1");
    expect((await patch({ status: "finished" })).status).toBe(200);
    expect(await readStored("t-1")).toEqual(once);
  });

  it("undoes one step at a time and keeps what was corrected", async () => {
    await save(paid());
    await patch({ status: "finished" });
    await patch({ status: "closed" });
    // Only the current step: another one is a screen that is out of date.
    expect((await patch({ undo: "finished" })).status).toBe(400);
    expect((await patch({ undo: "closed" })).body.quote.status).toBe("finished");
    expect((await patch({ undo: "closed" })).body.quote.status).toBe("finished");
    expect((await readStored("t-1"))?.closedAt).toBeUndefined();
    expect((await patch({ undo: "finished" })).body.quote.status).toBe("deposit_paid");
    expect((await readStored("t-1"))?.finishedAt).toBeUndefined();
    expect((await patch({ undo: "deposit_paid" })).body.quote.status).toBe("accepted");
    const q = (await readStored("t-1"))!;
    // The client's acceptance stays, and so does what they accepted.
    expect(q).toMatchObject({ status: "accepted", acceptedAt: "2026-12-02T10:00:00.000Z", acceptedByClient: true, total: 15000 });
    expect(q.paidAt).toBeUndefined();
    expect(Date.parse(q.followUpAt)).toBeGreaterThan(Date.now());
    expect(statuses(q)).toEqual(["sent", "accepted", "deposit_paid", "finished", "closed", "finished (undo)", "deposit_paid (undo)", "accepted (undo)"]);
    expect((await patch({ undo: "accepted" })).status).toBe(400);
    // And it can go on.
    expect((await patch({ status: "deposit_paid" })).status).toBe(200);
  });

  it("undoing a deposit marked straight from sent goes back to sent", async () => {
    await save(makeQuote({ id: "t-1", status: "sent", sentAt: new Date().toISOString() }));
    await patch({ status: "deposit_paid" });
    await patch({ status: "finished" });
    await patch({ undo: "finished" });
    expect((await patch({ undo: "deposit_paid" })).body.quote.status).toBe("sent");
    expect((await acceptAsClient("t-1")).status).toBe(200);
  });

  it("a job paid in full with the deposit closes on finishing, and undoing it goes back to the job", async () => {
    await save(paid({ deposit: 15000 }));
    expect((await patch({ status: "finished" })).body.quote.status).toBe("closed");
    expect((await patch({ status: "finished" })).body.quote.status).toBe("closed");
    expect(await readStored("t-1")).toMatchObject({ finishedAt: expect.any(String), closedAt: expect.any(String) });
    expect((await patch({ undo: "closed" })).body.quote.status).toBe("deposit_paid");
    const q = await readStored("t-1");
    expect([q?.finishedAt, q?.closedAt]).toEqual([undefined, undefined]);
  });

  it("the start date needs the deposit, is corrected and is removed", async () => {
    await save(makeQuote({ id: "t-1", status: "accepted" }));
    expect((await patch({ startsOn: dayFromNow(3) })).status).toBe(400);
    await patch({ status: "deposit_paid" });
    for (const startsOn of ["2026-02-30", "mañana", "2062-01-01", "2020-01-01", 5]) expect((await patch({ startsOn })).status).toBe(400);
    await patch({ startsOn: dayFromNow(3) });
    await patch({ startsOn: dayFromNow(3) });
    await patch({ startsOn: dayFromNow(4) });
    await patch({ startsOn: null });
    const q = await readStored("t-1");
    expect(q?.startsOn).toBeUndefined();
    expect(statuses(q).slice(-3)).toEqual([`start ${dayFromNow(3)}`, `start ${dayFromNow(4)}`, "start null"]);
    await patch({ status: "finished" });
    expect((await patch({ startsOn: dayFromNow(3) })).status).toBe(400);
  });

  it("without the deposit the start date is gone, and it does not come back with the next deposit", async () => {
    await save(paid());
    const day = dayFromNow(5);
    await patch({ startsOn: day });
    await patch({ undo: "deposit_paid" });
    await patch({ status: "deposit_paid" });
    const q = (await readStored("t-1"))!;
    expect(q.startsOn).toBeUndefined();
    expect(forClient(q)).not.toHaveProperty("startsOn");
    expect(statuses(q)).toContain(`start ${day}`);
  });

  it("a deposit reported by the client counts again after correcting one that had not arrived", async () => {
    await save(paid({ status: "accepted", paidAt: undefined }));
    expect(await reportDeposit("t-1")).toBeTruthy();
    expect(await reportDeposit("t-1")).toBeUndefined();
    await patch({ status: "deposit_paid" });
    await patch({ undo: "deposit_paid" });
    expect(await reportDeposit("t-1")).toBeTruthy();
  });

  it("accepting from a link opened before a change says the page is out of date", async () => {
    await save(makeQuote({ id: "t-1", status: "sent", sentAt: new Date().toISOString() }));
    const seen = clientVersion((await readStored("t-1"))!);
    const first = await acceptAsClient("t-1", { version: seen });
    expect(await first.json()).toEqual({ status: "accepted", version: seen, extras: [] });
    await save(makeQuote({ id: "t-2", status: "sent", sentAt: new Date().toISOString() }));
    const old = clientVersion((await readStored("t-2"))!);
    expect((await patch({ deposit: { type: "percent", value: 10 } }, { id: "t-2" })).status).toBe(200);
    await patch({ status: "deposit_paid" }, { id: "t-2" });
    await patch({ status: "finished" }, { id: "t-2" });
    const late = await (await acceptAsClient("t-2", { version: old })).json();
    expect(late.status).toBe("finished");
    expect(late.version).not.toBe(old);
  });

  it("a draft where a deposit was marked is not deleted, even once corrected", async () => {
    await save(makeQuote({ id: "t-1", status: "draft" }));
    await patch({ status: "deposit_paid" });
    expect((await patch({ undo: "deposit_paid" })).body.quote.status).toBe("draft");
    expect(canErase((await readStored("t-1"))!)).toBe(false);
    const erase = (id: string) => quoteRoute.DELETE(request(`/api/quotes/${id}`, { method: "DELETE" }), ctxId(id));
    expect((await erase("t-1")).status).toBe(400);
    await save(makeQuote({ id: "t-2", status: "draft" }));
    expect((await erase("t-2")).status).toBe(200);
  });

  it("another business can neither move it nor see it", async () => {
    await save(paid());
    const { cookie } = await createAccount("otro@ejemplo.mx");
    for (const body of [{ startsOn: dayFromNow(1) }, { status: "finished" }, { undo: "deposit_paid" }]) {
      expect((await patch(body, { cookie })).status).toBe(404);
    }
    expect(await readStored("t-1")).toMatchObject({ status: "deposit_paid" });
  });

  it("the client's second tap on accept changes nothing once the job is done", async () => {
    await save(paid({ status: "finished" }));
    expect((await acceptAsClient("t-1")).status).toBe(200);
    expect((await readStored("t-1"))?.status).toBe("finished");
  });

  it("the client sees the start only with the deposit in, and never the history", async () => {
    const q = paid({ startsOn: "2027-01-04", history: [{ at: "2026-12-03T10:00:00.000Z", status: "deposit_paid" }] });
    expect(forClient(q).startsOn).toBe("2027-01-04");
    expect(forClient(q)).not.toHaveProperty("history");
    expect(forClient({ ...q, status: "accepted" })).not.toHaveProperty("startsOn");
    // The version a client has open does not change because of it.
    expect(clientVersion({ ...q, status: "sent" })).toBe(clientVersion({ ...q, status: "sent", startsOn: undefined }));
    await save(q);
    expect((await getPublicQuote("t-1"))?.quote.startsOn).toBe("2027-01-04");
  });
});

describe("an acceptance marked by mistake", () => {
  const SENT = "2026-12-20T10:00:00.000Z";
  const sent = (over: Partial<Quote> = {}) => makeQuote({ id: "t-1", status: "sent", createdAt: new Date().toISOString(), sentAt: SENT, followUpAt: "2026-12-23T10:00:00.000Z", ...over });

  it("goes back to sent with its dates, can be edited again and stays in the history", async () => {
    await save(sent());
    expect((await patch({ status: "accepted" })).status).toBe(200);
    expect((await patch({ deposit: { type: "percent", value: 30 } })).status).toBe(400);
    expect((await patch({ undo: "accepted" })).body.quote.status).toBe("sent");
    const q = (await readStored("t-1"))!;
    // It was never answered: the reminder is due when it was before the mistake, not later.
    expect(q).toMatchObject({ status: "sent", sentAt: SENT, followUpAt: "2026-12-23T10:00:00.000Z" });
    expect([q.acceptedAt, q.acceptedByClient]).toEqual([undefined, undefined]);
    expect(statuses(q)).toEqual(["sent", "accepted", "sent (undo)"]);
    // Another tab, or a second tap, that still shows it accepted.
    expect((await patch({ undo: "accepted" })).body.quote.status).toBe("sent");
    expect(await readStored("t-1")).toEqual(q);
    expect((await patch({ deposit: { type: "percent", value: 30 } })).status).toBe(200);
    // The real yes comes later, from the client.
    expect((await acceptAsClient("t-1")).status).toBe(200);
    expect(await readStored("t-1")).toMatchObject({ status: "accepted", acceptedByClient: true });
  });

  it("a draft marked as accepted goes back to draft, with the terms of the business again", async () => {
    await save(makeQuote({ id: "t-1", status: "draft" }));
    await patch({ status: "accepted" });
    expect((await patch({ undo: "accepted" })).body.quote.status).toBe("draft");
    expect((await readStored("t-1"))?.terms).toBeUndefined();
  });

  it("the owner cannot undo what the client accepted from their link", async () => {
    await save(sent());
    await acceptAsClient("t-1");
    const accepted = await readStored("t-1");
    expect((await patch({ undo: "accepted" })).status).toBe(400);
    // Nor with a plain status change, nor by going through the deposit.
    for (const status of ["sent", "draft"]) expect((await patch({ status })).status).toBe(400);
    expect(await readStored("t-1")).toEqual(accepted);
    await patch({ status: "deposit_paid" });
    expect((await patch({ undo: "accepted" })).status).toBe(400);
    await patch({ undo: "deposit_paid" });
    expect((await patch({ undo: "accepted" })).status).toBe(400);
    expect(await readStored("t-1")).toMatchObject({ status: "accepted", acceptedByClient: true, acceptedAt: accepted!.acceptedAt });
  });

  it("a screen that is out of date cannot undo a later acceptance by the client", async () => {
    await save(sent());
    await patch({ status: "accepted" });
    await patch({ undo: "accepted" });
    await acceptAsClient("t-1");
    expect((await patch({ undo: "accepted" })).status).toBe(400);
    expect((await readStored("t-1"))?.status).toBe("accepted");
  });

  it("the client who accepts from a link opened before the owner marked it is kept too, once", async () => {
    await save(sent());
    const seen = clientVersion((await readStored("t-1"))!);
    await patch({ status: "accepted" });
    // With other prices on their screen they are taken to the new ones: that is not accepting these.
    await acceptAsClient("t-1", { version: "otra" });
    expect((await readStored("t-1"))?.acceptedByClient).toBeUndefined();
    expect(await (await acceptAsClient("t-1", { version: seen })).json()).toEqual({ status: "accepted", version: seen, extras: [] });
    const q = (await readStored("t-1"))!;
    expect(q.acceptedByClient).toBe(true);
    expect(q.history?.at(-1)).toMatchObject({ status: "accepted", byClient: true });
    expect((await patch({ undo: "accepted" })).status).toBe(400);
    await acceptAsClient("t-1", { version: seen });
    expect(await readStored("t-1")).toEqual(q);
  });

  it("with the deposit in, the deposit is corrected first", async () => {
    await save(sent());
    await patch({ status: "accepted" });
    await patch({ status: "deposit_paid" });
    expect((await patch({ undo: "accepted" })).status).toBe(400);
    expect((await patch({ undo: "deposit_paid" })).body.quote.status).toBe("accepted");
    expect((await patch({ undo: "accepted" })).body.quote.status).toBe("sent");
  });

  it("another business cannot undo it", async () => {
    await save(sent());
    await patch({ status: "accepted" });
    const { cookie } = await createAccount("otro@ejemplo.mx");
    expect((await patch({ undo: "accepted" }, { cookie })).status).toBe(404);
    expect((await readStored("t-1"))?.status).toBe("accepted");
  });

  it("an acceptance from before the history goes back to where its dates say", () => {
    const accepted = { status: "accepted", acceptedByClient: undefined, paidAt: undefined } as const;
    expect(statusBefore(paid(accepted))).toBe("sent");
    expect(statusBefore(paid({ ...accepted, sentAt: undefined }))).toBe("draft");
    expect(statusBefore(paid({ ...accepted, acceptedByClient: true }))).toBeNull();
  });
});

describe("balance and follow-up", () => {
  const finished = paid({ status: "finished", finishedAt: "2026-12-20T18:00:00.000Z", followUpAt: "2026-12-22T18:00:00.000Z" });

  it("the balance and what was received match the total to the cent", () => {
    expect(balanceOf({ total: 100.1, extrasTotal: 0, deposit: 33.37 })).toBe(66.73);
    expect(balanceOf({ total: 100, extrasTotal: 0, deposit: 100 })).toBe(0);
    const received = (status: QuoteStatus) => receivedOf({ status, total: 100.1, extrasTotal: 0, deposit: 33.37 });
    expect((["accepted", "deposit_paid", "finished", "closed"] as const).map(received)).toEqual([0, 33.37, 33.37, 100.1]);
  });

  it("reminds of the balance when it is due, counting from the end of the job", () => {
    expect(pendingFollowUps([finished], new Date("2026-12-21T18:00:00Z"))).toEqual([]);
    const [due] = pendingFollowUps([finished], new Date("2026-12-23T18:00:00Z"));
    expect(due).toMatchObject({ daysSinceSent: 3, daysOverdue: 1 });
    expect(followUpStatus("finished", due.daysSinceSent)).toBe("Trabajo terminado hace 3 días, falta el saldo");
    expect(pendingFollowUps([{ ...finished, status: "closed" }], new Date("2026-12-30T18:00:00Z"))).toEqual([]);
  });

  it("can be postponed, and the summary carries what the dashboard needs", async () => {
    await save(finished);
    expect((await patch({ postponeDays: 2 })).status).toBe(200);
    const [s] = await listSummaries(account().businessId);
    expect(s).toMatchObject({ status: "finished", finishedAt: "2026-12-20T18:00:00.000Z" });
  });

  it("the dashboard asks for the balance after the deposits and before the reminders", () => {
    const now = new Date("2026-12-23T18:00:00Z");
    const sent = makeQuote({ id: "s", status: "sent", followUpAt: "2026-12-20T18:00:00.000Z" });
    expect(nextStep([sent, finished], now).kind).toBe("balance");
    expect(nextStep([sent, finished, makeQuote({ id: "a", status: "accepted" })], now).kind).toBe("deposit");
    const jobs = [paid({ id: "sin" }), paid({ id: "tarde", startsOn: "2027-02-01" }), paid({ id: "pronto", startsOn: "2027-01-04" })];
    expect(nextStep(jobs, now)).toMatchObject({ kind: "paid", quote: { id: "pronto" } });
  });

  it("writes each message with the figures of the quote", () => {
    const url = "https://coti.mx/pagar/t-1";
    const text = (q: Quote) => reminderMessage(q, url);
    expect(text(finished)).toContain("Falta el saldo de $7,500.00: el total es $15,000.00 y ya recibí $7,500.00 de anticipo");
    expect(text(paid({ startsOn: "2026-12-01" }))).toContain("El trabajo empezó el martes 1 de diciembre");
    expect(text(paid({ startsOn: "2050-01-03" }))).toContain("El trabajo empieza el lunes 3 de enero de 2050.");
    expect(text(paid())).toContain("Su trabajo quedó apartado.");
    expect(text(paid({ status: "closed" }))).toContain("Ya quedó pagado el total de $15,000.00");
    for (const status of ["deposit_paid", "finished", "closed"] as const) expect(text(paid({ status }))).toContain(url);
  });
});

describe("dates and history in words", () => {
  it("a calendar day does not move with the time zone", () => {
    expect(dayText("2027-01-04", new Date("2027-01-01T18:00:00Z"))).toBe("lunes 4 de enero");
    expect(dayText("2027-01-04", new Date("2026-12-22T18:00:00Z"))).toBe("lunes 4 de enero de 2027");
    // 23:30 in Mexico is already tomorrow in UTC.
    expect(dayFromNow(1, new Date("2026-12-23T05:30:00Z"))).toBe("2026-12-23");
    expect(daysToMonday(new Date("2026-12-22T18:00:00Z"))).toBe(6);
    expect(daysToMonday(new Date("2026-12-21T18:00:00Z"))).toBe(7);
    expect(startProblem("2027-02-29", new Date("2026-12-22T18:00:00Z"))).toMatch(/Elige el día/);
  });

  it("says what happened and what was corrected", () => {
    const at = "2026-12-22T18:00:00.000Z";
    const say = (e: object) => eventText({ at, ...e } as Parameters<typeof eventText>[0], (d) => d);
    expect(say({ status: "accepted", from: "sent", byClient: true })).toBe("Tu cliente la aceptó desde su link");
    expect(say({ status: "closed", from: "deposit_paid" })).toBe("Terminaste el trabajo, ya pagado");
    expect(say({ status: "finished", from: "closed", undo: true })).toBe("Corregiste: no habías recibido el saldo");
    expect(say({ status: "deposit_paid", from: "closed", undo: true })).toBe("Corregiste: el trabajo no estaba terminado");
    expect(say({ status: "sent", from: "accepted", undo: true })).toBe("Corregiste: todavía no te decía que sí");
    expect(say({ status: "sent", from: "lost" })).toBe("La reabriste");
    expect(say({ startsOn: null })).toBe("Quitaste la fecha de inicio");
  });

  it("a deposit from before the history goes back to where its dates say", () => {
    expect(statusBefore(paid())).toBe("accepted");
    expect(statusBefore(paid({ acceptedAt: undefined }))).toBe("sent");
    expect(statusBefore(paid({ acceptedAt: undefined, sentAt: undefined }))).toBe("draft");
  });
});
