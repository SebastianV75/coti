import { randomUUID } from "crypto";
import { analyzeJob, demoRead, hasAI, type AgentRead } from "./ai";
import { transcribeAudio } from "./transcribe";
import { buildQuotePdf } from "./pdf";
import { sanitizeRead } from "./security/sanitize-read";
import { calculateTotals, priceConcepts, safeMessage } from "./pricing";
import { tradeLabel } from "./catalog";
import type { BusinessProfile } from "./business";
import { money2 } from "./format";
import { folioOf, type NewQuoteInput } from "./quote-store";
import { FOLLOW_UP_DAYS, addDays } from "./follow-up";
import type { AgentStep, LineItem, PriceEntry } from "./types";

export type AgentInput = {
  images: { buffer: Buffer; mimeType: string }[];
  audio?: { buffer: Buffer; mimeType: string };
  note?: string;
};

/** Whose quote it is. The agent does not touch the database: it receives the price list and the business data. */
export type AgentContext = {
  business: BusinessProfile;
  catalog: readonly PriceEntry[];
  /** Id of the user who is quoting, to attribute the AI call in PostHog. Without it nothing is reported. */
  userId?: string;
};

/** Milliseconds since `start`, measured with the high-resolution clock. */
const since = (start: number) => Math.round((performance.now() - start) * 10) / 10;

export async function runAgent(input: AgentInput, { business, catalog, userId }: AgentContext): Promise<NewQuoteInput> {
  const steps: AgentStep[] = [];
  const t = () => performance.now();
  let transcript = "";
  let read: AgentRead;
  const demo = !hasAI();

  if (demo) {
    // Without an AI key: example read. The time is the simulated wait, measured.
    const start = t();
    await new Promise((r) => setTimeout(r, 650));
    // With a written note the demo reads it with simple rules; without a note it uses the usual example.
    read = demoRead(input.note, catalog);
    transcript = read.transcript;
    const readNote = Boolean(input.note?.trim()) && !input.audio;
    steps.push({
      id: "listen",
      tool: "audio.transcribir",
      label: readNote ? "No había audio: leí la nota escrita" : "Escuché la nota de voz",
      detail: `${read.transcript.split(/\s+/).filter(Boolean).length} palabras${readNote ? " leídas" : " transcritas"}`,
      ms: since(start),
      status: "ok",
    });
    steps.push({
      id: "look",
      tool: "vision.analizar",
      label: `Leí ${input.images.length} foto${input.images.length === 1 ? "" : "s"} del trabajo`,
      detail: read.findings.join(" · ") || (input.images.length ? "Modo demo: sin llave de IA las fotos no se analizan" : "Sin fotos: usé la nota"),
      ms: 0,
      sharedWith: "audio.transcribir",
      status: "ok",
    });
  } else {
    if (input.audio) {
      const start = t();
      // Hex and then Whisper; if neither works we continue with the written note and the photos.
      const heard = await transcribeAudio(input.audio);
      transcript = heard.text || input.note || "";
      steps.push({
        id: "listen",
        tool: "audio.transcribir",
        label: heard.warning ? "No pude escuchar la nota de voz" : "Escuché la nota de voz",
        detail: heard.warning ?? `"${transcript.slice(0, 120)}${transcript.length > 120 ? "…" : ""}"`,
        ms: since(start),
        status: heard.warning ? "warn" : "ok",
      });
    } else {
      transcript = input.note || "";
      steps.push({
        id: "listen",
        tool: "audio.transcribir",
        label: "No había audio: leí la nota escrita",
        detail: input.note ? `"${input.note.slice(0, 100)}"` : "Sin nota",
        ms: 0,
        status: input.note ? "ok" : "warn",
      });
    }

    const start = t();
    read = await analyzeJob({
      catalog,
      business: { name: business.name, industry: business.industry, city: business.city },
      images: input.images.map((i) => ({
        mimeType: i.mimeType,
        data: i.buffer.toString("base64"),
      })),
      transcript,
      note: input.note,
      // An agent run is one turn: one trace per quote.
      observe: userId ? { traceId: randomUUID(), distinctId: userId } : undefined,
    });
    // A single call to Claude looks at the photos, extracts the data and writes the message.
    steps.push({
      id: "look",
      tool: "vision.analizar",
      label: `Leí ${input.images.length} foto${input.images.length === 1 ? "" : "s"} del trabajo`,
      detail: read.findings.join(" · ") || "Sin hallazgos relevantes",
      ms: since(start),
      status: "ok",
    });
    steps.push({
      id: "understand",
      tool: "datos.extraer",
      label: "Entendí el trabajo y al cliente",
      detail: `${read.client.name || "Cliente"} · ${read.job.description}`,
      ms: 0,
      sharedWith: "vision.analizar",
      status: "ok",
    });
  }

  // Bounds the AI's quantities and texts (prompt injection in the note or in the photos).
  read = sanitizeRead(read);

  // Catalog prices
  const priceStart = t();
  const priced = priceConcepts(read.concepts, {
    trade: read.job.trade,
    texts: [transcript, input.note ?? "", ...read.findings],
    missing: read.missing,
    catalog,
  });
  const items: LineItem[] = priced.items;
  const missing = [...read.missing.map((f) => f.trim()).filter(Boolean), ...priced.missing];
  steps.push({
    id: "prices",
    tool: "precios.consultar",
    label: "Consulté tus precios",
    detail: [`${items.length} concepto${items.length === 1 ? "" : "s"} de tu catálogo · ${tradeLabel(read.job.trade)}`, ...priced.settings].join(" · "),
    ms: since(priceStart),
    status: items.length ? "ok" : "warn",
  });

  const calcStart = t();
  const depositRule = { type: "percent", value: business.depositPct } as const;
  const { subtotal, iva, total, deposit } = calculateTotals(items, depositRule);

  steps.push({
    id: "calculate",
    tool: "cotizacion.calcular",
    label: "Calculé la cotización",
    detail: `Subtotal ${money2(subtotal)} + IVA = ${money2(total)}`,
    ms: since(calcStart),
    status: "ok",
  });

  const quote: NewQuoteInput = {
    id: randomUUID(),
    createdAt: new Date().toISOString(),
    status: "draft",
    client: read.client,
    job: read.job,
    items,
    subtotal,
    iva,
    total,
    deposit,
    depositRule,
    transcript: transcript || read.transcript,
    message: safeMessage(read.message, read.client.name, read.job.description),
    steps,
    ...(missing.length ? { missing: [...new Set(missing)] } : {}),
    followUpAt: addDays(new Date(), FOLLOW_UP_DAYS).toISOString(),
    photos: input.images.length,
    origin: "agent",
  };

  // The PDF is really built to measure it and check that it comes out; the download generates it again
  // with the folio it gets when it is saved.
  const pdfStart = t();
  const pdf = await buildQuotePdf({ ...quote, folio: folioOf(0) }, { business: business });
  steps.push({
    id: "pdf",
    tool: "pdf.generar",
    label: "Armé el PDF",
    detail: `${Math.max(1, Math.round(pdf.length / 1024))} KB · anticipo de ${money2(deposit)}`,
    ms: since(pdfStart),
    status: "ok",
  });
  steps.push({
    id: "message",
    tool: "whatsapp.redactar",
    label: "Redacté el mensaje para el cliente",
    detail: quote.message.slice(0, 90) + (quote.message.length > 90 ? "…" : ""),
    ms: 0,
    sharedWith: demo ? "audio.transcribir" : "vision.analizar",
    status: "ok",
  });

  return quote;
}
