import { promises as fs } from "fs";
import path from "path";
import { hasAI } from "@/lib/ai";
import { dataDir } from "@/lib/db";
import { sttProvider } from "@/lib/stt/config";
import pkg from "../../../package.json";

export const dynamic = "force-dynamic";

/** Comprueba que la carpeta de datos existe y se puede escribir. */
async function storageOk(): Promise<boolean> {
  const probe = path.join(dataDir(), `.health-${process.pid}`);
  try {
    await fs.mkdir(dataDir(), { recursive: true });
    await fs.writeFile(probe, "ok");
    return true;
  } catch {
    return false;
  } finally {
    await fs.rm(probe, { force: true }).catch(() => undefined);
  }
}

/** Healthcheck para el hosting: nunca expone llaves ni rutas, solo estados. */
export async function GET() {
  const storage = (await storageOk()) ? "ok" : "error";
  return Response.json(
    { ok: storage === "ok", version: pkg.version, ai: hasAI(), stt: sttProvider(), storage },
    { status: storage === "ok" ? 200 : 503, headers: { "Cache-Control": "no-store" } }
  );
}
