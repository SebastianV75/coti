import { z } from "zod";
import { CATALOG, OFICIO_LABEL } from "./catalog";
import { AiError } from "./errors";

const API = "https://api.anthropic.com/v1/messages";
const MODEL = process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5";

/** Tiempo máximo por llamada a la IA; la ruta tiene maxDuration de 120 s. */
export const AI_TIMEOUT_MS = 75_000;
/** Anthropic rechaza imágenes de más de 5 MB. */
const MAX_IMAGE_BASE64 = Math.floor((5 * 1024 * 1024 * 4) / 3);
const IMAGE_MEDIA: Record<string, string> = {
  "image/png": "image/png",
  "image/webp": "image/webp",
  "image/gif": "image/gif",
  "image/jpeg": "image/jpeg",
};

export function hasAI(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

export type AgentRead = {
  transcripcion: string;
  cliente: { nombre: string; telefono: string; direccion: string };
  trabajo: {
    oficio: string;
    descripcion: string;
    areaM2: number | null;
    notas: string;
    cuando: string;
  };
  conceptos: { concepto: string; cantidad: number }[];
  faltantes: string[];
  hallazgos: string[];
  mensaje: string;
};

const baseSchema = {
  type: "object",
  properties: {
    transcripcion: { type: "string" },
    cliente: {
      type: "object",
      properties: {
        nombre: { type: "string" },
        telefono: { type: "string" },
        direccion: { type: "string" },
      },
      required: ["nombre", "telefono", "direccion"],
    },
    trabajo: {
      type: "object",
      properties: {
        oficio: { type: "string", enum: Object.keys(OFICIO_LABEL) },
        descripcion: { type: "string" },
        areaM2: { type: ["number", "null"] },
        notas: { type: "string" },
        cuando: { type: "string" },
      },
      required: ["oficio", "descripcion", "areaM2", "notas", "cuando"],
    },
    conceptos: {
      type: "array",
      items: {
        type: "object",
        properties: {
          concepto: { type: "string" },
          cantidad: { type: "number" },
        },
        required: ["concepto", "cantidad"],
      },
    },
    faltantes: { type: "array", items: { type: "string" } },
    hallazgos: { type: "array", items: { type: "string" } },
    mensaje: { type: "string" },
  },
  required: ["transcripcion", "cliente", "trabajo", "conceptos", "faltantes", "hallazgos", "mensaje"],
};

const str = z.string().catch("");
const readSchema = z.object({
  transcripcion: str,
  cliente: z
    .object({ nombre: str, telefono: str, direccion: str })
    .catch({ nombre: "", telefono: "", direccion: "" }),
  trabajo: z.object({
    oficio: z.string().catch("").transform((o) => (o in OFICIO_LABEL ? o : "")),
    descripcion: str,
    areaM2: z.number().finite().nonnegative().nullable().catch(null),
    notas: str,
    cuando: str,
  }),
  conceptos: z
    .array(
      z.object({
        concepto: z.string(),
        cantidad: z.coerce.number().finite(),
      })
    )
    .catch([]),
  faltantes: z.array(z.string()).catch([]),
  hallazgos: z.array(z.string()).catch([]),
  mensaje: str,
});

/**
 * Valida y completa lo que devolvió el modelo para que el resto del flujo nunca
 * reciba campos faltantes. Si ni siquiera hay un trabajo identificable, falla con un mensaje claro.
 */
export function normalizeRead(raw: unknown): AgentRead {
  const parsed = readSchema.safeParse(raw);
  if (!parsed.success) {
    throw new AiError("La IA devolvió una cotización incompleta. Inténtalo de nuevo.", 502);
  }
  const r = parsed.data;
  if (!r.trabajo.oficio) {
    throw new AiError(
      "No pude identificar el oficio del trabajo. Cuéntame un poco más en la nota e inténtalo otra vez.",
      502
    );
  }
  return r;
}

/**
 * Si ya hay texto (nota de voz transcrita o nota escrita) se le quita
 * `transcripcion` al esquema: el agente usa su propio texto, y pedirle al modelo
 * que lo repita solo agrega segundos de salida a cada cotización.
 */
export function inputSchemaFor(hasText: boolean) {
  if (!hasText) return baseSchema;
  const properties: Record<string, unknown> = { ...baseSchema.properties };
  delete properties.transcripcion;
  return { ...baseSchema, properties, required: baseSchema.required.filter((k) => k !== "transcripcion") };
}

function systemPrompt(hasText: boolean): string {
  const catalogo = CATALOG.map(
    (p) => `- [${p.oficio}] ${p.concepto} (${p.unidad}) $${p.precio}`
  ).join("\n");

  return `Eres Coti, el asistente de un contratista en Guadalajara, México. Recibes fotos del trabajo y la transcripción de la nota de voz del dueño. Tu chamba es dejar lista la cotización.

CATÁLOGO DE PRECIOS DEL CONTRATISTA (usa SOLO estos conceptos, con su unidad):
${catalogo}

Oficios válidos: ${Object.keys(OFICIO_LABEL).join(", ")}.

Reglas:
1. ${hasText ? "No repitas la transcripción: el sistema ya la tiene." : 'Devuelve la transcripción tal cual te la pasaron (si no hay audio, déjala vacía).'}
2. En "hallazgos" describe en frases cortas lo que ves en las fotos y que importe para cotizar (superficie, grietas, humedad, material, accesos). Si no hay fotos, deja la lista vacía.
3. Elige el oficio correcto.
4. Para cada concepto que aplique, da la cantidad en la unidad del catálogo. Si el audio da metros cuadrados, esa es la cantidad de los conceptos por m². Si falta un dato, usa un estimado razonable y anótalo en "faltantes".
5. Si el trabajo necesita algo que no está en el catálogo, ponlo en "faltantes" y usa el concepto más cercano.
6. No inventes precios: los precios los pone el sistema.
7. "mensaje" es un WhatsApp corto, cálido y profesional para el cliente, con su nombre y el trabajo. Sin emojis ni precios. El sistema agrega al final el link de la cotización con el total y el anticipo, así que no prometas mandar el detalle después.
8. areaM2 es el área total del trabajo si se puede inferir; si no, null.`;
}

type ContentBlock =
  | { type: "text"; text: string }
  | { type: "image"; source: { type: "base64"; media_type: string; data: string } };

type AnthropicResponse = {
  content?: { type: string; name?: string; input?: unknown; text?: string }[];
  error?: { message?: string };
};

function aiHttpError(status: number, apiMessage?: string): AiError {
  if (status === 401 || status === 403) return new AiError("La llave de Anthropic no es válida o no tiene permiso.", 502);
  if (status === 413) return new AiError("Las fotos pesan demasiado para la IA. Manda menos fotos o más ligeras.", 502);
  if (status === 429 || status === 529) return new AiError("La IA está saturada en este momento. Espera un minuto e inténtalo de nuevo.", 502, true);
  if (status >= 500) return new AiError("El servicio de IA no respondió bien. Inténtalo de nuevo en un momento.", 502, true);
  console.error(`[coti] Anthropic ${status}: ${apiMessage ?? ""}`);
  return new AiError("La IA no pudo procesar esta solicitud. Revisa las fotos e inténtalo de nuevo.", 502);
}

async function callAnthropic(key: string, body: string): Promise<AnthropicResponse> {
  let res: Response;
  try {
    res = await fetch(API, {
      method: "POST",
      headers: {
        "x-api-key": key,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
      },
      body,
      signal: AbortSignal.timeout(AI_TIMEOUT_MS),
    });
  } catch (err) {
    const name = (err as Error)?.name;
    if (name === "TimeoutError" || name === "AbortError") {
      throw new AiError("La IA tardó demasiado en responder. Inténtalo de nuevo.", 504);
    }
    throw new AiError("No pude conectar con la IA. Revisa la conexión a internet e inténtalo de nuevo.", 502, true);
  }

  let data: AnthropicResponse | null = null;
  try {
    data = (await res.json()) as AnthropicResponse;
  } catch {
    /* respuesta sin JSON válido */
  }
  if (!res.ok) throw aiHttpError(res.status, data?.error?.message);
  if (!data) throw new AiError("La IA respondió con un formato inesperado. Inténtalo de nuevo.", 502);
  return data;
}

export async function analyzeJob(input: {
  images: { mimeType: string; data: string }[];
  transcript: string;
  note?: string;
}): Promise<AgentRead> {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Error("Falta ANTHROPIC_API_KEY");

  const usable = input.images.filter((img) => img.data.length <= MAX_IMAGE_BASE64);
  const skipped = input.images.length - usable.length;

  const hasText = Boolean(input.transcript.trim() || input.note?.trim());
  const content: ContentBlock[] = usable.map((img) => ({
    type: "image",
    source: {
      type: "base64",
      media_type: IMAGE_MEDIA[img.mimeType] ?? "image/jpeg",
      data: img.data,
    },
  }));

  content.push({
    type: "text",
    text: `${systemPrompt(hasText)}

Nota de voz transcrita: ${input.transcript || "(sin audio)"}
${input.note ? `Nota escrita del contratista: ${input.note}` : ""}

Devuelve la cotización con la herramienta "entregar_cotizacion".`,
  });

  const body = JSON.stringify({
    model: MODEL,
    max_tokens: 2000,
    tools: [
      {
        name: "entregar_cotizacion",
        description: "Entrega los datos estructurados de la cotización.",
        input_schema: inputSchemaFor(hasText),
      },
    ],
    tool_choice: { type: "tool", name: "entregar_cotizacion" },
    messages: [{ role: "user", content }],
  });

  // Un reintento ante saturación o error 5xx; los demás errores no mejoran al repetir.
  let data: AnthropicResponse;
  try {
    data = await callAnthropic(key, body);
  } catch (err) {
    if (!(err instanceof AiError && err.retryable)) throw err;
    await new Promise((r) => setTimeout(r, 1500));
    data = await callAnthropic(key, body);
  }

  const tool = data.content?.find((b) => b.type === "tool_use" && b.name === "entregar_cotizacion");
  let raw: unknown = tool?.input;

  if (!raw) {
    // Si el modelo contestó en texto, intentamos leer el JSON de la respuesta.
    const text = data.content
      ?.filter((b) => b.type === "text")
      .map((b) => b.text || "")
      .join("\n");
    const match = text?.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        raw = JSON.parse(match[0]);
      } catch {
        /* se reporta abajo */
      }
    }
  }
  if (!raw) throw new AiError("La IA no devolvió la cotización estructurada. Inténtalo de nuevo.", 502);

  const read = normalizeRead(raw);
  if (skipped > 0) {
    read.hallazgos.push(
      `${skipped} foto${skipped === 1 ? "" : "s"} no se analizó por pesar más de 5 MB`
    );
  }
  return read;
}

