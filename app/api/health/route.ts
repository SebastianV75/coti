import { sql } from "drizzle-orm";
import { estadoIA } from "@/lib/ai-estado";
import { hayCorreo } from "@/lib/correo";
import { getDb } from "@/lib/db/cliente";
import { sttProvider } from "@/lib/stt/config";
import pkg from "../../../package.json";

export const dynamic = "force-dynamic";

/** La base responde y ya tiene las tablas (las migraciones corren al arrancar). */
async function baseOk(): Promise<boolean> {
  try {
    await getDb().execute(sql`select 1 from negocios limit 1`);
    return true;
  } catch (err) {
    console.error("[coti] healthcheck: la base no responde:", err instanceof Error ? err.message : err);
    return false;
  }
}

/**
 * Healthcheck para el hosting: nunca expone llaves ni direcciones, solo estados.
 * Una llave de IA rechazada se reporta, pero no baja el 200: lo demás sigue funcionando.
 */
export async function GET() {
  const [ok, ia] = await Promise.all([baseOk(), estadoIA()]);
  return Response.json(
    {
      ok,
      version: pkg.version,
      ai: ia === "ok",
      aiEstado: ia,
      stt: sttProvider(),
      db: ok ? "ok" : "error",
      correo: hayCorreo(),
    },
    { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } }
  );
}
