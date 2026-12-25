"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { buzz } from "@/lib/client/motion";
import { useRefresh } from "@/lib/client/refresh";
import { deleteQuote, OFFLINE_ERROR, patchQuote } from "@/lib/client/api";
import { changeStatus, notMarkedAsSent } from "@/lib/client/send";
import { balanceOf, statusBefore, statusOnFinish } from "@/lib/job-progress";
import type { Quote, QuoteStatus } from "@/lib/types";
import { balanceReceived } from "./balance-received";

/**
 * Status, what is being saved and the mutations of the quote actions card: change status (optimistic, with
 * rollback), renew and erase. `actionsRef` goes on the container whose focus moves on to the next action.
 */
export function useQuoteMutations(quote: Quote) {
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

  const [pending, setPending] = useState<"change" | "renew" | "erase" | null>(null);
  // Renewing stays busy until the page is read again: before that the button would offer it twice.
  const [refreshing, startRefresh] = useTransition();
  // The highlighter is only drawn when the status changes here, not on page open.
  const initialStatus = useRef(quote.status);

  // On a status change, the tapped button disappears: focus moves to the next action, once it can be tapped.
  const actionsRef = useRef<HTMLDivElement>(null);
  const focusNext = useRef(false);
  useEffect(() => {
    if (!focusNext.current || pending) return;
    focusNext.current = false;
    // While it saved, focus was moved somewhere else: it stays there.
    const at = document.activeElement;
    if (at && at !== document.body && !actionsRef.current?.contains(at) && !at.closest("[role=alertdialog]")) return;
    // On phones, part of the actions are not in the bar.
    const next = actionsRef.current?.querySelectorAll<HTMLElement>("a[href], button:not([disabled])") ?? [];
    Array.from(next).find((el) => el.getClientRects().length > 0)?.focus();
  }, [status, pending]);

  async function change(next: QuoteStatus) {
    // It is checked before disabling the button, which releases focus when disabled.
    // Only if focus was on these actions (sending by WhatsApp opens another tab).
    // The ones confirmed in a dialog stay out of this block and also disappear.
    const hadFocus =
      next === "lost" ||
      next === "deposit_paid" || next === "finished" || next === "closed" || (actionsRef.current?.contains(document.activeElement) ?? false);
    // The next step shows up immediately; if the server does not save it, it is reverted and a notice is shown.
    const before = status;
    setPending("change");
    focusNext.current = hadFocus;
    setStatus(next === "finished" ? statusOnFinish(quote) : next);
    const r = await (next === "closed" ? balanceReceived(quote.id, balanceOf(quote)) : changeStatus(quote.id, next));
    if (r.ok) {
      // The changes that move money: a buzz on top of "Qué sigue", which already says it.
      if (next === "accepted" || next === "deposit_paid" || next === "closed") buzz();
      refresh();
    } else {
      focusNext.current = hadFocus;
      setStatus(before);
      if (before === "draft" && next === "sent") notMarkedAsSent(r, () => void change("sent"));
      else toast.error(r.title, { description: r.detail });
      // The balance may be another one: the next question has to ask about that.
      if (next === "closed") refresh();
    }
    setPending(null);
  }

  /** Corrects the current step: the server only does it if this is still the status. */
  async function undo() {
    const step = status;
    const before = statusBefore({ ...quote, status });
    if (!before) return;
    setPending("change");
    focusNext.current = true;
    setStatus(before);
    const r = await patchQuote(quote.id, { undo: step });
    if (r.ok) {
      toast.success("Corregido", { description: "Quedó en el historial." });
      refresh();
    } else {
      setStatus(step);
      if (r.offline) toast.error(OFFLINE_ERROR.title, { description: OFFLINE_ERROR.detail });
      else toast.error("No se pudo corregir", { description: r.error });
    }
    setPending(null);
  }

  async function renew() {
    setPending("renew");
    const r = await patchQuote(quote.id, { renew: true });
    if (r.ok) {
      toast.success("Renovaste la cotización", { description: "Ya puedes mandarle el seguimiento." });
      startRefresh(refresh);
    } else if (r.offline) {
      toast.error(OFFLINE_ERROR.title, { description: OFFLINE_ERROR.detail });
    } else {
      toast.error("No se pudo renovar", { description: r.error });
    }
    setPending(null);
  }

  async function erase() {
    setPending("erase");
    const r = await deleteQuote(quote.id);
    if (r.ok) {
      toast.success(`Borraste la cotización ${quote.folio}.`);
      router.replace("/");
      refresh();
      return;
    }
    if (r.offline) toast.error(OFFLINE_ERROR.title, { description: OFFLINE_ERROR.detail });
    else toast.error("No se pudo borrar", { description: r.error });
    setPending(null);
  }

  return {
    status,
    busy: pending !== null || refreshing,
    renewing: pending === "renew" || refreshing,
    erasing: pending === "erase",
    initialStatus,
    actionsRef,
    change,
    undo,
    renew,
    erase,
  };
}
