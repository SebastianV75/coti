import { z } from "zod";
import { messages } from "./zod-messages";
import { DEPOSIT_PCT_MAX, DEPOSIT_PCT_MIN } from "./deposit";
import { AppError } from "./errors";
import { MAX_NAME_CHARS, MIN_DESCRIPTION_CHARS, normalizeName, normalizePhone } from "./client-details";
import { round2 } from "./format";
import { TEXT_LIMITS, cleanText } from "./security/sanitize-read";
import { MAX_POSTPONE_DAYS } from "./follow-up";
import { STATUSES, type QuoteStatus } from "./types";

/* ---------- Identificadores ---------- */

/** Ids de cotización y de concepto: solo letras, números, guion y guion bajo. Sin "/", "." ni espacios. */
export const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;

export const idSchema = z
  .string(messages("Identificador inválido.", "Falta el identificador."))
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
  messages("El cuerpo debe ser un objeto JSON con el campo status.", "Falta el estado.")
);

/** Posponer el recordatorio de seguimiento: días a partir de hoy. */
export const postponeBodySchema = z.object(
  {
    postponeDays: z
      .number(messages("Los días deben ser un número.", "Falta cuántos días posponer."))
      .int("Los días deben ser un número entero.")
      .min(1, "Pospón al menos 1 día.")
      .max(MAX_POSTPONE_DAYS, `Solo se puede posponer hasta ${MAX_POSTPONE_DAYS} días.`),
  },
  messages("El cuerpo debe ser un objeto JSON con el campo posponerDias.")
);

/** Renovar una cotización vencida: no lleva más datos. */
export const renewBodySchema = z.object(
  { renew: z.literal(true, "Para renovar manda renovar: true.") },
  messages("El cuerpo debe ser un objeto JSON con el campo renovar.")
);

const nameSchema = z
  .string(messages("El nombre debe ser texto."))
  .transform(normalizeName)
  .pipe(
    z
      .string()
      .min(2, "Escribe el nombre del cliente.")
      .max(MAX_NAME_CHARS, `El nombre no puede pasar de ${MAX_NAME_CHARS} caracteres.`)
  );

/** Se guarda como 52 + 10 dígitos (lo que espera wa.me). */
const phoneSchema = z.string(messages("El teléfono debe ser texto.")).transform((raw, ctx) => {
  const tel = normalizePhone(raw);
  if (!tel) {
    ctx.addIssue({ code: "custom", message: "Escribe el teléfono a 10 dígitos, por ejemplo 33 1234 5678." });
    return z.NEVER;
  }
  return tel;
});

/** Completar los datos del cliente que la nota no traía. Al menos uno de los dos. */
export const completeDetailsBodySchema = z.object(
  {
    client: z
      .object(
        {
          name: nameSchema.optional(),
          phone: phoneSchema.optional(),
        },
        messages("Los datos del cliente deben ser un objeto.", "Faltan los datos del cliente.")
      )
      .refine((c) => c.name !== undefined || c.phone !== undefined, {
        message: "Manda al menos el nombre o el teléfono del cliente.",
      }),
  },
  messages("El cuerpo debe ser un objeto JSON con el campo cliente.")
);

export type CompleteDetailsBody = z.infer<typeof completeDetailsBodySchema>;

/**
 * Las partidas al editar una cotización. El cliente manda solo qué partida se queda
 * (por su posición) o qué concepto de Mis precios se agrega (por su id), con su cantidad.
 * Nunca precios: el objeto es estricto y rechaza cualquier otro campo. El tope por unidad
 * y la existencia de cada partida o concepto se revisan en el servidor (lib/edit-line-items.ts).
 */
export const MAX_LINE_ITEMS = 40;

const quantitySchema = z
  .number(messages("La cantidad debe ser un número.", "Falta la cantidad."))
  .finite("La cantidad debe ser un número.")
  .refine((n) => Math.round(n * 100) > 0, "La cantidad debe ser mayor que cero.");

/** Una partida: la que ya estaba (`partida`, su posición) o un concepto nuevo (`conceptoId`), nunca las dos. */
const editedLineItemSchema = z
  .strictObject(
    {
      lineItem: z
        .number(messages("Partida inválida."))
        .int("Partida inválida.")
        .min(0, "Partida inválida.")
        .max(MAX_LINE_ITEMS * 4, "Partida inválida.")
        .optional(),
      conceptId: z
        .string(messages("Concepto inválido."))
        .min(1, "Concepto inválido.")
        .max(80, "Concepto inválido.")
        .optional(),
      quantity: quantitySchema,
    },
    messages(
      "Cada partida debe ser un objeto.",
      undefined,
      "Cada partida lleva solo la partida o el concepto y su cantidad; nunca precios."
    )
  )
  .refine((p) => (p.lineItem === undefined) !== (p.conceptId === undefined), {
    message: "Cada partida lleva la partida que ya estaba o el concepto que se agrega, no las dos.",
  });

