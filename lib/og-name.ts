/** What the image fonts can draw, except ©, ® and µ, which are treated as emoji or as another alphabet. */
const DRAWABLE = /[\x20-\x7e\u00a1-\u00a8\u00aa-\u00ac\u00af-\u00b4\u00b6-\u00ff–—‘’“”•…€]/;

/**
 * A name written by someone, only with what the image fonts can draw. For an emoji or another alphabet ImageResponse
 * asks a server outside for the drawing, and if it does not answer the link is left without an image.
 */
export function ogName(name: string): string {
  const clean = Array.from(name.normalize("NFC"), (c) => (DRAWABLE.test(c) ? c : /\s/.test(c) ? " " : c.normalize("NFD")[0]))
    .filter((c) => DRAWABLE.test(c))
    .join("")
    .replace(/\s+/g, " ")
    .trim();
  return /[\p{L}\p{Nd}]/u.test(clean) ? clean : "";
}
