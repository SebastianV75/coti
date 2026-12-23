"use client";

import { useRef } from "react";
import { Trash2Icon } from "lucide-react";
import ConceptForm from "@/components/prices/ConceptForm";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { ConceptInput } from "@/lib/catalog-input";
import type { PriceEntry } from "@/lib/types";

/** One concept of the list: its price and cost with the profit live, and deleting it. Loaded on demand. */
export default function EditConceptSheet({
  open,
  onOpenChange,
  onClosed,
  concept,
  categories,
  saving,
  send,
  onBusy,
  onError,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Once it is gone. `erase` if it closed to ask about deleting: two dialogs are never on top of each other. */
  onClosed: (next: "erase" | null) => void;
  concept: PriceEntry;
  categories: string[];
  /** Its changes are on their way: deleting waits, so the two never cross. */
  saving: boolean;
  send: (details: ConceptInput) => Promise<string | null>;
  onBusy: (busy: boolean) => void;
  onError: (message: string) => void;
}) {
  const next = useRef<"erase" | null>(null);
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        aria-describedby={undefined}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          onClosed(next.current);
          next.current = null;
        }}
      >
        <SheetHeader>
          <SheetTitle className="break-words">{concept.concept}</SheetTitle>
        </SheetHeader>
        <ConceptForm
          name={`Editar ${concept.concept}`}
          initial={concept}
          categories={categories}
          buttonText="Guardar cambios"
          send={send}
          onCancel={() => onOpenChange(false)}
          onBusy={onBusy}
          onError={onError}
        />
        <Button
          type="button"
          variant="destructive-ghost"
          className="-mt-2 h-11"
          aria-haspopup="dialog"
          disabled={saving}
          onClick={() => {
            next.current = "erase";
            onOpenChange(false);
          }}
        >
          <Trash2Icon data-icon="inline-start" aria-hidden />
          Borrar concepto
        </Button>
      </SheetContent>
    </Sheet>
  );
}
