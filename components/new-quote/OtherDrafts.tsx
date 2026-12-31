import { HistoryIcon } from "lucide-react";
import type { OtherDraft } from "@/components/new-quote/capture";
import ConfirmDiscard from "@/components/new-quote/ConfirmDiscard";
import { summary } from "@/components/new-quote/PendingQuotes";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

/** The drafts that are not in the form: another tab was capturing them. */
export default function OtherDrafts({
  drafts,
  canEdit,
  onEdit,
  onDiscard,
}: {
  drafts: OtherDraft[];
  /** The form is free: one of them can go to it. */
  canEdit: boolean;
  onEdit: (draft: OtherDraft) => void;
  onDiscard: (draft: OtherDraft) => void;
}) {
  if (drafts.length === 0) return null;
  return (
    <section aria-label="Otros borradores" className="flex flex-col gap-3">
      {drafts.map((draft) => (
        // If its tab saves something else, it is another notice: a confirmation already open would delete what was not seen.
        <Alert key={`${draft.slot} ${draft.ids.join()}`} role="status" className="animate-rise">
          <HistoryIcon />
          <AlertTitle>Tienes otro borrador guardado en este teléfono</AlertTitle>
          <AlertDescription className="col-start-2 flex min-w-0 flex-col gap-1">
            <span className="break-words text-foreground">{summary(draft)}</span>
            {!canEdit && <span>Podrás abrirlo cuando generes o borres lo que tienes abajo.</span>}
            <span className="mt-2 flex flex-wrap gap-2">
              {canEdit && (
                <Button type="button" variant="outline" size="sm" className="h-11" onClick={() => onEdit(draft)}>
                  Volver a editar
                </Button>
              )}
              <ConfirmDiscard
                title="¿Descartar este borrador?"
                text="Se borran sus fotos, su nota de voz y lo que escribiste."
                action="Descartar"
                onConfirm={() => onDiscard(draft)}
              >
                <Button type="button" variant={canEdit ? "ghost" : "outline"} size="sm" className="h-11">
                  Descartar
                </Button>
              </ConfirmDiscard>
            </span>
          </AlertDescription>
        </Alert>
      ))}
    </section>
  );
}
