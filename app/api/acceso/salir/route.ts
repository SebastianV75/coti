import { NextRequest, NextResponse } from "next/server";
import { getAuth } from "@/lib/auth";
import { toErrorResponse } from "@/lib/errors";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const { headers } = await getAuth().api.signOut({ headers: req.headers, returnHeaders: true });
    const res = NextResponse.json({ ok: true });
    for (const c of headers.getSetCookie()) res.headers.append("set-cookie", c);
    return res;
  } catch (err) {
    return toErrorResponse(err, "POST /api/acceso/salir");
  }
}
