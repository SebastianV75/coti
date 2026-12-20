/**
 * Reads the error message the API returns (`{ "error": "..." }`) to show it
 * to the person instead of a generic notice. Never throws: if the body is not JSON,
 * is empty or has no `error`, it returns `fallback`.
 */
export async function apiError(res: Response, fallback: string): Promise<string> {
  try {
    const data: unknown = await res.json();
    if (data && typeof data === "object" && "error" in data) {
      const msg = (data as { error: unknown }).error;
      if (typeof msg === "string" && msg.trim()) return msg.trim();
    }
  } catch {
    // Empty or non-JSON body: the generic notice is used.
  }
  return fallback;
}
