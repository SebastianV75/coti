/**
 * Messages of a schema for zod 4's `error` option (replaces `required_error`,
 * `invalid_type_error` and `.strict(message)` from zod 3): `absent` if the value did not arrive,
 * `extra` if a strict object has extra fields and `type` for everything else.
 * No Node dependencies: forms use it too.
 */
export const messages = (type: string | undefined, absent = type, extra = type) => ({
  error: (iss: { code?: string; input?: unknown }) =>
    iss.code === "unrecognized_keys" ? extra : iss.input === undefined ? absent : type,
});
