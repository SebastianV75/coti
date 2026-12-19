import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runAgent } from "@/lib/agent";
import { CATALOG } from "@/lib/catalog";
import { money2 } from "@/lib/format";
import { DIAS_SEGUIMIENTO } from "@/lib/seguimiento";
import { CONTEXTO, NEGOCIO, sinLlave } from "./helpers";

sinLlave();

const IMG = { buffer: Buffer.from("fake"), mimeType: "image/jpeg" };

describe("agente en modo demo (sin llave)", () => {
  it("produce una cotización válida de punta a punta con los pasos nombrados", async () => {
    const q = await runAgent({ images: [IMG, IMG], note: "" }, CONTEXTO);

    expect(q.id).toMatch(/^[0-9a-f-]{36}$/);
    // El folio lo pone la base al guardarla.
    expect(q).not.toHaveProperty("folio");
    expect(q.status).toBe("borrador");
    expect(q.origen).toBe("agente");
    expect(q.fotos).toBe(2);
    expect(q.cliente.nombre).toBe("Laura Mendoza");
    expect(q.trabajo.oficio).toBe("impermeabilizacion");

    expect(q.steps.map((s) => s.id)).toEqual(["escuchar", "mirar", "precios", "calcular", "pdf", "mensaje"]);
    expect(q.steps.map((s) => s.tool)).toEqual([
      "audio.transcribir",
      "vision.analizar",
      "precios.consultar",
      "cotizacion.calcular",
      "pdf.generar",
      "whatsapp.redactar",
    ]);
    expect(q.steps.every((s) => s.status === "ok" && s.label && s.detail)).toBe(true);
    expect(q.steps.find((s) => s.id === "mirar")?.label).toContain("2 fotos");
    // Los montos de los pasos salen con centavos, igual que en el resto de la app.
    const norm = (s: string) => s.replace(/ /g, " ");
    expect(norm(q.steps.find((s) => s.id === "calcular")!.detail)).toBe(
      norm(`Subtotal ${money2(q.subtotal)} + IVA = ${money2(q.total)}`)
    );
    expect(q.steps.find((s) => s.id === "pdf")!.detail).toContain(`anticipo de ${money2(q.anticipo)}`);
  });

  it("calcula subtotal, IVA 16 %, total y anticipo 50 % con precios del catálogo", async () => {
    const q = await runAgent({ images: [], note: "" }, CONTEXTO);
    expect(q.items).toHaveLength(4);
    for (const item of q.items) {
      const entry = CATALOG.find((p) => p.concepto === item.descripcion);
      expect(entry).toBeTruthy();
      expect(item.precioUnitario).toBe(entry!.precio);
      expect(item.total).toBeCloseTo(item.cantidad * item.precioUnitario, 2);
    }
    expect(q.subtotal).toBe(22720);
    expect(q.iva).toBe(3635.2);
    expect(q.total).toBe(26355.2);
    expect(q.anticipo).toBe(13177.6);
    // El seguimiento es el mismo plazo que al mandarla (DIAS_SEGUIMIENTO), no un número aparte.
    const dias = (new Date(q.followUpAt).getTime() - new Date(q.createdAt).getTime()) / 86_400_000;
    expect(dias).toBeCloseTo(DIAS_SEGUIMIENTO, 2);
  });

  it("cobra con los precios del negocio que recibe", async () => {
    const catalog = CATALOG.map((p) => ({ ...p, precio: p.precio * 2 }));
    const q = await runAgent({ images: [], note: "" }, { negocio: NEGOCIO, catalog });
    expect(q.subtotal).toBe(45440);
  });

  it("sin precios guardados no inventa conceptos", async () => {
    const q = await runAgent({ images: [], note: "Pintar la sala, 40 metros" }, { negocio: NEGOCIO, catalog: [] });
    expect(q.items).toEqual([]);
    expect(q.total).toBe(0);
  });
});

