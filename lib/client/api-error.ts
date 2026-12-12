/**
 * Lee el mensaje de error que devuelve la API (`{ "error": "..." }`) para mostrárselo
 * a la persona en vez de un aviso genérico. Nunca lanza: si el cuerpo no es JSON,
 * viene vacío o no trae `error`, devuelve `fallback`.
 */
export async function apiError(res: Response, fallback: string): Promise<string> {
  try {
    const data: unknown = await res.json();
    if (data && typeof data === "object" && "error" in data) {
      const msg = (data as { error: unknown }).error;
      if (typeof msg === "string" && msg.trim()) return msg.trim();
    }
  } catch {
    // Cuerpo vacío o no JSON: se usa el aviso genérico.
  }
  return fallback;
}
