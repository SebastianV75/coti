import { sql } from "drizzle-orm";
import { aiStatusResult } from "@/lib/ai-status";
import { hasEmail } from "@/lib/email";
import { getDb } from "@/lib/db/client";
import { sttProvider } from "@/lib/stt/config";
import pkg from "../../../package.json";

export const dynamic = "force-dynamic";

/** The database responds and already has the tables (migrations run at startup). */
async function databaseOk(): Promise<boolean> {
  try {
    await getDb().execute(sql`select 1 from businesses limit 1`);
    return true;
  } catch (err) {
    console.error("[coti] healthcheck: the database is not responding:", err instanceof Error ? err.message : err);
    return false;
  }
}

/**
 * Healthcheck for the hosting: never exposes keys or addresses, only statuses.
 * A rejected AI key is reported, but does not lower the 200: everything else keeps working.
 */
export async function GET() {
  const [ok, aiStatus] = await Promise.all([databaseOk(), aiStatusResult()]);
  return Response.json(
    {
      ok,
      version: pkg.version,
      ai: aiStatus === "ok",
      aiStatus,
      stt: sttProvider(),
      db: ok ? "ok" : "error",
      email: hasEmail(),
    },
    { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } }
  );
}
