"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import type ConfirmDialogContent from "@/components/ConfirmDialogContent";
import { Button } from "@/components/ui/button";
import { money2 } from "@/lib/format";
import { reminderMessage, type ReminderQuote } from "@/lib/follow-up";
import { useRefresh } from "@/lib/client/refresh";
import { changeStatus, paymentLink, useOrigin } from "@/lib/client/send";
import { waLink } from "@/lib/whatsapp";

/**
 * The dashboard's shortcuts to what is done most often with a quote, without opening it: the
 * WhatsApp reminder (reply or deposit) and marking the deposit as received. They are visible
 * buttons, never a hidden gesture, and marking the deposit asks first because it cannot be undone.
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
  ...button
}: ButtonProps & { quote: ReminderQuote & { id: string; client: { phone: string } }; label?: string }) {
  const href = waLink(quote.client.phone, reminderMessage(quote, paymentLink(useOrigin(), quote.id)));
  return (
    <Button asChild {...button}>
      <a href={href} target="_blank" rel="noreferrer" aria-label={label} title={label}>
        {button.children}
      </a>
    </Button>
  );
}

/** "Ya recibí el anticipo", with the same question the quote screen asks. Dialog loads on demand. */
export function MarkDepositButton({
  quote,
  label,
  ...button
}: ButtonProps & { quote: { id: string; folio: string; deposit: number; client: { name: string } }; label?: string }) {
  const refresh = useRefresh();
  const [open, setOpen] = useState(false);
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
    const r = await changeStatus(quote.id, "deposit_paid");
    if (r.ok) {
      toast.success("Anticipo confirmado", { description: `${quote.client.name}: el trabajo quedó apartado.` });
      refresh();
    } else {
      toast.error(r.title, { description: r.detail });
    }
  }

  return (
    <>
      <Button
        ref={triggerRef}
        type="button"
        aria-label={label}
        title={label}
        aria-haspopup="dialog"
        onPointerEnter={preload}
        onFocus={preload}
        onClick={() => void openDialog()}
        {...button}
      />
      {Dialog && (
        <Dialog
          open={open}
          onOpenChange={setOpen}
          title={`¿Ya recibiste ${money2(quote.deposit)}?`}
          text={`Revisa el depósito de ${quote.client.name} (${quote.folio}) en tu banco antes de marcarlo. Después ya no se puede cambiar.`}
          cancel="Todavía no"
          action="Sí, ya lo recibí"
          onConfirm={() => void confirm()}
          onCloseFocus={() => triggerRef.current?.focus()}
        />
      )}
    </>
  );
}
