"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useLayoutEffect } from "react";
import ScreenSkeleton from "@/components/ScreenSkeleton";
import { direction, EASE_OUT, reducedMotion, TABS } from "@/lib/client/motion";
import { useRefresh } from "@/lib/client/refresh";
import { skeletonWasSeen } from "@/lib/client/pending";
import { saveData, timingFree, request, prefetch, PREFETCH_TTL_S } from "@/lib/client/prefetch";

const SECTIONS = [...TABS, "/nueva"];

/** Screens where something is being filled in: new server content can wait until they leave. */
const CAPTURE = ["/nueva", "/precios", "/negocio"];
let refreshOnLeave = false;

/**
 * If `router.refresh()` cannot reach the server, Next reloads the whole page and, with no signal,
 * replaces it with the browser error. That is why it checks first.
 */
const hasServer = () =>
  fetch("/api/health", { cache: "no-store", signal: AbortSignal.timeout(5000) }).then(
    (r) => r.ok,
    () => false
  );

/** Last page seen. It lives outside the component because each page mounts its own bar. */
let prevValue: string | null = null;
/** Arrived by back or forward: the phone already does its own animation. */
let byHistory = false;
if (typeof window !== "undefined") window.addEventListener("popstate", () => (byHistory = true));

/**
 * What makes the page change fluid, mounted in the top bar:
 * - it gets the other sections ready as soon as this one finishes painting, and renews them when
 *   they expire and the person keeps tapping the screen, or when the signal returns;
 * - on returning to the app it rereads the page and forgets the preloaded ones: the client may have accepted
 *   in the meantime;
 * - it shows the shape of the tapped page if it takes long to arrive;
 * - it slides the new content a few pixels toward where it is navigating. The first load is not animated,
 *   nor is the page that replaces its own skeleton: it would go blank again.
 */
export default function Navigation() {
  const route = usePathname();
  const router = useRouter();
  const refresh = useRefresh();

  useEffect(() => {
    if (refreshOnLeave && !CAPTURE.includes(route)) {
      refreshOnLeave = false;
      refresh();
    }
    const onReturn = async () => {
      if (document.visibilityState !== "visible") return;
      // Opening the camera or the gallery is also leaving and coming back: the page is not touched there.
      if (CAPTURE.includes(route)) refreshOnLeave = true;
      else if (await hasServer()) refresh();
    };
    document.addEventListener("visibilitychange", onReturn);
    return () => document.removeEventListener("visibilitychange", onReturn);
  }, [route, refresh]);

  useEffect(() => {
    if (saveData()) return;
    let lastPrefetch = Date.now();
    // The ones that are still current are not requested again.
    const prefetchPages = () => {
      lastPrefetch = Date.now();
      for (const s of SECTIONS) if (s !== route) request(router, s);
    };
    const cancel = timingFree(prefetchPages);
    prefetch.renew = prefetchPages;
    const onTap = () => {
      if (Date.now() - lastPrefetch > PREFETCH_TTL_S * 1000) prefetchPages();
    };
    document.addEventListener("pointerdown", onTap, { passive: true });
    window.addEventListener("online", prefetchPages);
    return () => {
      cancel();
      if (prefetch.renew === prefetchPages) prefetch.renew = null;
      document.removeEventListener("pointerdown", onTap);
      window.removeEventListener("online", prefetchPages);
    };
  }, [route, router]);

  useLayoutEffect(() => {
    const from = prevValue;
    const history = byHistory;
    prevValue = route;
    byHistory = false;
    if (from === null || from === route || history) return;
    const content = document.getElementById("contenido");
    if (!content) return;
    if (skeletonWasSeen(route)) {
      // On desktop the entrance is CSS (screen-enter in globals.css).
      for (const animation of content.getAnimations?.() ?? []) animation.finish();
      return;
    }
    // Desktop: that same CSS entrance is enough; the two together moved the page diagonally.
    if (window.matchMedia("(width >= 80rem) and (prefers-reduced-motion: no-preference)").matches) return;
    content.animate?.({ opacity: [0, 1] }, { duration: 160, easing: EASE_OUT });
    if (reducedMotion()) return;
    // The blocks are moved and not <main>: they fit in their 16 px margin and the page does not widen on phones.
    for (const block of content.children) {
      block.animate?.({ translate: [`${14 * direction(from, route)}px 0`, "0 0"] }, { duration: 200, easing: EASE_OUT });
    }
  }, [route]);

  return <ScreenSkeleton />;
}
