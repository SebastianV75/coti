"use client";

import { PlusIcon } from "lucide-react";
import { lazySheet, useLazySheet } from "@/components/quote-actions/useLazySheet";
import { Button } from "@/components/ui/button";
import type { ClientExtra } from "@/lib/extras";
import type { Quote } from "@/lib/types";

const loadSheet = lazySheet(() => import("@/components/quote-actions/ChargeExtraSheet"));

export type ChargeableQuote = Pick<Quote, "id" | "folio" | "total" | "extrasTotal" | "deposit"> & {
  client: Pick<Quote["client"], "name" | "phone">;
  job: Pick<Quote["job"], "description">;
};

/** "Cobrar un extra", for work that appears once the quote is accepted. The sheet loads on demand. */
export default function ChargeExtra(props: {
  /** Whose unsaved extra is kept on this phone. */
  user: string;
  quote: ChargeableQuote;
  extras: readonly ClientExtra[];
  /** Without a phone it is saved, and its message is copied from the quote. */
  noPhone: boolean;
}) {
  const { SheetView, trigger, sheet } = useLazySheet(loadSheet);
  return (
    <>
      <Button {...trigger} variant="outline" size="lg" className="w-full">
        <PlusIcon data-icon="inline-start" />
        Cobrar un extra
      </Button>
      {SheetView && <SheetView {...sheet} {...props} />}
    </>
  );
}
