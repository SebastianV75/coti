import { TicketIcon, XIcon } from "lucide-react";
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
      /* Cut-out coupon: flat and dotted, so it does not compete with the three steps. On phones, a single line. */
      className="flex items-center justify-between gap-3 rounded-xl border-[1.5px] border-dashed border-primary/45 bg-primary-soft/60 py-2 pl-3 pr-2 sm:gap-4 sm:p-5"
    >
      <div className="flex min-w-0 items-center gap-2.5 sm:items-start sm:gap-3">
        <TicketIcon aria-hidden className="size-5 shrink-0 -rotate-12 text-primary-text sm:mt-0.5 sm:size-6" />
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2 id="example-title" className="type-body-sm font-semibold whitespace-nowrap text-foreground sm:type-heading sm:whitespace-normal">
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
      </div>
      {example ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onRemove}
          disabled={busy}
          className="h-11 shrink-0 px-3 sm:px-4"
        >
          <XIcon data-icon="inline-start" />
          Quitar ejemplo
        </Button>
      ) : (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onUse}
          disabled={busy || recording || loading || own}
          aria-busy={loading}
          className="h-11 shrink-0 px-3 sm:px-4"
        >
          <ButtonFaces
            active={loading ? "busy" : "idle"}
            faces={{
              idle: "Usar el ejemplo",
              busy: (
                <>
                  <Spinner />
                  Cargando ejemplo…
                </>
              ),
            }}
          />
        </Button>
      )}
    </section>
  );
}
