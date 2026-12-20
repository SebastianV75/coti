import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

beforeEach(() => {
  vi.stubEnv("GROQ_API_KEY", "");
  vi.stubEnv("COTI_STT", "");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
  vi.doUnmock("@/lib/hex");
  vi.doUnmock("@/lib/whisper");
  vi.doUnmock("@/lib/stt/groq");
  vi.restoreAllMocks();
});

async function load(
  hex: () => Promise<string | null>,
  whisper: () => Promise<string>,
  groq: () => Promise<string> = async () => {
    throw new Error("must not be used");
  }
) {
  vi.resetModules();
  const groqMock = vi.fn(groq);
  const hexMock = vi.fn(hex);
  const whisperMock = vi.fn(whisper);
  vi.doMock("@/lib/hex", () => ({ transcribeWithHex: hexMock }));
  vi.doMock("@/lib/whisper", () => ({ transcribeBuffer: whisperMock }));
  vi.doMock("@/lib/stt/groq", () => ({
    groqConfigured: () => Boolean(process.env.GROQ_API_KEY),
    transcribeWithGroq: groqMock,
  }));
  const transcribeAudio = (await import("@/lib/transcribe")).transcribeAudio;
  return Object.assign(transcribeAudio, { groqMock, hexMock, whisperMock });
}

const audio = { buffer: Buffer.from("a"), mimeType: "audio/webm" };

describe("transcribeAudio", () => {
  it("uses Hex when it answers", async () => {
    const t = await load(async () => "hola", async () => "no debe usarse");
    expect(await t(audio)).toEqual({ text: "hola", engine: "hex" });
  });

  it("falls back to Whisper if Hex is not installed", async () => {
    const t = await load(async () => null, async () => "desde whisper");
    expect(await t(audio)).toEqual({ text: "desde whisper", engine: "whisper" });
  });

  it("falls back to Whisper if Hex fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const t = await load(async () => { throw new Error("broken hex"); }, async () => "ok whisper");
    expect((await t(audio)).engine).toBe("whisper");
  });

  it("if both fail it does not throw: it returns empty with a notice", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const t = await load(async () => { throw new Error("broken hex"); }, async () => { throw new Error("no ffmpeg"); });
    const r = await t(audio);
    expect(r.text).toBe("");
    expect(r.engine).toBe("none");
    expect(r.warning).toMatch(/No pude transcribir/);
  });

  it("warns when no voice was heard", async () => {
    const t = await load(async () => "", async () => "");
    const r = await t(audio);
    expect(r.text).toBe("");
    expect(r.warning).toMatch(/No se escuchó voz/);
  });

  it("uses Groq first if there is GROQ_API_KEY", async () => {
    vi.stubEnv("GROQ_API_KEY", "gsk_prueba");
    const t = await load(async () => "hex", async () => "whisper", async () => "desde groq");
    expect(await t(audio)).toEqual({ text: "desde groq", engine: "groq" });
    expect(t.hexMock).not.toHaveBeenCalled();
  });

  it("without GROQ_API_KEY it does not even try Groq", async () => {
    const t = await load(async () => "hex", async () => "whisper");
    expect((await t(audio)).engine).toBe("hex");
    expect(t.groqMock).not.toHaveBeenCalled();
  });

  it("if Groq fails in auto mode it falls back to Hex and then Whisper", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.stubEnv("GROQ_API_KEY", "gsk_prueba");
    const fail = async () => {
      throw new Error("groq down");
    };
    const viaHex = await load(async () => "hex", async () => "whisper", fail);
    expect((await viaHex(audio)).engine).toBe("hex");
    const viaWhisper = await load(async () => null, async () => "whisper", fail);
    expect((await viaWhisper(audio)).engine).toBe("whisper");
  });

  it("COTI_STT=groq does not fall back to other engines", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.stubEnv("GROQ_API_KEY", "gsk_prueba");
    vi.stubEnv("COTI_STT", "groq");
    const t = await load(async () => "hex", async () => "whisper", async () => {
      throw new Error("groq down");
    });
    const r = await t(audio);
    expect(r.engine).toBe("none");
    expect(t.hexMock).not.toHaveBeenCalled();
    expect(t.whisperMock).not.toHaveBeenCalled();
  });

  it("COTI_STT=whisper skips Groq and Hex", async () => {
    vi.stubEnv("GROQ_API_KEY", "gsk_prueba");
    vi.stubEnv("COTI_STT", "whisper");
    const t = await load(async () => "hex", async () => "whisper");
    expect((await t(audio)).engine).toBe("whisper");
    expect(t.hexMock).not.toHaveBeenCalled();
  });

  it("COTI_STT=none does not transcribe and warns", async () => {
    vi.stubEnv("COTI_STT", "none");
    const t = await load(async () => "hex", async () => "whisper");
    const r = await t(audio);
    expect(r).toMatchObject({ text: "", engine: "none" });
    expect(r.warning).toMatch(/No pude transcribir/);
    expect(t.hexMock).not.toHaveBeenCalled();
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

  it("with Hex installed it does not load Whisper", async () => {
    const { warm, preloadMock } = await loadWarm(async () => true, async () => undefined);
    expect(await warm()).toBe("hex");
    expect(preloadMock).not.toHaveBeenCalled();
  });

  it("without Hex it preloads Whisper", async () => {
    const { warm, preloadMock } = await loadWarm(async () => false, async () => undefined);
    expect(await warm()).toBe("whisper");
    expect(preloadMock).toHaveBeenCalledOnce();
  });

  it("if the preload fails it does not throw", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { warm } = await loadWarm(async () => false, async () => { throw new Error("no network"); });
    expect(await warm()).toBe("error");
  });
});

describe("juntarTelefonos", () => {
  it("removes the commas Whisper puts between the groups of a phone number", async () => {
    const { mergePhones } = await import("@/lib/transcribe");
    expect(mergePhones("Su celular es 33, 12, 34, 56, 78.")).toBe("Su celular es 33 12 34 56 78.");
    expect(mergePhones("Su cel es 33. 1677. 2210 y quiere")).toBe("Su cel es 33 1677 2210 y quiere");
    expect(mergePhones("Avenida Patria 1200, 33, 12, 34, 56, 78")).toBe("Avenida Patria 1200, 33 12 34 56 78");
    expect(mergePhones("52, 33, 12, 34, 56, 78")).toBe("52 33 12 34 56 78");
  });

  it("does not touch measurements, amounts or short lists", async () => {
    const { mergePhones } = await import("@/lib/transcribe");
    for (const t of ["Mide 8 por 12, son 96 metros.", "Cuesta 1,200 pesos.", "Son 10, 20 y 30 metros.", "Tiene 3, 4, 5 grietas."]) {
      expect(mergePhones(t)).toBe(t);
    }
  });
});
