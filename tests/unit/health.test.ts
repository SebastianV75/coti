import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/health/route";
import { getDb, setDb, type Db } from "@/lib/db/client";
import { setupDb } from "./helpers";

setupDb();

beforeEach(() => {
  for (const k of ["ANTHROPIC_API_KEY", "GROQ_API_KEY", "RESEND_API_KEY", "COTI_CORREO_DE", "SMTP_URL"]) vi.stubEnv(k, "");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const get = (query = "") => GET(new Request(`http://localhost/api/health${query}`));
const services = () => get("?check=services");
const configured = (apiKey: string) => {
  vi.stubEnv("ANTHROPIC_API_KEY", apiKey);
  vi.stubEnv("SMTP_URL", "smtp://coti:secreta@correo.ejemplo.mx:587");
};

describe("GET /api/health", () => {
  it("answers only the status, without asking the AI", async () => {
    configured("sk-ant-secreta");
    vi.stubEnv("GROQ_API_KEY", "gsk_secreta");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const res = await get();
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.json()).toEqual({ status: "ok" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("with check=services says degraded without a key or without email, still with 200", async () => {
    const res = await services();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "degraded" });

    vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-sin-correo");
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ data: [] })));
    expect(await (await services()).json()).toEqual({ status: "degraded" });

    configured("sk-ant-buena");
    expect(await (await services()).json()).toEqual({ status: "ok" });
  });

  // Each test uses a different key: the result is remembered per key.
  it("a rejected key is degraded, is logged and is not queried on every healthcheck", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    configured("sk-ant-vencida");
    const fetchMock = vi.fn(async () => Response.json({ error: { message: "invalid x-api-key" } }, { status: 401 }));
    vi.stubGlobal("fetch", fetchMock);
    const res = await services();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "degraded" });
    await services();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith(expect.stringContaining("401"));
  });

  it("if Anthropic does not answer it keeps the last thing known about the key", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    configured("sk-ant-sin-red");
    const fetchMock = vi.fn<() => Promise<Response>>().mockRejectedValue(new Error("no network"));
    vi.stubGlobal("fetch", fetchMock);
    const now = vi.spyOn(Date, "now").mockReturnValue(1_000_000);
    expect(await (await services()).json()).toEqual({ status: "degraded" });

    fetchMock.mockResolvedValueOnce(Response.json({ data: [] }));
    now.mockReturnValue(1_000_000 + 61_000);
    expect(await (await services()).json()).toEqual({ status: "ok" });

    now.mockReturnValue(1_000_000 + 12 * 60_000);
    expect(await (await services()).json()).toEqual({ status: "ok" });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("answers 503 if the database does not respond, without saying where it is", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const db = getDb();
    setDb({ execute: () => Promise.reject(new Error("connect ECONNREFUSED 10.0.0.5:5432")) } as unknown as Db);
    const res = await get();
    const checked = await services();
    setDb(db);
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ status: "error" });
    expect(checked.status).toBe(503);
    expect(await checked.json()).toEqual({ status: "error" });
  });
});
