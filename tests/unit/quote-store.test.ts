import { describe, expect, it } from "vitest";
import { canTransition } from "@/lib/schemas";
import {
  completarDatosCliente,
  folioDe,
  getQuotePublica,
  insertQuote,
  listResumen,
  posponerSeguimiento,
  renovarVigencia,
  textoGuardable,
  transitionQuote,
} from "@/lib/quote-store";
import { crearCuenta, cuenta, guardar, leer, makeQuote, setupDb } from "./helpers";

setupDb();

const yo = () => cuenta().negocioId;
const numero = (folio: string) => Number(folio.split("-")[2]);

describe("guardar y leer", () => {
  it("lo que se guarda vuelve igual, con el folio que pone la base", async () => {
    const q = makeQuote({ faltantes: ["Mide en la visita."], fotos: 2 });
    const guardada = await insertQuote(yo(), q);
    expect(guardada).toEqual({ ...q, folio: folioDe(1) });
    expect(await leer(q.id)).toEqual(guardada);
    expect(await leer("no-existe")).toBeUndefined();
  });

  it("listResumen ordena de la más nueva a la más vieja", async () => {
    await guardar(makeQuote({ id: "vieja", createdAt: "2026-01-01T00:00:00.000Z" }));
    await guardar(makeQuote({ id: "nueva", createdAt: "2026-03-01T00:00:00.000Z" }));
    await guardar(makeQuote({ id: "media", createdAt: "2026-02-01T00:00:00.000Z" }));
    expect((await listResumen(yo())).map((q) => q.id)).toEqual(["nueva", "media", "vieja"]);
  });

  it("listResumen trae del renglón lo mismo que la cotización completa, sin lo demás", async () => {
    const enviada = await insertQuote(
      yo(),
      makeQuote({ id: "enviada", status: "enviada", enviadaAt: "2026-02-02T10:00:00.000Z", fotos: 2 })
    );
    const pagada = await insertQuote(yo(), makeQuote({ id: "pagada", status: "anticipo_pagado", pagadoAt: "2026-02-03T10:00:00.000Z" }));
    const esperado = (q: typeof enviada) => ({
      id: q.id,
      folio: q.folio,
      createdAt: q.createdAt,
      status: q.status,
      cliente: { nombre: q.cliente.nombre, telefono: q.cliente.telefono },
      trabajo: { oficio: q.trabajo.oficio, descripcion: q.trabajo.descripcion },
      subtotal: q.subtotal,
      iva: q.iva,
      total: q.total,
      anticipo: q.anticipo,
      followUpAt: q.followUpAt,
      ...(q.enviadaAt ? { enviadaAt: q.enviadaAt } : {}),
      ...(q.pagadoAt ? { pagadoAt: q.pagadoAt } : {}),
    });
    const lista = await listResumen(yo());
    // toStrictEqual: tampoco aparecen llaves de más ni con undefined.
    expect(lista.find((q) => q.id === "enviada")).toStrictEqual(esperado(enviada));
    expect(lista.find((q) => q.id === "pagada")).toStrictEqual(esperado(pagada));
  });

  it("un carácter nulo o medio emoji no hacen fallar el guardado", async () => {
    const medio = "😀".slice(0, 1);
    expect(textoGuardable({ a: [`x\u0000y${medio}`], n: 3, nada: null })).toEqual({ a: ["xy"], n: 3, nada: null });
    expect(textoGuardable("Listo 😀")).toBe("Listo 😀");
    await guardar(makeQuote({ id: "raro", mensaje: `Hola\u0000 ${medio}😀` }));
    expect((await leer("raro"))?.mensaje).toBe("Hola 😀");
  });
});

