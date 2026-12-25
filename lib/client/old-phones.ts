/**
 * What Coti uses and the older phones in `browserslist` do not have. Each function is added only if it is missing.
 * `instrumentation-client.ts` loads it before the page, so the rest of the code calls them as usual. Other
 * functions those phones lack are listed in `eslint.config.mjs`, which rejects them.
 * It cannot fill what Next's own files need (`globalThis`): they run first.
 */

/** Safari 15.4, Firefox 95. Same format and same randomness: the server only accepts a version 4 UUID. */
function randomUUID(): ReturnType<Crypto["randomUUID"]> {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Safari 16, Firefox 100. */
function timeout(ms: number): AbortSignal {
  const controller = new AbortController();
  setTimeout(() => controller.abort(), ms);
  return controller.signal;
}

/** Safari 15.4, Firefox 97. */
function throwIfAborted(this: AbortSignal) {
  if (this.aborted) throw new DOMException("The operation was aborted.", "AbortError");
}

function fill(target: object, name: string, value: unknown) {
  if (!(name in target)) Object.defineProperty(target, name, { value, configurable: true, writable: true });
}

fill(crypto, "randomUUID", randomUUID);
fill(AbortSignal, "timeout", timeout);
fill(AbortSignal.prototype, "throwIfAborted", throwIfAborted);
// Safari 14, Firefox 68. zod calls it once while loading, to describe 64-bit integers that Coti does not use; without
// it no price can be saved.
fill(globalThis, "BigInt", Number);
