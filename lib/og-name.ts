/**
 * A name written by someone, only with what these fonts can draw. For an emoji or another alphabet ImageResponse asks
 * a server outside for the drawing, and if it does not answer the link is left without an image.
 */
export function ogName(name: string): string {
  const clean = name.normalize("NFC").replace(/[^\p{Script=Latin}\p{Nd}\p{P}\p{Zs}$+°]/gu, "").replace(/\s+/g, " ").trim();
  return /[\p{L}\p{Nd}]/u.test(clean) ? clean : "";
}
