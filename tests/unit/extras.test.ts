import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as quoteRoute from "@/app/api/quotes/[id]/route";
import { getDb } from "@/lib/db/client";
import { quoteExtras, quotes } from "@/lib/db/schema";
import { calculateDeposit } from "@/lib/deposit";
import { duplicateQuote } from "@/lib/duplicate-quote";
import { countsInBalance, EXTRA_TOTAL_MAX, extraState, MAX_EXTRAS, newExtra } from "@/lib/extras";
import * as store from "@/lib/extras-store";
import { acceptExtraVerbally, cancelExtra, createExtra, listExtras, removeExtra, type ChangedExtra } from "@/lib/extras-store";
import { reminderMessage } from "@/lib/follow-up";
import { round2 } from "@/lib/format";
import { balanceOf, historyOf, jobTotal, receivedOf } from "@/lib/job-progress";
import { forClient } from "@/lib/profit";
import { clientVersion, getPublicQuote, getPublicQuoteWithBusiness, insertQuote, listSummaries, recordVisit } from "@/lib/quote-store";
import type { Quote } from "@/lib/types";
import { account, createAccount, ctxId, makeQuote, readStored, request, save, setupDb } from "./helpers";

setupDb();
beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => undefined));

const Q = "x-1";
const me = () => account().businessId;
/** The example of the plan: $10,000 with a 10% discount and half of it as deposit. */
const accepted = (over: Partial<Quote> = {}) =>
  makeQuote({ id: Q, status: "accepted", subtotal: 9000, iva: 1440, total: 10440, deposit: 5220, sentAt: "2026-12-01T10:00:00.000Z", acceptedAt: "2026-12-02T10:00:00.000Z", acceptedByClient: true, ...over });
const create = (id: string, total = 1500, concept = `Trabajo ${id}`, business = me()) => createExtra(business, Q, { id, concept, total });
/** The client accepts the amount that is saved. With another amount: tests/unit/extras-client.test.ts. */
async function acceptExtraByClient(business: string, quote: string, id: string) {
  const [row] = await getDb().select().from(quoteExtras).where(and(eq(quoteExtras.quoteId, quote), eq(quoteExtras.id, id)));
  return store.acceptExtraByClient(business, quote, id, row?.total ?? 0);
}
const stored = async () => (await readStored(Q))!;

function done(r: ChangedExtra) {
  if (!r.ok) throw new Error(`Refused: ${r.reason}`);
  return r;
}

