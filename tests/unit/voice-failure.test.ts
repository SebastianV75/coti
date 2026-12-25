import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as readRoute from "@/app/api/catalogo/leer/route";
import * as quotesRoute from "@/app/api/quotes/route";
import { getDb } from "@/lib/db/client";
import { runs } from "@/lib/db/schema";
import { PROGRESS_TYPE } from "@/lib/progress-stream";
import { getQuote, listSummaries } from "@/lib/quote-store";
import { aiStatusResult } from "@/lib/ai-status";
import { account, request, setupDb } from "./helpers";

setupDb();

/** Groq and Claude, told apart by address: what is counted here is how many times each one is paid. */
const groq = vi.fn<() => Promise<Response>>();
const claude = vi.fn<(body: string) => Response | void>();
const read = {
  client: { name: "Rosa", phone: "", address: "" },
  job: { trade: "pintura", description: "Pintar la sala", areaM2: 40, notes: "", timing: "" },
  concepts: [{ concept: "Pintura vinílica interior (2 manos)", quantity: 40 }],
  missing: [],
  findings: [],
  message: "Hola Rosa",
};

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.stubEnv("ANTHROPIC_API_KEY", "test");
  vi.stubEnv("GROQ_API_KEY", "gsk_prueba");
  groq.mockReset().mockImplementation(async () => Response.json({ error: { message: "bad key" } }, { status: 401 }));
  claude.mockReset();
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (String(url).includes("groq.com")) return groq();
    if (String(url).includes("/v1/models")) {
      const refused = claude("health");
      return refused ?? Response.json({ data: [] });
    }
    const refused = claude(String(init.body));
    if (refused) return refused;
    const tool = JSON.parse(String(init.body)).tools?.[0].name as string;
    return Response.json({ content: [{ type: "tool_use", name: tool, input: read }], stop_reason: "tool_use", usage: {} });
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const voice = () => new File([Buffer.alloc(200, 1)], "nota.webm", { type: "audio/webm" });
function post(key: string, parts: { audio?: File; note?: string }) {
  const body = new FormData();
  for (const [name, value] of Object.entries(parts)) body.append(name, value);
  return quotesRoute.POST(request("/api/quotes", { method: "POST", body, headers: { "Idempotency-Key": key, Accept: PROGRESS_TYPE } }));
}
function dictate() {
  const body = new FormData();
  body.append("audio", voice());
  return readRoute.POST(request("/api/catalogo/leer", { method: "POST", body }));
}
const last = async (res: Response) => JSON.parse((await res.text()).trim().split("\n").at(-1)!);
const countRuns = async () => (await getDb().select().from(runs)).length;
const quotes = () => listSummaries(account().businessId);

