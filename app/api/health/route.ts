import { promises as fs } from "fs";
import path from "path";
import { hasAI } from "@/lib/ai";
import { dataDir } from "@/lib/db";
import { sttProvider } from "@/lib/stt/config";
import { datosEnVolumen, enRailway } from "@/lib/volumen";
import pkg from "../../../package.json";

export const dynamic = "force-dynamic";

const AVISO_SIN_VOLUMEN =
  "La carpeta de datos no está en un volumen: lo que se guarde se pierde en el siguiente deploy. En Railway, monta un volumen en la ruta de COTI_DATA_DIR (por defecto /data).";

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

/**
 * Healthcheck para el hosting: nunca expone llaves ni rutas, solo estados. Sin volumen en
 * Railway responde 200 con `storage: "sin-volumen"` y un aviso: la app funciona, pero los
 * datos no sobreviven al deploy. Fuera de Railway no se revisa.
 */
export async function GET() {
  let storage: "ok" | "error" | "sin-volumen" = (await storageOk()) ? "ok" : "error";
  if (storage === "ok" && enRailway() && (await datosEnVolumen(dataDir())) === false) storage = "sin-volumen";
  return Response.json(
    {
      ok: storage !== "error",
      version: pkg.version,
      ai: hasAI(),
      stt: sttProvider(),
      storage,
      ...(storage === "sin-volumen" ? { aviso: AVISO_SIN_VOLUMEN } : {}),
    },
    { status: storage === "error" ? 503 : 200, headers: { "Cache-Control": "no-store" } }
  );
}
