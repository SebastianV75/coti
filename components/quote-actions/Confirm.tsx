"use client";

import { DIALOG_CLOSE_MS } from "@/lib/client/motion";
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

/** Asks before anything that cannot be undone. `children` is the button that opens it. */
export default function Confirm({
  title,
  text,
  cancel,
  action,
  destructive = false,
  onConfirm,
  children,
}: {
  title: string;
  text: string;
  cancel: string;
  action: string;
  destructive?: boolean;
  onConfirm: () => void;
  children: React.ReactNode;
}) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>{children}</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{text}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{cancel}</AlertDialogCancel>
          {/* The change shows immediately and removes this button from the screen: it waits for the dialog to close. */}
          <AlertDialogAction
            variant={destructive ? "destructive" : "default"}
            onClick={() => setTimeout(onConfirm, DIALOG_CLOSE_MS)}
          >
            {action}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