describe("when the voice note cannot be heard", () => {
  it("no quote is made without it, even with a written note, and Claude is not called", async () => {
    const answer = await last(await post(randomUUID(), { audio: voice(), note: "Pintar la sala" }));
    // 500 and not 502: Cloudflare would replace the message.
    expect(answer).toEqual({ error: expect.stringMatching(/No pude escuchar tu nota de voz/), voice: true, status: 500 });
    expect(await quotes()).toEqual([]);
    expect(claude).not.toHaveBeenCalled();
  });

  it.each([
    ["an unreadable recording", async () => Response.json({ error: { message: "bad audio" } }, { status: 400 })],
    ["a rejected key", async () => Response.json({ error: { message: "bad key" } }, { status: 401 })],
    ["no connection", async () => { throw new TypeError("fetch failed"); }],
  ])("%s counts for the caps: Groq was called", async (_, answer) => {
    groq.mockImplementation(answer);
    await last(await post(randomUUID(), { audio: voice() }));
    expect(await countRuns()).toBe(1);
  });

  it.each([
    ["quoting", async () => { const res = await post(randomUUID(), { audio: voice() }); const { status, error } = await last(res); return { status: status ?? res.status, error }; }],
    ["dictating prices", async () => { const res = await dictate(); return { status: res.status, error: (await res.json()).error }; }],
  ])("%s: bad recordings one after another reach the cap, and Groq is not called any more", async (_, attempt) => {
    vi.stubEnv("COTI_MAX_AGENT_RUNS_PER_NEW_BUSINESS_DAY", "3");
    vi.stubEnv("COTI_MAX_AGENT_RUNS_PER_BUSINESS_DAY", "3");
    groq.mockImplementation(async () => Response.json({ error: { message: "bad audio" } }, { status: 400 }));
    const answers = [];
    for (let i = 0; i < 5; i++) answers.push(await attempt());
    expect(answers.map((a) => a.status === 429)).toEqual([false, false, false, true, true]);
    expect(answers[4].error).toMatch(/Llegaste al máximo de usos de la IA por día/);
    expect(groq).toHaveBeenCalledTimes(3);
  });

  it("trying again with the same audio makes a single quote with what was said, and Claude is called once", async () => {
    const key = randomUUID();
    await last(await post(key, { audio: voice() }));
    groq.mockImplementation(async () => Response.json({ text: "Pintar la sala de Rosa, 40 metros" }));
    for (let i = 0; i < 2; i++) expect((await last(await post(key, { audio: voice() }))).quote.id).toBe(key);
    expect(await quotes()).toHaveLength(1);
    expect((await getQuote(account().businessId, key))?.transcript).toBe("Pintar la sala de Rosa, 40 metros");
    expect(claude).toHaveBeenCalledOnce();
    // The one that failed and the one that made the quote; the repeated one finds it already made.
    expect(await countRuns()).toBe(2);
  });

  it("going on without the voice, with the same key, also makes a single one", async () => {
    const key = randomUUID();
    await last(await post(key, { audio: voice(), note: "Pintar la sala" }));
    expect((await last(await post(key, { note: "Pintar la sala" }))).quote.id).toBe(key);
    // A late resend of the first attempt finds the quote already made.
    expect((await last(await post(key, { audio: voice(), note: "Pintar la sala" }))).quote.id).toBe(key);
    expect(await quotes()).toHaveLength(1);
    expect(claude).toHaveBeenCalledOnce();
  });

  it("without a Groq key it says so without spending a run, and text alone still makes a quote", async () => {
    vi.stubEnv("GROQ_API_KEY", "");
    const answer = await last(await post(randomUUID(), { audio: voice(), note: "Pintar la sala" }));
    expect(answer).toEqual({ error: expect.stringMatching(/no tiene activada la nota de voz/), voice: true, status: 422 });
    expect(await countRuns()).toBe(0);
    expect((await last(await post(randomUUID(), { note: "Pintar la sala" }))).quote.items).toHaveLength(1);
    expect(groq).not.toHaveBeenCalled();
  });

  it("a note without voice still makes the quote, with its notice", async () => {
    groq.mockImplementation(async () => Response.json({ text: "" }));
    const { quote } = await last(await post(randomUUID(), { audio: voice(), note: "Pintar la sala" }));
    expect(quote.steps[0]).toMatchObject({ status: "warn", detail: "No se escuchó voz en la nota. Seguí sin ella." });
  });

  it("if Claude is the one that fails, the run does count: it may have charged", async () => {
    groq.mockImplementation(async () => Response.json({ text: "Pintar la sala" }));
    claude.mockImplementation(() => { throw new TypeError("fetch failed"); });
    expect(await last(await post(randomUUID(), { audio: voice() }))).not.toHaveProperty("voice");
    expect(await countRuns()).toBe(1);
  });

  it("dictating prices fails with its own message, and counts if Groq was called", async () => {
    const res = await dictate();
    expect(res.status).toBe(503);
    expect((await res.json()).error).toBe("No pude escuchar el audio en este momento. Intenta con una foto.");
    expect(await countRuns()).toBe(1);
    vi.stubEnv("GROQ_API_KEY", "");
    expect((await dictate()).status).toBe(503);
    expect(await countRuns()).toBe(1);
  });
});

