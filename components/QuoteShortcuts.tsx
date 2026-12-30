"use client";

import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import type ConfirmDialogContent from "@/components/ConfirmDialogContent";
import BusyLabel from "@/components/BusyLabel";
import ExternalLink from "@/components/ExternalLink";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { money2 } from "@/lib/format";
import { beforeClosing } from "@/lib/extras";
import { balanceOf } from "@/lib/job-progress";
import type { Quote } from "@/lib/types";
import { reminderMessage, type ReminderQuote } from "@/lib/follow-up";
import { useRefresh } from "@/lib/client/refresh";
import { changeStatus, paymentLink, useOrigin } from "@/lib/client/send";
import { balanceReceived } from "@/components/quote-actions/balance-received";
import { waLink } from "@/lib/whatsapp";

/**
 * The dashboard's shortcuts to what is done most often with a quote, without opening it: the
 * WhatsApp reminder (reply, deposit or balance) and marking the money as received. They are visible
 * buttons, never a hidden gesture, and marking money asks first.
 */

type ButtonProps = Pick<React.ComponentProps<typeof Button>, "variant" | "size" | "className" | "children">;

let dialogPromise: Promise<typeof ConfirmDialogContent> | null = null;
function loadDialog() {
  return (dialogPromise ??= import("@/components/ConfirmDialogContent").then(
    (m) => m.default,
    (err) => {
      dialogPromise = null;
      throw err;
    }
  ));
}

/** WhatsApp with the follow-up message of the quote's status; the same text as the quote screen. */
export function ReminderButton({
  quote,
  label,
  icon,
  children,
  ...button
}: ButtonProps & {
  quote: ReminderQuote & { id: string; client: { phone: string } };
  icon: React.ReactNode;
  label?: string;
}) {
  const origin = useOrigin();
  const href = origin ? waLink(quote.client.phone, reminderMessage(quote, paymentLink(origin, quote.id))) : undefined;
  return (
    <Button asChild {...button}>
      <ExternalLink href={href} icon={icon} aria-label={label} title={label}>
        {children}
      </ExternalLink>
    </Button>
  );
}

/** "Ya recibí el anticipo" or, once the job is finished, "Ya recibí el saldo", with the same question the quote screen asks. Dialog loads on demand. `label` is for an icon-only button; `name`, whose money it is, for one with text among several. */
export function MarkPaidButton({
  quote,
  label,
  name,
  children,
  ...button
}: ButtonProps & { quote: Pick<Quote, "id" | "folio" | "status" | "total" | "extrasTotal" | "deposit"> & { client: { name: string }; pendingExtras?: number[] }; label?: string; name?: string }) {
  const refresh = useRefresh();
  const isBalance = quote.status === "finished";
  const unanswered = isBalance ? beforeClosing(quote.pendingExtras) : "";
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  // Busy until the page is read again: before that the button would offer the same deposit twice.
  const [refreshing, startRefresh] = useTransition();
  const busy = saving || refreshing;
  const [Dialog, setDialog] = useState<typeof ConfirmDialogContent | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const preload = () => {
    if (!Dialog) void loadDialog().then((Comp) => setDialog(() => Comp), () => {});
  };

  async function openDialog() {
    if (Dialog) {
      setOpen(true);
      return;
    }
    try {
      const Comp = await loadDialog();
      setDialog(() => Comp);
      setOpen(true);
    } catch {
      toast.error("Sin conexión", { description: "Revisa tu internet e inténtalo otra vez." });
    }
  }

  async function confirm() {
    setSaving(true);
    const r = await (isBalance ? balanceReceived(quote.id, balanceOf(quote)) : changeStatus(quote.id, "deposit_paid"));
    setSaving(false);
    if (r.ok) {
      toast.success(isBalance ? "Saldo confirmado" : "Anticipo confirmado", {
        description: `${quote.client.name || quote.folio}: el trabajo quedó ${isBalance ? "pagado" : "apartado"}.`,
      });
      startRefresh(refresh);
    } else {
      toast.error(r.title, { description: r.detail });
      // The balance may be another one: the next question has to ask about that.
      if (isBalance) startRefresh(refresh);
    }
  }

  return (
    <>
      <Button
        ref={triggerRef}
        type="button"
        aria-label={label ?? (name && `Ya recibí ${isBalance ? "el saldo" : "el anticipo"} de ${name}`)}
        title={label}
        aria-haspopup="dialog"
        onPointerEnter={preload}
        onFocus={preload}
        onClick={() => void openDialog()}
        disabled={busy}
        aria-busy={busy}
        {...button}
      >
        {/* With `label` it is an icon-only button: there is no room for the text. */}
        {label ? busy ? <Spinner /> : children : <BusyLabel busy={busy}>{children}</BusyLabel>}
      </Button>
      {Dialog && (
        <Dialog
          open={open}
          onOpenChange={setOpen}
          title={`¿Ya recibiste ${money2(isBalance ? balanceOf(quote) : quote.deposit)}?`}
          text={`Revisa el depósito de ${quote.client.name || "tu cliente"} (${quote.folio}) en tu banco antes de marcarlo.${unanswered} Si te equivocas, lo puedes corregir.`}
          cancel="Todavía no"
          action="Sí, ya lo recibí"
          onConfirm={() => void confirm()}
          onCloseFocus={() => triggerRef.current?.focus()}
        />
      )}
    </>
  );
}
