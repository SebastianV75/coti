"use client";

import { useRef, useState, type ComponentType } from "react";
import { toast } from "sonner";

/** Keeps the download so that every sheet of a kind shares it; a failed one is tried again. */
export function lazySheet<P>(load: () => Promise<{ default: ComponentType<P> }>): () => Promise<ComponentType<P>> {
  let promise: Promise<ComponentType<P>> | null = null;
  return () =>
    (promise ??= load().then(
      (m) => m.default,
      (err) => {
        promise = null;
        throw err;
      }
    ));
}

/** A sheet whose code loads on demand, with the button that opens it: focus goes back to it on close. */
export function useLazySheet<P>(load: () => Promise<ComponentType<P>>) {
  const [open, setOpen] = useState(false);
  const [SheetView, setSheetView] = useState<ComponentType<P> | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const preload = () => {
    if (!SheetView) void load().then((Comp) => setSheetView(() => Comp), () => {});
  };

  async function openSheet() {
    try {
      const Comp = SheetView ?? (await load());
      setSheetView(() => Comp);
      // On phones the notices sit where the sheet has its buttons.
      toast.dismiss();
      setOpen(true);
    } catch {
      toast.error("Sin conexión", { description: "Revisa tu internet e inténtalo otra vez." });
    }
  }

  return {
    SheetView,
    trigger: {
      ref: triggerRef,
      type: "button" as const,
      "aria-haspopup": "dialog" as const,
      onPointerEnter: preload,
      onFocus: preload,
      onClick: () => void openSheet(),
    },
    sheet: { open, onOpenChange: setOpen, onCloseFocus: () => triggerRef.current?.focus() },
  };
}
