import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { describe, expect, it, vi } from "vitest";
import {
  completarDatosCliente,
  dataDir,
  deleteQuote,
  getQuote,
  insertQuote,
  listQuotes,
  nextFolio,
  posponerSeguimiento,
  transitionQuote,
  updateQuote,
} from "@/lib/db";
import { canTransition } from "@/lib/schemas";
import { makeQuote, setupTempData } from "./helpers";

const ctx = setupTempData();
const dbPath = () => path.join(ctx.dir, "quotes.json");

describe("db", () => {
  it("usa COTI_DATA_DIR y siembra datos de ejemplo la primera vez", async () => {
    expect(dataDir()).toBe(ctx.dir);
    const all = await listQuotes();
    expect(all.length).toBe(4);
    const onDisk = JSON.parse(await fs.readFile(dbPath(), "utf8"));
    expect(onDisk).toHaveLength(4);
  });

  it("los ejemplos guardados hace semanas vuelven a tener fechas vigentes; lo demás no se toca", async () => {
    vi.stubEnv("COTI_PROTECT_SEEDS", "true");
    await listQuotes();
    const viejo = "2026-01-01T00:00:00.000Z";
    const onDisk = JSON.parse(await fs.readFile(dbPath(), "utf8"));
    const propia = makeQuote({ createdAt: viejo });
    await fs.writeFile(dbPath(), JSON.stringify([...onDisk.map((q: object) => ({ ...q, createdAt: viejo })), propia]));

    const dias = (iso: string) => (Date.now() - new Date(iso).getTime()) / 86_400_000;
    const aceptada = await getQuote("seed-3");
    expect(dias(aceptada!.createdAt)).toBeLessThan(15);
    expect((await getQuote(propia.id))?.createdAt).toBe(viejo);
    vi.unstubAllEnvs();
  });

  it("por defecto usa data/ en el cwd", () => {
    const prev = process.env.COTI_DATA_DIR;
    delete process.env.COTI_DATA_DIR;
    expect(dataDir()).toBe(path.join(process.cwd(), "data"));
    process.env.COTI_DATA_DIR = prev;
  });

  it("crea, lee, actualiza y borra", async () => {
    const q = makeQuote();
    await insertQuote(q);
    expect((await getQuote(q.id))?.cliente.nombre).toBe("Cliente Prueba");

    const updated = await updateQuote(q.id, { status: "enviada" });
    expect(updated?.status).toBe("enviada");
    expect((await getQuote(q.id))?.status).toBe("enviada");

    expect(await deleteQuote(q.id)).toBe(true);
    expect(await deleteQuote(q.id)).toBe(false);
    expect(await getQuote(q.id)).toBeUndefined();
  });

  it("updateQuote no deja cambiar el id y devuelve undefined si no existe", async () => {
    const q = makeQuote();
    await insertQuote(q);
    const res = await updateQuote(q.id, { id: "otro" } as never);
    expect(res?.id).toBe(q.id);
    expect(await updateQuote("no-existe", { status: "perdida" })).toBeUndefined();
  });

  it("listQuotes ordena de la más nueva a la más vieja", async () => {
    await insertQuote(makeQuote({ id: "nueva", folio: "COT-2026-0901", createdAt: "2099-01-01T00:00:00.000Z" }));
    const all = await listQuotes();
    expect(all[0].id).toBe("nueva");
  });

  it("escrituras concurrentes no pierden datos ni dañan el archivo", async () => {
    await listQuotes();
    const N = 25;
    await Promise.all(
      Array.from({ length: N }, (_, i) =>
        insertQuote(makeQuote({ id: `c-${i}`, folio: `COT-2026-${String(1000 + i).padStart(4, "0")}` }))
      )
    );
    const all = await listQuotes();
    expect(all).toHaveLength(4 + N);
    const raw = await fs.readFile(dbPath(), "utf8");
    expect(JSON.parse(raw)).toHaveLength(4 + N);
    const left = (await fs.readdir(ctx.dir)).filter((f) => f.endsWith(".tmp"));
    expect(left).toEqual([]);
    // 25 escrituras en serie con fsync: en el disco de CI pueden pasar de 15 s.
  }, 60_000);

  it("actualizaciones concurrentes se aplican todas", async () => {
    const q = makeQuote();
    await insertQuote(q);
    await Promise.all(
      Array.from({ length: 10 }, (_, i) => updateQuote(q.id, { fotos: i }))
    );
    expect((await getQuote(q.id))?.fotos).toBe(9);
  });

  it("dos cotizaciones con el mismo folio reciben folios distintos", async () => {
    const [a, b] = await Promise.all([
      insertQuote(makeQuote({ id: "a", folio: "COT-2026-0500" })),
      insertQuote(makeQuote({ id: "b", folio: "COT-2026-0500" })),
    ]);
    expect(a.folio).not.toBe(b.folio);
    const folios = (await listQuotes()).map((q) => q.folio);
    expect(new Set(folios).size).toBe(folios.length);
  });

  it("un archivo vacío no tumba la app", async () => {
    await fs.writeFile(dbPath(), "", "utf8");
    expect(await listQuotes()).toHaveLength(4);
  });

  it("un archivo corrupto se aparta y se recrea", async () => {
    await fs.writeFile(dbPath(), '{"roto": [1, 2,', "utf8");
    const all = await listQuotes();
    expect(all).toHaveLength(4);
    const files = await fs.readdir(ctx.dir);
    expect(files.some((f) => f.includes(".corrupt-"))).toBe(true);
    expect(JSON.parse(await fs.readFile(dbPath(), "utf8"))).toHaveLength(4);
  });

  it("un registro incompleto se omite (con copia del archivo) y no tumba el resto", async () => {
    const buena = makeQuote({ id: "ok-1" });
    const incompletas = [
      { id: "x", folio: "F", createdAt: "2026-01-01" }, // sin cliente, trabajo ni partidas
      { ...buena, id: "x2", items: null },
      { ...buena, id: "x3", status: "inventado" },
    ];
    await fs.writeFile(dbPath(), JSON.stringify([buena, ...incompletas]), "utf8");
    const vistos = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const all = await listQuotes();
    expect(all.map((q) => q.id)).toEqual(["ok-1"]);
    expect(await getQuote("x")).toBeUndefined();
    // El archivo original queda intacto en la copia.
    const copia = (await fs.readdir(ctx.dir)).find((f) => f.includes(".corrupt-"));
    expect(copia).toBeDefined();
    expect(JSON.parse(await fs.readFile(path.join(ctx.dir, copia!), "utf8"))).toHaveLength(4);
    expect(vistos).toHaveBeenCalledOnce();
    vistos.mockRestore();
  });

  it("JSON válido pero que no es una lista también se recupera", async () => {
    await fs.writeFile(dbPath(), '{"quotes": []}', "utf8");
    expect(await listQuotes()).toHaveLength(4);
  });

  it("descarta entradas inválidas sin perder las buenas", async () => {
    const good = makeQuote({ id: "bueno" });
    await fs.writeFile(dbPath(), JSON.stringify([good, null, 7, { id: 1 }]), "utf8");
    const all = await listQuotes();
    expect(all.map((q) => q.id)).toEqual(["bueno"]);
  });

  it("la cola sigue funcionando después de un error", async () => {
    await listQuotes();
    // Un directorio en lugar del archivo hace fallar la lectura de esa operación.
    await fs.rm(dbPath());
    await fs.mkdir(dbPath());
    await expect(listQuotes()).rejects.toBeTruthy();
    await fs.rm(dbPath(), { recursive: true });
    expect(await listQuotes()).toHaveLength(4);
  });
});

