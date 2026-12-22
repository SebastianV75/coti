"use client";

import { lazySheet, useLazySheet } from "@/components/quote-actions/useLazySheet";
import { Button } from "@/components/ui/button";
import type { Quote } from "@/lib/types";

const loadSheet = lazySheet(() => import("@/components/AdjustTotalSheet"));

export type AdjustableQuote = Pick<Quote, "id" | "status" | "subtotal" | "total" | "discountRule" | "depositRule">;

/** What the job costs and is sold for before any discount, counting only the line items with a cost. Owner only. */
export type JobCosts = { cost: number; sale: number; noCost: number };

/** Leaves the quote at an agreed figure or takes a discount off it. The sheet loads on demand. */
export default function AdjustTotal(props: { quote: AdjustableQuote; version: string; costs: JobCosts | null }) {
  const { SheetView, trigger, sheet } = useLazySheet(loadSheet);
  return (
    <>
      <Button {...trigger} variant="outline" className="h-11 self-start">
        {props.quote.discountRule ? "Cambiar descuento" : "Ajustar total"}
      </Button>
      {SheetView && <SheetView {...sheet} {...props} />}
    </>
  );
}
