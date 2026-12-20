import { PostHog, type EventMessage } from "posthog-node";

let posthogServer: PostHog | null = null;

/** Drizzle errors carry the query parameters: data of the business and its clients. */
export function noParams<T extends EventMessage | null>(event: T): T {
  const list = event?.properties?.$exception_list as { value?: unknown }[] | undefined;
  for (const e of list ?? []) {
    if (typeof e.value === "string") e.value = e.value.split("\nparams:")[0];
  }
  return event;
}

/** PostHog client for the server, or null if there is no key (the app keeps working). */
export function getPostHogServer(): PostHog | null {
  const apiKey = process.env.NEXT_PUBLIC_POSTHOG_KEY?.trim();
  if (!apiKey) return null;
  posthogServer ??= new PostHog(apiKey, {
    host: "https://us.i.posthog.com",
    flushAt: 1,
    flushInterval: 0,
    requestTimeout: 2000,
    fetchRetryCount: 0,
    // Uncaught exceptions and rejected promises; only in the Node.js runtime.
    enableExceptionAutocapture: process.env.NEXT_RUNTIME === "nodejs",
    beforeSend: noParams,
  });
  return posthogServer;
}
