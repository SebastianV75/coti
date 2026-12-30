import { beforeEach, describe, expect, it, vi } from "vitest";
import * as extraRoute from "@/app/api/quotes/[id]/extras/[extra]/route";
import * as extrasRoute from "@/app/api/quotes/[id]/extras/route";
import { hasText, isExtraDraft, savedBefore, stillToSave } from "@/components/quote-actions/extra-draft";
import { historyLines } from "@/components/quote/QuoteHistory";
import { beforeClosing, EXTRA_CONCEPT_MAX, EXTRA_TOTAL_MAX, unansweredText, withExtra, type ClientExtra } from "@/lib/extras";
import { acceptExtraByClient, getQuoteWithExtras, listExtras } from "@/lib/extras-store";
import { extraMessage } from "@/lib/follow-up";
import { balanceOf, jobTotal } from "@/lib/job-progress";
import { listSummaries, transitionQuote } from "@/lib/quote-store";
import { canTransition } from "@/lib/schemas";
import type { Quote } from "@/lib/types";
import { account, createAccount, ctxId, makeQuote, readStored, request, save, setupDb } from "./helpers";

/** Something that happens right after the page reads the quote, before it reads its extras. */
const between = vi.hoisted(() => ({ run: null as null | (() => Promise<unknown>) }));
vi.mock("@/lib/quote-store", async (original) => {
  const store = await original<typeof import("@/lib/quote-store")>();
  return {
    ...store,
    getQuote: async (...args: Parameters<typeof store.getQuote>) => {
      const quote = await store.getQuote(...args);
      const run = between.run;
      between.run = null;
      await run?.();
      return quote;
    },
  };
});

setupDb();
beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => undefined));

const Q = "x-1";
const A = "3f0c0a52-6f0e-4b57-9f0a-0d1c6e5b7a01";
const B = "3f0c0a52-6f0e-4b57-9f0a-0d1c6e5b7a02";
const me = () => account().businessId;
/** The example of the plan: $10,000 with a 10% discount and half of it as deposit. */
const accepted = (over: Partial<Quote> = {}) =>
  makeQuote({ id: Q, status: "accepted", subtotal: 10000, discount: 1000, discountRule: { type: "percent", value: 10 }, iva: 1440, total: 10440, deposit: 5220, sentAt: "2026-12-01T10:00:00.000Z", acceptedAt: "2026-12-02T10:00:00.000Z", acceptedByClient: true, ...over });
const finished = (over: Partial<Quote> = {}) =>
  accepted({ status: "finished", paidAt: "2026-12-03T10:00:00.000Z", finishedAt: "2026-12-10T10:00:00.000Z", ...over });
const stored = async () => (await readStored(Q))!;

type Answer = { status: number; body: { error?: string; status?: string; extra?: ClientExtra | null } };
const read = async (res: Response): Promise<Answer> => ({ status: res.status, body: (await res.json()) as Answer["body"] });
const init = (method: string, body: unknown, cookie?: string) => ({ method, body: typeof body === "string" ? body : JSON.stringify(body), ...(cookie === undefined ? {} : { cookie }) });

/** What "Cobrar un extra" sends. */
const create = async (body: unknown = {}, { quote = Q, cookie }: { quote?: string; cookie?: string } = {}) => {
  const full = body && typeof body === "object" ? { id: A, concept: "Muro del patio", total: 1500, ...body } : body;
  return read(await extrasRoute.POST(request(`/api/quotes/${quote}/extras`, init("POST", full, cookie)), ctxId(quote)));
};
/** What "Me dijo que sí", "Quitar" and "Cancelar extra" send. */
const change = async (action: unknown, { id = A, quote = Q, cookie }: { id?: string; quote?: string; cookie?: string } = {}) =>
  read(
    await extraRoute.PATCH(request(`/api/quotes/${quote}/extras/x`, init("PATCH", typeof action === "string" ? { action } : action, cookie)), {
      params: Promise.resolve({ id: quote, extra: id }),
    })
  );

