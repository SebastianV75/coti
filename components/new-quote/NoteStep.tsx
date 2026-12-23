import { StepNumber } from "@/components/new-quote/StepNumber";
import { Card, CardContent } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";

/** Limit of the written note; the server trims whatever goes past this (lib/schemas.ts). */
const NOTE_MAX = 2000;

export default function NoteStep({ note, onNote }: { note: string; onNote: (note: string) => void }) {
  return (
    <Card>
      <CardContent>
        <Field>
          <label htmlFor="written-note" className="type-heading flex items-center gap-2.5 text-foreground">
            <StepNumber n={3} done={note.trim().length > 3} />
            <span className="min-w-0">
              Nota escrita <span className="font-normal text-muted-foreground">(si prefieres escribir)</span>
            </span>
          </label>
          <Textarea
            id="written-note"
            value={note}
            onChange={(e) => onNote(e.target.value)}
            rows={3}
            maxLength={NOTE_MAX}
            aria-describedby={note.length > NOTE_MAX * 0.8 ? "note-counter" : undefined}
            placeholder="Ej. El cliente es Roberto, su cel es 33 1677 2210 y quiere que sea para el viernes."
            className="resize-none"
          />
          {/* Only appears near the limit: almost nobody writes that much. */}
          {note.length > NOTE_MAX * 0.8 && (
            <p id="note-counter" className="type-micro tnum text-right text-muted-foreground">
              {note.length.toLocaleString("es-MX")} de {NOTE_MAX.toLocaleString("es-MX")} caracteres
            </p>
          )}
        </Field>
      </CardContent>
    </Card>
  );
}
