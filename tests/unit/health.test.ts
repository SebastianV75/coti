import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/health/route";
import { getDb, setDb, type Db } from "@/lib/db/client";
import { setupDb } from "./helpers";

setupDb();

beforeEach(() => {
  for (const k of ["ANTHROPIC_API_KEY", "GROQ_API_KEY", "COTI_STT", "SMTP_URL", "RESEND_API_KEY"]) vi.stubEnv(k, "");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("GET /api/health", () => {
  it("answers 200 with the status and without exposing secrets", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-secreta");
    vi.stubEnv("GROQ_API_KEY", "gsk_secreta");
    vi.stubEnv("SMTP_URL", "smtp://coti:secreta@correo.ejemplo.mx:587");
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ data: [] })));
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.clone().text()).not.toMatch(/secreta|ejemplo\.mx/);
    expect(await res.json()).toMatchObject({ ok: true, ai: true, aiStatus: "ok", stt: "groq", db: "ok", email: true });
  });

  it("without keys it reports ai and email as false and respects COTI_STT", async () => {
    vi.stubEnv("COTI_STT", "none");
    expect(await (await GET()).json()).toMatchObject({ ai: false, aiStatus: "no_key", stt: "none", db: "ok", email: false });
  });

  // Each test uses a different key: the result is remembered per key.
  it("a rejected key is reported with 200, is logged and is not queried on every healthcheck", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-vencida");
    const fetchMock = vi.fn(async () => Response.json({ error: { message: "invalid x-api-key" } }, { status: 401 }));
    vi.stubGlobal("fetch", fetchMock);
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, ai: false, aiStatus: "key_rejected" });
    await GET();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith(expect.stringContaining("401"));
  });

  it("if Anthropic does not answer it keeps the last thing known about the key", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-sin-red");
    const fetchMock = vi.fn<() => Promise<Response>>().mockRejectedValue(new Error("no network"));
    vi.stubGlobal("fetch", fetchMock);
    const now = vi.spyOn(Date, "now").mockReturnValue(1_000_000);
    expect(await (await GET()).json()).toMatchObject({ ok: true, ai: false, aiStatus: "unchecked" });

    fetchMock.mockResolvedValueOnce(Response.json({ data: [] }));
    now.mockReturnValue(1_000_000 + 61_000);
    expect(await (await GET()).json()).toMatchObject({ ai: true, aiStatus: "ok" });

    now.mockReturnValue(1_000_000 + 12 * 60_000);
    expect(await (await GET()).json()).toMatchObject({ ai: true, aiStatus: "ok" });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("answers 503 if the database does not respond, without saying where it is", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const db = getDb();
    setDb({ execute: () => Promise.reject(new Error("connect ECONNREFUSED 10.0.0.5:5432")) } as unknown as Db);
    const res = await GET();
    setDb(db);
    expect(res.status).toBe(503);
    const text = await res.text();
    expect(JSON.parse(text)).toMatchObject({ ok: false, db: "error" });
    expect(text).not.toContain("10.0.0.5");
  });
});
