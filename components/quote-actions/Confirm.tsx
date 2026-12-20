"use client";

import { cloneElement, isValidElement, useRef, useState } from "react";
import { toast } from "sonner";
import type ConfirmDialogContent from "@/components/ConfirmDialogContent";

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

type TriggerProps = {
  onClick?: React.MouseEventHandler<HTMLElement>;
  onPointerEnter?: React.PointerEventHandler<HTMLElement>;
  onFocus?: React.FocusEventHandler<HTMLElement>;
  "aria-haspopup"?: "dialog";
};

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
  children: React.ReactElement<TriggerProps>;
}) {
  const [open, setOpen] = useState(false);
  const [Dialog, setDialog] = useState<typeof ConfirmDialogContent | null>(null);
  const triggerRef = useRef<HTMLElement | null>(null);

  const preload = () => {
    if (!Dialog) void loadDialog().then((Comp) => setDialog(() => Comp), () => {});
  };

  async function openDialog(el: HTMLElement) {
    triggerRef.current = el;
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

  const trigger = isValidElement<TriggerProps>(children)
    ? cloneElement(children, {
        "aria-haspopup": "dialog",
        onPointerEnter: (e) => {
          children.props.onPointerEnter?.(e);
          preload();
        },
        onFocus: (e) => {
          children.props.onFocus?.(e);
          preload();
        },
        onClick: (e) => {
          children.props.onClick?.(e);
          if (!e.defaultPrevented) void openDialog(e.currentTarget);
        },
      })
    : children;

  return (
    <>
      {trigger}
      {Dialog && (
        <Dialog
          open={open}
          onOpenChange={setOpen}
          title={title}
          text={text}
          cancel={cancel}
          action={action}
          destructive={destructive}
          onConfirm={onConfirm}
          onCloseFocus={() => triggerRef.current?.focus()}
        />
      )}
    </>
  );
}
