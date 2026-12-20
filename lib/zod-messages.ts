/**
 * Mensajes de un esquema para la opción `error` de zod 4 (sustituye a `required_error`,
 * `invalid_type_error` y `.strict(mensaje)` de zod 3): `falta` si no llegó el valor,
 * `sobra` si un objeto estricto trae campos de más y `tipo` para lo demás.
 * Sin dependencias de Node: lo usan también los formularios.
 */
export const messages = (type: string | undefined, absent = type, extra = type) => ({
  error: (iss: { code?: string; input?: unknown }) =>
    iss.code === "unrecognized_keys" ? extra : iss.input === undefined ? absent : type,
});