/** Modo demo sin llave: datos realistas para probar el flujo completo. */
export function demoRead(): AgentRead {
  return {
    transcripcion:
      "Es para la señora Laura Mendoza, en Chapalita, Av. Guadalupe 1420. La azotea tiene como 78 metros cuadrados, está blanca pero tiene unas grietas y se está filtrando por la esquina del tinaco. Quiere que quede blanco otra vez y que aguante, para la próxima semana.",
    cliente: {
      nombre: "Laura Mendoza",
      telefono: "5213318425590",
      direccion: "Av. Guadalupe 1420, Col. Chapalita, Guadalajara",
    },
    trabajo: {
      oficio: "impermeabilizacion",
      descripcion: "Impermeabilización de azotea de 78 m² con acabado blanco",
      areaM2: 78,
      notas: "Grietas en dos paños y filtración en la esquina del tinaco.",
      cuando: "Próxima semana",
    },
    conceptos: [
      { concepto: "Limpieza y preparación de superficie", cantidad: 78 },
      { concepto: "Sellado de grietas y fisuras", cantidad: 12 },
      { concepto: "Impermeabilizante acrílico 5 años (3 capas)", cantidad: 78 },
      { concepto: "Refuerzo en zona de tinaco o bajada", cantidad: 1 },
    ],
    faltantes: ["Confirmar los metros lineales de grieta en la visita."],
    hallazgos: [
      "Azotea de concreto con impermeabilizante blanco viejo",
      "Grietas largas en dos paños",
      "Mancha de humedad junto al tinaco",
    ],
    mensaje:
      "Hola Laura, gracias por la confianza. Te comparto la cotización de la impermeabilización de la azotea, con limpieza, sellado de grietas y el refuerzo junto al tinaco. Quedo pendiente de cualquier duda.",
  };
}