describe("agente con IA simulada", () => {
  beforeEach(() => {
    process.env.ANTHROPIC_API_KEY = "test-key";
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.doUnmock("@/lib/transcribe");
    vi.doUnmock("@/lib/ai");
    vi.resetModules();
  });

  async function loadWith(opts: {
    read: Record<string, unknown>;
    transcribe?: () => Promise<unknown>;
  }) {
    vi.resetModules();
    const real = await vi.importActual<typeof import("@/lib/ai")>("@/lib/ai");
    vi.doMock("@/lib/ai", () => ({ ...real, hasAI: () => true, analyzeJob: vi.fn(async () => opts.read) }));
    const transcribe = vi.fn(opts.transcribe ?? (async () => ({ text: "azotea de 33.333 metros", engine: "hex" })));
    vi.doMock("@/lib/transcribe", () => ({ transcribeAudio: transcribe }));
    const agent = await import("@/lib/agent");
    return { runAgent: agent.runAgent, transcribe };
  }

  const baseRead = {
    transcripcion: "x",
    cliente: { nombre: "Pepe", telefono: "", direccion: "" },
    trabajo: { oficio: "pintura", descripcion: "Pintar sala", areaM2: 33.333, notas: "", cuando: "" },
    conceptos: [{ concepto: "Pintura vinílica interior (2 manos)", cantidad: 33.333 }],
    faltantes: [],
    hallazgos: ["Muros con humedad"],
    mensaje: "Hola Pepe",
  };

  it("redondea a centavos y respeta IVA y anticipo", async () => {
    const { runAgent } = await loadWith({ read: baseRead });
    const q = await runAgent({ images: [IMG], note: "" }, CONTEXTO);
    // 33.333 × 95 = 3166.635 → 3166.64 (redondeo a 2 decimales)
    expect(q.items[0].total).toBeCloseTo(3166.64, 2);
    expect(q.subtotal).toBeCloseTo(3166.64, 2);
    expect(q.iva).toBe(Math.round(q.subtotal * 0.16 * 100) / 100);
    expect(q.total).toBe(Math.round((q.subtotal + q.iva) * 100) / 100);
    expect(q.anticipo).toBe(Math.round(q.total * 0.5 * 100) / 100);
  });

  it("empareja conceptos aproximados y descarta cantidades en cero", async () => {
    const { runAgent } = await loadWith({
      read: {
        ...baseRead,
        conceptos: [
          { concepto: "pintura vinilica interior", cantidad: 10 },
          { concepto: "Resane y plastecido de muros", cantidad: 0 },
          { concepto: "Concepto inexistente", cantidad: 5 },
        ],
      },
    });
    const q = await runAgent({ images: [], note: "" }, CONTEXTO);
    expect(q.items.map((i) => i.descripcion)).toEqual(["Pintura vinílica interior (2 manos)"]);
    expect(q.steps.find((s) => s.id === "precios")?.status).toBe("ok");
  });

  it("sin conceptos válidos no adivina un concepto: lo deja por confirmar", async () => {
    const { runAgent } = await loadWith({ read: { ...baseRead, conceptos: [] } });
    const q = await runAgent({ images: [], note: "" }, CONTEXTO);
    expect(q.items).toHaveLength(0);
    expect(q.faltantes?.some((f) => /No encontré conceptos/.test(f))).toBe(true);
    expect(q.steps.find((s) => s.id === "precios")?.status).toBe("warn");
  });

  it("sin conceptos ni área deja la cotización en cero y avisa", async () => {
    const { runAgent } = await loadWith({
      read: { ...baseRead, conceptos: [], trabajo: { ...baseRead.trabajo, areaM2: null } },
    });
    const q = await runAgent({ images: [], note: "" }, CONTEXTO);
    expect(q.items).toHaveLength(0);
    expect(q.total).toBe(0);
    expect(q.steps.find((s) => s.id === "precios")?.status).toBe("warn");
  });

  it("si la transcripción falla sigue con la nota escrita y lo dice en el paso", async () => {
    const { runAgent } = await loadWith({
      read: baseRead,
      transcribe: async () => ({ text: "", engine: "ninguno", warning: "No pude transcribir la nota de voz." }),
    });
    const q = await runAgent({
      images: [IMG],
      audio: { buffer: Buffer.from("a"), mimeType: "audio/webm" },
      note: "pintar la sala",
    }, CONTEXTO);
    const step = q.steps.find((s) => s.id === "escuchar")!;
    expect(step.status).toBe("warn");
    expect(step.detail).toContain("No pude transcribir");
    expect(q.transcripcion).toBe("pintar la sala");
    expect(q.items.length).toBeGreaterThan(0);
  });

  it("con audio transcrito marca el paso como ok", async () => {
    const { runAgent, transcribe } = await loadWith({ read: baseRead });
    const q = await runAgent({ images: [], audio: { buffer: Buffer.from("a"), mimeType: "audio/webm" }, note: "" }, CONTEXTO);
    expect(transcribe).toHaveBeenCalledOnce();
    expect(q.steps.find((s) => s.id === "escuchar")).toMatchObject({ status: "ok" });
    expect(q.transcripcion).toBe("azotea de 33.333 metros");
  });
});
