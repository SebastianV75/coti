import { describe, expect, it } from "vitest";
import {
  MAX_AUDIO_BYTES,
  MAX_NOTE_CHARS,
  MAX_PHOTOS,
  MAX_PHOTO_BYTES,
  TRANSITIONS,
  STATUSES,
  depositBodySchema,
  canTransition,
  completeDetailsBodySchema,
  normalizeMime,
  parseId,
  parseQuoteForm,
  imageType,
  patchBodySchema,
  postponeBodySchema,
} from "@/lib/schemas";
import { requestCodeSchema } from "@/lib/acceso-input";
import { AppError } from "@/lib/errors";
import { file } from "./helpers";

function form(entries: [string, string | File][]): FormData {
  const f = new FormData();
  for (const [k, v] of entries) f.append(k, v);
  return f;
}

function expectError(fn: () => unknown, status: number, message?: RegExp) {
  try {
    fn();
  } catch (err) {
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).status).toBe(status);
    if (message) expect((err as AppError).message).toMatch(message);
    return;
  }
  throw new Error("se esperaba un error");
}

describe("parseId", () => {
  it("acepta UUID e ids sembrados", () => {
    expect(parseId("seed-1")).toBe("seed-1");
    expect(parseId("3f0c9a52-8c1e-4b57-9d0a-0c1f6f6c5b11")).toBe("3f0c9a52-8c1e-4b57-9d0a-0c1f6f6c5b11");
  });

  it.each(["../etc/passwd", "a/b", "a b", "", ".hidden", "-x", "a".repeat(65), "id%2e%2e", "x\u0000y", "<script>"])(
    "rechaza %j con 400",
    (bad) => expectError(() => parseId(bad), 400, /inválido/)
  );

  it("rechaza tipos que no son texto", () => {
    expectError(() => parseId(undefined), 400);
    expectError(() => parseId(42), 400);
  });
});

describe("estado", () => {
  it("acepta estados conocidos", () => {
    for (const s of STATUSES) expect(patchBodySchema.safeParse({ status: s }).success).toBe(true);
  });

  it("rechaza estados desconocidos con mensaje en español", () => {
    const r = patchBodySchema.safeParse({ status: "borrada" });
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues[0].message).toMatch(/Estado no permitido/);
  });

  it("rechaza cuerpos que no son objeto o sin estado", () => {
    expect(patchBodySchema.safeParse(null).success).toBe(false);
    expect(patchBodySchema.safeParse([]).success).toBe(false);
    expect(patchBodySchema.safeParse({}).success).toBe(false);
    expect(patchBodySchema.safeParse({ status: 3 }).success).toBe(false);
  });

  it("transiciones: flujo normal, estado final y reapertura", () => {
    expect(canTransition("draft", "sent")).toBe(true);
    expect(canTransition("sent", "accepted")).toBe(true);
    expect(canTransition("accepted", "deposit_paid")).toBe(true);
    expect(canTransition("lost", "sent")).toBe(true);
    expect(canTransition("sent", "sent")).toBe(true);
    expect(canTransition("deposit_paid", "lost")).toBe(false);
    expect(canTransition("deposit_paid", "draft")).toBe(false);
    expect(canTransition("accepted", "draft")).toBe(false);
    expect(canTransition("lost", "deposit_paid")).toBe(false);
  });

  it("la tabla cubre todos los estados", () => {
    expect(Object.keys(TRANSITIONS).sort()).toEqual([...STATUSES].sort());
  });
});

describe("normalizeMime", () => {
  it("quita parámetros y pasa a minúsculas", () => {
    expect(normalizeMime({ type: "Audio/WebM;codecs=opus" })).toBe("audio/webm");
  });
  it("deduce de la extensión cuando el tipo viene vacío", () => {
    expect(normalizeMime({ type: "", name: "foto.JPG" })).toBe("image/jpeg");
    expect(normalizeMime({ type: "application/octet-stream", name: "nota.m4a" })).toBe("audio/mp4");
  });
});