describe("folios", () => {
  it("son consecutivos por negocio", async () => {
    const { negocioId: otro } = await crearCuenta("vecino@ejemplo.mx", { precios: false });
    const folios = [
      (await insertQuote(yo(), makeQuote({ id: "a" }))).folio,
      (await insertQuote(yo(), makeQuote({ id: "b" }))).folio,
      (await insertQuote(otro, makeQuote({ id: "c" }))).folio,
    ];
    expect(folios.map(numero)).toEqual([1, 2, 1]);
  });

  it("guardar varias a la vez no repite ni se salta folios", async () => {
    const todas = await Promise.all(Array.from({ length: 12 }, (_, i) => insertQuote(yo(), makeQuote({ id: `c-${i}` }))));
    expect(todas.map((q) => numero(q.folio)).sort((a, b) => a - b)).toEqual(Array.from({ length: 12 }, (_, i) => i + 1));
  });

  it("si el guardado falla, el folio no se gasta", async () => {
    await insertQuote(yo(), makeQuote({ id: "a" }));
    await expect(insertQuote(yo(), makeQuote({ id: "a" }))).rejects.toThrow();
    expect(numero((await insertQuote(yo(), makeQuote({ id: "b" }))).folio)).toBe(2);
  });
});

describe("cada negocio ve solo lo suyo", () => {
  it("leer y cambiar una cotización ajena es como si no existiera", async () => {
    await guardar(makeQuote({ id: "mia" }));
    const { negocioId: otro } = await crearCuenta("vecino@ejemplo.mx", { precios: false });
    expect(await listResumen(otro)).toEqual([]);
    expect(await transitionQuote(otro, "mia", "enviada", canTransition)).toMatchObject({ ok: false, reason: "not_found" });
    expect(await completarDatosCliente(otro, "mia", { nombre: "X" })).toMatchObject({ ok: false, reason: "not_found" });
    // El link del cliente sí la encuentra, y dice de qué negocio es.
    expect((await getQuotePublica("mia"))?.negocioId).toBe(yo());
  });
});

describe("transitionQuote", () => {
  it("aplica una transición válida y marca pagadoAt al pagar", async () => {
    const q = makeQuote({ status: "aceptada" });
    await guardar(q);
    const r = await transitionQuote(yo(), q.id, "anticipo_pagado", canTransition);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.quote.status).toBe("anticipo_pagado");
      expect(r.quote.pagadoAt).toBeTruthy();
    }
  });

  it("es idempotente y no reescribe pagadoAt", async () => {
    const q = makeQuote({ status: "anticipo_pagado", pagadoAt: "2026-01-01T00:00:00.000Z" });
    await guardar(q);
    const r = await transitionQuote(yo(), q.id, "anticipo_pagado", canTransition);
    expect(r.ok && r.quote.pagadoAt).toBe("2026-01-01T00:00:00.000Z");
  });

  it("rechaza transiciones inválidas y ids inexistentes", async () => {
    const q = makeQuote({ status: "anticipo_pagado" });
    await guardar(q);
    expect(await transitionQuote(yo(), q.id, "borrador", canTransition)).toMatchObject({ ok: false, reason: "invalid" });
    expect(await transitionQuote(yo(), "nada", "enviada", canTransition)).toMatchObject({ ok: false, reason: "not_found" });
    expect((await leer(q.id))?.status).toBe("anticipo_pagado");
  });
});