/** Texto que escribe el dueño: sin caracteres de control ni espacios de más. */
const editedText = (field: string, max: number, { multiline = false } = {}) =>
  z
    .string(messages(`${field}: escribe texto.`))
    .max(max, `${field}: máximo ${max} caracteres.`)
    .transform((s) => cleanText(s, max, { multiline }));

/** Corregir lo que Coti entendió del cliente y del trabajo. Solo van los campos que cambian. */
const editedDetailsSchema = z.strictObject(
  {
    client: z
      .strictObject(
        {
          name: nameSchema.optional(),
          phone: phoneSchema.optional(),
          address: editedText("Dirección", TEXT_LIMITS.address).optional(),
        },
        messages(undefined, undefined, "Ese dato del cliente no se puede cambiar.")
      )
      .optional(),
    job: z
      .strictObject(
        {
          description: editedText("Trabajo", TEXT_LIMITS.description)
            .refine((s) => s.length >= MIN_DESCRIPTION_CHARS, "Escribe qué trabajo es.")
            .optional(),
          timing: editedText("Inicio", TEXT_LIMITS.timing).optional(),
          notes: editedText("Notas", TEXT_LIMITS.notes, { multiline: true }).optional(),
        },
        messages(undefined, undefined, "Ese dato del trabajo no se puede cambiar.")
      )
      .optional(),
  },
  messages("Los datos deben ser un objeto.", undefined, "Solo se cambian los datos del cliente y del trabajo.")
);

export type EditedDetails = z.infer<typeof editedDetailsSchema>;

/** Editar la cotización: las partidas, los datos o las dos cosas en un solo guardado. */
export const editQuoteBodySchema = z
  .strictObject(
    {
      details: editedDetailsSchema.optional(),
      lineItems: z
        .array(editedLineItemSchema, messages("Las partidas deben ser una lista."))
        .min(1, "La cotización necesita al menos una partida.")
        .max(MAX_LINE_ITEMS, `Máximo ${MAX_LINE_ITEMS} partidas por cotización.`)
        .optional(),
    },
    messages("El cuerpo debe ser un objeto JSON con las partidas o los datos.", undefined, "Solo se mandan las partidas y los datos.")
  )
  .refine((b) => b.details !== undefined || b.lineItems !== undefined, { message: "Manda las partidas o los datos que cambian." });

export type EditQuoteBody = z.infer<typeof editQuoteBodySchema>;
export type EditedLineItem = NonNullable<EditQuoteBody["lineItems"]>[number];

/** Cambiar el anticipo: porcentaje entero del total o monto en pesos. El tope del monto es el total y lo revisa la tienda. */
export const depositBodySchema = z.strictObject(
  {
    deposit: z.discriminatedUnion(
      "type",
      [
        z.object({
          type: z.literal("percent"),
          value: z
            .number(messages("El porcentaje debe ser un número.", "Falta el porcentaje."))
            .int("El porcentaje va sin decimales.")
            .min(DEPOSIT_PCT_MIN, "El anticipo es de al menos 1%.")
            .max(DEPOSIT_PCT_MAX, "El anticipo no puede pasar del 100%."),
        }),
        z.object({
          type: z.literal("amount"),
          value: z
            .number(messages("El monto debe ser un número.", "Falta el monto."))
            .finite("El monto debe ser un número.")
            .transform(round2)
            .refine((n) => n > 0, "El monto debe ser mayor que cero."),
        }),
      ],
      messages("El anticipo es un porcentaje o un monto.", "Falta el anticipo.")
    ),
  },
  messages("El cuerpo debe ser un objeto JSON con el campo anticipo.", undefined, "Solo se manda el anticipo.")
);

/**
 * Transiciones permitidas. Mismo estado = idempotente (se permite).
 * anticipo_pagado es final. Una perdida se puede reabrir como borrador o enviada.
 * El anticipo se puede marcar desde cualquier estado abierto: a veces el cliente deposita sin avisar.
 */
export const TRANSITIONS: Record<QuoteStatus, readonly QuoteStatus[]> = {
  draft: ["sent", "accepted", "deposit_paid", "lost"],
  sent: ["accepted", "deposit_paid", "lost"],
  accepted: ["deposit_paid", "lost"],
  deposit_paid: [],
  lost: ["draft", "sent"],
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
export function imageType(bytes: Buffer): (typeof IMAGE_TYPES)[number] | null {
  const signature = bytes.toString("latin1", 0, 12);
  if (signature.startsWith("\xFF\xD8\xFF")) return "image/jpeg";
  if (signature.startsWith("\x89PNG\r\n\x1A\n")) return "image/png";
  if (signature.startsWith("GIF87a") || signature.startsWith("GIF89a")) return "image/gif";
  if (signature.startsWith("RIFF") && signature.endsWith("WEBP")) return "image/webp";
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
