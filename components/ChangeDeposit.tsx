"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import type ChangeDepositSheet from "@/components/ChangeDepositSheet";
import { Button } from "@/components/ui/button";
import type { Quote } from "@/lib/types";

let sheetPromise: Promise<typeof ChangeDepositSheet> | null = null;
function loadSheet() {
  return (sheetPromise ??= import("@/components/ChangeDepositSheet").then(
    (m) => m.default,
    (err) => {
      sheetPromise = null;
      throw err;
    }
  ));
}

/** Changes a quote's deposit: a percentage of the total or a fixed amount. The sheet loads on demand. */
export default function ChangeDeposit({
  quote,
  cost,
  paymentTerms,
}: {
  quote: Pick<Quote, "id" | "status" | "total" | "depositRule">;
  /** What the job costs the business; null if the cost of any line item is missing. */
  cost: number | null;
  paymentTerms: string;
}) {
  const [open, setOpen] = useState(false);
  const [SheetView, setSheetView] = useState<typeof ChangeDepositSheet | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const preload = () => {
    if (!SheetView) void loadSheet().then((Comp) => setSheetView(() => Comp), () => {});
  };

  async function openSheet() {
    if (SheetView) {
      setOpen(true);
      return;
    }
    try {
      const Comp = await loadSheet();
      setSheetView(() => Comp);
      setOpen(true);
    } catch {
      toast.error("Sin conexión", { description: "Revisa tu internet e inténtalo otra vez." });
    }
  }

  return (
    <>
      <Button
        ref={triggerRef}
        type="button"
        variant="ghost-muted"
        className="h-11 self-start"
        aria-haspopup="dialog"
        onPointerEnter={preload}
        onFocus={preload}
        onClick={() => void openSheet()}
      >
        Cambiar anticipo
      </Button>
      {SheetView && (
        <SheetView
          open={open}
          onOpenChange={setOpen}
          onCloseFocus={() => triggerRef.current?.focus()}
          quote={quote}
          cost={cost}
          paymentTerms={paymentTerms}
        />
      )}
    </>
  );
}
