import { mkdtemp, rm } from "fs/promises";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// El /proc y los discos reales cambian de una máquina a otra: se simula la respuesta.
const datosEnVolumen = vi.hoisted(() => vi.fn<(dir: string) => Promise<boolean | null>>());
vi.mock("@/lib/volumen", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/volumen")>()),
  datosEnVolumen,
}));

const { GET } = await import("@/app/api/health/route");

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), "coti-health-vol-"));
  vi.stubEnv("COTI_DATA_DIR", dir);
  vi.stubEnv("RAILWAY_ENVIRONMENT", "");
  vi.stubEnv("RAILWAY_ENVIRONMENT_NAME", "");
  vi.stubEnv("RAILWAY_PROJECT_ID", "");
  datosEnVolumen.mockReset();
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(dir, { recursive: true, force: true });
});

describe("GET /api/health y el volumen", () => {
  it("en Railway sin volumen: 200 con storage sin-volumen y un aviso", async () => {
    vi.stubEnv("RAILWAY_ENVIRONMENT", "production");
    datosEnVolumen.mockResolvedValue(false);
    const res = await GET();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ ok: true, storage: "sin-volumen" });
    expect(body.aviso).toMatch(/volumen/);
    expect(JSON.stringify(body)).not.toContain(dir);
    expect(datosEnVolumen).toHaveBeenCalledWith(dir);
  });

  it("en Railway con volumen: storage ok, sin aviso", async () => {
    vi.stubEnv("RAILWAY_ENVIRONMENT", "production");
    datosEnVolumen.mockResolvedValue(true);
    const body = await (await GET()).json();
    expect(body).toMatchObject({ ok: true, storage: "ok" });
    expect(body).not.toHaveProperty("aviso");
  });

  it("en Railway, si no se puede saber, no avisa", async () => {
    vi.stubEnv("RAILWAY_ENVIRONMENT", "production");
    datosEnVolumen.mockResolvedValue(null);
    expect(await (await GET()).json()).toMatchObject({ storage: "ok" });
  });

  it("fuera de Railway no se revisa el volumen", async () => {
    datosEnVolumen.mockResolvedValue(false);
    expect(await (await GET()).json()).toMatchObject({ ok: true, storage: "ok" });
    expect(datosEnVolumen).not.toHaveBeenCalled();
  });
});
