"use client";

import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { money2 } from "@/lib/format";
import { reminderMessage, type ReminderQuote } from "@/lib/follow-up";
import { DIALOG_CLOSE_MS } from "@/lib/client/motion";
import { useRefresh } from "@/lib/client/refresh";
import { changeStatus, paymentLink, useOrigin } from "@/lib/client/send";
import { waLink } from "@/lib/whatsapp";

/**
 * The dashboard's shortcuts to what is done most often with a quote, without opening it: the
 * WhatsApp reminder (reply or deposit) and marking the deposit as received. They are visible
 * buttons, never a hidden gesture, and marking the deposit asks first because it cannot be undone.
 */

type ButtonProps = Pick<React.ComponentProps<typeof Button>, "variant" | "size" | "className" | "children">;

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

/** "Ya recibí el anticipo", with the same question the quote screen asks. */
export function MarkDepositButton({
  quote,
  label,
  ...button
}: ButtonProps & { quote: { id: string; folio: string; deposit: number; client: { name: string } }; label?: string }) {
  const refresh = useRefresh();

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
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button aria-label={label} title={label} {...button} />
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>¿Ya recibiste {money2(quote.deposit)}?</AlertDialogTitle>
          <AlertDialogDescription>
            Revisa el depósito de {quote.client.name} ({quote.folio}) en tu banco antes de marcarlo. Después ya no se puede cambiar.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Todavía no</AlertDialogCancel>
          <AlertDialogAction onClick={() => setTimeout(() => void confirm(), DIALOG_CLOSE_MS)}>
            Sí, ya lo recibí
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