describe("seguimiento en la base", () => {
  it("al enviar y al aceptar se calcula la fecha de seguimiento", async () => {
    const q = makeQuote({ id: "seg-1", status: "borrador", followUpAt: "2020-01-01T00:00:00Z" });
    await guardar(q);
    const antes = Date.now();
    const enviada = await transitionQuote(yo(), q.id, "enviada", canTransition);
    if (!enviada.ok) throw new Error("debía pasar a enviada");
    expect(new Date(enviada.quote.enviadaAt!).getTime()).toBeGreaterThanOrEqual(antes);
    const diasEnviada = (new Date(enviada.quote.followUpAt).getTime() - new Date(enviada.quote.enviadaAt!).getTime()) / 86_400_000;
    expect(diasEnviada).toBeCloseTo(3, 5);

    const aceptada = await transitionQuote(yo(), q.id, "aceptada", canTransition);
    if (!aceptada.ok) throw new Error("debía pasar a aceptada");
    const diasAceptada = (new Date(aceptada.quote.followUpAt).getTime() - Date.now()) / 86_400_000;
    expect(diasAceptada).toBeGreaterThan(1.9);
    expect(diasAceptada).toBeLessThanOrEqual(2);
    // Aceptar no borra cuándo se envió.
    expect(aceptada.quote.enviadaAt).toBe(enviada.quote.enviadaAt);
  });

  it("repetir el mismo estado no mueve la fecha de seguimiento", async () => {
    const q = makeQuote({ id: "seg-2", status: "enviada", followUpAt: "2026-01-01T00:00:00Z" });
    await guardar(q);
    const r = await transitionQuote(yo(), q.id, "enviada", canTransition);
    if (!r.ok) throw new Error("idempotente");
    expect(r.quote.followUpAt).toBe("2026-01-01T00:00:00.000Z");
  });

  it("posponer mueve la fecha desde hoy y solo aplica a enviadas y aceptadas", async () => {
    await guardar(makeQuote({ id: "seg-3", status: "enviada", followUpAt: "2020-01-01T00:00:00Z" }));
    const r = await posponerSeguimiento(yo(), "seg-3", 2);
    if (!r.ok) throw new Error("debía posponer");
    const dias = (new Date(r.quote.followUpAt).getTime() - Date.now()) / 86_400_000;
    expect(dias).toBeGreaterThan(1.99);
    expect(dias).toBeLessThanOrEqual(2);
    expect(r.quote.status).toBe("enviada");

    await guardar(makeQuote({ id: "seg-4", status: "borrador" }));
    expect(await posponerSeguimiento(yo(), "seg-4", 2)).toMatchObject({ ok: false, reason: "invalid", from: "borrador" });
    expect(await posponerSeguimiento(yo(), "no-existe", 2)).toMatchObject({ ok: false, reason: "not_found" });
  });
});

describe("vencidas", () => {
  const hace = (dias: number) => new Date(Date.now() - dias * 86_400_000).toISOString();
  const condiciones = { vigenciaDias: 15, condicionesPago: "50% al iniciar", garantia: "12 meses" };

  it("listResumen marca vencidas solo las enviadas que pasaron su vigencia congelada", async () => {
    await guardar(makeQuote({ id: "vieja", status: "enviada", createdAt: hace(40), condiciones }));
    await guardar(makeQuote({ id: "larga", status: "enviada", createdAt: hace(40), condiciones: { ...condiciones, vigenciaDias: 60 } }));
    await guardar(makeQuote({ id: "aceptada", status: "aceptada", createdAt: hace(40), condiciones }));
    await guardar(makeQuote({ id: "reciente", status: "enviada", createdAt: hace(2), condiciones }));
    const vencidas = (await listResumen(yo())).filter((q) => q.vencida).map((q) => q.id);
    expect(vencidas).toEqual(["vieja"]);
  });

  it("sin condiciones guardadas usa la vigencia del negocio", async () => {
    await guardar(makeQuote({ id: "sin-copia", status: "enviada", createdAt: hace(400) }));
    expect((await listResumen(yo()))[0].vencida).toBe(true);
  });

  it("renovar la fecha hoy, conserva las condiciones y la deja aceptable otra vez", async () => {
    await guardar(makeQuote({ id: "ren", status: "enviada", createdAt: hace(40), enviadaAt: hace(40), condiciones }));
    const r = await renovarVigencia(yo(), "ren");
    if (!r.ok) throw new Error("debía renovar");
    expect(Date.now() - Date.parse(r.quote.createdAt)).toBeLessThan(60_000);
    expect(r.quote.enviadaAt).toBe(r.quote.createdAt);
    expect(Date.parse(r.quote.followUpAt)).toBeGreaterThan(Date.now() + 2.9 * 86_400_000);
    expect(r.quote.condiciones).toEqual(condiciones);
    expect(r.quote.status).toBe("enviada");
    expect((await listResumen(yo()))[0].vencida).toBeUndefined();
  });

  it("no renueva una vigente, una de otro estado ni una que no existe", async () => {
    await guardar(makeQuote({ id: "vigente", status: "enviada", createdAt: hace(2), condiciones }));
    await guardar(makeQuote({ id: "perdida", status: "perdida", createdAt: hace(40), condiciones }));
    expect(await renovarVigencia(yo(), "vigente")).toMatchObject({ ok: false, reason: "invalid" });
    expect(await renovarVigencia(yo(), "perdida")).toMatchObject({ ok: false, reason: "invalid" });
    expect(await renovarVigencia(yo(), "no-existe")).toMatchObject({ ok: false, reason: "not_found" });
  });
});

