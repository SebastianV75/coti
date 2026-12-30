import { eq } from "drizzle-orm";
import { expect, it } from "vitest";
import { getDb } from "@/lib/db/client";
import { quotes } from "@/lib/db/schema";
import { acceptExtraByClient, acceptExtraVerbally, cancelExtra, createExtra, listExtras, removeExtra } from "@/lib/extras-store";
import { balanceOf } from "@/lib/job-progress";
import { transitionQuote, undoLastStep } from "@/lib/quote-store";
import { canTransition } from "@/lib/schemas";
import type { Quote } from "@/lib/types";
import { account, makeQuote, readStored, save, setupDb } from "./helpers";

/**
 * Two people touching the same quote at once. In memory there is a single connection, so they only take turns: to make
 * them really cross, run it with `UNIT_DATABASE_URL` on a Postgres of its own (see setupDb).
 */
setupDb();
const TURNS = process.env.UNIT_DATABASE_URL ? 30 : 3;

const me = () => account().businessId;
const quote = (id: string, over: Partial<Quote> = {}) =>
  makeQuote({ id, total: 10440, subtotal: 9000, iva: 1440, deposit: 5220, sentAt: "2026-12-01T10:00:00.000Z", acceptedAt: "2026-12-02T10:00:00.000Z", paidAt: "2026-12-03T10:00:00.000Z", status: "finished", ...over });
const extra = (q: string, id = "a") => createExtra(me(), q, { id, concept: "Muro", total: 1500 });

/** Repeats a race with its own quote each time, alternating who is called first; gives back who won. */
async function race(prepare: (id: string) => Promise<unknown>, one: (id: string) => Promise<unknown>, two: (id: string) => Promise<unknown>, check: (id: string, a: never, b: never) => Promise<string>) {
  const won: Record<string, number> = {};
  for (let i = 0; i < TURNS; i++) {
    const id = `r-${i}`;
    await prepare(id);
    let a: unknown, b: unknown;
    if (i % 2) [a, b] = await Promise.all([one(id), two(id)]);
    else [b, a] = await Promise.all([two(id), one(id)]);
    const w = await check(id, a as never, b as never);
    won[w] = (won[w] ?? 0) + 1;
  }
  if (process.env.UNIT_DATABASE_URL) process.stderr.write(`${expect.getState().currentTestName}: ${JSON.stringify(won)}\n`);
  return won;
}
type R = { ok: boolean; changed?: boolean; reason?: string; balance?: number };

it("the client and the owner accept the same extra: it counts once and stays as the client's", async () => {
  await race(
    async (id) => { await save(quote(id)); await extra(id); },
    (id) => acceptExtraByClient(me(), id, "a", 1500),
    (id) => acceptExtraVerbally(me(), id, "a"),
    async (id, client: R, owner: R) => {
      expect([client.ok, client.changed, owner.ok]).toEqual([true, true, true]);
      const [e] = await listExtras(me(), id);
      expect(e.clientAcceptedAt).toBeTruthy();
      expect(!!e.verballyAcceptedAt).toBe(owner.changed);
      expect((await readStored(id))?.extrasTotal).toBe(1500);
      return owner.changed ? "owner first" : "client first";
    }
  );
}, 60_000);

it("the client taps twice: only one of the two is told to the owner", async () => {
  const accept = (id: string) => acceptExtraByClient(me(), id, "a", 1500);
  await race(
    async (id) => { await save(quote(id)); await extra(id); },
    accept,
    accept,
    async (_id, a: R, b: R) => {
      expect([a.changed, b.changed].sort()).toEqual([false, true]);
      return a.changed ? "first" : "second";
    }
  );
}, 60_000);

it("a double tap on create saves one, and different ones created at once get their own number", async () => {
  for (let i = 0; i < TURNS; i++) {
    const id = `c-${i}`;
    await save(quote(id));
    const rs = await Promise.all([extra(id), extra(id), extra(id), extra(id, "b"), extra(id, "c")]);
    expect(rs.map((r) => r.ok && r.changed).filter(Boolean)).toHaveLength(3);
    expect((await listExtras(me(), id)).map((e) => e.number)).toEqual([1, 2, 3]);
  }
}, 60_000);

it("the client accepts while the owner marks the balance: it never closes with a balance the owner did not see", async () => {
  await race(
    async (id) => { await save(quote(id)); await extra(id); },
    (id) => acceptExtraByClient(me(), id, "a", 1500),
    (id) => transitionQuote(me(), id, "closed", canTransition, 5220),
    async (id, accept: R, close: R) => {
      const q = (await readStored(id))!;
      if (accept.ok) {
        expect(close).toMatchObject({ ok: false, reason: "balance", balance: 6720 });
        expect([q.status, balanceOf(q)]).toEqual(["finished", 6720]);
        return "accepted";
      }
      expect(accept.reason).toBe("invalid");
      expect([close.ok, q.status, q.extrasTotal]).toEqual([true, "closed", 0]);
      return "closed";
    }
  );
}, 60_000);

