/**
 * Mensajes de un esquema para la opción `error` de zod 4 (sustituye a `required_error`,
 * `invalid_type_error` y `.strict(mensaje)` de zod 3): `falta` si no llegó el valor,
 * `sobra` si un objeto estricto trae campos de más y `tipo` para lo demás.
 * Sin dependencias de Node: lo usan también los formularios.
 */
export const mensajes = (tipo: string | undefined, falta = tipo, sobra = tipo) => ({
  error: (iss: { code?: string; input?: unknown }) =>
    iss.code === "unrecognized_keys" ? sobra : iss.input === undefined ? falta : tipo,
});
