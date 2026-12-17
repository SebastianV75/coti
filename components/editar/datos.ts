import { MIN_DESCRIPCION_CHARS, normalizarNombre, normalizarTelefono } from "@/lib/cliente";
import { telefonoMx } from "@/lib/format";
import type { Quote } from "@/lib/types";

/* Los datos del cliente y del trabajo que se pueden corregir, como texto de formulario. */

export type Campo = "nombre" | "telefono" | "direccion" | "descripcion" | "cuando" | "notas";
export const CAMPOS: readonly Campo[] = ["nombre", "telefono", "direccion", "descripcion", "cuando", "notas"];
export const DEL_CLIENTE: readonly Campo[] = ["nombre", "telefono", "direccion"];

export const datosDe = ({ cliente, trabajo }: Pick<Quote, "cliente" | "trabajo">): Record<Campo, string> => ({
  nombre: cliente.nombre,
  telefono: cliente.telefono ? telefonoMx(cliente.telefono) : "",
  direccion: cliente.direccion ?? "",
  descripcion: trabajo.descripcion,
  cuando: trabajo.cuando ?? "",
  notas: trabajo.notas ?? "",
});

/** Lo que el servidor también revisa, dicho junto al campo. */
export function errorDe(campo: Campo, valor: string): string | null {
  if (campo === "nombre" && normalizarNombre(valor).length < 2) return "Escribe el nombre del cliente.";
  if (campo === "telefono" && !normalizarTelefono(valor)) return "Escribe el teléfono a 10 dígitos, por ejemplo 33 1234 5678.";
  if (campo === "descripcion" && valor.trim().length < MIN_DESCRIPCION_CHARS) return "Escribe qué trabajo es.";
  return null;
}
