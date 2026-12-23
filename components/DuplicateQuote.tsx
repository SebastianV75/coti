"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CopyPlusIcon } from "lucide-react";
import BusyLabel from "@/components/BusyLabel";
import { Button } from "@/components/ui/button";
import { track } from "@/lib/client/analytics";
import { duplicateQuote, OFFLINE_ERROR } from "@/lib/client/api";
import { useRefresh } from "@/lib/client/refresh";
import { leftOutOfCopy } from "@/lib/duplicate-quote";
import type { Quote } from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * The same key until it works: if the signal drops after saving, trying again finds that copy. It lives outside the
 * component because on phones the button is gone once the "Más acciones" sheet closes.
 */
const keys = new Map<Quote["id"], string>();

/** Makes a new draft from this quote and opens it: what is missing there is whose it is. */
export default function DuplicateQuote({ id, className }: { id: Quote["id"]; className?: string }) {
  const router = useRouter();
  const refresh = useRefresh();
  const [busy, setBusy] = useState(false);
  const button = useRef<HTMLButtonElement>(null);

  async function duplicate() {
    setBusy(true);
    const key = keys.get(id) ?? crypto.randomUUID();
    keys.set(id, key);
    // With a slow network they may start writing here meanwhile: leaving the page would lose it.
    let wrote = false;
    // Entering a field counts too: picking a previous client fills in the form without typing.
    const onField = (e: Event) => {
      if (e.target instanceof Element && e.target.matches("input, textarea")) wrote = true;
    };
    document.addEventListener("input", onField);
    document.addEventListener("focusin", onField);
    const r = await duplicateQuote(id, key);
    document.removeEventListener("input", onField);
    document.removeEventListener("focusin", onField);
    if (r.ok && r.data) {
      keys.delete(id);
      track("quote_duplicated");
      const copy = r.data.quote;
      const left = leftOutOfCopy(copy);
      const open = () => router.push(`/cotizacion/${copy.id}`);
      // Hidden, or gone with the "Más acciones" sheet: they moved on to something else.
      const writing = wrote || !button.current?.offsetParent;
      toast.success(`Creaste la ${copy.folio}`, {
        description: ["Es un borrador con tus precios de hoy.", left && `${left}.`].filter(Boolean).join(" "),
        ...(writing ? { duration: 15_000, action: { label: "Abrir", onClick: open } } : {}),
      });
      if (writing) setBusy(false);
      else open();
      // The dashboard kept in memory does not have it yet.
      refresh();
      return;
    }
    if (!r.ok && r.offline) toast.error(OFFLINE_ERROR.title, { description: OFFLINE_ERROR.detail });
    else toast.error("No se pudo duplicar", { description: r.ok ? "Inténtalo otra vez." : r.error });
    setBusy(false);
  }

  return (
    <Button ref={button} variant="outline" className={cn("h-11", className)} disabled={busy} aria-busy={busy} onClick={() => void duplicate()}>
      <BusyLabel busy={busy} busyText="Duplicando…">
        <CopyPlusIcon data-icon="inline-start" />
        Duplicar
      </BusyLabel>
    </Button>
  );
}
