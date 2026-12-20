import { cleanText } from "./sanitize-read";

/**
 * The business's concepts, categories and details are written by whoever uses the app (in the public
 * demo, anyone) and go into the system prompt. They are treated as data: a single line,
 * no control characters or bidirectional marks, no < > (they cannot close <catalogo>
 * or open new tags) or backticks or braces, and with a length cap.
 */
export function promptText(value: unknown, max: number): string {
  const s = cleanText(value, max * 2).replace(/[<>`{}]/g, " ").replace(/\s+/g, " ").trim();
  return cleanText(s, max);
}
