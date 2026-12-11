import { NextRequest, NextResponse } from "next/server";
import { getQuote } from "@/lib/db";
import { buildQuotePdf } from "@/lib/pdf";

export const runtime = "nodejs";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const quote = await getQuote(id);
  if (!quote) return NextResponse.json({ error: "No encontrada" }, { status: 404 });

  const pdf = await buildQuotePdf(quote);
  return new NextResponse(Buffer.from(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${quote.folio}.pdf"`,
    },
  });
}
