import { MicIcon, RotateCcwIcon, SquareIcon, TriangleAlertIcon } from "lucide-react";
import type { useVoiceNote } from "@/components/new-quote/useVoiceNote";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

/** A note recorded in pieces does not say how long it is until its end is read: without this the player shows no length. */
function findDuration(player: HTMLAudioElement) {
  if (player.duration !== Infinity) return;
  player.addEventListener("durationchange", () => (player.currentTime = 0), { once: true });
  player.currentTime = Number.MAX_SAFE_INTEGER;
}

/** The microphone may be at the very bottom of the screen, or right over the pinned bar: its notice would be out of sight. */
const showWhole = (notice: HTMLElement | null) => notice?.scrollIntoView({ block: "nearest" });

export default function VoiceStep({
  voice,
  example,
  ready,
}: {
  voice: ReturnType<typeof useVoiceNote>;
  example: boolean;
  /** There is already something to quote with: the microphone stops being the main action. */
  ready: boolean;
}) {
  const { audio, audioUrl, seconds, recording, asking, error } = voice;
  return (
    <Card>
      <CardContent>
        <h2 className="sr-only">Nota de voz</h2>
        <div className="flex flex-col items-center gap-3 py-1 text-center sm:py-3">
          {/* A single button that changes function: with three, focus would be lost on tapping it. */}
          <Button
            type="button"
            size="icon-lg"
            variant={recording ? "destructive" : audio || ready ? "outline" : "default"}
            onClick={
              recording
                ? voice.finish
                : audio
                  ? () => {
                      voice.erase();
                      void voice.record();
                    }
                  : voice.record
            }
            className={cn(
              "shrink-0 rounded-full transition-[width,height,background-color,border-color,color,box-shadow,scale,translate]",
              // Large while it is what is left to do; with the note recorded, what counts is hearing it.
              audio && !recording ? "size-14" : "size-24 [&_svg:not([class*='size-'])]:size-10"
            )}
            aria-label={
              recording ? "Terminar grabación" : asking ? "Cancelar la grabación" : audio ? "Borrar y grabar otra vez" : "Grabar nota de voz"
            }
          >
            {/* The icon enters with scale and blur: it reads as a single button that changes, not two crossing. */}
            <span
              key={recording ? "rec" : audio ? "otra" : "mic"}
              className="flex transition-[opacity,scale,filter] duration-200 ease-out starting:scale-50 starting:opacity-0 starting:blur-[3px]"
            >
              {recording ? <SquareIcon className="fill-current" /> : audio ? <RotateCcwIcon /> : <MicIcon />}
            </span>
          </Button>

          {/* Notice for the screen reader: it only changes on start or finish, not every second. */}
          <span role="status" className="sr-only">
            {recording ? "Grabando nota de voz" : asking ? "Esperando el micrófono" : audio ? "Nota de voz lista" : ""}
          </span>

          <div className="w-full min-w-0">
            {recording ? (
              <div key="rec" className="animate-fade-in flex flex-col gap-0.5">
                <div className="flex items-center justify-center gap-3">
                  <span aria-hidden className="flex h-6 items-center gap-[3px] text-primary-text">
                    {[0, 1, 2, 3, 4, 5, 6].map((i) => (
                      <span
                        key={i}
                        className="animate-wave h-[18px] w-[3px] rounded-[2px] bg-current"
                        style={{ animationDelay: `${i * 90}ms` }}
                      />
                    ))}
                  </span>
                  <span className="type-body tnum font-semibold text-foreground">
                    Grabando {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
                  </span>
                </div>
                <p className="type-caption text-muted-foreground">Toca el botón rojo para terminar.</p>
              </div>
            ) : asking ? (
              <div key="asking" className="animate-fade-in flex flex-col gap-0.5">
                <p className="type-body font-semibold text-foreground">Esperando el micrófono…</p>
                <p className="type-caption text-muted-foreground">Dale permiso, o toca otra vez para cancelar.</p>
              </div>
            ) : audio ? (
              <div key="audio" className="animate-fade-in flex flex-col items-center gap-1">
                <p className="type-body font-semibold text-foreground">
                  {example ? "Nota de ejemplo" : "Nota grabada"} · <span className="tnum">{Math.max(seconds, 1)} s</span>
                </p>
                <audio
                  src={audioUrl || undefined}
                  controls
                  onLoadedMetadata={(e) => findDuration(e.currentTarget)}
                  className="h-10 w-full max-w-[300px]"
                />
                <p className="type-caption text-muted-foreground">
                  {example
                    ? "Voz de muestra. Toca el botón para grabar la tuya."
                    : "¿Salió mal? Toca el botón para grabar otra."}
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-0.5">
                <p className="type-heading text-foreground">Toca y habla</p>
                <p className="type-caption text-muted-foreground">Qué es, cuánto mide y para cuándo.</p>
              </div>
            )}
          </div>
        </div>
        {/* Right under the microphone that was tapped: at the end of the form a short phone did not show it. */}
        {error && (
          <Alert ref={showWhole} variant="destructive" className="mt-3 scroll-mb-6 animate-rise max-sm:scroll-mb-36">
            <TriangleAlertIcon />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
      </CardContent>
    </Card>
  );
}
