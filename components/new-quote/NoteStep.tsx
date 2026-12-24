import { useLayoutEffect, useRef } from "react";
import { Field } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

/** Limit of the written note; the server rejects whatever goes past this (lib/schemas.ts). */
const NOTE_MAX = 2000;

export default function NoteStep({ note, onNote }: { note: string; onNote: (note: string) => void }) {
  const field = useRef<HTMLTextAreaElement>(null);
  // What was written before React was ready is in the field but not in the state: without this, the next render erases it.
  // Without the mark of the script in app/layout.tsx, the browser put it there from another visit: it may already be a
  // quote, or belong to another account.
  useLayoutEffect(() => {
    const element = field.current!;
    if (element.dataset.earlyNote === "written") onNote(element.value);
    else if (element.value !== note) element.value = note;
    element.dataset.earlyNote = "off";
    // With "off", Chrome on Android asks the keyboard for no word suggestions. The browser decides whether to put old
    // text back with the attribute of the HTML, so that one stays "off".
    element.autocomplete = "on";
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <Field>
      <Label htmlFor="written-note">O escríbelo</Label>
      <Textarea
        ref={field}
        id="written-note"
        data-early-note=""
        suppressHydrationWarning
        autoComplete="off"
        value={note}
        onChange={(e) => onNote(e.target.value)}
        rows={3}
        maxLength={NOTE_MAX}
        aria-describedby={note.length > NOTE_MAX * 0.8 ? "note-counter" : undefined}
        placeholder="Ej. Azotea de 62 m² para Rosa, cel 33 1677 2210, esta semana."
        className="resize-none"
      />
      {/* Only appears near the limit: almost nobody writes that much. */}
      {note.length > NOTE_MAX * 0.8 && (
        <p id="note-counter" className="type-micro tnum text-right text-muted-foreground">
          {note.length.toLocaleString("es-MX")} de {NOTE_MAX.toLocaleString("es-MX")} caracteres
        </p>
      )}
    </Field>
  );
}
