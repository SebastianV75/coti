import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.resetModules();
  vi.doUnmock("@/lib/hex");
  vi.doUnmock("@/lib/whisper");
  vi.restoreAllMocks();
});

async function load(hex: () => Promise<string | null>, whisper: () => Promise<string>) {
  vi.resetModules();
  vi.doMock("@/lib/hex", () => ({ transcribeWithHex: vi.fn(hex) }));
  vi.doMock("@/lib/whisper", () => ({ transcribeBuffer: vi.fn(whisper) }));
  return (await import("@/lib/transcribe")).transcribeAudio;
}

const audio = { buffer: Buffer.from("a"), mimeType: "audio/webm" };

describe("transcribeAudio", () => {
  it("usa Hex cuando responde", async () => {
    const t = await load(async () => "hola", async () => "no debe usarse");
    expect(await t(audio)).toEqual({ text: "hola", engine: "hex" });
  });

  it("cae a Whisper si Hex no está instalado", async () => {
    const t = await load(async () => null, async () => "desde whisper");
    expect(await t(audio)).toEqual({ text: "desde whisper", engine: "whisper" });
  });

  it("cae a Whisper si Hex falla", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const t = await load(async () => { throw new Error("hex roto"); }, async () => "ok whisper");
    expect((await t(audio)).engine).toBe("whisper");
  });

  it("si ambos fallan no lanza: devuelve vacío con aviso", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const t = await load(async () => { throw new Error("hex roto"); }, async () => { throw new Error("sin ffmpeg"); });
    const r = await t(audio);
    expect(r.text).toBe("");
    expect(r.engine).toBe("ninguno");
    expect(r.warning).toMatch(/No pude transcribir/);
  });

  it("avisa cuando no se escuchó voz", async () => {
    const t = await load(async () => "", async () => "");
    const r = await t(audio);
    expect(r.text).toBe("");
    expect(r.warning).toMatch(/No se escuchó voz/);
  });
});

describe("warmUpTranscription", () => {
  async function loadWarm(installed: () => Promise<boolean>, preload: () => Promise<void>) {
    vi.resetModules();
    const preloadMock = vi.fn(preload);
    vi.doMock("@/lib/hex", () => ({ hexInstalled: vi.fn(installed), transcribeWithHex: vi.fn() }));
    vi.doMock("@/lib/whisper", () => ({ preloadWhisper: preloadMock, transcribeBuffer: vi.fn() }));
    return { warm: (await import("@/lib/transcribe")).warmUpTranscription, preloadMock };
  }

  it("con Hex instalado no carga Whisper", async () => {
    const { warm, preloadMock } = await loadWarm(async () => true, async () => undefined);
    expect(await warm()).toBe("hex");
    expect(preloadMock).not.toHaveBeenCalled();
  });

  it("sin Hex precarga Whisper", async () => {
    const { warm, preloadMock } = await loadWarm(async () => false, async () => undefined);
    expect(await warm()).toBe("whisper");
    expect(preloadMock).toHaveBeenCalledOnce();
  });

  it("si la precarga falla no lanza", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { warm } = await loadWarm(async () => false, async () => { throw new Error("sin red"); });
    expect(await warm()).toBe("error");
  });
});
