import { z } from "zod";
import { mensajes } from "./zod-mensajes";
import { ANTICIPO_PCT_MAX, ANTICIPO_PCT_MIN } from "./anticipo";
import { AppError } from "./errors";
import { MAX_NOMBRE_CHARS, MIN_DESCRIPCION_CHARS, normalizarNombre, normalizarTelefono } from "./cliente";
import { round2 } from "./format";
import { TEXT_LIMITS, cleanText } from "./security/sanitize-read";
import { MAX_DIAS_POSPONER } from "./seguimiento";
import { STATUSES, type QuoteStatus } from "./types";

/* ---------- Identificadores ---------- */

/** Ids de cotización y de concepto: solo letras, números, guion y guion bajo. Sin "/", "." ni espacios. */
export const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;

export const idSchema = z
  .string(mensajes("Identificador inválido.", "Falta el identificador."))
  .regex(ID_PATTERN, "Identificador inválido.");

/** Valida el id de una ruta o lanza AppError 400. */
export function parseId(raw: unknown): string {
  const r = idSchema.safeParse(raw);
  if (!r.success) throw new AppError("Identificador de cotización inválido.", 400);
  return r.data;
}

/* ---------- Estados ---------- */

export { STATUSES };

export const statusSchema = z.enum(STATUSES, {
  error: `Estado no permitido. Usa uno de: ${STATUSES.join(", ")}.`,
});

export const patchBodySchema = z.object(
  { status: statusSchema },
  mensajes("El cuerpo debe ser un objeto JSON con el campo status.", "Falta el estado.")
);

/** Posponer el recordatorio de seguimiento: días a partir de hoy. */
export const posponerBodySchema = z.object(
  {
    posponerDias: z
      .number(mensajes("Los días deben ser un número.", "Falta cuántos días posponer."))
      .int("Los días deben ser un número entero.")
      .min(1, "Pospón al menos 1 día.")
      .max(MAX_DIAS_POSPONER, `Solo se puede posponer hasta ${MAX_DIAS_POSPONER} días.`),
  },
  mensajes("El cuerpo debe ser un objeto JSON con el campo posponerDias.")
);

/** Renovar una cotización vencida: no lleva más datos. */
export const renovarBodySchema = z.object(
  { renovar: z.literal(true, "Para renovar manda renovar: true.") },
  mensajes("El cuerpo debe ser un objeto JSON con el campo renovar.")
);

const nombreSchema = z
  .string(mensajes("El nombre debe ser texto."))
  .transform(normalizarNombre)
  .pipe(
    z
      .string()
      .min(2, "Escribe el nombre del cliente.")
      .max(MAX_NOMBRE_CHARS, `El nombre no puede pasar de ${MAX_NOMBRE_CHARS} caracteres.`)
  );

/** Se guarda como 52 + 10 dígitos (lo que espera wa.me). */
const telefonoSchema = z.string(mensajes("El teléfono debe ser texto.")).transform((raw, ctx) => {
  const tel = normalizarTelefono(raw);
  if (!tel) {
    ctx.addIssue({ code: "custom", message: "Escribe el teléfono a 10 dígitos, por ejemplo 33 1234 5678." });
    return z.NEVER;
  }
  return tel;
});

/** Completar los datos del cliente que la nota no traía. Al menos uno de los dos. */
export const completarDatosBodySchema = z.object(
  {
    cliente: z
      .object(
        {
          nombre: nombreSchema.optional(),
          telefono: telefonoSchema.optional(),
        },
        mensajes("Los datos del cliente deben ser un objeto.", "Faltan los datos del cliente.")
      )
      .refine((c) => c.nombre !== undefined || c.telefono !== undefined, {
        message: "Manda al menos el nombre o el teléfono del cliente.",
      }),
  },
  mensajes("El cuerpo debe ser un objeto JSON con el campo cliente.")
);

export type CompletarDatosBody = z.infer<typeof completarDatosBodySchema>;

/**
 * Las partidas al editar una cotización. El cliente manda solo qué partida se queda
 * (por su posición) o qué concepto de Mis precios se agrega (por su id), con su cantidad.
 * Nunca precios: el objeto es estricto y rechaza cualquier otro campo. El tope por unidad
 * y la existencia de cada partida o concepto se revisan en el servidor (lib/editar-partidas.ts).
 */
