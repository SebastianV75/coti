import { MicIcon, RotateCcwIcon, SquareIcon } from "lucide-react";
import { StepTitle } from "@/components/nueva/Paso";
import type { useNotaDeVoz } from "@/components/nueva/useNotaDeVoz";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";

export default function PasoVoz({
  voz,
  example,
  ready,
}: {
  voz: ReturnType<typeof useNotaDeVoz>;
  example: boolean;
  /** Ya hay algo con qué cotizar: el micrófono deja de ser la acción principal. */
  ready: boolean;
}) {
  const { audio, audioUrl, seconds, recording } = voz;
  return (
    <Card>
      <CardHeader>
        <StepTitle n={2} done={audio !== null}>
          Nota de voz
        </StepTitle>
        <CardDescription>Qué es, cuánto mide, para cuándo y cualquier detalle que importe.</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex items-center gap-4 rounded-xl bg-muted px-4 py-4 inset-shadow-well">
          {/* Un solo botón que cambia de función: si fueran tres, el foco se perdería al tocarlo. */}
          <Button
            type="button"
            size="icon-lg"
            variant={recording ? "destructive" : audio || ready ? "outline" : "default"}
            onClick={
              recording
                ? voz.terminar
                : audio
                  ? () => {
                      voz.borrar();
                      void voz.grabar();
                    }
                  : voz.grabar
            }
            className="size-14 shrink-0 rounded-full"
            aria-label={
              recording ? "Terminar grabación" : audio ? "Borrar y grabar otra vez" : "Grabar nota de voz"
            }
          >
            {/* El icono entra con escala y desenfoque: se lee como un solo botón que cambia, no dos que se cruzan. */}
            <span
              key={recording ? "rec" : audio ? "otra" : "mic"}
              className="flex transition-[opacity,scale,filter] duration-200 ease-out starting:scale-50 starting:opacity-0 starting:blur-[3px]"
            >
              {recording ? <SquareIcon className="fill-current" /> : audio ? <RotateCcwIcon /> : <MicIcon />}
            </span>
          </Button>

          {/* Aviso para lector de pantalla: solo cambia al empezar o terminar, no cada segundo. */}
          <span role="status" className="sr-only">
            {recording ? "Grabando nota de voz" : audio ? "Nota de voz lista" : ""}
          </span>

          <div className="min-w-0 flex-1">
            {recording ? (
              <div key="rec" className="animate-fade-in flex flex-col gap-0.5">
                <div className="flex items-center gap-3">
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
            ) : audio ? (
              <div key="audio" className="animate-fade-in flex flex-col gap-1">
                <p className="type-body font-semibold text-foreground">
                  {example ? "Nota de ejemplo" : "Nota grabada"} · <span className="tnum">{Math.max(seconds, 1)} s</span>
                </p>
                <audio src={audioUrl || undefined} controls className="h-10 w-full max-w-[300px]" />
                <p className="type-caption text-muted-foreground">
                  {example
                    ? "Voz de muestra. Toca el botón de la izquierda para grabar la tuya."
                    : "¿Salió mal? Toca el botón de la izquierda para grabar otra."}
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-0.5">
                <p className="type-body font-semibold text-foreground">Toca el micrófono y habla</p>
                <p className="type-caption text-muted-foreground">Coti la escucha y saca los datos.</p>
              </div>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
