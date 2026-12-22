"use client";

import { useEffect } from "react";
import { isOwnerPreview } from "@/lib/client/owner-preview";
import { VISIT_DWELL_MS } from "@/lib/quote-views";

/**
 * Tells the server that someone is looking at the quote. The browser does it, not the page render, so that
 * chat previews, prefetches and tabs left in the background do not count. Every return to the page is
 * sent: the server decides whether it is a new visit or the same one.
 */
export default function VisitBeacon({ id }: { id: string }) {
  useEffect(() => {
    if (isOwnerPreview(id)) return;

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
