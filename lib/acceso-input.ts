import { z } from "zod";

/** Validación de /entrar, compartida por el formulario y la API (sin Node). */

export const correoSchema = z
  .string({ required_error: "Escribe tu correo.", invalid_type_error: "Escribe tu correo." })
  .trim()
  .toLowerCase()
  .min(1, "Escribe tu correo.")
  .max(254, "Ese correo es demasiado largo.")
  .email("Revisa tu correo, por ejemplo nombre@gmail.com.");

export const pedirCodigoSchema = z.object({ correo: correoSchema });

export const entrarSchema = z.object({
  correo: correoSchema,
  codigo: z
    .string({ required_error: "Escribe el código.", invalid_type_error: "Escribe el código." })
    .transform((s) => s.replace(/\D/g, ""))
    .pipe(z.string().length(6, "El código lleva 6 números.")),
});
