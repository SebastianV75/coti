"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { buzz } from "@/lib/client/motion";
import { useRefresh } from "@/lib/client/refresh";
import { deleteQuote, OFFLINE_ERROR, patchQuote } from "@/lib/client/api";
import { changeStatus } from "@/lib/client/send";
import type { Quote, QuoteStatus } from "@/lib/types";

/**
 * Status, busy flag and the mutations of the quote actions card: change status (optimistic, with
 * rollback), renew and erase. `actionsRef` goes on the container whose focus moves on to the next action.
 */
export function useQuoteMutations(quote: Pick<Quote, "id" | "folio" | "status">) {
  const router = useRouter();
  const refresh = useRefresh();
  const [status, setStatus] = useState<QuoteStatus>(quote.status);
  // What changes on the server (the client accepts from their link) arrives here on refresh;
  // Navigation refreshes on returning to the app.
  const [serverStatus, setServerStatus] = useState(quote.status);
  if (quote.status !== serverStatus) {
    setServerStatus(quote.status);
    setStatus(quote.status);
  }

  const [busy, setBusy] = useState(false);
  // The highlighter is only drawn when the status changes here, not on page open.
  const initialStatus = useRef(quote.status);

  // On a status change, the tapped button disappears: focus moves to the next action.
  const actionsRef = useRef<HTMLDivElement>(null);
  const focusNext = useRef(false);
  useEffect(() => {
    if (!focusNext.current) return;
    focusNext.current = false;
    actionsRef.current?.querySelector<HTMLElement>("a[href], button:not([disabled])")?.focus();
  }, [status]);

  async function change(next: QuoteStatus) {
    // It is checked before disabling the button, which releases focus when disabled.
    // Only if focus was on these actions (sending by WhatsApp opens another tab).
    // The ones confirmed in a dialog stay out of this block and also disappear.
    const hadFocus =
      next === "lost" ||
      next === "deposit_paid" || (actionsRef.current?.contains(document.activeElement) ?? false);
    // The next step shows up immediately; if the server does not save it, it is reverted and a notice is shown.
    const before = status;
    setBusy(true);
    focusNext.current = hadFocus;
    setStatus(next);
    const r = await changeStatus(quote.id, next);
    if (r.ok) {
      // The two changes that move money: a buzz on top of "Qué sigue", which already says it.
      if (next === "accepted" || next === "deposit_paid") buzz();
      refresh();
    } else {
      focusNext.current = hadFocus;
      setStatus(before);
      toast.error(r.title, { description: r.detail });
    }
    setBusy(false);
  }

  async function renew() {
    setBusy(true);
    const r = await patchQuote(quote.id, { renew: true });
    if (r.ok) {
      toast.success("Renovaste la cotización", { description: "Ya puedes mandarle el seguimiento." });
      refresh();
    } else if (r.offline) {
      toast.error(OFFLINE_ERROR.title, { description: OFFLINE_ERROR.detail });
    } else {
      toast.error("No se pudo renovar", { description: r.error });
    }
    setBusy(false);
  }

  async function erase() {
    setBusy(true);
    const r = await deleteQuote(quote.id);
    if (r.ok) {
      toast.success(`Borraste la cotización ${quote.folio}.`);
      router.replace("/");
      refresh();
      return;
    }
    if (r.offline) toast.error(OFFLINE_ERROR.title, { description: OFFLINE_ERROR.detail });
    else toast.error("No se pudo borrar", { description: r.error });
    setBusy(false);
  }

  return { status, busy, initialStatus, actionsRef, change, renew, erase };
}
