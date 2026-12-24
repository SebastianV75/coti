"use client";

import { useRouter } from "next/navigation";
import { useCallback } from "react";
import { prefetch } from "@/lib/client/prefetch";

/** How long the re-read page takes to come back, before prefetching the others again. */
const AFTER_MS = 1000;

/**
 * If `router.refresh()` cannot reach the server, Next reloads the whole page and, with no signal,
 * replaces it with the browser error. That is why it checks first.
 */
export const hasServer = () =>
  fetch("/api/health", { cache: "no-store", signal: AbortSignal.timeout(5000) }).then(
    (r) => r.ok,
    () => false
  );

/**
 * Reads the page again after changing data. Every action that saves something calls it:
 * it also empties the prefetched pages, which would otherwise show the previous data.
 */
export function useRefresh(): () => void {
  const router = useRouter();
  return useCallback(() => {
    router.refresh();
    setTimeout(() => prefetch.renew?.(), AFTER_MS);
  }, [router]);
}
