import { describe, expect, it } from "vitest";
import { canTransition } from "@/lib/schemas";
import {
  completeClientDetails,
  folioOf,
  getPublicQuote,
  insertQuote,
  listSummaries,
  postponeFollowUp,
  renewValidity,
  savableText,
  transitionQuote,
} from "@/lib/quote-store";
import { createAccount, account, save, readIt, makeQuote, setupDb } from "./helpers";

setupDb();

const me = () => account().businessId;
const number = (folio: string) => Number(folio.split("-")[2]);

describe("guardar y leer", () => {
  it("lo que se guarda vuelve igual, con el folio que pone la base", async () => {
    const q = makeQuote({ missing: ["Mide en la visita."], photos: 2 });
    const savedOne = await insertQuote(me(), q);
    expect(savedOne).toEqual({ ...q, folio: folioOf(1) });
    expect(await readIt(q.id)).toEqual(savedOne);
    expect(await readIt("no-existe")).toBeUndefined();
  });

  it("listResumen ordena de la más nueva a la más vieja", async () => {
    await save(makeQuote({ id: "vieja", createdAt: "2026-01-01T00:00:00.000Z" }));
    await save(makeQuote({ id: "nueva", createdAt: "2026-03-01T00:00:00.000Z" }));
    await save(makeQuote({ id: "media", createdAt: "2026-02-01T00:00:00.000Z" }));
    expect((await listSummaries(me())).map((q) => q.id)).toEqual(["nueva", "media", "vieja"]);
  });

  it("listResumen trae del renglón lo mismo que la cotización completa, sin lo demás", async () => {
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
      deposit: q.deposit,
      followUpAt: q.followUpAt,
      ...(q.sentAt ? { sentAt: q.sentAt } : {}),
      ...(q.paidAt ? { paidAt: q.paidAt } : {}),
    });
    const list = await listSummaries(me());
    // toStrictEqual: tampoco aparecen llaves de más ni con undefined.
    expect(list.find((q) => q.id === "sent")).toStrictEqual(expected(sent));
    expect(list.find((q) => q.id === "pagada")).toStrictEqual(expected(paid));
  });

  it("un carácter nulo o medio emoji no hacen fallar el guardado", async () => {
    const middle = "😀".slice(0, 1);
    expect(savableText({ a: [`x\u0000y${middle}`], n: 3, nothing: null })).toEqual({ a: ["xy"], n: 3, nothing: null });
    expect(savableText("Listo 😀")).toBe("Listo 😀");
    await save(makeQuote({ id: "raro", message: `Hola\u0000 ${middle}😀` }));
    expect((await readIt("raro"))?.message).toBe("Hola 😀");
  });
});

describe("folios", () => {
  it("son consecutivos por negocio", async () => {
    const { businessId: other } = await createAccount("vecino@ejemplo.mx", { prices: false });
    const folios = [
      (await insertQuote(me(), makeQuote({ id: "a" }))).folio,
      (await insertQuote(me(), makeQuote({ id: "b" }))).folio,
      (await insertQuote(other, makeQuote({ id: "c" }))).folio,
    ];
    expect(folios.map(number)).toEqual([1, 2, 1]);
  });

  it("guardar varias a la vez no repite ni se salta folios", async () => {
    const all = await Promise.all(Array.from({ length: 12 }, (_, i) => insertQuote(me(), makeQuote({ id: `c-${i}` }))));
    expect(all.map((q) => number(q.folio)).sort((a, b) => a - b)).toEqual(Array.from({ length: 12 }, (_, i) => i + 1));
  });

  it("si el guardado falla, el folio no se gasta", async () => {
    await insertQuote(me(), makeQuote({ id: "a" }));
    await expect(insertQuote(me(), makeQuote({ id: "a" }))).rejects.toThrow();
    expect(number((await insertQuote(me(), makeQuote({ id: "b" }))).folio)).toBe(2);
  });
});

describe("cada negocio ve solo lo suyo", () => {
  it("leer y cambiar una cotización ajena es como si no existiera", async () => {
    await save(makeQuote({ id: "mia" }));
    const { businessId: other } = await createAccount("vecino@ejemplo.mx", { prices: false });
    expect(await listSummaries(other)).toEqual([]);
    expect(await transitionQuote(other, "mia", "sent", canTransition)).toMatchObject({ ok: false, reason: "not_found" });
    expect(await completeClientDetails(other, "mia", { name: "X" })).toMatchObject({ ok: false, reason: "not_found" });
    // El link del cliente sí la encuentra, y dice de qué negocio es.
    expect((await getPublicQuote("mia"))?.businessId).toBe(me());
  });
});

