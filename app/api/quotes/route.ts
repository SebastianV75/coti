import { NextRequest, NextResponse } from "next/server";
import { insertQuote, listQuotes } from "@/lib/db";
import { runAgent } from "@/lib/agent";
import { hasAI } from "@/lib/ai";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function GET() {
  const quotes = await listQuotes();
  return NextResponse.json({ quotes });
}

export async function POST(req: NextRequest) {
  try {
    const form = await req.formData();
    const note = String(form.get("note") || "").trim();
    const photos = form.getAll("photos").filter((f): f is File => f instanceof File);
    const audio = form.get("audio");

    const images = await Promise.all(
      photos.slice(0, 6).map(async (f) => ({
        buffer: Buffer.from(await f.arrayBuffer()),
        mimeType: f.type || "image/jpeg",
      }))
    );

    let audioInput: { buffer: Buffer; mimeType: string } | undefined;
    if (audio instanceof File && audio.size > 0) {
      audioInput = {
        buffer: Buffer.from(await audio.arrayBuffer()),
        mimeType: audio.type || "audio/webm",
      };
    }

    if (images.length === 0 && !audioInput && !note) {
      return NextResponse.json(
        { error: "Manda al menos una foto, una nota de voz o una nota escrita." },
        { status: 400 }
      );
    }

    const quote = await runAgent({ images, audio: audioInput, note });
    await insertQuote(quote);
    return NextResponse.json({ quote, demo: !hasAI() });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Error inesperado";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
