import { createHash } from "crypto";

/** Changes on every server start: a deployment with a different PDF design does not serve old copies. */
const BOOT = Date.now().toString(36);

/** Strong ETag of the content: same content, same ETag. */
export function contentEtag(value: unknown): string {
  return `"${BOOT}-${createHash("sha1").update(JSON.stringify(value)).digest("base64url").slice(0, 22)}"`;
}

/** Does any of the If-None-Match ETags match? Compares weakly, as HTTP requires for GET. */
export function etagMatches(header: string | null, etag: string): boolean {
  if (!header) return false;
  return header.split(",").some((t) => {
    const v = t.trim().replace(/^W\//, "");
    return v === "*" || v === etag;
  });
}
