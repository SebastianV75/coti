import { z } from "zod";
import { messages } from "./zod-messages";
import { CATALOG_LIMITS, conceptInputSchema } from "./catalog-input";
import { DISCOUNT_PCT_MAX } from "./discount";
import { DEPOSIT_PCT_MAX, DEPOSIT_PCT_MIN } from "./deposit";
import { AppError } from "./errors";
import { MAX_NAME_CHARS, MIN_DESCRIPTION_CHARS, normalizeName, normalizePhone } from "./client-details";
import { round2 } from "./format";
import { EXTRA_CONCEPT_MAX } from "../human/numeros";
import { TEXT_LIMITS, cleanText } from "./security/sanitize-read";
import { MAX_POSTPONE_DAYS } from "./follow-up";
import { startProblem } from "./job-progress";
import { STATUSES, type QuoteStatus } from "./types";

/* ---------- Identifiers ---------- */

/** Quote and concept ids: only letters, numbers, hyphen and underscore. No "/", "." or spaces. */
export const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;

export const idSchema = z
  .string(messages("Identificador inválido.", "Falta el identificador."))
  .regex(ID_PATTERN, "Identificador inválido.");

/** Validates a route's id or throws AppError 400. */
export function parseId(raw: unknown): string {
  const r = idSchema.safeParse(raw);
  if (!r.success) throw new AppError("Identificador de cotización inválido.", 400);
  return r.data;
}

/* ---------- Statuses ---------- */

export { STATUSES };

export const statusSchema = z.enum(STATUSES, {
  error: `Estado no permitido. Usa uno de: ${STATUSES.join(", ")}.`,
});

export const patchBodySchema = z.object(
  {
    status: statusSchema,
    /** With "closed": the balance the owner saw and says they received. */
    balance: z.number(messages("El saldo debe ser un número.")).optional(),
  },
  messages("El cuerpo debe ser un objeto JSON con el campo status.", "Falta el estado.")
);

/** Postpone the follow-up reminder: days from today. */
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

/** Renew an expired quote: it carries no more data. */
export const renewBodySchema = z.object(
  { renew: z.literal(true, "Para renovar manda renovar: true.") },
  messages("El cuerpo debe ser un objeto JSON con el campo renovar.")
);

/** Undo a step marked by mistake: which one, so it only applies if it is still the current one. */
export const undoBodySchema = z.strictObject(
  { undo: z.enum(["accepted", "deposit_paid", "finished", "closed"], "Ese paso no se puede corregir.") },
  messages("El cuerpo debe ser un objeto JSON con el campo undo.", undefined, "Solo se manda el paso que se corrige.")
);