describe("tipoDeImagen", () => {
  const de = (s: string) => imageType(Buffer.from(s, "latin1"));

  it("reconoce JPG, PNG, GIF y WebP por su firma", () => {
    expect(de("\xFF\xD8\xFF\xE0")).toBe("image/jpeg");
    expect(de("\x89PNG\r\n\x1A\n")).toBe("image/png");
    expect(de("GIF89a")).toBe("image/gif");
    expect(de("RIFF\x00\x00\x00\x00WEBP")).toBe("image/webp");
  });

  it("devuelve null para lo que no es imagen", () => {
    expect(de("no soy una foto")).toBeNull();
    expect(de("%PDF-1.7")).toBeNull();
    expect(de("RIFF\x00\x00\x00\x00WAVE")).toBeNull();
    expect(de("")).toBeNull();
  });
});

describe("parseQuoteForm", () => {
  it("acepta fotos, audio y nota válidos", () => {
    const r = parseQuoteForm(
      form([
        ["photos", file("a.jpg", "image/jpeg")],
        ["photos", file("b.png", "image/png")],
        ["audio", file("nota.webm", "audio/webm;codecs=opus")],
        ["note", "  azotea de 80 m2  "],
      ])
    );
    expect(r.photos).toHaveLength(2);
    expect(r.audio?.name).toBe("nota.webm");
    expect(r.note).toBe("azotea de 80 m2");
  });

  it("basta con solo una nota", () => {
    expect(parseQuoteForm(form([["note", "hola"]])).note).toBe("hola");
  });

  it("rechaza un formulario vacío (400)", () => {
    expectError(() => parseQuoteForm(form([])), 400, /al menos una foto/);
    expectError(() => parseQuoteForm(form([["note", "   "]])), 400);
  });

  it("ignora archivos de 0 bytes", () => {
    expectError(() => parseQuoteForm(form([["photos", file("a.jpg", "image/jpeg", 0)]])), 400, /al menos una foto/);
  });

  it("rechaza tipos de foto no válidos (400)", () => {
    expectError(() => parseQuoteForm(form([["photos", file("a.pdf", "application/pdf")]])), 400, /no es válida/);
    expectError(() => parseQuoteForm(form([["photos", file("a.svg", "image/svg+xml")]])), 400, /no es válida/);
    expectError(() => parseQuoteForm(form([["photos", file("a.exe", "")]])), 400, /no es válida/);
  });

  it("deduce el tipo de una foto sin MIME por su extensión", () => {
    const r = parseQuoteForm(form([["photos", file("a.png", "")]]));
    expect(r.photos).toHaveLength(1);
  });

  it("rechaza audio que no es audio (400)", () => {
    expectError(() => parseQuoteForm(form([["audio", file("n.txt", "text/plain")]])), 400, /formato de audio/);
  });

  it("rechaza fotos demasiado grandes (413)", () => {
    expectError(
      () => parseQuoteForm(form([["photos", file("a.jpg", "image/jpeg", MAX_PHOTO_BYTES + 1)]])),
      413,
      /pesa más de/
    );
  });

  it("rechaza audio demasiado grande (413)", () => {
    expectError(
      () => parseQuoteForm(form([["audio", file("n.webm", "audio/webm", MAX_AUDIO_BYTES + 1)]])),
      413,
      /pesa más de/
    );
  });

  it("rechaza más fotos del máximo (400)", () => {
    const many = Array.from({ length: MAX_PHOTOS + 1 }, (_, i) => ["photos", file(`${i}.jpg`, "image/jpeg")] as [string, File]);
    expectError(() => parseQuoteForm(form(many)), 400, /Máximo/);
  });

  it("rechaza notas demasiado largas (400)", () => {
    expectError(() => parseQuoteForm(form([["note", "x".repeat(MAX_NOTE_CHARS + 1)]])), 400, /caracteres/);
  });

  it("rechaza campos con el tipo equivocado (400)", () => {
    expectError(() => parseQuoteForm(form([["photos", "no-soy-archivo"]])), 400, /archivos/);
    expectError(() => parseQuoteForm(form([["audio", "no-soy-archivo"]])), 400, /archivo/);
    expectError(() => parseQuoteForm(form([["note", file("n.txt", "text/plain")]])), 400, /texto/);
  });
});

