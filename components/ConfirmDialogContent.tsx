"use client";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { DIALOG_CLOSE_MS } from "@/lib/client/motion";

export type ConfirmDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  text: string;
  cancel: string;
  action: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCloseFocus?: () => void;
};

/**
 * Confirmation dialog loaded on demand so routes without an open dialog do not pay
 * ~15 kB gzip of Radix AlertDialog / FocusScope / RemoveScroll on initial load.
 */
export default function ConfirmDialogContent({
  open,
  onOpenChange,
  title,
  text,
  cancel,
  action,
  destructive = false,
  onConfirm,
  onCloseFocus,
}: ConfirmDialogProps) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent
        onCloseAutoFocus={
          onCloseFocus
            ? (e) => {
                e.preventDefault();
                onCloseFocus();
              }
            : undefined
        }
      >
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{text}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{cancel}</AlertDialogCancel>
          {/* Waits for the dialog to close so the removed trigger or row does not jump behind it. */}
          <AlertDialogAction
            variant={destructive ? "destructive" : "default"}
            // While it closes it can still be tapped: a second tap must not confirm twice.
            onClick={() => open && setTimeout(onConfirm, DIALOG_CLOSE_MS)}
          >
            {action}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
