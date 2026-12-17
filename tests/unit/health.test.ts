import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/health/route";
import { getDb, setDb, type Db } from "@/lib/db/cliente";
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
  it("responde 200 con el estado y sin exponer secretos", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-secreta");
    vi.stubEnv("GROQ_API_KEY", "gsk_secreta");
    vi.stubEnv("SMTP_URL", "smtp://coti:secreta@correo.ejemplo.mx:587");
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ data: [] })));
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.clone().text()).not.toMatch(/secreta|ejemplo\.mx/);
    expect(await res.json()).toMatchObject({ ok: true, ai: true, aiEstado: "ok", stt: "groq", db: "ok", correo: true });
  });

  it("sin llaves reporta ai y correo en false y respeta COTI_STT", async () => {
    vi.stubEnv("COTI_STT", "none");
    expect(await (await GET()).json()).toMatchObject({ ai: false, aiEstado: "sin_llave", stt: "none", db: "ok", correo: false });
  });

  // Cada prueba usa otra llave: el resultado se recuerda por llave.
  it("una llave rechazada se reporta con 200, queda en el log y no se pregunta en cada healthcheck", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-vencida");
    const fetchMock = vi.fn(async () => Response.json({ error: { message: "invalid x-api-key" } }, { status: 401 }));
    vi.stubGlobal("fetch", fetchMock);
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, ai: false, aiEstado: "llave_rechazada" });
    await GET();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith(expect.stringContaining("401"));
  });

  it("si Anthropic no contesta conserva lo último que se supo de la llave", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-sin-red");
    const fetchMock = vi.fn<() => Promise<Response>>().mockRejectedValue(new Error("sin red"));
    vi.stubGlobal("fetch", fetchMock);
    const ahora = vi.spyOn(Date, "now").mockReturnValue(1_000_000);
    expect(await (await GET()).json()).toMatchObject({ ok: true, ai: false, aiEstado: "sin_comprobar" });

    fetchMock.mockResolvedValueOnce(Response.json({ data: [] }));
    ahora.mockReturnValue(1_000_000 + 61_000);
    expect(await (await GET()).json()).toMatchObject({ ai: true, aiEstado: "ok" });

    ahora.mockReturnValue(1_000_000 + 12 * 60_000);
    expect(await (await GET()).json()).toMatchObject({ ai: true, aiEstado: "ok" });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("responde 503 si la base no contesta, sin decir dónde está", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const db = getDb();
    setDb({ execute: () => Promise.reject(new Error("connect ECONNREFUSED 10.0.0.5:5432")) } as unknown as Db);
    const res = await GET();
    setDb(db);
    expect(res.status).toBe(503);
    const texto = await res.text();
    expect(JSON.parse(texto)).toMatchObject({ ok: false, db: "error" });
    expect(texto).not.toContain("10.0.0.5");
  });
});