describe("the owner charges an extra", () => {
  it("as in the plan: it does not count until it is accepted, and then adds up to the cent", async () => {
    await save(accepted());
    const r = await create({ concept: "  Muro   del patio " });
    expect(r).toMatchObject({ status: 200, body: { extra: { id: A, number: 1, concept: "Muro del patio", total: 1500, state: "pending" } } });
    const before = await stored();
    expect([jobTotal(before), balanceOf(before)]).toEqual([10440, 5220]);
    // What the form shows before saving is what ends up saved.
    const shown = balanceOf(withExtra(before, 1500));
    expect((await change("accept")).body.extra?.state).toBe("verbal");
    const q = await stored();
    expect([jobTotal(q), q.deposit, balanceOf(q)]).toEqual([11940, 5220, 6720]);
    expect(shown).toBe(6720);
    expect(q).toMatchObject({ subtotal: 10000, discount: 1000, iva: 1440, total: 10440 });
  });

  it("the preview has no cents of more", () => {
    expect(withExtra({ extrasTotal: 0.1 }, 0.2).extrasTotal).toBe(0.3);
    expect(withExtra({ extrasTotal: 0.3 }, -0.1).extrasTotal).toBe(0.2);
  });

  it("a double tap or a retry saves one; with other content it says so and changes nothing", async () => {
    await save(accepted());
    const [one, two] = await Promise.all([create(), create()]);
    expect([one, two, await create()]).toEqual([one, one, one]);
    // The same address in capitals is the same extra.
    expect(await create({ id: A.toUpperCase() })).toEqual(one);
    const other = await create({ total: 1600 });
    expect(other.status).toBe(409);
    expect(other.body.error).toContain("ya se había guardado antes con otros datos");
    expect(await listExtras(me(), Q)).toMatchObject([{ id: A, number: 1, total: 1500 }]);
  });

  it("only with an id that can go in an address", async () => {
    await save(accepted());
    for (const id of ["a", "a/b", "../x", "", `${A}/`, "00000000-0000-0000-0000-000000000000", 7, null, undefined]) expect((await create({ id })).status, String(id)).toBe(400);
    expect(await listExtras(me(), Q)).toEqual([]);
  });

  it("the server checks what is written and how much, and says it in Spanish", async () => {
    await save(accepted());
    for (const [body, error] of [
      [{ concept: "   " }, "Escribe qué es el extra."],
      [{ concept: "x".repeat(EXTRA_CONCEPT_MAX + 1) }, `${EXTRA_CONCEPT_MAX}`],
      [{ concept: 5 }, ""],
      [{ total: 0 }, "El monto debe ser mayor que cero."],
      [{ total: 0.004 }, "El monto debe ser mayor que cero."],
      [{ total: -1500 }, "El monto debe ser mayor que cero."],
      [{ total: EXTRA_TOTAL_MAX + 1 }, "El monto no puede pasar de"],
      [{ total: "1500" }, "El monto debe ser un número."],
      [{ total: null }, "El monto"],
      [{ clientAcceptedAt: "2026-12-05T10:00:00.000Z" }, "Del extra solo se manda"],
      [{ base: 1, iva: 0 }, "Del extra solo se manda"],
      ["no es json", ""],
      ["[]", "El cuerpo debe ser un objeto JSON"],
    ] as const) {
      const r = await create(body);
      expect(r.status, JSON.stringify(body)).toBe(400);
      expect(r.body.error).toContain(error);
    }
    expect((await create({ concept: "x".repeat(5000) })).status).toBe(413);
    expect(await listExtras(me(), Q)).toEqual([]);
  });

  it("only on an accepted quote that is not paid in full, and says what to do instead", async () => {
    for (const status of ["draft", "sent", "lost", "closed"] as const) {
      await save(accepted({ id: `x-${status}`, status }));
      const r = await create({}, { quote: `x-${status}` });
      expect(r.status, status).toBe(409);
      expect(r.body.error).toContain(status === "closed" ? "«No he recibido el saldo»" : "Solo se cobra un extra en una cotización aceptada.");
    }
    for (const status of ["accepted", "deposit_paid", "finished"] as const) {
      await save(accepted({ id: `x-${status}`, status }));
      expect((await create({}, { quote: `x-${status}` })).status, status).toBe(200);
    }
  });
});

