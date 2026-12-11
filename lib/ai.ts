import { CATALOG, OFICIO_LABEL } from "./catalog";

const API = "https://api.anthropic.com/v1/messages";
const MODEL = process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5";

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

const inputSchema = {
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

function systemPrompt(): string {
  const catalogo = CATALOG.map(
    (p) => `- [${p.oficio}] ${p.concepto} (${p.unidad}) $${p.precio}`
  ).join("\n");

  return `Eres Coti, el asistente de un contratista en Guadalajara, México. Recibes fotos del trabajo y la transcripción de la nota de voz del dueño. Tu chamba es dejar lista la cotización.

CATÁLOGO DE PRECIOS DEL CONTRATISTA (usa SOLO estos conceptos, con su unidad):
${catalogo}

Oficios válidos: ${Object.keys(OFICIO_LABEL).join(", ")}.

Reglas:
1. Devuelve la transcripción tal cual te la pasaron.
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

export async function analyzeJob(input: {
  images: { mimeType: string; data: string }[];
  transcript: string;
  note?: string;
}): Promise<AgentRead> {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Error("Falta ANTHROPIC_API_KEY");

  const content: ContentBlock[] = input.images.map((img) => ({
    type: "image",
    source: {
      type: "base64",
      media_type: img.mimeType === "image/png" ? "image/png" : "image/jpeg",
      data: img.data,
    },
  }));

  content.push({
    type: "text",
    text: `${systemPrompt()}

Nota de voz transcrita: ${input.transcript || "(sin audio)"}
${input.note ? `Nota escrita del contratista: ${input.note}` : ""}

Devuelve la cotización con la herramienta "entregar_cotizacion".`,
  });

  const res = await fetch(API, {
    method: "POST",
    headers: {
      "x-api-key": key,
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 2000,
      tools: [
        {
          name: "entregar_cotizacion",
          description: "Entrega los datos estructurados de la cotización.",
          input_schema: inputSchema,
        },
      ],
      tool_choice: { type: "auto" },
      messages: [{ role: "user", content }],
    }),
  });

  const data = (await res.json()) as AnthropicResponse;
  if (!res.ok) throw new Error(data.error?.message || `Anthropic ${res.status}`);

  const tool = data.content?.find((b) => b.type === "tool_use" && b.name === "entregar_cotizacion");
  if (tool?.input) return tool.input as AgentRead;

  // Si el modelo contestó en texto, intentamos leer el JSON de la respuesta.
  const text = data.content
    ?.filter((b) => b.type === "text")
    .map((b) => b.text || "")
    .join("\n");
  const match = text?.match(/\{[\s\S]*\}/);
  if (match) return JSON.parse(match[0]) as AgentRead;
  throw new Error("Claude no devolvió la cotización estructurada");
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
