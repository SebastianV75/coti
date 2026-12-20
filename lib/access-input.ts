import { z } from "zod";
import { messages } from "./zod-messages";

/** Validation of /entrar, shared by the form and the API (no Node). */

export const emailSchema = z
  .string(messages("Escribe tu correo."))
  .trim()
  .toLowerCase()
  .min(1, "Escribe tu correo.")
  .max(254, "Ese correo es demasiado largo.")
  .email("Revisa tu correo, por ejemplo nombre@gmail.com.");

export const requestCodeSchema = z.object({ email: emailSchema });

export const signInSchema = z.object({
  email: emailSchema,
  code: z
    .string(messages("Escribe el código."))
    .transform((s) => s.replace(/\D/g, ""))
    .pipe(z.string().length(6, "El código lleva 6 números.")),
});
