"use client";

import { useEffect, useRef } from "react";
import { VISIT_DWELL_MS } from "@/lib/quote-views";

/** The owner's "Vista del cliente" link carries it: on an iPhone the installed app and Safari do not share the session. */
const OWNER_PREVIEW = "vista";

/**
 * Tells the server that someone is looking at the quote. The browser does it, not the page render, so that
 * chat previews, prefetches and tabs left in the background do not count. Every return to the page is
 * sent: the server decides whether it is a new visit or the same one.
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
    // No signal: it is tried again when it returns or when the person comes back to the page.
    const send = () => fetch(`/api/pagar/${id}/visita`, { method: "POST", keepalive: true }).catch(() => undefined);
    const watch = () => {
      clearTimeout(timer);
      if (document.visibilityState !== "visible") return;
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
