import { randomUUID } from "crypto";
import { analyzeJob, demoRead, hasAI, type AgentRead } from "./ai";
import { transcribeAudio } from "./transcribe";
import { sanitizeRead } from "./security/sanitize-read";
import { calculateTotals, priceConcepts, safeMessage } from "./pricing";
import { tradeLabel } from "./catalog";
import type { BusinessProfile } from "./business";
import { money2 } from "./format";
import { FOLLOW_UP_DAYS, addDays } from "./follow-up";
import type { AgentProgress, AgentStep, LineItem, NewQuoteInput, PriceEntry } from "./types";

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
  /** Hears about each step the moment it happens, not before. */
  onProgress?: (progress: AgentProgress) => void;
};

/** What was heard or written, in quotes: seeing their own words tells the person it was understood. */
const excerpt = (text: string) => `"${text.slice(0, 120)}${text.length > 120 ? "…" : ""}"`;

/** Milliseconds since `start`, measured with the high-resolution clock. */
const since = (start: number) => Math.round((performance.now() - start) * 10) / 10;

export async function runAgent(input: AgentInput, { business, catalog, userId, onProgress }: AgentContext): Promise<NewQuoteInput> {
  const steps: AgentStep[] = [];
  const finish = (step: AgentStep) => {
    steps.push(step);
    onProgress?.({ done: step });
  };
  const looked = (told: boolean) =>
    input.images.length
      ? `Leí ${input.images.length} foto${input.images.length === 1 ? "" : "s"} del trabajo`
      : told
        ? "Sin fotos: usé lo que me contaste"
        : "Sin fotos ni nota que leer";
  const t = () => performance.now();
  let transcript = "";
  let read: AgentRead;
  const demo = !hasAI();

  if (demo) {
    // Without an AI key: example read. The time is the simulated wait, measured.
    const start = t();
    onProgress?.({ doing: input.audio ? "listen" : "look" });
    await new Promise((r) => setTimeout(r, 650));
    // With a written note the demo reads it with simple rules; without a note it uses the usual example.
    read = demoRead(input.note, catalog);
    transcript = read.transcript;
    const readNote = Boolean(input.note?.trim());
    finish({
      id: "listen",
      tool: "audio.transcribir",
      label: !readNote
        ? "Modo demo: usé una nota de ejemplo"
        : input.audio
          ? "Modo demo: leí la nota escrita, no el audio"
          : "No había audio: leí la nota escrita",
      detail: excerpt(read.transcript),
      ms: since(start),
      ...(readNote && !input.audio ? {} : { sample: true as const }),
      status: "ok",
    });
    finish({
      id: "look",
      tool: "vision.analizar",
      label: looked(readNote),
      detail: input.images.length ? "Modo demo: sin llave de IA las fotos no se analizan" : "Modo demo: reglas sencillas, sin IA",
      ms: 0,
      sharedWith: "audio.transcribir",
      status: "ok",
    });
  } else {
    if (input.audio) {
      const start = t();
      onProgress?.({ doing: "listen" });
      // If it cannot be heard it throws, and there is no quote: going on without the voice is the person's decision.
      const heard = await transcribeAudio(input.audio);
      transcript = heard.text || input.note || "";
      finish({
        id: "listen",
        tool: "audio.transcribir",
        label: heard.warning ? "No pude escuchar la nota de voz" : "Escuché la nota de voz",
        detail: heard.warning ?? excerpt(transcript),
        ms: since(start),
        status: heard.warning ? "warn" : "ok",
      });
    } else {
      transcript = input.note || "";
      finish({
        id: "listen",
        tool: "audio.transcribir",
        label: input.note ? "No había audio: leí la nota escrita" : "Sin nota de voz ni escrita",
        detail: input.note ? excerpt(input.note) : "Usé solo las fotos",
        ms: 0,
        status: "ok",
      });
    }

    const start = t();
    /** The route asks for a photo, an audio or a note, but the audio may be the only one and not be heard. */
    const something = input.images.length > 0 || transcript.trim() !== "";
    onProgress?.({ doing: "look" });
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
    finish({
      id: "look",
      tool: "vision.analizar",
      label: looked(something),
      detail: read.findings.join(" · ") || "Sin hallazgos relevantes",
      ms: since(start),
      status: something ? "ok" : "warn",
    });
    finish({
      id: "understand",
      tool: "datos.extraer",
      label: something ? "Entendí el trabajo y al cliente" : "No alcancé a entender el trabajo",
      detail: `${read.client.name || "Cliente"} · ${read.job.description}`,
      ms: 0,
      sharedWith: "vision.analizar",
      status: something ? "ok" : "warn",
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
  finish({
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

  finish({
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

  // The PDF is generated on download, with the folio it gets when it is saved; here only the step is shown.
  finish({
    id: "pdf",
    tool: "pdf.generar",
    label: "Armé el PDF",
    detail: `anticipo de ${money2(deposit)}`,
    ms: 0,
    status: "ok",
  });
  finish({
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
