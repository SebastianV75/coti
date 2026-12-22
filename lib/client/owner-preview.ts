import { OWNER_PREVIEW } from "@/lib/quote-views";

const key = (id: string) => `coti:vista:${id}`;
/** In case the browser does not allow storage: it lasts as long as the page. */
const seen = new Set<string>();

/**
 * Whether this tab was opened by the owner with "Vista del cliente": what is done in it is not the client's. The
 * mark leaves the address, so that a link copied from the bar works as the client's, and stays in the tab for reloads.
 */
export function isOwnerPreview(id: string): boolean {
  const url = new URL(window.location.href);
  if (url.searchParams.has(OWNER_PREVIEW)) {
    seen.add(id);
    try {
      sessionStorage.setItem(key(id), "1");
    } catch {}
    url.searchParams.delete(OWNER_PREVIEW);
    window.history.replaceState(null, "", url);
  }
  if (seen.has(id)) return true;
  try {
    return sessionStorage.getItem(key(id)) !== null;
  } catch {
    return false;
  }
}