export const MAX_PARTIDAS = 40;

const cantidadSchema = z
  .number(mensajes("La cantidad debe ser un número.", "Falta la cantidad."))
  .finite("La cantidad debe ser un número.")
  .refine((n) => Math.round(n * 100) > 0, "La cantidad debe ser mayor que cero.");

/** Una partida: la que ya estaba (`partida`, su posición) o un concepto nuevo (`conceptoId`), nunca las dos. */
const partidaEditadaSchema = z
  .strictObject(
    {
      partida: z
        .number(mensajes("Partida inválida."))
        .int("Partida inválida.")
        .min(0, "Partida inválida.")
        .max(MAX_PARTIDAS * 4, "Partida inválida.")
        .optional(),
      conceptoId: z
        .string(mensajes("Concepto inválido."))
        .min(1, "Concepto inválido.")
        .max(80, "Concepto inválido.")
        .optional(),
      cantidad: cantidadSchema,
    },
    mensajes(
      "Cada partida debe ser un objeto.",
      undefined,
      "Cada partida lleva solo la partida o el concepto y su cantidad; nunca precios."
    )
  )
  .refine((p) => (p.partida === undefined) !== (p.conceptoId === undefined), {
    message: "Cada partida lleva la partida que ya estaba o el concepto que se agrega, no las dos.",
  });

/** Texto que escribe el dueño: sin caracteres de control ni espacios de más. */
const textoEditado = (campo: string, max: number, { multiline = false } = {}) =>
  z
    .string(mensajes(`${campo}: escribe texto.`))
    .max(max, `${campo}: máximo ${max} caracteres.`)
    .transform((s) => cleanText(s, max, { multiline }));

/** Corregir lo que Coti entendió del cliente y del trabajo. Solo van los campos que cambian. */
const datosEditadosSchema = z.strictObject(
  {
    cliente: z
      .strictObject(
        {
          nombre: nombreSchema.optional(),
          telefono: telefonoSchema.optional(),
          direccion: textoEditado("Dirección", TEXT_LIMITS.direccion).optional(),
        },
        mensajes(undefined, undefined, "Ese dato del cliente no se puede cambiar.")
      )
      .optional(),
    trabajo: z
      .strictObject(
        {
          descripcion: textoEditado("Trabajo", TEXT_LIMITS.descripcion)
            .refine((s) => s.length >= MIN_DESCRIPCION_CHARS, "Escribe qué trabajo es.")
            .optional(),
          cuando: textoEditado("Inicio", TEXT_LIMITS.cuando).optional(),
          notas: textoEditado("Notas", TEXT_LIMITS.notas, { multiline: true }).optional(),
        },
        mensajes(undefined, undefined, "Ese dato del trabajo no se puede cambiar.")
      )
      .optional(),
  },
  mensajes("Los datos deben ser un objeto.", undefined, "Solo se cambian los datos del cliente y del trabajo.")
);

export type DatosEditados = z.infer<typeof datosEditadosSchema>;

/** Editar la cotización: las partidas, los datos o las dos cosas en un solo guardado. */
export const editarCotizacionBodySchema = z
  .strictObject(
    {
      datos: datosEditadosSchema.optional(),
      partidas: z
        .array(partidaEditadaSchema, mensajes("Las partidas deben ser una lista."))
        .min(1, "La cotización necesita al menos una partida.")
        .max(MAX_PARTIDAS, `Máximo ${MAX_PARTIDAS} partidas por cotización.`)
        .optional(),
    },
    mensajes("El cuerpo debe ser un objeto JSON con las partidas o los datos.", undefined, "Solo se mandan las partidas y los datos.")
  )
  .refine((b) => b.datos !== undefined || b.partidas !== undefined, { message: "Manda las partidas o los datos que cambian." });

export type EditarCotizacionBody = z.infer<typeof editarCotizacionBodySchema>;
export type PartidaEditada = NonNullable<EditarCotizacionBody["partidas"]>[number];