describe("transitionQuote", () => {
  it("aplica una transición válida y marca pagadoAt al pagar", async () => {
    const q = makeQuote({ status: "accepted" });
    await save(q);
    const r = await transitionQuote(me(), q.id, "deposit_paid", canTransition);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.quote.status).toBe("deposit_paid");
      expect(r.quote.paidAt).toBeTruthy();
    }
  });

  it("es idempotente y no reescribe pagadoAt", async () => {
    const q = makeQuote({ status: "deposit_paid", paidAt: "2026-01-01T00:00:00.000Z" });
    await save(q);
    const r = await transitionQuote(me(), q.id, "deposit_paid", canTransition);
    expect(r.ok && r.quote.paidAt).toBe("2026-01-01T00:00:00.000Z");
  });

  it("rechaza transiciones inválidas y ids inexistentes", async () => {
    const q = makeQuote({ status: "deposit_paid" });
    await save(q);
    expect(await transitionQuote(me(), q.id, "draft", canTransition)).toMatchObject({ ok: false, reason: "invalid" });
    expect(await transitionQuote(me(), "nada", "sent", canTransition)).toMatchObject({ ok: false, reason: "not_found" });
    expect((await readIt(q.id))?.status).toBe("deposit_paid");
  });
});

describe("seguimiento en la base", () => {
  it("al enviar y al aceptar se calcula la fecha de seguimiento", async () => {
    const q = makeQuote({ id: "seg-1", status: "draft", followUpAt: "2020-01-01T00:00:00Z" });
    await save(q);
    const before = Date.now();
    const sent = await transitionQuote(me(), q.id, "sent", canTransition);
    if (!sent.ok) throw new Error("debía pasar a enviada");
    expect(new Date(sent.quote.sentAt!).getTime()).toBeGreaterThanOrEqual(before);
    const daysSent = (new Date(sent.quote.followUpAt).getTime() - new Date(sent.quote.sentAt!).getTime()) / 86_400_000;
    expect(daysSent).toBeCloseTo(3, 5);

    const accepted = await transitionQuote(me(), q.id, "accepted", canTransition);
    if (!accepted.ok) throw new Error("debía pasar a aceptada");
    const daysAccepted = (new Date(accepted.quote.followUpAt).getTime() - Date.now()) / 86_400_000;
    expect(daysAccepted).toBeGreaterThan(1.9);
    expect(daysAccepted).toBeLessThanOrEqual(2);
    // Aceptar no borra cuándo se envió.
    expect(accepted.quote.sentAt).toBe(sent.quote.sentAt);
  });

  it("repetir el mismo estado no mueve la fecha de seguimiento", async () => {
    const q = makeQuote({ id: "seg-2", status: "sent", followUpAt: "2026-01-01T00:00:00Z" });
    await save(q);
    const r = await transitionQuote(me(), q.id, "sent", canTransition);
    if (!r.ok) throw new Error("idempotente");
    expect(r.quote.followUpAt).toBe("2026-01-01T00:00:00.000Z");
  });

  it("posponer mueve la fecha desde hoy y solo aplica a enviadas y aceptadas", async () => {
    await save(makeQuote({ id: "seg-3", status: "sent", followUpAt: "2020-01-01T00:00:00Z" }));
    const r = await postponeFollowUp(me(), "seg-3", 2);
    if (!r.ok) throw new Error("debía posponer");
    const days = (new Date(r.quote.followUpAt).getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(1.99);
    expect(days).toBeLessThanOrEqual(2);
    expect(r.quote.status).toBe("sent");

    await save(makeQuote({ id: "seg-4", status: "draft" }));
    expect(await postponeFollowUp(me(), "seg-4", 2)).toMatchObject({ ok: false, reason: "invalid", from: "draft" });
    expect(await postponeFollowUp(me(), "no-existe", 2)).toMatchObject({ ok: false, reason: "not_found" });
  });
});

describe("vencidas", () => {
  const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
  const terms = { validityDays: 15, paymentTerms: "50% al iniciar", warranty: "12 meses" };

  it("listResumen marca vencidas solo las enviadas que pasaron su vigencia congelada", async () => {
    await save(makeQuote({ id: "vieja", status: "sent", createdAt: ago(40), terms }));
    await save(makeQuote({ id: "larga", status: "sent", createdAt: ago(40), terms: { ...terms, validityDays: 60 } }));
    await save(makeQuote({ id: "accepted", status: "accepted", createdAt: ago(40), terms }));
    await save(makeQuote({ id: "reciente", status: "sent", createdAt: ago(2), terms }));
    const overdueOnes = (await listSummaries(me())).filter((q) => q.overdue).map((q) => q.id);
    expect(overdueOnes).toEqual(["vieja"]);
  });

  it("sin condiciones guardadas usa la vigencia del negocio", async () => {
    await save(makeQuote({ id: "sin-copia", status: "sent", createdAt: ago(400) }));
    expect((await listSummaries(me()))[0].overdue).toBe(true);
  });

  it("renovar la fecha hoy, conserva las condiciones y la deja aceptable otra vez", async () => {
    await save(makeQuote({ id: "ren", status: "sent", createdAt: ago(40), sentAt: ago(40), terms }));
    const r = await renewValidity(me(), "ren");
    if (!r.ok) throw new Error("debía renovar");
    expect(Date.now() - Date.parse(r.quote.createdAt)).toBeLessThan(60_000);
    expect(r.quote.sentAt).toBe(r.quote.createdAt);
    expect(Date.parse(r.quote.followUpAt)).toBeGreaterThan(Date.now() + 2.9 * 86_400_000);
    expect(r.quote.terms).toEqual(terms);
    expect(r.quote.status).toBe("sent");
    expect((await listSummaries(me()))[0].overdue).toBeUndefined();
  });

  it("no renueva una vigente, una de otro estado ni una que no existe", async () => {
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

  it("guarda nombre y teléfono, quita sus faltantes y respeta lo demás", async () => {
    await save(makeQuote({ id: "cd-1", client: noDetails, missing }));
    const r = await completeClientDetails(me(), "cd-1", { name: "Laura Mendoza", phone: "523312345678" });
    if (!r.ok) throw new Error("debía guardar");
    expect(r.quote.client).toEqual({ name: "Laura Mendoza", phone: "523312345678", address: "Calle 1" });
    expect(r.quote.missing).toEqual(["Mide en la visita."]);
    expect(r.quote.status).toBe("draft");
    // Quedó guardado.
    expect((await readIt("cd-1"))?.client.phone).toBe("523312345678");
    expect((await readIt("cd-1"))?.missing).toEqual(["Mide en la visita."]);
  });

  it("completar solo el teléfono deja el nombre y su faltante", async () => {
    await save(makeQuote({ id: "cd-2", client: noDetails, missing }));
    const r = await completeClientDetails(me(), "cd-2", { phone: "523312345678" });
    if (!r.ok) throw new Error("debía guardar");
    expect(r.quote.client.name).toBe("");
    expect(r.quote.client.phone).toBe("523312345678");
    expect(r.quote.missing).toEqual([missing[0], missing[2]]);
  });

  it("sin faltantes previos deja la lista vacía", async () => {
    await save(makeQuote({ id: "cd-3", client: noDetails }));
    const r = await completeClientDetails(me(), "cd-3", { name: "Ana" });
    if (!r.ok) throw new Error("debía guardar");
    expect(r.quote.missing ?? []).toEqual([]);
  });

  it("funciona en enviada y aceptada, no en anticipo pagado ni perdida", async () => {
    for (const status of ["sent", "accepted"] as const) {
      await save(makeQuote({ id: `cd-${status}`, folio: `COT-2026-${status.length}00`, status, client: noDetails }));
      expect((await completeClientDetails(me(), `cd-${status}`, { name: "Ana" })).ok).toBe(true);
    }
    for (const status of ["deposit_paid", "lost"] as const) {
      await save(makeQuote({ id: `cd-${status}`, folio: `COT-2026-${status.length}01`, status, client: noDetails, missing }));
      expect(await completeClientDetails(me(), `cd-${status}`, { name: "Ana" })).toMatchObject({ ok: false, reason: "invalid", from: status });
      const after = await readIt(`cd-${status}`);
      expect(after?.client.name).toBe("");
      expect(after?.missing).toEqual(missing);
    }
  });

  it("dos cambios a la vez se aplican los dos, sin que uno pise al otro", async () => {
    await save(makeQuote({ id: "cd-race", client: noDetails, missing }));
    const [, t] = await Promise.all([
      completeClientDetails(me(), "cd-race", { name: "Ana" }),
      transitionQuote(me(), "cd-race", "sent", canTransition),
    ]);
    expect(t.ok).toBe(true);
    expect(await readIt("cd-race")).toMatchObject({ status: "sent", client: { name: "Ana" } });
  });

  it("id inexistente → not_found", async () => {
    expect(await completeClientDetails(me(), "no-existe", { name: "Ana" })).toMatchObject({ ok: false, reason: "not_found" });
  });
});