describe("when Claude refuses the key of Coti", () => {
  const TYPE: Record<number, string> = { 401: "authentication_error", 403: "permission_error", 400: "invalid_request_error" };
  const refuse = (status: number) => () => Response.json({ error: { type: TYPE[status], message: "invalid x-api-key" } }, { status });
  beforeEach(() => {
    vi.stubEnv("COTI_MAX_AGENT_RUNS_PER_NEW_BUSINESS_DAY", "2");
    vi.stubEnv("COTI_MAX_AGENT_RUNS_PER_BUSINESS_DAY", "2");
    groq.mockImplementation(async () => Response.json({ text: "Pintar la sala de Rosa, 40 metros" }));
  });

  it.each([
    [401, "a written note", { note: "Pintar la sala" }],
    [403, "a voice note", { audio: voice() }],
  ])("a %i with %s spends no uses, is not something that passes, and with a good key it makes the quote", async (status, _, parts) => {
    const key = randomUUID();
    claude.mockImplementation(refuse(status));
    // More times than the uses of the day.
    for (let i = 0; i < 3; i++) {
      // The phone resends a 503 on its own, a 500 it does not.
      expect(await last(await post(key, parts))).toEqual({ error: expect.stringMatching(/falla nuestra.*no te contó/), status: 500 });
    }
    expect(claude).toHaveBeenCalledTimes(3);
    expect(await countRuns()).toBe(0);
    expect(await quotes()).toEqual([]);

    claude.mockImplementation(() => undefined);
    expect((await last(await post(key, parts))).quote.id).toBe(key);
    expect(await countRuns()).toBe(1);
  });

  it("the voice notes do not keep reaching Groq, one after another or at once, and they do when the key is good", async () => {
    vi.stubEnv("COTI_MAX_AGENT_RUNS_PER_HOUR", "3");
    vi.stubEnv("COTI_MAX_AGENT_RUNS_PER_DAY", "3");
    vi.stubEnv("COTI_AGENT_QUEUE", "50");
    vi.stubEnv("COTI_AGENT_PER_BUSINESS", "50");
    // Another key than the one the tests before this one left refused.
    vi.stubEnv("ANTHROPIC_API_KEY", "test-voice");
    claude.mockImplementation(refuse(401));
    const send = async () => (await last(await post(randomUUID(), { audio: voice() }))).error;
    const errors = await Promise.all(Array.from({ length: 12 }, send));
    // The ones already under way when the first refusal arrives: as many as run at once.
    expect(groq.mock.calls.length).toBeLessThanOrEqual(2);
    const before = groq.mock.calls.length;
    for (let i = 0; i < 12; i++) errors.push(await send());
    await dictate();
    expect(groq).toHaveBeenCalledTimes(before);
    expect(errors).toEqual(Array(24).fill(expect.stringMatching(/no te contó/)));
    expect(await countRuns()).toBe(0);

    claude.mockImplementation(() => undefined);
    expect((await last(await post(randomUUID(), { audio: voice() }))).quote).toBeTruthy();
    expect(groq).toHaveBeenCalledTimes(before + 1);
    expect(await countRuns()).toBe(1);
  });

  it("after a refused written note, 25 voice notes with the caps at 3 never reach Groq and spend no uses", async () => {
    vi.stubEnv("COTI_MAX_AGENT_RUNS_PER_HOUR", "3");
    vi.stubEnv("COTI_MAX_AGENT_RUNS_PER_DAY", "3");
    vi.stubEnv("COTI_MAX_AGENT_RUNS_PER_NEW_BUSINESS_DAY", "3");
    vi.stubEnv("COTI_MAX_AGENT_RUNS_PER_BUSINESS_DAY", "3");
    vi.stubEnv("COTI_AGENT_QUEUE", "50");
    vi.stubEnv("COTI_AGENT_PER_BUSINESS", "50");
    vi.stubEnv("ANTHROPIC_API_KEY", "test-voice-after-text");
    claude.mockImplementation(refuse(401));
    expect((await last(await post(randomUUID(), { note: "Pintar la sala" }))).error).toMatch(/no te contó/);
    expect(groq).not.toHaveBeenCalled();

    const send = async () => (await last(await post(randomUUID(), { audio: voice() }))).error;
    const sequential = [];
    for (let i = 0; i < 25; i++) sequential.push(await send());
    const concurrent = await Promise.all(Array.from({ length: 12 }, send));
    expect(groq).not.toHaveBeenCalled();
    expect([...sequential, ...concurrent]).toEqual(Array(37).fill(expect.stringMatching(/no te contó/)));
    expect(await countRuns()).toBe(0);
  });

  it.each([
    ["a 500", "test-after-500", () => Response.json({ error: { type: "api_error", message: "overloaded" } }, { status: 500 })],
    ["a timeout", "test-after-timeout", () => { throw Object.assign(new Error("timed out"), { name: "TimeoutError" }); }],
  ])("after a refused key, %s does not send the next voice note to Groq", async (_, apiKey, interrupt) => {
    vi.stubEnv("ANTHROPIC_API_KEY", apiKey);
    claude.mockImplementation(refuse(401));
    expect((await last(await post(randomUUID(), { note: "Pintar la sala" }))).error).toMatch(/no te contó/);
    claude.mockImplementation(interrupt);
    await last(await post(randomUUID(), { note: "Pintar la sala" }));
    const spent = await countRuns();
    claude.mockImplementation(refuse(401));
    expect((await last(await post(randomUUID(), { audio: voice() }))).error).toMatch(/no te contó/);
    expect(groq).not.toHaveBeenCalled();
    expect(await countRuns()).toBe(spent);
  });

  it("if the probe after a refusal gets a timeout, Groq is not called", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "test-probe-timeout");
    claude.mockImplementation(refuse(401));
    expect((await last(await post(randomUUID(), { note: "Pintar la sala" }))).error).toMatch(/no te contó/);
    claude.mockImplementation(() => {
      throw Object.assign(new Error("timed out"), { name: "TimeoutError" });
    });
    const answer = await last(await post(randomUUID(), { audio: voice() }));
    expect(answer.error).toMatch(/tardó demasiado/);
    expect(groq).not.toHaveBeenCalled();
  });

  it("a healthcheck that finds the key refused keeps the next voice note off Groq", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "test-health");
    claude.mockImplementation(refuse(401));
    expect(await aiStatusResult()).toBe("key_rejected");
    expect((await last(await post(randomUUID(), { audio: voice() }))).error).toMatch(/no te contó/);
    expect(groq).not.toHaveBeenCalled();
    expect(await countRuns()).toBe(0);
  });

  it("dictating prices spends no uses either", async () => {
    claude.mockImplementation(refuse(401));
    const res = await dictate();
    expect([res.status, (await res.json()).error]).toEqual([500, expect.stringMatching(/falla nuestra/)]);
    expect(await countRuns()).toBe(0);
  });

  it.each([
    ["any other refusal", refuse(400)],
    ["a 401 without Anthropic's type", () => Response.json({ error: { message: "invalid x-api-key" } }, { status: 401 })],
    ["a 403 with another type", () => Response.json({ error: { type: "invalid_request_error", message: "no" } }, { status: 403 })],
    ["a 403 from something in between", () => new Response("<html>Forbidden</html>", { status: 403 })],
  ])("%s still counts: the AI may have charged", async (_, answer) => {
    claude.mockImplementation(answer);
    await last(await post(randomUUID(), { note: "Pintar la sala" }));
    expect(await countRuns()).toBe(1);
  });
});
