import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runAgent } from "@/lib/agent";
import { CATALOG } from "@/lib/catalog";
import { money2 } from "@/lib/format";
import type { AgentProgress } from "@/lib/types";
import { FOLLOW_UP_DAYS } from "@/lib/follow-up";
import { CONTEXT, BUSINESS, noKey } from "./helpers";

noKey();

const IMG = { buffer: Buffer.from("fake"), mimeType: "image/jpeg" };

describe("agent in demo mode (no key)", () => {
  it("produces a valid quote end to end with the named steps", async () => {
    const q = await runAgent({ images: [IMG, IMG], note: "" }, CONTEXT);

    expect(q.id).toMatch(/^[0-9a-f-]{36}$/);
    // The database assigns the folio when it is saved.
    expect(q).not.toHaveProperty("folio");
    expect(q.status).toBe("draft");
    expect(q.origin).toBe("agent");
    expect(q.photos).toBe(2);
    expect(q.client.name).toBe("Laura Mendoza");
    expect(q.job.trade).toBe("impermeabilizacion");

    expect(q.steps.map((s) => s.id)).toEqual(["listen", "look", "prices", "calculate", "pdf", "message"]);
    expect(q.steps.map((s) => s.tool)).toEqual([
      "audio.transcribir",
      "vision.analizar",
      "precios.consultar",
      "cotizacion.calcular",
      "pdf.generar",
      "whatsapp.redactar",
    ]);
    expect(q.steps.every((s) => s.status === "ok" && s.label && s.detail)).toBe(true);
    expect(q.steps[0].detail).toMatch(/^".{120}…"$/);
    expect(q.steps.find((s) => s.id === "look")?.label).toContain("2 fotos");
    // The step amounts come with cents, like the rest of the app.
    const norm = (s: string) => s.replace(/ /g, " ");
    expect(norm(q.steps.find((s) => s.id === "calculate")!.detail)).toBe(
      norm(`Subtotal ${money2(q.subtotal)} + IVA = ${money2(q.total)}`)
    );
    expect(q.steps.find((s) => s.id === "pdf")!.detail).toContain(`anticipo de ${money2(q.deposit)}`);
  });

  it("tells what it is doing before doing it and each step once it is done", async () => {
    const heard: AgentProgress[] = [];
    const q = await runAgent({ images: [IMG], note: "" }, { ...CONTEXT, onProgress: (p) => heard.push(p) });
    expect(heard[0]).toEqual({ doing: "look" });
    expect(heard.flatMap((p) => ("done" in p ? [p.done] : []))).toEqual(q.steps);
  });

  it("does not claim to have heard an audio it did not listen to", async () => {
    const audio = { buffer: Buffer.from("a"), mimeType: "audio/webm" };
    const listen = async (note: string) => (await runAgent({ images: [], audio, note }, CONTEXT)).steps[0];
    expect(await listen("")).toMatchObject({ label: "Modo demo: usé una nota de ejemplo", sample: true });
    expect(await listen("Pintar la sala, 40 metros")).toMatchObject({ label: "Modo demo: leí la nota escrita, no el audio", sample: true });
  });

  it("computes subtotal, 16 % IVA, total and 50 % deposit with catalog prices", async () => {
    const q = await runAgent({ images: [], note: "" }, CONTEXT);
    expect(q.items).toHaveLength(4);
    for (const item of q.items) {
      const entry = CATALOG.find((p) => p.concept === item.description);
      expect(entry).toBeTruthy();
      expect(item.unitPrice).toBe(entry!.price);
      expect(item.total).toBeCloseTo(item.quantity * item.unitPrice, 2);
    }
    expect(q.subtotal).toBe(22720);
    expect(q.iva).toBe(3635.2);
    expect(q.total).toBe(26355.2);
    expect(q.deposit).toBe(13177.6);
    // The follow-up uses the same period as when it is sent (FOLLOW_UP_DAYS), not a separate number.
    const days = (new Date(q.followUpAt).getTime() - new Date(q.createdAt).getTime()) / 86_400_000;
    expect(days).toBeCloseTo(FOLLOW_UP_DAYS, 2);
  });

  it("charges with the prices of the business it receives", async () => {
    const catalog = CATALOG.map((p) => ({ ...p, price: p.price * 2 }));
    const q = await runAgent({ images: [], note: "" }, { business: BUSINESS, catalog });
    expect(q.subtotal).toBe(45440);
  });

  it("without saved prices it does not invent concepts", async () => {
    const q = await runAgent({ images: [], note: "Pintar la sala, 40 metros" }, { business: BUSINESS, catalog: [] });
    expect(q.items).toEqual([]);
    expect(q.total).toBe(0);
  });
});

