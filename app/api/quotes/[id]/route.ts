import { NextRequest, NextResponse } from "next/server";
import { getQuote, updateQuote } from "@/lib/db";
import type { QuoteStatus } from "@/lib/types";

export const runtime = "nodejs";

const VALID: QuoteStatus[] = ["borrador", "enviada", "aceptada", "anticipo_pagado", "perdida"];

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const quote = await getQuote(id);
  if (!quote) return NextResponse.json({ error: "No encontrada" }, { status: 404 });
  return NextResponse.json({ quote });
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const body = (await req.json()) as { status?: QuoteStatus };
  if (!body.status || !VALID.includes(body.status)) {
    return NextResponse.json({ error: "Estado inválido" }, { status: 400 });
  }
  const patch = {
    status: body.status,
    ...(body.status === "anticipo_pagado" ? { pagadoAt: new Date().toISOString() } : {}),
  };
  const quote = await updateQuote(id, patch);
  if (!quote) return NextResponse.json({ error: "No encontrada" }, { status: 404 });
  return NextResponse.json({ quote });
}
