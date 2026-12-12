import { mkdtemp, rm, writeFile } from "fs/promises";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/health/route";

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), "coti-health-"));
  vi.stubEnv("COTI_DATA_DIR", dir);
  vi.stubEnv("ANTHROPIC_API_KEY", "");
  vi.stubEnv("GROQ_API_KEY", "");
  vi.stubEnv("COTI_STT", "");
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(dir, { recursive: true, force: true });
});

describe("GET /api/health", () => {
  it("responde 200 con el estado y sin exponer secretos", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-secreta");
    vi.stubEnv("GROQ_API_KEY", "gsk_secreta");
    const res = await GET();
    expect(res.status).toBe(200);
    const text = await res.clone().text();
    expect(text).not.toMatch(/secreta/);
    expect(await res.json()).toMatchObject({ ok: true, ai: true, stt: "groq", storage: "ok" });
  });

  it("sin llaves reporta ai=false y respeta COTI_STT", async () => {
    vi.stubEnv("COTI_STT", "none");
    expect(await (await GET()).json()).toMatchObject({ ai: false, stt: "none", storage: "ok" });
  });

  it("responde 503 si la carpeta de datos no se puede escribir", async () => {
    // Un archivo como "carpeta" padre falla igual en cualquier sistema (ENOTDIR);
    // /proc se comportaba distinto en los runners de GitHub y el test se colgaba.
    const archivo = path.join(dir, "no-es-carpeta");
    await writeFile(archivo, "x");
    vi.stubEnv("COTI_DATA_DIR", path.join(archivo, "coti"));
    const res = await GET();
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ ok: false, storage: "error" });
  });
});