/** Cambiar el anticipo: porcentaje entero del total o monto en pesos. El tope del monto es el total y lo revisa la tienda. */
export const anticipoBodySchema = z.strictObject(
  {
    anticipo: z.discriminatedUnion(
      "tipo",
      [
        z.object({
          tipo: z.literal("porcentaje"),
          valor: z
            .number(mensajes("El porcentaje debe ser un número.", "Falta el porcentaje."))
            .int("El porcentaje va sin decimales.")
            .min(ANTICIPO_PCT_MIN, "El anticipo es de al menos 1%.")
            .max(ANTICIPO_PCT_MAX, "El anticipo no puede pasar del 100%."),
        }),
        z.object({
          tipo: z.literal("monto"),
          valor: z
            .number(mensajes("El monto debe ser un número.", "Falta el monto."))
            .finite("El monto debe ser un número.")
            .transform(round2)
            .refine((n) => n > 0, "El monto debe ser mayor que cero."),
        }),
      ],
      mensajes("El anticipo es un porcentaje o un monto.", "Falta el anticipo.")
    ),
  },
  mensajes("El cuerpo debe ser un objeto JSON con el campo anticipo.", undefined, "Solo se manda el anticipo.")
);

/**
 * Transiciones permitidas. Mismo estado = idempotente (se permite).
 * anticipo_pagado es final. Una perdida se puede reabrir como borrador o enviada.
 * El anticipo se puede marcar desde cualquier estado abierto: a veces el cliente deposita sin avisar.
 */
export const TRANSITIONS: Record<QuoteStatus, readonly QuoteStatus[]> = {
  borrador: ["enviada", "aceptada", "anticipo_pagado", "perdida"],
  enviada: ["aceptada", "anticipo_pagado", "perdida"],
  aceptada: ["anticipo_pagado", "perdida"],
  anticipo_pagado: [],
  perdida: ["borrador", "enviada"],
};

export function canTransition(from: QuoteStatus, to: QuoteStatus): boolean {
  return from === to || TRANSITIONS[from]?.includes(to) === true;
}

/* ---------- Límites de archivos ---------- */

export const MAX_PHOTOS = 6;
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
export const MAX_AUDIO_BYTES = 15 * 1024 * 1024;
export const MAX_NOTE_CHARS = 2000;
/** Tope del cuerpo completo del POST (fotos + audio + campos). */
export const MAX_BODY_BYTES = 25 * 1024 * 1024;

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;
const AUDIO_TYPES = [
  "audio/webm",
  "audio/ogg",
  "audio/mp4",
  "audio/x-m4a",
  "audio/m4a",
  "audio/mpeg",
  "audio/mp3",
  "audio/wav",
  "audio/x-wav",
  "audio/wave",
  "audio/aac",
  "video/webm", // algunos navegadores etiquetan así una grabación de solo audio
  "video/mp4",
] as const;

const EXT_TO_MIME: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  webm: "audio/webm",
  ogg: "audio/ogg",
  oga: "audio/ogg",
  opus: "audio/ogg",
  m4a: "audio/mp4",
  mp4: "audio/mp4",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  aac: "audio/aac",
};

/** Tipo MIME sin parámetros ("audio/webm;codecs=opus" → "audio/webm"); si viene vacío se deduce de la extensión. */
export function normalizeMime(file: { type: string; name?: string }): string {
  const declared = (file.type || "").split(";")[0].trim().toLowerCase();
  if (declared && declared !== "application/octet-stream") return declared;
  const ext = (file.name || "").split(".").pop()?.toLowerCase() ?? "";
  return EXT_TO_MIME[ext] ?? declared;
}

/**
 * El tipo real según los primeros bytes, o null si no es JPG, PNG, WebP ni GIF. El tipo que declara
 * el navegador sale de la extensión: un texto renombrado a .png pasa como imagen.
 * shortcut: solo mira la firma; para detectar un archivo truncado habría que decodificarlo (sharp).
 */
export function tipoDeImagen(bytes: Buffer): (typeof IMAGE_TYPES)[number] | null {
  const firma = bytes.toString("latin1", 0, 12);
  if (firma.startsWith("\xFF\xD8\xFF")) return "image/jpeg";
  if (firma.startsWith("\x89PNG\r\n\x1A\n")) return "image/png";
  if (firma.startsWith("GIF87a") || firma.startsWith("GIF89a")) return "image/gif";
  if (firma.startsWith("RIFF") && firma.endsWith("WEBP")) return "image/webp";
  return null;
}