describe("nextFolio", () => {
  it("continúa desde el folio más alto", () => {
    const year = new Date().getFullYear();
    expect(nextFolio([makeQuote({ folio: "COT-2026-0114" }), makeQuote({ folio: "COT-2026-0124" })])).toBe(
      `COT-${year}-0125`
    );
  });

  it("arranca en 0001 sin cotizaciones o con folios raros", () => {
    const year = new Date().getFullYear();
    expect(nextFolio([])).toBe(`COT-${year}-0001`);
    expect(nextFolio([makeQuote({ folio: "sin-numero" })])).toBe(`COT-${year}-0001`);
  });
});

describe("transitionQuote", () => {
  it("aplica una transición válida y marca pagadoAt al pagar", async () => {
    const q = makeQuote({ status: "aceptada" });
    await insertQuote(q);
    const r = await transitionQuote(q.id, "anticipo_pagado", canTransition);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.quote.status).toBe("anticipo_pagado");
      expect(r.quote.pagadoAt).toBeTruthy();
    }
  });

  it("es idempotente y no reescribe pagadoAt", async () => {
    const q = makeQuote({ status: "anticipo_pagado", pagadoAt: "2026-01-01T00:00:00.000Z" });
    await insertQuote(q);
    const r = await transitionQuote(q.id, "anticipo_pagado", canTransition);
    expect(r.ok && r.quote.pagadoAt).toBe("2026-01-01T00:00:00.000Z");
  });

  it("rechaza transiciones inválidas y ids inexistentes", async () => {
    const q = makeQuote({ status: "anticipo_pagado" });
    await insertQuote(q);
    expect(await transitionQuote(q.id, "borrador", canTransition)).toMatchObject({ ok: false, reason: "invalid" });
    expect(await transitionQuote("nada", "enviada", canTransition)).toMatchObject({ ok: false, reason: "not_found" });
    expect((await getQuote(q.id))?.status).toBe("anticipo_pagado");
  });
});