describe("what the owner does with an extra", () => {
  beforeEach(async () => {
    await save(finished());
    await create();
  });

  it("'Me dijo que sí' is told as theirs, never as accepted by the client", async () => {
    const r = await change("accept");
    expect(r).toMatchObject({ status: 200, body: { status: "finished", extra: { state: "verbal" } } });
    const [e] = await listExtras(me(), Q);
    expect(e.verballyAcceptedAt).toBeTruthy();
    expect(e.clientAcceptedAt).toBeUndefined();
    expect(await change("accept")).toEqual(r);
    // If the client accepts it afterwards it is theirs, and it is still counted once.
    await acceptExtraByClient(me(), Q, A, 1500);
    expect((await change("accept")).body.extra?.state).toBe("client");
    expect((await stored()).extrasTotal).toBe(1500);
  });

  it("removes one without an answer, also twice, and the next one has another number", async () => {
    for (let i = 0; i < 2; i++) expect(await change("remove")).toEqual({ status: 200, body: { extra: null, status: "finished" } });
    expect((await change("accept")).status).toBe(409);
    // The form that created it, sent again late, does not bring it back.
    expect((await create()).status).toBe(409);
    expect((await create({ id: B })).body.extra).toMatchObject({ number: 2 });
    expect((await listExtras(me(), Q)).map((e) => e.id)).toEqual([B]);
  });

  it("an accepted one is not removed: it is cancelled, stays with its date and stops counting", async () => {
    expect((await change("cancel")).status).toBe(409);
    await acceptExtraByClient(me(), Q, A, 1500);
    const remove = await change("remove");
    expect(remove.status).toBe(409);
    expect(remove.body.error).toContain("cancélalo");
    const cancelled = await change("cancel");
    expect(cancelled).toMatchObject({ status: 200, body: { status: "finished", extra: { state: "cancelled" } } });
    expect(await change("cancel")).toEqual(cancelled);
    expect(balanceOf(await stored())).toBe(5220);
    expect((await listExtras(me(), Q))[0]).toMatchObject({ clientAcceptedAt: expect.any(String), cancelledAt: expect.any(String) });
  });

  it("cancelling the only thing left to pay closes the job", async () => {
    await save(finished({ id: "x-2", deposit: 10440 }));
    await create({}, { quote: "x-2" });
    await change("accept", { quote: "x-2" });
    expect(balanceOf((await readStored("x-2"))!)).toBe(1500);
    expect((await change("cancel", { quote: "x-2" })).body.status).toBe("closed");
  });

  it("once the balance was received nothing changes the account, and says how to correct it", async () => {
    await save(finished({ id: "x-3" }));
    await create({}, { quote: "x-3" });
    await change("accept", { quote: "x-3" });
    await create({ id: B }, { quote: "x-3" });
    await transitionQuote(me(), "x-3", "closed", canTransition, 6720);
    const cancel = await change("cancel", { quote: "x-3" });
    expect(cancel.status).toBe(409);
    expect(cancel.body.error).toContain("«No he recibido el saldo»");
    expect((await change("accept", { id: B, quote: "x-3" })).status).toBe(409);
    expect((await readStored("x-3"))!.extrasTotal).toBe(1500);
    // One nobody accepted can still be taken off the link.
    expect((await change("remove", { id: B, quote: "x-3" })).status).toBe(200);
  });

  it("only the three changes, on an address that can exist", async () => {
    for (const body of ["delete", "acceptByClient", {}, { action: "accept", total: 1 }, "null", []]) expect((await change(body as never)).status, JSON.stringify(body)).toBe(400);
    for (const id of ["../a", "a/b"]) expect((await change("accept", { id })).status, id).toBe(400);
    expect((await change("accept", { id: B })).status).toBe(404);
    expect((await stored()).extrasTotal).toBe(0);
  });
});

