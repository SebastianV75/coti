import { mkdtempSync, rmSync } from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach } from "vitest";

/** Cada prueba usa una carpeta de datos propia (COTI_DATA_DIR) y sin llave de Anthropic (modo demo). */
export function setupTempData() {
  const ctx = { dir: "" };
  const prevDir = process.env.COTI_DATA_DIR;
  const prevKey = process.env.ANTHROPIC_API_KEY;

  beforeEach(() => {
    ctx.dir = mkdtempSync(path.join(os.tmpdir(), "coti-test-"));
    process.env.COTI_DATA_DIR = ctx.dir;
    delete process.env.ANTHROPIC_API_KEY;
  });

  afterEach(() => {
    rmSync(ctx.dir, { recursive: true, force: true });
    if (prevDir === undefined) delete process.env.COTI_DATA_DIR;
    else process.env.COTI_DATA_DIR = prevDir;
    if (prevKey === undefined) delete process.env.ANTHROPIC_API_KEY;
    else process.env.ANTHROPIC_API_KEY = prevKey;
  });

  return ctx;
}

export function makeQuote(over: Record<string, unknown> = {}) {
  return {
    id: "q-test-1",
    folio: "COT-2026-0900",
    createdAt: new Date().toISOString(),
    status: "borrador",
    cliente: { nombre: "Cliente Prueba", telefono: "5213312345678", direccion: "Calle 1" },
    trabajo: { oficio: "pintura", descripcion: "Pintura interior", areaM2: 40, notas: "", cuando: "Pronto" },
    items: [{ descripcion: "Pintura vinílica interior (2 manos)", cantidad: 40, unidad: "m²", precioUnitario: 95, total: 3800 }],
    subtotal: 3800,
    iva: 608,
    total: 4408,
    anticipo: 2204,
    transcripcion: "",
    mensaje: "Hola",
    steps: [],
    followUpAt: new Date().toISOString(),
    fotos: 0,
    origen: "agente",
    ...over,
  } as import("@/lib/types").Quote;
}

/** Un File pequeño para formularios. */
export function file(name: string, type: string, bytes: number | string = 8): File {
  const content = typeof bytes === "number" ? new Uint8Array(bytes).fill(1) : bytes;
  return new File([content], name, { type });
}