it("the client accepts while the owner undoes the acceptance of the quote, or loses it: one of the two is refused", async () => {
  for (const step of [
    (id: string) => undoLastStep(me(), id, "accepted"),
    (id: string) => transitionQuote(me(), id, "lost", canTransition),
  ]) {
    await race(
      async (id) => { await getDb().delete(quotes).where(eq(quotes.id, id)); await save(quote(id, { status: "accepted", paidAt: undefined })); await extra(id); },
      (id) => acceptExtraByClient(me(), id, "a", 1500),
      step,
      async (id, accept: R, back: R) => {
        const q = (await readStored(id))!;
        expect(accept.ok).toBe(!back.ok);
        expect(q.status === "accepted").toBe(accept.ok);
        expect(q.extrasTotal).toBe(accept.ok ? 1500 : 0);
        if (!back.ok) expect(back.reason).toBe("extras");
        return accept.ok ? "accepted" : "went back";
      }
    );
  }
}, 60_000);

it("the client accepts while the owner removes it: it is never both", async () => {
  await race(
    async (id) => { await save(quote(id)); await extra(id); },
    (id) => acceptExtraByClient(me(), id, "a", 1500),
    (id) => removeExtra(me(), id, "a"),
    async (id, accept: R, remove: R) => {
      expect(accept.ok).toBe(!remove.ok);
      expect((await readStored(id))?.extrasTotal).toBe(accept.ok ? 1500 : 0);
      expect((accept.ok ? remove : accept).reason).toBe("change");
      return accept.ok ? "accepted" : "removed";
    }
  );
}, 60_000);

it("the client accepts one extra while the only accepted one is cancelled: it only closes without a balance", async () => {
  await race(
    async (id) => {
      await save(quote(id, { deposit: 10440 }));
      await extra(id);
      await extra(id, "b");
      await acceptExtraByClient(me(), id, "b", 1500);
    },
    (id) => acceptExtraByClient(me(), id, "a", 1500),
    (id) => cancelExtra(me(), id, "b"),
    async (id, accept: R, cancel: R) => {
      const q = (await readStored(id))!;
      expect(cancel.ok).toBe(true);
      expect(q.status).toBe(accept.ok ? "finished" : "closed");
      expect(balanceOf(q)).toBe(accept.ok ? 1500 : 0);
      return q.status;
    }
  );
}, 60_000);

it("the owner marks 'me dijo que sí' while the same extra is removed from another phone: it is never both", async () => {
  await race(
    async (id) => { await save(quote(id)); await extra(id); },
    (id) => acceptExtraVerbally(me(), id, "a"),
    (id) => removeExtra(me(), id, "a"),
    async (id, accept: R, remove: R) => {
      expect(accept.ok).toBe(!remove.ok);
      expect((accept.ok ? remove : accept).reason).toBe("change");
      expect((await readStored(id))?.extrasTotal).toBe(accept.ok ? 1500 : 0);
      return accept.ok ? "accepted" : "removed";
    }
  );
}, 60_000);

it("cancelling twice the only thing left to pay closes the job once", async () => {
  const cancel = (id: string) => cancelExtra(me(), id, "a");
  await race(
    async (id) => { await save(quote(id, { deposit: 10440 })); await extra(id); await acceptExtraVerbally(me(), id, "a"); },
    cancel,
    cancel,
    async (id, a: R, b: R) => {
      expect([a.ok, b.ok, [a.changed, b.changed].sort()]).toEqual([true, true, [false, true]]);
      const q = (await readStored(id))!;
      expect([q.status, balanceOf(q)]).toEqual(["closed", 0]);
      expect(q.history?.filter((e) => "extraCancelled" in e && e.extraCancelled)).toHaveLength(1);
      return a.changed ? "first" : "second";
    }
  );
}, 60_000);

it("an extra is created while the balance is marked: a paid job never ends up with one that was added after", async () => {
  await race(
    async (id) => void (await save(quote(id))),
    (id) => extra(id),
    (id) => transitionQuote(me(), id, "closed", canTransition, 5220),
    async (id, create: R, close: R) => {
      expect(close.ok).toBe(true);
      const q = (await readStored(id))!;
      expect([q.status, q.extrasTotal]).toEqual(["closed", 0]);
      if (!create.ok) expect(create.reason).toBe("invalid");
      expect(await listExtras(me(), id)).toHaveLength(create.ok ? 1 : 0);
      return create.ok ? "created before" : "closed before";
    }
  );
}, 60_000);
