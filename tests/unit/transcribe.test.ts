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
    throw new Error("no debe usarse");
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

  it("usa Groq primero si hay GROQ_API_KEY", async () => {
    vi.stubEnv("GROQ_API_KEY", "gsk_prueba");
    const t = await load(async () => "hex", async () => "whisper", async () => "desde groq");
    expect(await t(audio)).toEqual({ text: "desde groq", engine: "groq" });
    expect(t.hexMock).not.toHaveBeenCalled();
  });

  it("sin GROQ_API_KEY ni siquiera intenta Groq", async () => {
    const t = await load(async () => "hex", async () => "whisper");
    expect((await t(audio)).engine).toBe("hex");
    expect(t.groqMock).not.toHaveBeenCalled();
  });

  it("si Groq falla en modo auto cae a Hex y luego a Whisper", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.stubEnv("GROQ_API_KEY", "gsk_prueba");
    const fail = async () => {
      throw new Error("groq caído");
    };
    const viaHex = await load(async () => "hex", async () => "whisper", fail);
    expect((await viaHex(audio)).engine).toBe("hex");
    const viaWhisper = await load(async () => null, async () => "whisper", fail);
    expect((await viaWhisper(audio)).engine).toBe("whisper");
  });

  it("COTI_STT=groq no cae a otros motores", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.stubEnv("GROQ_API_KEY", "gsk_prueba");
    vi.stubEnv("COTI_STT", "groq");
    const t = await load(async () => "hex", async () => "whisper", async () => {
      throw new Error("groq caído");
    });
    const r = await t(audio);
    expect(r.engine).toBe("ninguno");
    expect(t.hexMock).not.toHaveBeenCalled();
    expect(t.whisperMock).not.toHaveBeenCalled();
  });

  it("COTI_STT=whisper salta Groq y Hex", async () => {
    vi.stubEnv("GROQ_API_KEY", "gsk_prueba");
    vi.stubEnv("COTI_STT", "whisper");
    const t = await load(async () => "hex", async () => "whisper");
    expect((await t(audio)).engine).toBe("whisper");
    expect(t.hexMock).not.toHaveBeenCalled();
  });

  it("COTI_STT=none no transcribe y avisa", async () => {
    vi.stubEnv("COTI_STT", "none");
    const t = await load(async () => "hex", async () => "whisper");
    const r = await t(audio);
    expect(r).toMatchObject({ text: "", engine: "ninguno" });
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

describe("juntarTelefonos", () => {
  it("quita las comas que Whisper pone entre los grupos de un teléfono", async () => {
    const { juntarTelefonos } = await import("@/lib/transcribe");
    expect(juntarTelefonos("Su celular es 33, 12, 34, 56, 78.")).toBe("Su celular es 33 12 34 56 78.");
    expect(juntarTelefonos("Su cel es 33. 1677. 2210 y quiere")).toBe("Su cel es 33 1677 2210 y quiere");
    expect(juntarTelefonos("Avenida Patria 1200, 33, 12, 34, 56, 78")).toBe("Avenida Patria 1200, 33 12 34 56 78");
    expect(juntarTelefonos("52, 33, 12, 34, 56, 78")).toBe("52 33 12 34 56 78");
  });

  it("no toca medidas, montos ni listas cortas", async () => {
    const { juntarTelefonos } = await import("@/lib/transcribe");
    for (const t of ["Mide 8 por 12, son 96 metros.", "Cuesta 1,200 pesos.", "Son 10, 20 y 30 metros.", "Tiene 3, 4, 5 grietas."]) {
      expect(juntarTelefonos(t)).toBe(t);
    }
  });
});
