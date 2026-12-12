import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GROQ_MODEL, GROQ_PROMPT, GROQ_URL, transcribeWithGroq } from "@/lib/stt/groq";

const audio = Buffer.from("audio-falso");

function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
}

beforeEach(() => {
  vi.stubEnv("GROQ_API_KEY", "gsk_prueba");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("transcribeWithGroq", () => {
  it("envía modelo, idioma y llave, y devuelve el texto recortado", async () => {
    const fetchMock = vi.fn(async () => json({ text: "  hola mundo  " }));
    vi.stubGlobal("fetch", fetchMock);

    expect(await transcribeWithGroq(audio, "audio/webm;codecs=opus")).toBe("hola mundo");

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(GROQ_URL);
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer gsk_prueba");
    const form = init.body as FormData;
    expect(form.get("model")).toBe(GROQ_MODEL);
    expect(form.get("language")).toBe("es");
    expect((form.get("file") as File).name).toBe("nota.webm");
    expect(form.get("prompt")).toBe(GROQ_PROMPT);
  });

  it("descarta el prompt devuelto como si fuera voz, pero no una nota corta", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ text: GROQ_PROMPT })));
    expect(await transcribeWithGroq(audio, "audio/webm")).toBe("");
    vi.stubGlobal("fetch", vi.fn(async () => json({ text: "grietas" })));
    expect(await transcribeWithGroq(audio, "audio/webm")).toBe("grietas");
  });

  it("falla sin llamar a la red si falta la llave", async () => {
    vi.stubEnv("GROQ_API_KEY", "");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(transcribeWithGroq(audio, "audio/webm")).rejects.toThrow(/GROQ_API_KEY/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reintenta una vez ante 429 y usa la segunda respuesta", async () => {
    vi.useFakeTimers();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json({ error: { message: "rate" } }, 429, { "retry-after": "1" }))
      .mockResolvedValueOnce(json({ text: "ya" }));
    vi.stubGlobal("fetch", fetchMock);

    const pending = transcribeWithGroq(audio, "audio/mp4");
    await vi.advanceTimersByTimeAsync(1000);
    expect(await pending).toBe("ya");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("reintenta una vez ante 5xx y luego falla con un mensaje claro", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(async () => json({ error: { message: "caído" } }, 503));
    vi.stubGlobal("fetch", fetchMock);

    const pending = transcribeWithGroq(audio, "audio/webm");
    const assertion = expect(pending).rejects.toThrow(/Groq respondió 503: caído/);
    await vi.advanceTimersByTimeAsync(3000);
    await assertion;
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("no reintenta ante 401 y explica que la llave es inválida", async () => {
    const fetchMock = vi.fn(async () => json({ error: { message: "bad key" } }, 401));
    vi.stubGlobal("fetch", fetchMock);
    await expect(transcribeWithGroq(audio, "audio/webm")).rejects.toThrow(/llave/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("traduce un timeout a un error legible", async () => {
    const timeout = Object.assign(new Error("timed out"), { name: "TimeoutError" });
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(timeout));
    await expect(transcribeWithGroq(audio, "audio/webm")).rejects.toThrow(/tardó demasiado/);
  });

  it("traduce un fallo de red a un error legible", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));
    await expect(transcribeWithGroq(audio, "audio/webm")).rejects.toThrow(/No pude conectar con Groq/);
  });

  it("devuelve vacío si la respuesta no trae texto", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({})));
    expect(await transcribeWithGroq(audio, "audio/webm")).toBe("");
  });
});