it("without a session, or from another business, nothing is read or changed", async () => {
  await save(finished());
  await create();
  await create({ id: B });
  await change("accept", { id: B });
  const before = [await listExtras(me(), Q), await stored()];
  const { cookie } = await createAccount("otro@ejemplo.mx");
  for (const [who, status] of [[cookie, 404], ["", 401]] as const) {
    const answers = [await create({}, { cookie: who }), await create({ id: "3f0c0a52-6f0e-4b57-9f0a-0d1c6e5b7a03" }, { cookie: who })];
    for (const action of ["accept", "remove", "cancel"]) for (const id of [A, B]) answers.push(await change(action, { id, cookie: who }));
    for (const r of answers) {
      expect(r.status).toBe(status);
      expect(Object.keys(r.body)).toEqual(["error"]);
    }
  }
  expect([await listExtras(me(), Q), await stored()]).toEqual(before);
});

it("the page adds up the extras it lists, even if one is accepted while it is read", async () => {
  await save(finished());
  await create();
  between.run = () => acceptExtraByClient(me(), Q, A, 1500);
  const { quote, extras } = (await getQuoteWithExtras(me(), Q))!;
  expect(extras[0].clientAcceptedAt).toBeTruthy();
  expect(balanceOf(quote)).toBe(6720);
  expect(await getQuoteWithExtras((await createAccount("otro@ejemplo.mx")).businessId, Q)).toBeUndefined();
});

describe("what is told of them", () => {
  it("the message has what it is, how much and the link, and no balance that can get old", () => {
    const q = { folio: "COT-2026-0103", client: { name: "Laura Méndez" }, job: { description: "Cambio de centro de carga" } };
    const text = extraMessage(q, { concept: "Muro del patio.", total: 1500 }, "https://coti.ejemplo.mx/pagar/x-1");
    expect(text).toBe(
      [
        "Hola Laura, ¿cómo está? Le mando el precio de un trabajo extra de la cotización COT-2026-0103 de cambio de centro de carga.",
        "Muro del patio: $1,500.00, ya con IVA.",
        "Aquí lo puede ver y aceptar: https://coti.ejemplo.mx/pagar/x-1",
        "Cualquier duda, con gusto le ayudo.",
      ].join("\n\n")
    );
    expect(extraMessage({ ...q, client: { name: "" } }, { concept: "Muro", total: 1 }, "u")).toMatch(/^Hola, ¿cómo está\?/);
  });

  it("before asking for the balance or closing, the ones without an answer", () => {
    expect([unansweredText(), unansweredText([]), beforeClosing(), beforeClosing([])]).toEqual([null, null, "", ""]);
    expect(unansweredText([2])).toBe("El extra 2 sigue sin respuesta y no se suma.");
    expect(unansweredText([2, 3, 5])).toBe("Los extras 2, 3 y 5 siguen sin respuesta y no se suman.");
    expect(beforeClosing([2])).toBe(" El extra 2 sigue sin respuesta y no se suma. Después tu cliente ya no lo podrá aceptar.");
    expect(beforeClosing([2, 3])).toContain("ya no los podrá aceptar.");
  });

  it("the dashboard knows which ones, and a quote without them says nothing", async () => {
    await save(finished());
    await save(finished({ id: "x-2" }));
    const summary = async (id: string) => (await listSummaries(me())).find((q) => q.id === id)!;
    await create();
    await create({ id: B });
    await create({ id: "3f0c0a52-6f0e-4b57-9f0a-0d1c6e5b7a03" });
    await change("accept");
    expect(await summary(Q)).toMatchObject({ pendingExtras: [2, 3], extrasTotal: 1500 });
    await change("remove", { id: B });
    expect((await summary(Q)).pendingExtras).toEqual([3]);
    expect(await summary("x-2")).not.toHaveProperty("pendingExtras");
  });

  it("the history says who said yes, and is the same as before without extras", async () => {
    await save(finished());
    const lines = async () => historyLines(await stored(), await listExtras(me(), Q)).map((l) => l.text);
    const before = await lines();
    expect(before.length).toBeGreaterThan(1);
    expect(before.join()).not.toMatch(/extra/i);
    await create();
    await create({ id: B, concept: "Barda", total: 800 });
    await change("accept");
    await acceptExtraByClient(me(), Q, B, 800);
    await change("cancel", { id: B });
    const after = await lines();
    for (const line of ["Agregaste el extra 1: Muro del patio, $1,500.00", "Marcaste que te dijo que sí al extra 1", "Tu cliente aceptó el extra 2 desde su link", "Cancelaste el extra 2"]) expect(after).toContain(line);
    expect(after).not.toContain("Tu cliente aceptó el extra 1");
    // Newest first, and nothing of the quote is lost.
    expect(after[0]).toBe("Cancelaste el extra 2");
    expect(after.filter((l) => !/extra/.test(l))).toEqual(before);
  });
});

