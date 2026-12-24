import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { VoiceError } from "@/lib/errors";
import { GROQ_PROMPT } from "@/lib/stt/groq";
import { mergePhones, transcribeAudio } from "@/lib/transcribe";

const audio = { buffer: Buffer.from("a"), mimeType: "audio/webm" };
const groq = vi.fn<() => Promise<Response>>();
const heard = (text: string) => async () => Response.json({ text });
const refused = (status: number) => async () => Response.json({ error: { message: "x" } }, { status });

beforeEach(() => {
  vi.stubEnv("GROQ_API_KEY", "gsk_prueba");
  vi.stubGlobal("fetch", groq);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  groq.mockReset();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** The failure, letting pass at once the wait before the second attempt. */
async function failure(): Promise<VoiceError> {
  vi.useFakeTimers();
  const caught = transcribeAudio(audio).then(
    () => { throw new Error("it should have failed"); },
    (err: unknown) => err
  );
  await vi.runAllTimersAsync();
  const err = await caught;
  expect(err).toBeInstanceOf(VoiceError);
  return err as VoiceError;
}

describe("transcribeAudio", () => {
  // Nobody has read what production has in COTI_STT: whatever it says, the key is what counts.
  it.each([undefined, "", "auto", "groq", "whisper", "hex", "none", "otra cosa"])("with a key it uses Groq when COTI_STT is %j", async (value) => {
    vi.stubEnv("COTI_STT", value);
    groq.mockImplementation(heard("Su cel es 33, 12, 34, 56, 78."));
    expect(await transcribeAudio(audio)).toEqual({ text: "Su cel es 33 12 34 56 78." });
    expect(groq).toHaveBeenCalledOnce();
  });

  it.each(["", "auto", "groq", "whisper", "hex", "none"])("without a key it says so and calls nobody when COTI_STT is %j", async (value) => {
    vi.stubEnv("GROQ_API_KEY", " ");
    vi.stubEnv("COTI_STT", value);
    expect(await failure()).toMatchObject({ status: 422, message: expect.stringMatching(/no tiene activada la nota de voz/) });
    expect(groq).not.toHaveBeenCalled();
  });

  it.each([
    ["no connection", () => Promise.reject(new TypeError("fetch failed"))],
    ["timeout", () => Promise.reject(Object.assign(new Error("timed out"), { name: "TimeoutError" }))],
    ["usage limit", refused(429)],
    ["rejected key", refused(401)],
    ["forbidden key", refused(403)],
    ["server error", refused(503)],
    ["unreadable answer", async () => new Response("<html>")],
  ])("%s: it fails with a message for the person, never with an empty note", async (_, answer) => {
    groq.mockImplementation(answer);
    const err = await failure();
    expect(err.message).toBe("No pude escuchar tu nota de voz en este momento. Tu grabación sigue aquí.");
    expect(err.status).toBe(502);
    expect(console.error).toHaveBeenCalledOnce();
  });

  it("a recording Groq cannot open asks for another one: the same audio would fail again", async () => {
    groq.mockImplementation(refused(400));
    expect(await failure()).toMatchObject({ status: 422, message: expect.stringMatching(/Grábala otra vez/) });
  });

  it("a note without voice is not a failure: it carries on with its notice", async () => {
    for (const text of ["", GROQ_PROMPT]) {
      groq.mockImplementation(heard(text));
      expect(await transcribeAudio(audio)).toEqual({ text: "", warning: "No se escuchó voz en la nota. Seguí sin ella." });
    }
  });
});

describe("mergePhones", () => {
  it("removes the commas Whisper puts between the groups of a phone number", () => {
    expect(mergePhones("Su celular es 33, 12, 34, 56, 78.")).toBe("Su celular es 33 12 34 56 78.");
    expect(mergePhones("Su cel es 33. 1677. 2210 y quiere")).toBe("Su cel es 33 1677 2210 y quiere");
    expect(mergePhones("Avenida Patria 1200, 33, 12, 34, 56, 78")).toBe("Avenida Patria 1200, 33 12 34 56 78");
    expect(mergePhones("52, 33, 12, 34, 56, 78")).toBe("52 33 12 34 56 78");
  });

  it("does not touch measurements, amounts or short lists", () => {
    for (const t of ["Mide 8 por 12, son 96 metros.", "Cuesta 1,200 pesos.", "Son 10, 20 y 30 metros.", "Tiene 3, 4, 5 grietas."]) {
      expect(mergePhones(t)).toBe(t);
    }
  });
});
