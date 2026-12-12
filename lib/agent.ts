import { randomUUID } from "crypto";
import { analyzeJob, demoRead, hasAI, type AgentRead } from "./ai";
import { transcribeAudio } from "./transcribe";
import { nextFolio, listQuotes } from "./db";
import { buildQuotePdf } from "./pdf";
import { sanitizeRead } from "./security/sanitize-read";
import { priceConcepts, safeMessage } from "./pricing";
import { listCatalog } from "./catalog-store";
import { etiquetaOficio } from "./catalog";
import { getBusiness } from "./business";
import type { AgentStep, LineItem, Quote } from "./types";

export type AgentInput = {
  images: { buffer: Buffer; mimeType: string }[];
  audio?: { buffer: Buffer; mimeType: string };
  note?: string;
};

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Milisegundos desde `start`, medidos con el reloj de alta resolución. */
const since = (start: number) => Math.round((performance.now() - start) * 10) / 10;

export async function runAgent(input: AgentInput): Promise<Quote> {
  const steps: AgentStep[] = [];
  const t = () => performance.now();
  let transcript = "";
  let read: AgentRead;
  const demo = !hasAI();
  // El catálogo vigente se lee en cada cotización: lo que se agregó en Mis precios cuenta de inmediato.
  const catalog = await listCatalog();

  if (demo) {
    // Sin llave de IA: lectura de ejemplo. El tiempo es la espera simulada, medida.
    const start = t();
    await new Promise((r) => setTimeout(r, 650));
    // Con nota escrita el demo la lee con reglas simples; sin nota usa el ejemplo de siempre.
    read = demoRead(input.note, catalog);
    transcript = read.transcripcion;
    const leyoNota = Boolean(input.note?.trim()) && !input.audio;
    steps.push({
      id: "escuchar",
      tool: "audio.transcribir",
      label: leyoNota ? "No había audio: leí la nota escrita" : "Escuché la nota de voz",
      detail: `${read.transcripcion.split(/\s+/).filter(Boolean).length} palabras${leyoNota ? " leídas" : " transcritas"}`,
      ms: since(start),
      status: "ok",
    });
    steps.push({
      id: "mirar",
      tool: "vision.analizar",
      label: `Leí ${input.images.length} foto${input.images.length === 1 ? "" : "s"} del trabajo`,
      detail: read.hallazgos.join(" · ") || (input.images.length ? "Modo demo: sin llave de IA las fotos no se analizan" : "Sin fotos: usé la nota"),
      ms: 0,
      sharedWith: "audio.transcribir",
      status: "ok",
    });
  } else {
    if (input.audio) {
      const start = t();
      // Hex y luego Whisper; si ninguno funciona seguimos con la nota escrita y las fotos.
      const heard = await transcribeAudio(input.audio);
      transcript = heard.text || input.note || "";
      steps.push({
        id: "escuchar",
        tool: "audio.transcribir",
        label: heard.warning ? "No pude escuchar la nota de voz" : "Escuché la nota de voz",
        detail: heard.warning ?? `"${transcript.slice(0, 120)}${transcript.length > 120 ? "…" : ""}"`,
        ms: since(start),
        status: heard.warning ? "warn" : "ok",
      });
    } else {
      transcript = input.note || "";
      steps.push({
        id: "escuchar",
        tool: "audio.transcribir",
        label: "No había audio: leí la nota escrita",
        detail: input.note ? `"${input.note.slice(0, 100)}"` : "Sin nota",
        ms: 0,
        status: input.note ? "ok" : "warn",
      });
    }

    const start = t();
    const negocio = getBusiness();
    read = await analyzeJob({
      catalog,
      negocio: { nombre: negocio.nombre, giro: negocio.giro, ciudad: negocio.ciudad },
      images: input.images.map((i) => ({
        mimeType: i.mimeType,
        data: i.buffer.toString("base64"),
      })),
      transcript,
      note: input.note,
    });
    // Una sola llamada a Claude mira las fotos, extrae los datos y redacta el mensaje.
    steps.push({
      id: "mirar",
      tool: "vision.analizar",
      label: `Leí ${input.images.length} foto${input.images.length === 1 ? "" : "s"} del trabajo`,
      detail: read.hallazgos.join(" · ") || "Sin hallazgos relevantes",
      ms: since(start),
      status: "ok",
    });
    steps.push({
      id: "entender",
      tool: "datos.extraer",
      label: "Entendí el trabajo y al cliente",
      detail: `${read.cliente.nombre || "Cliente"} · ${read.trabajo.descripcion}`,
      ms: 0,
      sharedWith: "vision.analizar",
      status: "ok",
    });
  }

  // Acota cantidades y textos de la IA (prompt injection en la nota o en las fotos).
  read = sanitizeRead(read);

  // Precios del catálogo
  const priceStart = t();
  const priced = priceConcepts(read.conceptos, {
    oficio: read.trabajo.oficio,
    textos: [transcript, input.note ?? "", ...read.hallazgos],
    faltantes: read.faltantes,
    catalog,
  });
  const items: LineItem[] = priced.items;
  const faltantes = [...read.faltantes.map((f) => f.trim()).filter(Boolean), ...priced.faltantes];
  steps.push({
    id: "precios",
    tool: "precios.consultar",
    label: "Consulté tus precios",
    detail: [`${items.length} concepto${items.length === 1 ? "" : "s"} de tu catálogo · ${etiquetaOficio(read.trabajo.oficio)}`, ...priced.ajustes].join(" · "),
    ms: since(priceStart),
    status: items.length ? "ok" : "warn",
  });

  const calcStart = t();
  const subtotal = round2(items.reduce((sum, i) => sum + i.total, 0));
  const iva = round2(subtotal * 0.16);
  const total = round2(subtotal + iva);
  const anticipo = round2(total * 0.5);

  steps.push({
    id: "calcular",
    tool: "cotizacion.calcular",
    label: "Calculé la cotización",
    detail: `Subtotal $${subtotal.toLocaleString("es-MX")} + IVA = $${total.toLocaleString("es-MX")}`,
    ms: since(calcStart),
    status: "ok",
  });

  const existing = await listQuotes();
  const follow = new Date();
  follow.setDate(follow.getDate() + 3);

  const quote: Quote = {
    id: randomUUID(),
    folio: nextFolio(existing),
    createdAt: new Date().toISOString(),
    status: "borrador",
    cliente: read.cliente,
    trabajo: read.trabajo,
    items,
    subtotal,
    iva,
    total,
    anticipo,
    transcripcion: transcript || read.transcripcion,
    mensaje: safeMessage(read.mensaje, read.cliente.nombre, read.trabajo.descripcion),
    steps,
    ...(faltantes.length ? { faltantes: [...new Set(faltantes)] } : {}),
    followUpAt: follow.toISOString(),
    fotos: input.images.length,
    origen: "agente",
  };

  // Se arma el PDF de verdad para medirlo y comprobar que sale; la descarga lo vuelve a generar.
  const pdfStart = t();
  const pdf = await buildQuotePdf(quote);
  steps.push({
    id: "pdf",
    tool: "pdf.generar",
    label: "Armé el PDF",
    detail: `${Math.max(1, Math.round(pdf.length / 1024))} KB · anticipo de $${anticipo.toLocaleString("es-MX")}`,
    ms: since(pdfStart),
    status: "ok",
  });
  steps.push({
    id: "mensaje",
    tool: "whatsapp.redactar",
    label: "Redacté el mensaje para el cliente",
    detail: quote.mensaje.slice(0, 90) + (quote.mensaje.length > 90 ? "…" : ""),
    ms: 0,
    sharedWith: demo ? "audio.transcribir" : "vision.analizar",
    status: "ok",
  });

  return quote;
}

export type AgentResult = { quote: Quote; demo: boolean };
