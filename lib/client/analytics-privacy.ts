/**
 * What is removed before sending something to PostHog from the browser. No DOM dependencies:
 * tested in tests/unit/analytics.test.ts.
 */

// A quote's id opens its public link (/pagar/<id>): it does not leave Coti.
const ROUTE_WITH_ID = /(\/(?:cotizacion|pagar|quotes)\/)[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

export const noIds = (text: string) => text.replace(ROUTE_WITH_ID, "$1:id");

// Any loose UUID (data-id, key, id of an element): in Coti it is almost always a quote's.
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

/** Attributes that repeat on-screen text (concept names, totals in the meta labels). */
const WITH_TEXT = new Set(["aria-label", "aria-description", "title", "alt", "content", "download"]);
const WITH_URL = new Set(["href", "src", "action", "xlink:href"]);

/**
 * For the recording, which hides text but not attributes. Links leaving Coti (WhatsApp,
 * email, phone) carry the number and the message with the amounts: they are covered entirely.
 */
export function hideAttribute(name: string, value: string, origin: string): string {
  if (WITH_TEXT.has(name)) return "*";
  if (!WITH_URL.has(name)) return value.replace(UUID, ":id");
  try {
    return new URL(value, origin).origin === origin ? noIds(value) : "*";
  } catch {
    return "*";
  }
}

/** Removes the page title (it carries the client's name) and the ids from any URL. */
export function cleanProperties<T>(value: T): T {
  if (typeof value === "string") return noIds(value) as T;
  if (Array.isArray(value)) return value.map(cleanProperties) as T;
  if (!value || Object.getPrototypeOf(value) !== Object.prototype) return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !/title$/i.test(key))
      // Heatmaps use the URL as the key.
      .map(([key, v]) => [noIds(key), key === "$snapshot_data" ? clearRecording(v) : cleanProperties(v)])
  ) as T;
}

/**
 * The recording already comes hidden, but its uncompressed events carry the raw URL: the meta
 * (`data.href`) and the SDK's own events. The compressed ones (`cv`) are the already hidden DOM.
 */
function clearRecording<T>(events: T): T {
  if (!Array.isArray(events)) return events;
  return events.map((e) => (e && typeof e === "object" && !("cv" in e) ? cleanProperties(e) : e)) as T;
}
