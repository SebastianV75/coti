/**
 * Runs in the browser before hydrating. Functions missing on older phones, "Atrás" on open sheets, analytics,
 * session recording and errors.
 */
import "@/lib/client/old-phones";
import "@/lib/client/back-closes";
import { setPostHogClient } from "@/lib/client/analytics";
import { cleanProperties, hideAttribute, noIds } from "@/lib/client/analytics-privacy";

// Set when building the image. Without a key (local development, tests) nothing is started.
const apiKey = process.env.NEXT_PUBLIC_POSTHOG_KEY;

if (apiKey) {
  // Separate from the first bundle: it weighs more than all of Coti's shared JS.
  setPostHogClient(
    import("posthog-js").then(({ default: posthog }) => {
      posthog.init(apiKey, {
        // Own proxy (next.config.ts): same origin, so the CSP does not change.
        api_host: "/ingest",
        // Coti does not use feature flags, and its request (/flags) carries the first visited URL
        // (with the quote id) without going through before_send.
        advanced_disable_feature_flags: true,
        ui_host: "https://us.posthog.com",
        defaults: "2026-05-30",
        capture_exceptions: true,
        // Automatic clicks go without text or attributes: they carry names, amounts and WhatsApp links.
        mask_all_text: true,
        mask_all_element_attributes: true,
        before_send: (event) =>
          event && {
            ...event,
            properties: cleanProperties(event.properties),
            $set: cleanProperties(event.$set),
            $set_once: cleanProperties(event.$set_once),
          },
        // Console, bodies, headers and canvas stay off even if they are enabled in the dashboard.
        enable_recording_console_log: false,
        session_recording: {
          maskAllInputs: true,
          // What is hidden is marked with the ph-mask class. Also, the tab title and the
          // Next page-change announcer repeat the client's name.
          maskTextClass: "ph-mask",
          maskTextSelector: "title, #__next-route-announcer__",
          maskAttributeFn: (name, value) => hideAttribute(name, value, window.location.origin),
          maskCapturedNetworkRequestFn: (httpRequest) => ({ ...httpRequest, name: httpRequest.name && noIds(httpRequest.name) }),
          recordHeaders: false,
          recordBody: false,
          captureJsonLd: false,
          captureCanvas: { recordCanvas: false },
        },
      });
      return posthog;
    })
  );
}
