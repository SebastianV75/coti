"use client";

import { lazySheet, useLazySheet } from "@/components/quote-actions/useLazySheet";
import { Button } from "@/components/ui/button";
import type { Quote } from "@/lib/types";

const loadSheet = lazySheet(() => import("@/components/ChangeDepositSheet"));

/** Changes a quote's deposit: a percentage of the total or a fixed amount. The sheet loads on demand. */
export default function ChangeDeposit({
  quote,
  cost,
  paymentTerms,
  variant = "ghost-muted",
}: {
  quote: Pick<Quote, "id" | "status" | "total" | "depositRule">;
  /** What the job costs the business; null if the cost of any line item is missing. */
  cost: number | null;
  paymentTerms: string;
  variant?: React.ComponentProps<typeof Button>["variant"];
}) {
  const { SheetView, trigger, sheet } = useLazySheet(loadSheet);
  return (
    <>
      <Button {...trigger} variant={variant} className="h-11 self-start">
        Cambiar anticipo
      </Button>
      {SheetView && <SheetView {...sheet} quote={quote} cost={cost} paymentTerms={paymentTerms} />}
    </>
  );
}
