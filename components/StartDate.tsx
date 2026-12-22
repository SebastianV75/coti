"use client";

import { lazySheet, useLazySheet } from "@/components/quote-actions/useLazySheet";
import { Button } from "@/components/ui/button";
import type { Quote } from "@/lib/types";

const loadSheet = lazySheet(() => import("@/components/StartDateSheet"));

/** Sets or changes the day the job starts. The sheet loads on demand. */
export default function StartDate({
  quote,
  ...button
}: { quote: Pick<Quote, "id" | "startsOn"> } & Pick<React.ComponentProps<typeof Button>, "variant" | "size" | "className" | "children" | "disabled">) {
  const { SheetView, trigger, sheet } = useLazySheet(loadSheet);
  return (
    <>
      <Button {...trigger} {...button} />
      {SheetView && <SheetView {...sheet} quote={quote} />}
    </>
  );
}
