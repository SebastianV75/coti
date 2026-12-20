import { StepNumber } from "@/components/nueva/Paso";
import { Card, CardContent } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";

/** Límite de la nota escrita; el servidor recorta lo que pase de aquí (lib/schemas.ts). */
const NOTE_MAX = 2000;

export default function NoteStep({ note, onNote }: { note: string; onNote: (note: string) => void }) {
  return (
    <Card>
      <CardContent>
        <Field>
          <label htmlFor="nota-escrita" className="type-heading text-foreground">
            <StepNumber n={3} done={note.trim().length > 3} />
            Nota escrita <span className="font-normal text-muted-foreground">(opcional)</span>
          </label>
          <Textarea
            id="nota-escrita"
            value={note}
            onChange={(e) => onNote(e.target.value)}
            rows={3}
            maxLength={NOTE_MAX}
            aria-describedby={note.length > NOTE_MAX * 0.8 ? "nota-contador" : undefined}
            placeholder="Ej. El cliente es Roberto, su cel es 33 1677 2210 y quiere que sea para el viernes."
            className="resize-none"
          />
          {/* Solo aparece cerca del límite: casi nadie escribe tanto. */}
          {note.length > NOTE_MAX * 0.8 && (
            <p id="nota-contador" className="type-micro tnum text-right text-muted-foreground">
              {note.length.toLocaleString("es-MX")} de {NOTE_MAX.toLocaleString("es-MX")} caracteres
            </p>
          )}
        </Field>
      </CardContent>
    </Card>
  );
}
