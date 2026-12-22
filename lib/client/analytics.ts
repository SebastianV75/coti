import type { CaptureOptions, PostHog } from "posthog-js";

/**
 * The funnel events and who triggers them. posthog-js is downloaded separately and only with a key
 * (instrumentation-client.ts); what is requested before waits in a queue, and without a key nothing happens.
 * The content of quotes or data about people is never sent: only counts, statuses
 * and error types.
 */

export type Event =
  | "quote_generated"
  | "quote_generation_failed"
  | "quote_link_copied"
  | "quote_shared"
  | "quote_duplicated"
  | "quote_status_changed"
  | "onboarding_completed";

let client: Promise<PostHog> | undefined;

export function setPostHogClient(loading: Promise<PostHog>) {
  client = loading;
}

/** PostHog failing or not loading is never noticed in the app. */
function withPostHog(action: (posthog: PostHog) => void) {
  void client?.then(action).catch(() => {});
}

export function track(event: Event, properties?: Record<string, unknown>, options?: CaptureOptions) {
  withPostHog((posthog) => posthog.capture(event, properties, options));
}

/** Only the user id: no email or name. */
export function identify(userId: string) {
  withPostHog((posthog) => {
    if (posthog.get_distinct_id() === userId) return;
    // Another account in the same browser (the session expired without "Cerrar sesión"): do not mix them.
    if (posthog.get_property("$user_state") === "identified") posthog.reset();
    posthog.identify(userId);
  });
}

export function forgetUser() {
  withPostHog((posthog) => posthog.reset());
}

/** Type of failure on generating, by HTTP code. No code: there was no connection. */
export function errorType(status?: number): string {
  if (status === undefined) return "network";
  if (status === 401) return "session";
  if (status === 413) return "too_large";
  if (status === 429) return "rate_limit";
  if (status === 503) return "unavailable";
  if (status >= 500) return "server";
  // A 200 that does not carry the quote.
  return status < 400 ? "bad_response" : "request";
}
