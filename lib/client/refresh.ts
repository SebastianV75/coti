"use client";

import { useRouter } from "next/navigation";
import { useCallback } from "react";
import { prefetch } from "@/lib/client/prefetch";

/** How long the re-read page takes to come back, before prefetching the others again. */
const AFTER_MS = 1000;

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
