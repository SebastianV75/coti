import { useSyncExternalStore } from "react";
import { CloudUploadIcon, TriangleAlertIcon } from "lucide-react";
import { keepKey, returnToDraft, type Draft } from "@/components/new-quote/capture";
import { skipVoiceOf } from "@/components/new-quote/useGenerate";
import ConfirmDiscard from "@/components/new-quote/ConfirmDiscard";
import { deliver, deliverWithoutVoice, discard, flush, getNonePending, getPending, subscribePending, type Pending } from "@/lib/client/outbox";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";

/** "2 fotos · voz de 16 s · “Pintar la sala…”", to tell one from another. */
export function summary({ photos, audio, seconds, note, withoutVoice }: Draft & Pick<Pending, "withoutVoice">): string {
  const parts: string[] = [];
  if (photos.length) parts.push(`${photos.length} ${photos.length === 1 ? "foto" : "fotos"}`);
  if (audio && !withoutVoice) parts.push(`voz de ${Math.max(seconds, 1)} s`);
  if (note) parts.push(`“${note.length > 60 ? `${note.slice(0, 60).trimEnd()}…` : note}”`);
  return parts.join(" · ");
}

async function retry(key: string, attempt = deliver) {
  // With signal for one, the others go out too.
  if ((await attempt(key)).type === "ready") void flush();
}

/** The quotes that were left without signal: what happens to each one and how to send it now. */
export default function PendingQuotes({
  canEdit,
  onEdit,
  ref,
}: {
  /** The form is free: something that the server did not accept can go back to it. */
  canEdit: boolean;
  onEdit: (draft: Draft) => void;
  ref: React.Ref<HTMLDivElement>;
}) {
  const pending = useSyncExternalStore(subscribePending, getPending, getNonePending);
  if (pending.length === 0) return null;
  return (
    <section ref={ref} tabIndex={-1} aria-label="Cotizaciones por mandar" className="flex flex-col gap-3 outline-none">
      {pending.map((item) => {
        const { key, sending, unsaved } = item;
        // What passes on its own is still waiting, not failed.
        const passing = item.failure?.retryAt !== undefined;
        const failure = passing ? undefined : item.failure;
        return (
          <Alert key={key} variant={failure ? "destructive" : "warning"} className="animate-rise">
            {failure ? <TriangleAlertIcon /> : <CloudUploadIcon />}
            <AlertTitle>{sending ? "Armando tu cotización…" : failure ? "No se pudo armar" : "Pendiente de mandar"}</AlertTitle>
            <AlertDescription className="col-start-2 flex min-w-0 flex-col gap-1">
              <span className="break-words text-foreground">{summary(item)}</span>
              {failure ? (
                <span>{failure.message}</span>
              ) : (
                !sending && (
                  <span>
                    {passing
                      ? `${item.failure?.message} Se vuelve a mandar sola; ya puedes capturar otra.`
                      : "No hubo conexión con Coti. Se manda sola cuando vuelva la señal; ya puedes capturar otra."}
                  </span>
                )
              )}
              {unsaved && <span>Este teléfono no dejó guardarla: no cierres Coti.</span>}
              <span className="mt-2 flex flex-wrap gap-2">
                {/* Busy and not disabled: the focus stays on it while it sends. */}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-11"
                  aria-busy={sending}
                  aria-disabled={sending}
                  onClick={() => !sending && void retry(key)}
                >
                  {sending ? (
                    <>
                      <Spinner />
                      Mandando…
                    </>
                  ) : (
                    "Reintentar ahora"
                  )}
                </Button>
                {failure?.voice && (item.photos.length > 0 || item.note) && (
                  <Button type="button" variant="outline" size="sm" className="h-11" onClick={() => void retry(key, deliverWithoutVoice)}>
                    Seguir sin la nota de voz
                  </Button>
                )}
                {failure?.fixable && canEdit && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-11"
                    onClick={() => {
                      const whole = keepKey(item);
                      if (item.withoutVoice) skipVoiceOf(whole);
                      onEdit(item);
                      returnToDraft(item);
                    }}
                  >
                    Volver a editar
                  </Button>
                )}
                {!sending && (
                  <ConfirmDiscard
                    title="¿Descartar esta cotización?"
                    text="Se borran sus fotos, su nota de voz y lo que escribiste. No se va a mandar."
                    action="Descartar"
                    onConfirm={() => discard(key)}
                  >
                    <Button type="button" variant="ghost" size="sm" className="h-11">
                      Descartar
                    </Button>
                  </ConfirmDiscard>
                )}
              </span>
            </AlertDescription>
          </Alert>
        );
      })}
    </section>
  );
}
