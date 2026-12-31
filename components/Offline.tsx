"use client";

import { useEffect, useSyncExternalStore } from "react";
import { usePathname, useRouter } from "next/navigation";
import { CloudUploadIcon, TriangleAlertIcon, WifiOffIcon } from "lucide-react";
import { toast } from "sonner";
import AppLink from "@/components/AppLink";
import Container from "@/components/Container";
import { getPhotosLeftOutNotice, isDraftUnsaved, subscribeDraftUnsaved } from "@/components/new-quote/capture";
import { readFinished } from "@/components/new-quote/unfinished";
import { getNonePending, getPending, getUnsaved, openOutbox, subscribePending } from "@/lib/client/outbox";
import { useRefresh } from "@/lib/client/refresh";
import { money2 } from "@/lib/format";

function subscribe(notify: () => void) {
  window.addEventListener("online", notify);
  window.addEventListener("offline", notify);
  return () => {
    window.removeEventListener("online", notify);
    window.removeEventListener("offline", notify);
  };
}

/**
 * Strip under the bar when the phone loses signal (rooftops, basements, bare job sites) or there are quotes left to
 * send. It says what happens to what is being filled in, so nobody closes the screen and loses it.
 * Being on every screen, it also starts the outbox of the business and announces the quotes that finish on their own.
 * On the server a connection is assumed: that way nothing changes on hydration.
 */
export default function Offline({ business }: { business?: string }) {
  const online = useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true
  );
  const pending = useSyncExternalStore(subscribePending, getPending, getNonePending);
  const unsaved = useSyncExternalStore(subscribePending, getUnsaved, getNonePending);
  const draftUnsaved = useSyncExternalStore(subscribeDraftUnsaved, isDraftUnsaved, () => false);
  const photosLeftOut = useSyncExternalStore(subscribeDraftUnsaved, getPhotosLeftOutNotice, () => null);
  const capturing = usePathname() === "/nueva";
  const router = useRouter();
  const refresh = useRefresh();

  useEffect(() => {
    if (!business) return;
    // Whatever page is opened next: signing out from it asks about the draft, and has to see it as it was left.
    void readFinished(business).catch(() => {});
    void openOutbox(business, (quote) => {
      refresh();
      const client = quote.client.name || "Cliente sin nombre";
      // Without any concept there is no amount yet: it says what is missing instead of announcing $0.00.
      const empty = quote.items.length === 0;
      toast.success(empty ? "Tu cotización necesita conceptos" : "Tu cotización está lista", {
        description: empty ? `${client} · Agrégalos para mandarla` : `${client} · ${money2(quote.total)}`,
        action: { label: "Ver", onClick: () => router.push(`/cotizacion/${quote.id}`) },
        // Sonner stops the clock while the app is in the background.
        duration: 15_000,
        classNames: { description: "!text-inverse-foreground/80", actionButton: "!h-11 !px-4 !text-sm" },
      });
    });
  }, [business, refresh, router]);

  const count = business ? pending.length : 0;
  const quotes = count === 1 ? "1 cotización" : `${count} cotizaciones`;
  // On /nueva each one already has its notice, with what can be done.
  const showPending = count > 0 && !capturing;
  const atRisk = !business
    ? null
    : capturing
      ? // Also the ones with a notice: on phones it is hidden while another quote is being put together, and once it is ready.
        unsaved.length > 0 && `Este teléfono no dejó guardar ${unsaved.length === 1 ? "la cotización" : "las cotizaciones"}: no cierres Coti.`
      : draftUnsaved
        ? "Este teléfono no dejó guardar el borrador. No cierres Coti hasta generar la cotización."
        : unsaved.length > 0 && `Este teléfono no dejó ${count === 1 ? "guardarla" : "guardar todo"}: no cierres Coti.`;
  // On /nueva it goes with the photos.
  const toTell = [atRisk, business && !capturing && photosLeftOut].filter(Boolean).join(" ");
  const sending = pending.some((p) => p.sending);
  // The ones the server turned down do not go out on their own.
  const toReview = pending.some((p) => p.failure && !p.failure.retryAt);
  return (
    <div role="status" aria-live="polite">
      {(!online || showPending || toTell) && (
        <div className="animate-fade-in border-t bg-warning-soft text-warning">
          <Container className="type-body-sm flex items-center gap-2 py-2">
            {toTell ? (
              <TriangleAlertIcon aria-hidden className="size-4 shrink-0" />
            ) : online ? (
              <CloudUploadIcon aria-hidden className="size-4 shrink-0" />
            ) : (
              <WifiOffIcon aria-hidden className="size-4 shrink-0" />
            )}
            <span className="min-w-0 flex-1">
              {!online && <b className="font-semibold">Sin señal. </b>}
              {showPending
                ? online
                  ? sending
                    ? `Armando ${quotes}…`
                    : `Tienes ${quotes} por mandar.`
                  : toReview
                    ? `Tienes ${quotes} por mandar.`
                    : `Tienes ${quotes} por mandar: ${count === 1 ? "sale sola" : "salen solas"} cuando vuelva.`
                : !toTell &&
                  (capturing ? "Captura y genera: se manda sola cuando vuelva." : "Lo que llenes sigue aquí; guárdalo cuando vuelva.")}
              {showPending && toTell && " "}
              {toTell && <span className="ph-mask">{toTell}</span>}
            </span>
            {!capturing && (showPending || toTell) && (
              <AppLink href="/nueva" className="hit-44 inline-flex min-h-6 shrink-0 items-center font-semibold underline underline-offset-3">
                Revisar
              </AppLink>
            )}
          </Container>
        </div>
      )}
    </div>
  );
}
