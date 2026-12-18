import { z } from "zod";
import { mensajes } from "./zod-mensajes";

/** Validación de /entrar, compartida por el formulario y la API (sin Node). */

export const correoSchema = z
  .string(mensajes("Escribe tu correo."))
  .trim()
  .toLowerCase()
  .min(1, "Escribe tu correo.")
  .max(254, "Ese correo es demasiado largo.")
  .email("Revisa tu correo, por ejemplo nombre@gmail.com.");

export const pedirCodigoSchema = z.object({ correo: correoSchema });

export const entrarSchema = z.object({
  correo: correoSchema,
  codigo: z
    .string(mensajes("Escribe el código."))
    .transform((s) => s.replace(/\D/g, ""))
    .pipe(z.string().length(6, "El código lleva 6 números.")),
});