async function patch(body: unknown) {
  const res = await quoteRoute.PATCH(
    request(`/api/quotes/${Q}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
    ctxId(Q)
  );
  return { status: res.status, body: await res.json() };
}

describe("the account", () => {
  it("adds up to the cent as in the plan: the accepted extra counts, the one without an answer does not", async () => {
    await save(accepted());
    const first = done(await create("a", 1500)).extra;
    done(await create("b", 800));
    expect(balanceOf(await stored())).toBe(5220);
    const { quote } = done(await acceptExtraByClient(me(), Q, "a"));

    expect(first).toMatchObject({ number: 1, base: 1293.1, iva: 206.9, total: 1500 });
    expect(round2(quote.subtotal + first.base)).toBe(10293.1);
    expect(round2(quote.iva + first.iva)).toBe(1646.9);
    expect(jobTotal(quote)).toBe(11940);
    expect(balanceOf(quote)).toBe(6720);
    // What the client accepted at first, and the deposit, stay the same.
    expect(quote).toMatchObject({ subtotal: 9000, iva: 1440, total: 10440, deposit: 5220, extrasTotal: 1500 });
    expect(quote.deposit).toBe(calculateDeposit(10440, quote.depositRule));
  });

  it("every way of reading the quote brings the same extras", async () => {
    await save(accepted());
    await create("a", 1500);
    await create("b", 0.1);
    await create("c", 0.2);
    for (const id of ["a", "b", "c"]) done(await acceptExtraVerbally(me(), Q, id));
    const [summary] = await listSummaries(me());
    const all = [await stored(), (await getPublicQuote(Q))?.quote, (await getPublicQuoteWithBusiness(Q))?.quote, summary, (await recordVisit(Q))?.quote];
    expect(all.map((q) => q && balanceOf(q))).toEqual(Array(5).fill(6720.3));
    expect(all.map((q) => q?.extrasTotal)).toEqual(Array(5).fill(1500.3));
  });

  it("base and IVA always add up to what the owner wrote", () => {
    for (let cents = 1; cents < 3000; cents += 7) {
      const total = cents / 100;
      const e = newExtra({ concept: "x", total });
      expect(round2(e.base + e.iva)).toBe(total);
    }
  });

  it("the messages ask for the balance with the extras", async () => {
    await save(accepted({ status: "finished", paidAt: "2026-12-03T10:00:00.000Z", finishedAt: "2026-12-10T10:00:00.000Z" }));
    await create("a");
    const { quote } = done(await acceptExtraByClient(me(), Q, "a"));
    expect(reminderMessage(quote, "https://x.mx/p")).toContain("$6,720.00");
    expect(receivedOf(quote)).toBe(5220);
    expect(receivedOf({ ...quote, status: "closed" })).toBe(11940);
  });

  it("accepts the exact maximum extra amount and splits its IVA to the cent", () => {
    // 1,000,000 / 1.16 = 862,068.9655... -> base 862,068.97, iva 137,931.03
    expect(newExtra({ concept: "Obra completa", total: EXTRA_TOTAL_MAX })).toEqual({
      concept: "Obra completa",
      base: 862068.97,
      iva: 137931.03,
      total: 1_000_000,
    });
    expect(newExtra({ concept: "Ajuste mínimo", total: 0.01 })).toEqual({
      concept: "Ajuste mínimo",
      base: 0.01,
      iva: 0,
      total: 0.01,
    });
  });

  it("rejects a concept or an amount that cannot be used", async () => {
    await save(accepted());
    for (const [concept, total] of [["  ", 100], ["x".repeat(121), 100], ["Muro", 0], ["Muro", -5], ["Muro", 0.004], ["Muro", NaN], ["Muro", Infinity], ["Muro", 1_000_000.01]] as const) {
      await expect(create("a", total, concept)).rejects.toMatchObject({ status: 400 });
    }
    expect(await listExtras(me(), Q)).toEqual([]);
  });
});

describe("life of an extra", () => {
  beforeEach(async () => void (await save(accepted())));

  it("the same form sent twice saves one; with other content it is refused", async () => {
    expect(done(await create("a")).changed).toBe(true);
    const again = done(await create("a"));
    expect(again).toMatchObject({ changed: false, extra: { number: 1 } });
    expect(await create("a", 1600)).toMatchObject({ ok: false, reason: "change" });
    expect(await listExtras(me(), Q)).toHaveLength(1);
  });

  it("numbers them in order and does not reuse the number of a removed one", async () => {
    await create("a");
    await create("b");
    expect(done(await removeExtra(me(), Q, "b"))).toMatchObject({ changed: true });
    expect(done(await removeExtra(me(), Q, "b"))).toMatchObject({ changed: false });
    await create("c");
    expect((await listExtras(me(), Q)).map((e) => [e.id, e.number])).toEqual([["a", 1], ["c", 3]]);
    // The one the client had open is no longer there, and its form does not bring it back.
    expect(await acceptExtraByClient(me(), Q, "b")).toMatchObject({ ok: false, reason: "change" });
    expect(await create("b")).toMatchObject({ ok: false, reason: "change" });
  });

  it("marked by the owner and then accepted by the client: both dates, counted once", async () => {
    await create("a");
    expect(extraState(done(await acceptExtraVerbally(me(), Q, "a")).extra)).toBe("verbal");
    const r = done(await acceptExtraByClient(me(), Q, "a"));
    expect(r).toMatchObject({ changed: true, quote: { extrasTotal: 1500 } });
    expect(extraState(r.extra)).toBe("client");
    expect(r.extra.verballyAcceptedAt).toBeTruthy();
    // Again, by either of them, changes nothing.
    expect(done(await acceptExtraByClient(me(), Q, "a")).changed).toBe(false);
    const late = done(await acceptExtraVerbally(me(), Q, "a"));
    expect(late.changed).toBe(false);
    expect(late.extra).toEqual(r.extra);
  });

  it("an accepted one is not removed, it is cancelled: it stays with its date and no longer counts", async () => {
    await create("a");
    expect(await cancelExtra(me(), Q, "a")).toMatchObject({ ok: false, reason: "change" });
    await acceptExtraByClient(me(), Q, "a");
    expect(await removeExtra(me(), Q, "a")).toMatchObject({ ok: false, reason: "change" });
    const r = done(await cancelExtra(me(), Q, "a"));
    expect(r).toMatchObject({ changed: true, quote: { extrasTotal: 0, status: "accepted" } });
    expect(done(await cancelExtra(me(), Q, "a"))).toMatchObject({ changed: false, extra: r.extra });
    const [e] = await listExtras(me(), Q);
    expect(extraState(e)).toBe("cancelled");
    expect(countsInBalance(e)).toBe(false);
    expect(await acceptExtraVerbally(me(), Q, "a")).toMatchObject({ ok: false, reason: "change" });
    expect(balanceOf(await stored())).toBe(5220);
  });

  it("there is a limit per quote", async () => {
    await getDb()
      .insert(quoteExtras)
      .values(Array.from({ length: MAX_EXTRAS }, (_, i) => ({ quoteId: Q, id: `n${i}`, businessId: me(), number: i + 1, concept: "x", base: 1, iva: 0, total: 1, createdAt: new Date() })));
    await expect(create("one-more")).rejects.toMatchObject({ status: 400 });
  });

  it("a duplicate does not take them", async () => {
    await create("a");
    await acceptExtraByClient(me(), Q, "a");
    const copy = await insertQuote(me(), duplicateQuote(await stored(), { id: "copy", catalog: [] }));
    expect(copy.extrasTotal).toBe(0);
    expect(await listExtras(me(), "copy")).toEqual([]);
    expect((await readStored("copy"))?.extrasTotal).toBe(0);
  });
});

describe("of another business", () => {
  it("cannot see, add, accept, remove or cancel them, and nothing changes", async () => {
    await save(accepted());
    await create("a");
    await create("b");
    await acceptExtraByClient(me(), Q, "b");
    const before = [await listExtras(me(), Q), await stored()];
    const other = (await createAccount("otro@ejemplo.mx")).businessId;
    expect(await listExtras(other, Q)).toEqual([]);
    for (const r of [
      await create("a", 1500, "Trabajo a", other),
      await create("c", 10, "Suyo", other),
      await acceptExtraByClient(other, Q, "a"),
      await acceptExtraVerbally(other, Q, "a"),
      await removeExtra(other, Q, "a"),
      await cancelExtra(other, Q, "b"),
    ])
      expect(r).toEqual({ ok: false, reason: "not_found" });
    expect([await listExtras(me(), Q), await stored()]).toEqual(before);
  });

  it("the same id in another quote is another extra", async () => {
    await save(accepted());
    await save(accepted({ id: "x-2" }));
    await create("a");
    done(await createExtra(me(), "x-2", { id: "a", concept: "Otro", total: 99 }));
    done(await acceptExtraByClient(me(), "x-2", "a"));
    expect((await stored()).extrasTotal).toBe(0);
    expect((await readStored("x-2"))?.extrasTotal).toBe(99);
  });
});

describe("with the status of the quote", () => {
  it("only on an accepted quote that is not paid in full", async () => {
    for (const status of ["draft", "sent", "lost", "closed"] as const) {
      await save(accepted({ id: Q, status }));
      expect(await create("a"), status).toMatchObject({ ok: false, reason: "invalid", from: status });
      await getDb().insert(quoteExtras).values({ quoteId: Q, id: "p", businessId: me(), number: 1, concept: "x", base: 1, iva: 0, total: 1, createdAt: new Date() });
      expect(await acceptExtraByClient(me(), Q, "p"), status).toMatchObject({ ok: false, reason: "invalid" });
      expect(await acceptExtraVerbally(me(), Q, "p"), status).toMatchObject({ ok: false, reason: "invalid" });
      // One without an answer can still be taken back.
      expect(done(await removeExtra(me(), Q, "p")).changed).toBe(true);
      await wipe();
    }
    for (const status of ["accepted", "deposit_paid", "finished"] as const) {
      await save(accepted({ id: Q, status }));
      done(await create("a"));
      done(await acceptExtraByClient(me(), Q, "a"));
      await wipe();
    }
  });

  it("a job paid in full with the deposit waits for the extra, and closes if the extra is cancelled", async () => {
    await save(accepted({ status: "deposit_paid", deposit: 10440, depositRule: { type: "percent", value: 100 }, paidAt: "2026-12-03T10:00:00.000Z" }));
    await create("a");
    await acceptExtraByClient(me(), Q, "a");
    expect((await patch({ status: "finished" })).body.quote).toMatchObject({ status: "finished" });
    expect(balanceOf(await stored())).toBe(1500);
    const { quote } = done(await cancelExtra(me(), Q, "a"));
    expect(quote.status).toBe("closed");
    const saved = await stored();
    expect(saved).toEqual(quote);
    expect(saved.closedAt).toBeTruthy();
    expect(historyOf(saved).at(-1)).toMatchObject({ status: "closed", from: "finished", extraCancelled: true });
    // It can be undone, and an extra added again.
    expect((await patch({ undo: "closed" })).body.quote.status).toBe("deposit_paid");
    done(await create("b"));
  });

  it("cancelling with a balance left does not close it, and once paid it is not cancelled", async () => {
    await save(accepted({ status: "finished", paidAt: "2026-12-03T10:00:00.000Z", finishedAt: "2026-12-10T10:00:00.000Z" }));
    for (const id of ["a", "b"]) {
      await create(id);
      await acceptExtraByClient(me(), Q, id);
    }
    expect(done(await cancelExtra(me(), Q, "a")).quote.status).toBe("finished");
    expect((await patch({ status: "closed", balance: 6720 })).status).toBe(200);
    expect(await cancelExtra(me(), Q, "b")).toMatchObject({ ok: false, reason: "invalid", from: "closed" });
    expect(receivedOf(await stored())).toBe(11940);
  });

  it("does not lose the acceptance of the quote, nor the quote, until they are cancelled", async () => {
    const verbal = accepted({ acceptedByClient: undefined });
    await save(verbal);
    await create("a");
    await acceptExtraVerbally(me(), Q, "a");
    const blocked = { status: 409, body: { error: expect.stringContaining("extras aceptados") } };
    expect(await patch({ undo: "accepted" })).toMatchObject(blocked);
    expect(await patch({ status: "lost" })).toMatchObject(blocked);
    expect((await stored()).status).toBe("accepted");
    await cancelExtra(me(), Q, "a");
    expect((await patch({ undo: "accepted" })).body.quote.status).toBe("sent");
  });

  it("taking the deposit back stops only if it goes back to before the acceptance", async () => {
    await save(accepted({ status: "sent", acceptedAt: undefined, acceptedByClient: undefined }));
    await patch({ status: "deposit_paid" });
    await create("a");
    await acceptExtraVerbally(me(), Q, "a");
    expect((await patch({ undo: "deposit_paid" })).status).toBe(409);
    await wipe();
    await save(accepted());
    await patch({ status: "deposit_paid" });
    await create("a");
    await acceptExtraVerbally(me(), Q, "a");
    expect((await patch({ undo: "deposit_paid" })).body.quote.status).toBe("accepted");
  });

  it("an extra without an answer blocks nothing", async () => {
    await save(accepted());
    await create("a");
    expect((await patch({ status: "lost" })).status).toBe(200);
  });
});

describe("marking the balance", () => {
  const finished = () => accepted({ status: "finished", paidAt: "2026-12-03T10:00:00.000Z", finishedAt: "2026-12-10T10:00:00.000Z" });

  it("closes with the balance the owner saw, and not with another one", async () => {
    await save(finished());
    await create("a");
    await acceptExtraByClient(me(), Q, "a");
    for (const body of [{ status: "closed", balance: 5220 }, { status: "closed" }]) {
      const r = await patch(body);
      expect(r.status).toBe(409);
      expect(r.body.error).toContain("$6,720.00");
    }
    expect((await stored()).status).toBe("finished");
    expect((await patch({ status: "closed", balance: 6720 })).status).toBe(200);
    // Twice is the same as once, even with the old figure.
    expect((await patch({ status: "closed", balance: 5220 })).status).toBe(200);
  });

  it("without extras, a page from before still closes it", async () => {
    await save(finished());
    expect((await patch({ status: "closed" })).status).toBe(200);
  });
});

it("a link opened before the extras existed keeps its version", async () => {
  const q = accepted();
  // How the version was worked out before.
  const { extrasTotal, ...seen } = forClient(q);
  expect(extrasTotal).toBe(0);
  expect(clientVersion(q)).toBe(createHash("sha256").update(JSON.stringify({ ...seen, status: undefined })).digest("base64url"));
  expect(clientVersion({ ...q, extrasTotal: 1 })).not.toBe(clientVersion(q));
});

/** Leaves the account without quotes, to repeat with another status. */
async function wipe() {
  await getDb().delete(quotes).where(eq(quotes.businessId, me()));
}