const mb = (n: number) => `${Math.round(n / 1024 / 1024)} MB`;

/** Los issues con `params.status` permiten distinguir 413 (demasiado grande) de 400. */
const TOO_BIG = { status: 413 };

const photoSchema = z.instanceof(File).superRefine((f, ctx) => {
  const mime = normalizeMime(f);
  if (!(IMAGE_TYPES as readonly string[]).includes(mime)) {
    ctx.addIssue({
      code: "custom",
      message: `La foto "${f.name || "sin nombre"}" no es válida. Usa JPG, PNG, WebP o GIF.`,
    });
  } else if (f.size > MAX_PHOTO_BYTES) {
    ctx.addIssue({
      code: "custom",
      params: TOO_BIG,
      message: `La foto "${f.name || "sin nombre"}" pesa más de ${mb(MAX_PHOTO_BYTES)}. Reduce su tamaño e inténtalo otra vez.`,
    });
  }
});

const audioSchema = z.instanceof(File).superRefine((f, ctx) => {
  const mime = normalizeMime(f);
  if (!(AUDIO_TYPES as readonly string[]).includes(mime)) {
    ctx.addIssue({
      code: "custom",
      message: "La nota de voz no tiene un formato de audio válido (webm, ogg, mp4, m4a, mp3 o wav).",
    });
  } else if (f.size > MAX_AUDIO_BYTES) {
    ctx.addIssue({
      code: "custom",
      params: TOO_BIG,
      message: `La nota de voz pesa más de ${mb(MAX_AUDIO_BYTES)}. Graba una más corta.`,
    });
  }
});

export const quoteFormSchema = z.object({
  note: z.string().max(MAX_NOTE_CHARS, `La nota escrita no puede pasar de ${MAX_NOTE_CHARS} caracteres.`),
  photos: z.array(photoSchema).max(MAX_PHOTOS, `Máximo ${MAX_PHOTOS} fotos por cotización.`),
  audio: audioSchema.optional(),
});

export type QuoteFormData = z.infer<typeof quoteFormSchema>;

/**
 * Valida el formData del POST /api/quotes. Lanza AppError 400 (datos inválidos)
 * o 413 (archivo demasiado grande) con un mensaje claro en español.
 */
export function parseQuoteForm(form: FormData): QuoteFormData {
  const rawNote = form.get("note");
  const rawAudio = form.get("audio");
  const photos = form.getAll("photos");

  if (rawNote !== null && typeof rawNote !== "string") {
    throw new AppError("La nota escrita debe ser texto.", 400);
  }
  // Antes de validar con zod: un arreglo enorme de partes no debe recorrerse entero.
  if (photos.length > MAX_PHOTOS * 4) {
    throw new AppError(`Máximo ${MAX_PHOTOS} fotos por cotización.`, 400);
  }
  if (photos.some((p) => !(p instanceof File))) {
    throw new AppError("Las fotos deben enviarse como archivos.", 400);
  }
  if (rawAudio !== null && !(rawAudio instanceof File)) {
    throw new AppError("La nota de voz debe enviarse como archivo.", 400);
  }

  const result = quoteFormSchema.safeParse({
    note: (rawNote ?? "").trim(),
    // Un input de archivo vacío manda un File de 0 bytes: se ignora.
    photos: (photos as File[]).filter((f) => f.size > 0),
    audio: rawAudio instanceof File && rawAudio.size > 0 ? rawAudio : undefined,
  });

  if (!result.success) {
    const issue = result.error.issues[0];
    const tooBig = (issue as { params?: { status?: number } }).params?.status === 413;
    throw new AppError(issue.message, tooBig ? 413 : 400);
  }

  const { note, photos: ok, audio } = result.data;
  if (ok.length === 0 && !audio && !note) {
    throw new AppError("Manda al menos una foto, una nota de voz o una nota escrita.", 400);
  }
  return result.data;
}

/** Mensaje en español para un ZodError cualquiera (por si se usa fuera del formulario). */
export function firstIssue(err: z.ZodError): string {
  return err.issues[0]?.message ?? "Datos inválidos.";
}
