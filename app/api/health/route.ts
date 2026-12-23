import { sql } from "drizzle-orm";
import { aiStatusResult } from "@/lib/ai-status";
import { hasEmail } from "@/lib/email";
import { getDb } from "@/lib/db/client";

export const dynamic = "force-dynamic";

/** The database responds and already has the tables (migrations run at startup). Reads no rows. */
async function databaseOk(): Promise<boolean> {
  try {
    await getDb().execute(sql`select 1 from businesses limit 0`);
    return true;
  } catch (err) {
    console.error("[coti] healthcheck: the database is not responding:", err instanceof Error ? err.message : err);
    return false;
  }
}

/**
 * Public healthcheck: one word, never which providers are in use.
 * `?check=services` (the production monitor) also asks for the AI key and the email, and says
 * `degraded` with a 200: the app keeps working, so the hosting must not restart it.
 */
export async function GET(req: Request) {
  const services = new URL(req.url).searchParams.get("check") === "services";
  let status = "error";
  if (await databaseOk()) status = !services || (hasEmail() && (await aiStatusResult()) === "ok") ? "ok" : "degraded";
  return Response.json({ status }, { status: status === "error" ? 503 : 200, headers: { "Cache-Control": "no-store" } });
}
