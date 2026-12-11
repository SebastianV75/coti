import { createHash } from "crypto";

/** Cambia con cada arranque del servidor: un despliegue con otro diseño de PDF no sirve copias viejas. */
const BOOT = Date.now().toString(36);

/** ETag fuerte del contenido: mismo contenido, mismo ETag. */
export function contentEtag(value: unknown): string {
  return `"${BOOT}-${createHash("sha1").update(JSON.stringify(value)).digest("base64url").slice(0, 22)}"`;
}

/** ¿Alguno de los ETag de If-None-Match coincide? Compara de forma débil, como pide HTTP para GET. */
export function etagMatches(header: string | null, etag: string): boolean {
  if (!header) return false;
  return header.split(",").some((t) => {
    const v = t.trim().replace(/^W\//, "");
    return v === "*" || v === etag;
  });
}