describe("what was written and not confirmed", () => {
  const draft = { id: A, concept: " Muro  del patio", amount: "$1,500" };
  const saved = { id: A, concept: "Muro del patio", total: 1500 };

  it("comes back with the same id, so trying again does not save two", () => {
    expect(stillToSave(draft, [])).toBe(draft);
    expect(stillToSave(draft, [{ ...saved, id: B }])).toBe(draft);
  });

  it("is not offered again if it did get saved", () => {
    expect(hasText(stillToSave(draft, [saved]))).toBe(false);
    // The amount is compared as it is saved, to the cent.
    expect(hasText(stillToSave({ ...draft, amount: "1500.001" }, [saved]))).toBe(false);
  });

  it("is compared with the cleaning of the server: what is pasted can bring invisible characters", async () => {
    const pasted = { id: A, concept: "\u200e Muro\u202c  del\u00a0patio\ufeff", amount: "1500" };
    await save(accepted());
    const { body } = await create({ concept: pasted.concept });
    expect(body.extra!.concept).toBe("Muro del patio");
    expect(hasText(stillToSave(pasted, [body.extra!]))).toBe(false);
  });

  it("changed after it was saved, it is another extra and the text is not lost", () => {
    const left = stillToSave({ ...draft, amount: "1600" }, [saved]);
    expect(left).toMatchObject({ concept: draft.concept, amount: "1600" });
    expect(left.id).not.toBe(A);
    // And the one already saved is known, unless it is no longer charged.
    expect(savedBefore(left, [{ ...saved, state: "pending" }])?.total).toBe(1500);
    expect(savedBefore(left, [{ ...saved, state: "cancelled" }])).toBeUndefined();
    expect(savedBefore(draft, [{ ...saved, state: "pending" }])).toBeUndefined();
  });

  it("changed after it was saved and open in two tabs, it is the same extra in both and is not charged twice", async () => {
    await save(accepted());
    await create({ id: A, concept: "Muro del patio", total: 1500 });
    const changed = { ...draft, amount: "1600" };
    const [one, two] = [stillToSave(changed, [saved]), stillToSave(changed, [saved])];
    for (const { id, concept, amount } of [one, two]) expect((await create({ id, concept, total: Number(amount) })).status).toBeLessThan(300);
    const extras = await listExtras(me(), Q);
    expect(extras.map((e) => e.total)).toEqual([1500, 1600]);
    // Nor is it offered again from a copy that the phone kept from before.
    expect(hasText(stillToSave(changed, extras))).toBe(false);
  });

  it("something else saved on the phone is not taken as one", () => {
    expect(isExtraDraft(draft)).toBe(true);
    for (const x of [null, undefined, "x", {}, { id: A, concept: "x" }, { ...draft, amount: 5 }]) expect(isExtraDraft(x)).toBe(false);
  });
});