describe("agent with simulated AI", () => {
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
    transcript: "x",
    client: { name: "Pepe", phone: "", address: "" },
    job: { trade: "pintura", description: "Pintar sala", areaM2: 33.333, notes: "", timing: "" },
    concepts: [{ concept: "Pintura vinílica interior (2 manos)", quantity: 33.333 }],
    missing: [],
    findings: ["Muros con humedad"],
    message: "Hola Pepe",
  };

  it("rounds to cents and respects IVA and deposit", async () => {
    const { runAgent } = await loadWith({ read: baseRead });
    const q = await runAgent({ images: [IMG], note: "" }, CONTEXT);
    // 33.333 × 95 = 3166.635 → 3166.64 (rounding to 2 decimals)
    expect(q.items[0].total).toBeCloseTo(3166.64, 2);
    expect(q.subtotal).toBeCloseTo(3166.64, 2);
    expect(q.iva).toBe(Math.round(q.subtotal * 0.16 * 100) / 100);
    expect(q.total).toBe(Math.round((q.subtotal + q.iva) * 100) / 100);
    expect(q.deposit).toBe(Math.round(q.total * 0.5 * 100) / 100);
  });

  it("matches approximate concepts and discards zero quantities", async () => {
    const { runAgent } = await loadWith({
      read: {
        ...baseRead,
        concepts: [
          { concept: "pintura vinilica interior", quantity: 10 },
          { concept: "Resane y plastecido de muros", quantity: 0 },
          { concept: "Concepto inexistente", quantity: 5 },
        ],
      },
    });
    const q = await runAgent({ images: [], note: "" }, CONTEXT);
    expect(q.items.map((i) => i.description)).toEqual(["Pintura vinílica interior (2 manos)"]);
    expect(q.steps.find((s) => s.id === "prices")?.status).toBe("ok");
  });

  it("without valid concepts it does not guess a concept: it leaves it to confirm", async () => {
    const { runAgent } = await loadWith({ read: { ...baseRead, concepts: [] } });
    const q = await runAgent({ images: [], note: "" }, CONTEXT);
    expect(q.items).toHaveLength(0);
    expect(q.missing?.some((f) => /No encontré conceptos/.test(f))).toBe(true);
    expect(q.steps.find((s) => s.id === "prices")?.status).toBe("warn");
  });

  it("without concepts or area it leaves the quote at zero and warns", async () => {
    const { runAgent } = await loadWith({
      read: { ...baseRead, concepts: [], job: { ...baseRead.job, areaM2: null } },
    });
    const q = await runAgent({ images: [], note: "" }, CONTEXT);
    expect(q.items).toHaveLength(0);
    expect(q.total).toBe(0);
    expect(q.steps.find((s) => s.id === "prices")?.status).toBe("warn");
  });

  it("if the transcription fails it continues with the written note and says so in the step", async () => {
    const { runAgent } = await loadWith({
      read: baseRead,
      transcribe: async () => ({ text: "", engine: "none", warning: "No pude transcribir la nota de voz." }),
    });
    const q = await runAgent({
      images: [IMG],
      audio: { buffer: Buffer.from("a"), mimeType: "audio/webm" },
      note: "pintar la sala",
    }, CONTEXT);
    const step = q.steps.find((s) => s.id === "listen")!;
    expect(step.status).toBe("warn");
    expect(step.detail).toContain("No pude transcribir");
    expect(q.transcript).toBe("pintar la sala");
    expect(q.items.length).toBeGreaterThan(0);
  });

  it("with only an audio it could not hear, it does not say it used what was told", async () => {
    const { runAgent } = await loadWith({
      read: baseRead,
      transcribe: async () => ({ text: "", engine: "none", warning: "No pude transcribir la nota de voz." }),
    });
    const q = await runAgent({ images: [], audio: { buffer: Buffer.from("a"), mimeType: "audio/webm" }, note: "" }, CONTEXT);
    expect(q.steps.find((s) => s.id === "look")).toMatchObject({ label: "Sin fotos ni nota que leer", status: "warn" });
  });

  it("reports what it heard while the reading is still pending", async () => {
    let hear!: (value: unknown) => void;
    const { runAgent } = await loadWith({ read: baseRead, transcribe: () => new Promise((resolve) => (hear = resolve)) });
    const told: string[] = [];
    const onProgress = (p: AgentProgress) => void told.push("doing" in p ? `doing ${p.doing}` : `done ${p.done.id}`);
    const run = runAgent({ images: [IMG], audio: { buffer: Buffer.from("a"), mimeType: "audio/webm" }, note: "" }, { ...CONTEXT, onProgress });
    await vi.waitFor(() => expect(hear).toBeDefined());
    expect(told).toEqual(["doing listen"]);
    hear({ text: "azotea de 33 metros", engine: "hex" });
    await run;
    expect(told.slice(0, 4)).toEqual(["doing listen", "done listen", "doing look", "done look"]);
  });

  it("with transcribed audio it marks the step as ok", async () => {
    const { runAgent, transcribe } = await loadWith({ read: baseRead });
    const q = await runAgent({ images: [], audio: { buffer: Buffer.from("a"), mimeType: "audio/webm" }, note: "" }, CONTEXT);
    expect(transcribe).toHaveBeenCalledOnce();
    expect(q.steps.find((s) => s.id === "listen")).toMatchObject({ status: "ok" });
    expect(q.transcript).toBe("azotea de 33.333 metros");
  });
});