describe("caché en memoria", () => {
  it("no vuelve a leer el archivo mientras no cambie", async () => {
    await listQuotes(); // siembra y deja la copia en memoria
    const spy = vi.spyOn(fs, "readFile");
    try {
      await listQuotes();
      await getQuote("seed-1");
      await listQuotes();
      expect(spy).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });

  it("una escritura propia se ve de inmediato y sigue sin releer", async () => {
    await listQuotes();
    const q = makeQuote();
    await insertQuote(q);
    const spy = vi.spyOn(fs, "readFile");
    try {
      expect((await getQuote(q.id))?.folio).toBe(q.folio);
      expect(await listQuotes()).toHaveLength(5);
      expect(spy).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });

  it("si otro proceso edita el archivo, se relee", async () => {
    const before = await listQuotes();
    const onDisk = JSON.parse(await fs.readFile(dbPath(), "utf8"));
    await fs.writeFile(dbPath(), JSON.stringify(onDisk.slice(0, 1)), "utf8");
    expect(before.length).toBeGreaterThan(1);
    expect(await listQuotes()).toHaveLength(1);
  });

  it("si el archivo desaparece, se recrea con los datos de ejemplo", async () => {
    await listQuotes();
    await fs.rm(dbPath());
    expect(await listQuotes()).toHaveLength(4);
  });

  it("cambiar la carpeta de datos no mezcla copias", async () => {
    await listQuotes();
    const other = await fs.mkdtemp(path.join(os.tmpdir(), "coti-test-otra-"));
    const prev = process.env.COTI_DATA_DIR;
    try {
      process.env.COTI_DATA_DIR = other;
      await insertQuote(makeQuote({ id: "solo-aqui" }));
      expect(await getQuote("solo-aqui")).toBeDefined();
      process.env.COTI_DATA_DIR = prev;
      expect(await getQuote("solo-aqui")).toBeUndefined();
    } finally {
      process.env.COTI_DATA_DIR = prev;
      await fs.rm(other, { recursive: true, force: true });
    }
  });

  it("quien recibe la lista puede reordenarla sin dañar la copia", async () => {
    const a = await listQuotes();
    a.reverse();
    a.length = 0;
    expect(await listQuotes()).toHaveLength(4);
  });

  it("una escritura fallida no deja la copia sucia", async () => {
    await listQuotes();
    const spy = vi.spyOn(fs, "rename").mockRejectedValueOnce(new Error("disco lleno"));
    await expect(insertQuote(makeQuote({ id: "falla" }))).rejects.toThrow("disco lleno");
    spy.mockRestore();
    expect(await getQuote("falla")).toBeUndefined();
    expect(await listQuotes()).toHaveLength(4);
  });
});

describe("seguimiento en la base", () => {
  it("al enviar y al aceptar se calcula la fecha de seguimiento", async () => {
    const q = makeQuote({ id: "seg-1", status: "borrador", followUpAt: "2020-01-01T00:00:00Z" });
    await insertQuote(q);
    const antes = Date.now();
    const enviada = await transitionQuote(q.id, "enviada", canTransition);
    if (!enviada.ok) throw new Error("debía pasar a enviada");
    expect(new Date(enviada.quote.enviadaAt!).getTime()).toBeGreaterThanOrEqual(antes);
    const diasEnviada = (new Date(enviada.quote.followUpAt).getTime() - new Date(enviada.quote.enviadaAt!).getTime()) / 86_400_000;
    expect(diasEnviada).toBeCloseTo(3, 5);

    const aceptada = await transitionQuote(q.id, "aceptada", canTransition);
    if (!aceptada.ok) throw new Error("debía pasar a aceptada");
    const diasAceptada = (new Date(aceptada.quote.followUpAt).getTime() - Date.now()) / 86_400_000;
    expect(diasAceptada).toBeGreaterThan(1.9);
    expect(diasAceptada).toBeLessThanOrEqual(2);
    // Aceptar no borra cuándo se envió.
    expect(aceptada.quote.enviadaAt).toBe(enviada.quote.enviadaAt);
  });

  it("repetir el mismo estado no mueve la fecha de seguimiento", async () => {
    const q = makeQuote({ id: "seg-2", status: "enviada", followUpAt: "2026-01-01T00:00:00Z" });
    await insertQuote(q);
    const r = await transitionQuote(q.id, "enviada", canTransition);
    if (!r.ok) throw new Error("idempotente");
    expect(r.quote.followUpAt).toBe("2026-01-01T00:00:00Z");
  });

  it("posponer mueve la fecha desde hoy y solo aplica a enviadas y aceptadas", async () => {
    await insertQuote(makeQuote({ id: "seg-3", status: "enviada", followUpAt: "2020-01-01T00:00:00Z" }));
    const r = await posponerSeguimiento("seg-3", 2);
    if (!r.ok) throw new Error("debía posponer");
    const dias = (new Date(r.quote.followUpAt).getTime() - Date.now()) / 86_400_000;
    expect(dias).toBeGreaterThan(1.99);
    expect(dias).toBeLessThanOrEqual(2);
    expect(r.quote.status).toBe("enviada");

    await insertQuote(makeQuote({ id: "seg-4", status: "borrador" }));
    expect(await posponerSeguimiento("seg-4", 2)).toMatchObject({ ok: false, reason: "invalid", from: "borrador" });
    expect(await posponerSeguimiento("no-existe", 2)).toMatchObject({ ok: false, reason: "not_found" });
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
    await insertQuote(makeQuote({ id: "cd-1", cliente: sinDatos, faltantes }));
    const r = await completarDatosCliente("cd-1", { nombre: "Laura Mendoza", telefono: "523312345678" });
    if (!r.ok) throw new Error("debía guardar");
    expect(r.quote.cliente).toEqual({ nombre: "Laura Mendoza", telefono: "523312345678", direccion: "Calle 1" });
    expect(r.quote.faltantes).toEqual(["Mide en la visita."]);
    expect(r.quote.status).toBe("borrador");
    // Quedó en disco.
    expect((await getQuote("cd-1"))?.cliente.telefono).toBe("523312345678");
    expect((await getQuote("cd-1"))?.faltantes).toEqual(["Mide en la visita."]);
  });

  it("completar solo el teléfono deja el nombre y su faltante", async () => {
    await insertQuote(makeQuote({ id: "cd-2", cliente: sinDatos, faltantes }));
    const r = await completarDatosCliente("cd-2", { telefono: "523312345678" });
    if (!r.ok) throw new Error("debía guardar");
    expect(r.quote.cliente.nombre).toBe("");
    expect(r.quote.cliente.telefono).toBe("523312345678");
    expect(r.quote.faltantes).toEqual([faltantes[0], faltantes[2]]);
  });

  it("sin faltantes previos deja la lista vacía", async () => {
    await insertQuote(makeQuote({ id: "cd-3", cliente: sinDatos }));
    const r = await completarDatosCliente("cd-3", { nombre: "Ana" });
    if (!r.ok) throw new Error("debía guardar");
    expect(r.quote.faltantes).toEqual([]);
  });

  it("funciona en enviada y aceptada, no en anticipo pagado ni perdida", async () => {
    for (const status of ["enviada", "aceptada"] as const) {
      await insertQuote(makeQuote({ id: `cd-${status}`, folio: `COT-2026-${status.length}00`, status, cliente: sinDatos }));
      expect((await completarDatosCliente(`cd-${status}`, { nombre: "Ana" })).ok).toBe(true);
    }
    for (const status of ["anticipo_pagado", "perdida"] as const) {
      await insertQuote(makeQuote({ id: `cd-${status}`, folio: `COT-2026-${status.length}01`, status, cliente: sinDatos, faltantes }));
      expect(await completarDatosCliente(`cd-${status}`, { nombre: "Ana" })).toMatchObject({ ok: false, reason: "invalid", from: status });
      const after = await getQuote(`cd-${status}`);
      expect(after?.cliente.nombre).toBe("");
      expect(after?.faltantes).toEqual(faltantes);
    }
  });

  it("revisa el estado y escribe en una sola operación: un cambio simultáneo no se cuela en medio", async () => {
    await insertQuote(makeQuote({ id: "cd-race", folio: "COT-2026-0990", cliente: sinDatos, faltantes }));
    // Las dos llamadas entran a la cola a la vez: completar va primero y termina antes de "perdida".
    const [r, t] = await Promise.all([
      completarDatosCliente("cd-race", { nombre: "Ana" }),
      transitionQuote("cd-race", "perdida", canTransition),
    ]);
    if (!r.ok) throw new Error("debía guardar");
    expect(r.quote.status).toBe("borrador");
    expect(t.ok).toBe(true);
    const after = await getQuote("cd-race");
    expect(after?.status).toBe("perdida");
    expect(after?.cliente.nombre).toBe("Ana");
  });

  it("id inexistente → not_found", async () => {
    expect(await completarDatosCliente("no-existe", { nombre: "Ana" })).toMatchObject({ ok: false, reason: "not_found" });
  });
});

