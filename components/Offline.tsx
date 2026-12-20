"use client";

import { useSyncExternalStore } from "react";
import { WifiOffIcon } from "lucide-react";
import Container from "@/components/Container";

function subscribe(notify: () => void) {
  window.addEventListener("online", notify);
  window.addEventListener("offline", notify);
  return () => {
    window.removeEventListener("online", notify);
    window.removeEventListener("offline", notify);
  };
}

/**
 * Strip under the bar when the phone loses signal (rooftops, basements, bare job sites).
 * It says what happens to what is being filled in, so nobody closes the screen and loses it.
 * On the server a connection is assumed: that way nothing changes on hydration.
 */
export default function Offline() {
  const online = useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true
  );
  return (
    <div role="status" aria-live="polite">
      {!online && (
        <div className="animate-fade-in border-t-[1.5px] border-dashed border-cut bg-warning-soft text-warning">
          <Container className="type-body-sm flex items-center gap-2 py-2">
            <WifiOffIcon aria-hidden className="size-4 shrink-0" />
            <span>
              <b className="font-semibold">Sin señal.</b> Lo que llenes sigue aquí; guárdalo cuando vuelva.
            </span>
          </Container>
        </div>
      )}
    </div>
  );
}
