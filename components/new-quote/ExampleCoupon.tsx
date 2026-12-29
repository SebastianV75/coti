import { XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ButtonFaces } from "@/components/ui/button-faces";
import { Spinner } from "@/components/ui/spinner";

/** Invitation to try with a made-up job; with the example loaded, it serves to remove it. */
export default function ExampleCoupon({
  example,
  loading,
  busy,
  recording,
  own,
  onUse,
  onRemove,
}: {
  example: boolean;
  loading: boolean;
  busy: boolean;
  recording: boolean;
  /** There is already a job of the person's own on screen. */
  own: boolean;
  onUse: () => void;
  onRemove: () => void;
}) {
  return (
    <section
      aria-labelledby="example-title"
      // A plain line: it helps the first time and must not compete with the microphone.
      className="flex items-center justify-between gap-3 max-sm:flex-wrap max-sm:gap-y-1"
    >
      <div className="flex min-w-0 flex-col gap-0.5">
          <h2 id="example-title" className="type-label text-foreground">
            {example ? (
              "Ejemplo cargado"
            ) : (
              <>
                <span className="sm:hidden">¿Primera vez?</span>
                <span className="max-sm:hidden">¿Primera vez? Prueba con un ejemplo</span>
              </>
            )}
          </h2>
          <p className="type-caption text-muted-foreground max-sm:hidden">
            {example
              ? "Revisa lo de abajo y toca “Generar cotización”. Es una prueba: después la puedes borrar."
              : "Cargamos un trabajo inventado para que veas cómo sale con tus precios."}
          </p>
      </div>
      {example ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onRemove}
          disabled={busy}
          className="-mr-3 h-auto min-h-11 max-w-full shrink-0 px-3 text-primary-text whitespace-normal"
        >
          <XIcon data-icon="inline-start" />
          Quitar ejemplo
        </Button>
      ) : (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onUse}
          disabled={busy || recording || loading || own}
          aria-busy={loading}
          className="-mr-3 h-auto min-h-11 max-w-full shrink-0 px-3 text-primary-text whitespace-normal"
        >
          <ButtonFaces
            active={loading ? "busy" : "idle"}
            faces={{
              idle: "Usar el ejemplo",
              busy: (
                <>
                  <Spinner />
                  Cargando…
                </>
              ),
            }}
          />
        </Button>
      )}
    </section>
  );
}