/** Day the job starts; null removes it. */
export const startsOnBodySchema = z.strictObject(
  {
    startsOn: z
      .string(messages("Elige el día en que empieza el trabajo."))
      .superRefine((day, ctx) => {
        const problem = startProblem(day);
        if (problem) ctx.addIssue({ code: "custom", message: problem });
      })
      .nullable(),
  },
  messages("El cuerpo debe ser un objeto JSON con el campo startsOn.", undefined, "Solo se manda la fecha de inicio.")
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

/** Stored as 52 + 10 digits (what wa.me expects). */
const phoneSchema = z.string(messages("El teléfono debe ser texto.")).transform((raw, ctx) => {
  const tel = normalizePhone(raw);
  if (!tel) {
    ctx.addIssue({ code: "custom", message: "Escribe el teléfono a 10 dígitos, sin extensión, por ejemplo 33 1234 5678." });
    return z.NEVER;
  }
  return tel;
});

/** Text the owner writes: no control characters or extra spaces. */
const editedText = (field: string, max: number, { multiline = false } = {}) =>
  z
    .string(messages(`${field}: escribe texto.`))
    .max(max, `${field}: máximo ${max} caracteres.`)
    .transform((s) => cleanText(s, max, { multiline }));

/** Complete the client details that the note did not include. At least one of the two. */
export const completeDetailsBodySchema = z.object(
  {
    client: z
      .object(
        {
          name: nameSchema.optional(),
          phone: phoneSchema.optional(),
          // Comes along when one of the previous clients is picked.
          address: editedText("Dirección", TEXT_LIMITS.address).optional(),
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
 * The line items when editing a quote. The owner's screen sends which line item stays (by its position), which
 * concept from "Mis precios" is added (by its id) or a free-form one (`custom`), with its quantity. `unitPrice` is
 * the one the owner sees in what is added; in a line item that stays it only comes when the owner wrote another one.
 * Without it, the server's stays. Totals and costs never come from here: the object is
 * strict and rejects any other field. The cap per unit and the existence of each line item or concept are checked on
 * the server (lib/edit-line-items.ts).
 */
export const MAX_LINE_ITEMS = 40;

const quantitySchema = z
  .number(messages("La cantidad debe ser un número.", "Falta la cantidad."))
  .finite("La cantidad debe ser un número.")
  .refine((n) => Math.round(n * 100) > 0, "La cantidad debe ser mayor que cero.");

/** Price before IVA that the owner writes for one line item. */
const unitPriceSchema = z
  .number(messages("El precio debe ser un número.", "Falta el precio."))
  .finite("El precio debe ser un número.")
  .transform(round2)
  .refine((n) => n > 0, "El precio debe ser mayor que cero.")
  .refine((n) => n <= CATALOG_LIMITS.priceMax, `El precio no puede pasar de $${CATALOG_LIMITS.priceMax.toLocaleString("es-MX")}.`);

/** A concept that is not in "Mis precios". It is only saved there if `save` says so. */
const customConceptSchema = z.strictObject(
  { concept: conceptInputSchema.shape.concept, unit: conceptInputSchema.shape.unit, save: z.boolean().optional() },
  messages("El concepto libre debe ser un objeto.", undefined, "El concepto libre lleva solo su nombre y su unidad.")
);

/** A line item: the one that was already there (`lineItem`, its position), a concept (`conceptId`) or a free-form one, only one. */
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
      custom: customConceptSchema.optional(),
      unitPrice: unitPriceSchema.optional(),
      quantity: quantitySchema,
    },
    messages(
      "Cada partida debe ser un objeto.",
      undefined,
      "Cada partida lleva solo la partida o el concepto, su cantidad y su precio unitario; los totales los calcula Coti."
    )
  )
  .refine((p) => [p.lineItem, p.conceptId, p.custom].filter((x) => x !== undefined).length === 1, {
    message: "Cada partida lleva la partida que ya estaba o el concepto que se agrega, no las dos.",
  })
  .refine((p) => p.custom === undefined || p.unitPrice !== undefined, { message: "Ponle precio al concepto libre." });

/** The discount: a percentage, pesos less or the figure it is left at. Whether it fits the line items is checked by the server. */
const discountSchema = z.discriminatedUnion(
  "type",
  [
    z.strictObject({
      type: z.literal("percent"),
      value: z
        .number(messages("El porcentaje debe ser un número.", "Falta el porcentaje."))
        .transform(round2)
        .refine((n) => n > 0, "El descuento debe ser mayor que cero.")
        .refine((n) => n <= DISCOUNT_PCT_MAX, `El descuento no puede pasar de ${DISCOUNT_PCT_MAX}%.`),
    }),
    z.strictObject({
      type: z.enum(["amount", "total"]),
      value: z
        .number(messages("El monto debe ser un número.", "Falta el monto."))
        .finite("El monto debe ser un número.")
        .transform(round2)
        .refine((n) => n > 0, "El monto debe ser mayor que cero."),
    }),
  ],
  messages("El descuento es un porcentaje, un monto o el total acordado.", "Falta el descuento.")
);

/** Correct what Coti understood about the client and the job. Only the fields that change are sent. */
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

/**
 * Edit the quote: the line items, the discount, the details or all in a single save. `discount: null` removes it.
 * `version` is the `priceVersion` the owner was looking at: if the prices changed meanwhile, nothing is saved.
 * `before` is what each corrected detail said in their form: if it says something else now, nothing is saved either.
 */
export const editQuoteBodySchema = z
  .strictObject(
    {
      details: editedDetailsSchema.optional(),
      before: z
        .partialRecord(z.enum(["name", "phone", "address", "description", "timing", "notes"]), z.string().max(TEXT_LIMITS.notes))
        .optional(),
      lineItems: z
        .array(editedLineItemSchema, messages("Las partidas deben ser una lista."))
        .min(1, "La cotización necesita al menos una partida.")
        .max(MAX_LINE_ITEMS, `Máximo ${MAX_LINE_ITEMS} partidas por cotización.`)
        .optional(),
      discount: discountSchema.nullable().optional(),
      version: z.string(messages("Versión inválida.")).max(64, "Versión inválida.").optional(),
    },
    messages("El cuerpo debe ser un objeto JSON con las partidas o los datos.", undefined, "Solo se mandan las partidas, el descuento y los datos.")
  )
  .refine((b) => b.details !== undefined || b.lineItems !== undefined || b.discount !== undefined, { message: "Manda las partidas o los datos que cambian." });

export type EditQuoteBody = z.infer<typeof editQuoteBodySchema>;
export type EditedLineItem = NonNullable<EditQuoteBody["lineItems"]>[number];

/** Change the deposit: whole percentage of the total or amount in pesos. The amount's cap is the total and the store checks it. */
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
 * Charge an extra. `id` is chosen by the page and goes in the addresses of the extra: a random UUID, always the same when
 * trying again. What can be written and up to how much is checked by lib/extras.ts → newExtra.
 */
export const extraBodySchema = z.strictObject(
  {
    id: z.uuidv4("La clave del extra no es válida. Recarga la página e inténtalo otra vez.").transform((id) => id.toLowerCase()),
    concept: editedText("Qué es", EXTRA_CONCEPT_MAX),
    total: z.number(messages("El monto debe ser un número.", "Falta el monto.")),
  },
  messages("El cuerpo debe ser un objeto JSON con el extra.", undefined, "Del extra solo se manda qué es y cuánto paga tu cliente.")
);

export const EXTRA_ACTIONS = ["accept", "remove", "cancel"] as const;
export type ExtraAction = (typeof EXTRA_ACTIONS)[number];

/** `accept`: "Me dijo que sí". `remove`: one nobody accepted. `cancel`: an accepted one. */
export const extraActionSchema = z.strictObject(
  { action: z.enum(EXTRA_ACTIONS, "Ese cambio no se puede hacer en un extra.") },
  messages("El cuerpo debe ser un objeto JSON con el campo action.", undefined, "Solo se manda el cambio del extra.")
);

/**
 * Allowed transitions. Same status = idempotent (allowed). They only go forward: a step is undone with
 * its own action (undoBodySchema), so a screen left open on an old status cannot take the money back by mistake.
 * closed is final. A lost quote can be reopened as draft or sent.
 * The deposit can be marked from any open status: sometimes the client deposits without notice.
 */
export const TRANSITIONS: Record<QuoteStatus, readonly QuoteStatus[]> = {
  draft: ["sent", "accepted", "deposit_paid", "lost"],
  sent: ["accepted", "deposit_paid", "lost"],
  accepted: ["deposit_paid", "lost"],
  deposit_paid: ["finished"],
  finished: ["closed"],
  closed: [],
  lost: ["draft", "sent"],
};

export function canTransition(from: QuoteStatus, to: QuoteStatus): boolean {
  return from === to || TRANSITIONS[from]?.includes(to) === true;
}

/* ---------- File limits ---------- */

export const MAX_PHOTOS = 6;
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
export const MAX_AUDIO_BYTES = 15 * 1024 * 1024;
export const MAX_NOTE_CHARS = 2000;
/** Cap on the whole POST body (photos + audio + fields). */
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
  "video/webm", // some browsers label an audio-only recording this way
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

/** MIME type without parameters ("audio/webm;codecs=opus" → "audio/webm"); if empty it is inferred from the extension. */
export function normalizeMime(file: { type: string; name?: string }): string {
  const declared = (file.type || "").split(";")[0].trim().toLowerCase();
  if (declared && declared !== "application/octet-stream") return declared;
  const ext = (file.name || "").split(".").pop()?.toLowerCase() ?? "";
  return EXT_TO_MIME[ext] ?? declared;
}

/**
 * The real type according to the first bytes, or null if it is not JPG, PNG, WebP or GIF. The type the
 * browser declares comes from the extension: a text file renamed to .png passes as an image.
 * shortcut: it only checks the signature; detecting a truncated file would require decoding it (sharp).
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

/** Issues with `params.status` allow telling 413 (too large) from 400. */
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
  note: z.string().max(MAX_NOTE_CHARS, `La nota escrita no puede pasar de ${MAX_NOTE_CHARS} caracteres. Recórtala.`),
  photos: z.array(photoSchema).max(MAX_PHOTOS, `Máximo ${MAX_PHOTOS} fotos por cotización.`),
  audio: audioSchema.optional(),
});

export type QuoteFormData = z.infer<typeof quoteFormSchema>;

/**
 * Validates the formData of POST /api/quotes. Throws AppError 400 (invalid data)
 * or 413 (file too large) with a clear message in Spanish.
 */
export function parseQuoteForm(form: FormData): QuoteFormData {
  const rawNote = form.get("note");
  const rawAudio = form.get("audio");
  const photos = form.getAll("photos");

  if (rawNote !== null && typeof rawNote !== "string") {
    throw new AppError("La nota escrita debe ser texto.", 400);
  }
  // Before validating with zod: a huge array of parts must not be traversed whole.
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
    // An empty file input sends a 0-byte File: it is ignored.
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

/**
 * `Idempotency-Key` of POST /api/quotes, or undefined without one. It becomes the quote's id, which is also the secret
 * of the client's link: only a random UUID (v4) is accepted.
 */
export function idempotencyKey(headers: Headers): string | undefined {
  const key = headers.get("idempotency-key");
  if (key === null) return undefined;
  if (!z.uuidv4().safeParse(key).success) throw new AppError("La clave del envío no es válida. Recarga la página e inténtalo otra vez.", 400);
  return key.toLowerCase();
}

/** Message in Spanish for any ZodError (in case it is used outside the form). */
export function firstIssue(err: z.ZodError): string {
  return err.issues[0]?.message ?? "Datos inválidos.";
}
