"use client";

import { useEffect, useRef } from "react";
import { VISIT_DWELL_MS, VISIT_WINDOW_MS } from "@/lib/quote-views";

/** The owner's "Vista del cliente" link carries it: on an iPhone the installed app and Safari do not share the session. */
const OWNER_PREVIEW = "vista";

/**
 * Tells the server that someone is looking at the quote. The browser does it, not the page render, so that
 * chat previews, prefetches and tabs left in the background do not count. The server decides whether
 * it is a new visit; here it is only sent again when there is something new to say.
 */
export default function VisitBeacon({ id }: { id: string }) {
  const ownerPreview = useRef(false);

  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.has(OWNER_PREVIEW)) {
      ownerPreview.current = true;
      // Copied from the address bar, the link has to work as the client's.
      url.searchParams.delete(OWNER_PREVIEW);
      window.history.replaceState(null, "", url);
    }
    if (ownerPreview.current) return;

    let timer: ReturnType<typeof setTimeout> | undefined;
    let sentAt = 0;
    const send = async () => {
      sentAt = Date.now();
      const saved = await fetch(`/api/pagar/${id}/visita`, { method: "POST", keepalive: true }).then(
        (r) => r.ok,
        () => false
      );
      // No signal: it is tried again when it returns or when the person comes back to the page.
      if (!saved) sentAt = 0;
    };
    const watch = () => {
      clearTimeout(timer);
      if (document.visibilityState !== "visible" || Date.now() - sentAt < VISIT_WINDOW_MS) return;
      timer = setTimeout(() => void send(), VISIT_DWELL_MS);
    };
    watch();
    document.addEventListener("visibilitychange", watch);
    window.addEventListener("pageshow", watch);
    window.addEventListener("online", watch);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", watch);
      window.removeEventListener("pageshow", watch);
      window.removeEventListener("online", watch);
    };
  }, [id]);

  return null;
}