describe("completarDatosBodySchema", () => {
  const ok = (client: unknown) => completeDetailsBodySchema.safeParse({ client });
  const messageOf = (client: unknown) => {
    const r = ok(client);
    return r.success ? null : r.error.issues[0].message;
  };

  it("acepta nombre y teléfono, y normaliza el teléfono a 52 + 10 dígitos", () => {
    const r = ok({ name: "  Laura   Mendoza ", phone: "33 1234-5678" });
    expect(r.success && r.data.client).toEqual({ name: "Laura Mendoza", phone: "523312345678" });
  });

  it("acepta solo uno de los dos datos", () => {
    expect(ok({ name: "Laura" }).success).toBe(true);
    const r = ok({ phone: "3312345678" });
    expect(r.success && r.data.client).toEqual({ phone: "523312345678" });
  });

  it("acepta teléfonos con lada: 52 + 10 y el formato viejo 521 + 10", () => {
    const a = ok({ phone: "+52 33 1234 5678" });
    const b = ok({ phone: "52 1 33 1234 5678" });
    expect(a.success && a.data.client.phone).toBe("523312345678");
    expect(b.success && b.data.client.phone).toBe("523312345678");
  });

  it("rechaza teléfonos que no son de 10 dígitos", () => {
    for (const phone of ["", "123", "331234567", "33123456789", "abcdefghij", "1234567890123456"]) {
      expect(messageOf({ phone }), phone).toMatch(/10 dígitos/);
    }
  });

  it("rechaza nombres vacíos, de una letra o demasiado largos", () => {
    expect(messageOf({ name: "   " })).toMatch(/nombre del cliente/);
    expect(messageOf({ name: "A" })).toMatch(/nombre del cliente/);
    expect(messageOf({ name: "x".repeat(81) })).toMatch(/80 caracteres/);
  });

  it("exige al menos un dato y el tipo correcto", () => {
    expect(messageOf({})).toMatch(/al menos el nombre o el teléfono/);
    expect(messageOf(undefined)).toMatch(/datos del cliente/);
    expect(messageOf("Laura")).toMatch(/objeto/);
    expect(messageOf({ name: 5 })).toMatch(/texto/);
    expect(messageOf({ phone: 3312345678 })).toMatch(/texto/);
    expect(completeDetailsBodySchema.safeParse(null).success).toBe(false);
  });
});

describe("mensajes de error (zod 4)", () => {
  const firstItem = (r: { success: boolean; error?: { issues: { message: string }[] } }) => r.error?.issues[0]?.message;

  it("distingue el valor que falta del que llega con otro tipo", () => {
    expect(firstItem(postponeBodySchema.safeParse({}))).toBe("Falta cuántos días posponer.");
    expect(firstItem(postponeBodySchema.safeParse({ postponeDays: "3" }))).toBe("Los días deben ser un número.");
    expect(firstItem(postponeBodySchema.safeParse("x"))).toBe("El cuerpo debe ser un objeto JSON con el campo posponerDias.");
    expect(firstItem(requestCodeSchema.safeParse({}))).toBe("Escribe tu correo.");
  });

  it("anticipo: falta, tipo desconocido, campos de más y números fuera de rango", () => {
    expect(firstItem(depositBodySchema.safeParse({}))).toBe("Falta el anticipo.");
    expect(firstItem(depositBodySchema.safeParse({ deposit: { type: "otro", value: 1 } }))).toBe("El anticipo es un porcentaje o un monto.");
    expect(firstItem(depositBodySchema.safeParse({ deposit: { type: "amount", value: 10 }, total: 1 }))).toBe("Solo se manda el anticipo.");
    expect(firstItem(depositBodySchema.safeParse({ deposit: { type: "percent" } }))).toBe("Falta el porcentaje.");
    expect(firstItem(depositBodySchema.safeParse({ deposit: { type: "percent", value: 1.5 } }))).toBe("El porcentaje va sin decimales.");
    expect(firstItem(depositBodySchema.safeParse({ deposit: { type: "amount", value: Infinity } }))).toBe("El monto debe ser un número.");
    expect(depositBodySchema.parse({ deposit: { type: "amount", value: 10.005 } })).toEqual({ deposit: { type: "amount", value: 10.01 } });
  });
});