describe("completarDatosCliente", () => {
  const faltantes = [
    "Falta el nombre del cliente.",
    "Falta el teléfono del cliente para mandarle la cotización.",
    "Mide en la visita.",
  ];
  const sinDatos = { nombre: "", telefono: "", direccion: "Calle 1" };

  it("guarda nombre y teléfono, quita sus faltantes y respeta lo demás", async () => {
    await guardar(makeQuote({ id: "cd-1", cliente: sinDatos, faltantes }));
    const r = await completarDatosCliente(yo(), "cd-1", { nombre: "Laura Mendoza", telefono: "523312345678" });
    if (!r.ok) throw new Error("debía guardar");
    expect(r.quote.cliente).toEqual({ nombre: "Laura Mendoza", telefono: "523312345678", direccion: "Calle 1" });
    expect(r.quote.faltantes).toEqual(["Mide en la visita."]);
    expect(r.quote.status).toBe("borrador");
    // Quedó guardado.
    expect((await leer("cd-1"))?.cliente.telefono).toBe("523312345678");
    expect((await leer("cd-1"))?.faltantes).toEqual(["Mide en la visita."]);
  });

  it("completar solo el teléfono deja el nombre y su faltante", async () => {
    await guardar(makeQuote({ id: "cd-2", cliente: sinDatos, faltantes }));
    const r = await completarDatosCliente(yo(), "cd-2", { telefono: "523312345678" });
    if (!r.ok) throw new Error("debía guardar");
    expect(r.quote.cliente.nombre).toBe("");
    expect(r.quote.cliente.telefono).toBe("523312345678");
    expect(r.quote.faltantes).toEqual([faltantes[0], faltantes[2]]);
  });

  it("sin faltantes previos deja la lista vacía", async () => {
    await guardar(makeQuote({ id: "cd-3", cliente: sinDatos }));
    const r = await completarDatosCliente(yo(), "cd-3", { nombre: "Ana" });
    if (!r.ok) throw new Error("debía guardar");
    expect(r.quote.faltantes ?? []).toEqual([]);
  });

  it("funciona en enviada y aceptada, no en anticipo pagado ni perdida", async () => {
    for (const status of ["enviada", "aceptada"] as const) {
      await guardar(makeQuote({ id: `cd-${status}`, folio: `COT-2026-${status.length}00`, status, cliente: sinDatos }));
      expect((await completarDatosCliente(yo(), `cd-${status}`, { nombre: "Ana" })).ok).toBe(true);
    }
    for (const status of ["anticipo_pagado", "perdida"] as const) {
      await guardar(makeQuote({ id: `cd-${status}`, folio: `COT-2026-${status.length}01`, status, cliente: sinDatos, faltantes }));
      expect(await completarDatosCliente(yo(), `cd-${status}`, { nombre: "Ana" })).toMatchObject({ ok: false, reason: "invalid", from: status });
      const after = await leer(`cd-${status}`);
      expect(after?.cliente.nombre).toBe("");
      expect(after?.faltantes).toEqual(faltantes);
    }
  });

  it("dos cambios a la vez se aplican los dos, sin que uno pise al otro", async () => {
    await guardar(makeQuote({ id: "cd-race", cliente: sinDatos, faltantes }));
    const [, t] = await Promise.all([
      completarDatosCliente(yo(), "cd-race", { nombre: "Ana" }),
      transitionQuote(yo(), "cd-race", "enviada", canTransition),
    ]);
    expect(t.ok).toBe(true);
    expect(await leer("cd-race")).toMatchObject({ status: "enviada", cliente: { nombre: "Ana" } });
  });

  it("id inexistente → not_found", async () => {
    expect(await completarDatosCliente(yo(), "no-existe", { nombre: "Ana" })).toMatchObject({ ok: false, reason: "not_found" });
  });
});

