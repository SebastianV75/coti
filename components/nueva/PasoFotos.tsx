import { CircleAlertIcon, XIcon } from "lucide-react";
import ZonaFotos from "@/components/ZonaFotos";
import type { Foto } from "@/components/nueva/captura";
import { StepTitle } from "@/components/nueva/Paso";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardAction, CardContent, CardDescription, CardHeader } from "@/components/ui/card";

export default function PasoFotos({
  photos,
  aviso,
  onAgregar,
  onQuitar,
}: {
  photos: Foto[];
  aviso: string | null;
  onAgregar: (archivos: FileList) => void;
  onQuitar: (url: string) => void;
}) {
  return (
    <Card>
      <CardHeader>
        <StepTitle n={1} done={photos.length > 0}>
          Fotos del trabajo
        </StepTitle>
        <CardAction>
          <span className="type-code tnum text-muted-foreground">{photos.length}/6</span>
        </CardAction>
        <CardDescription>La azotea, el muro, la fuga. Lo que le tomarías a tu ayudante.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <ZonaFotos
          titulo={photos.length > 0 ? "Agregar otra foto" : "Tomar o subir foto"}
          nota="Hasta 6 fotos"
          onArchivos={onAgregar}
        />

        {aviso && (
          <Alert role="status" className="animate-rise">
            <CircleAlertIcon />
            <AlertDescription>{aviso}</AlertDescription>
          </Alert>
        )}

        {photos.length > 0 && (
          <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {photos.map((p, i) => (
              <li
                key={p.url}
                className="relative aspect-square overflow-hidden rounded-lg transition-[opacity,scale] duration-250 ease-out starting:scale-90 starting:opacity-0"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={p.url}
                  alt={`Foto ${i + 1}`}
                  className="size-full object-cover outline outline-1 -outline-offset-1 outline-black/10"
                />
                {/* Siempre visible: en celular no existe el hover. */}
                <button
                  type="button"
                  onClick={() => onQuitar(p.url)}
                  className="group/quitar absolute right-0 top-0 flex size-11 items-start justify-end p-1.5"
                  aria-label={`Quitar foto ${i + 1}`}
                >
                  <span className="flex size-7 items-center justify-center rounded-full bg-foreground/75 text-background transition-[scale,background-color] duration-150 ease-out group-hover/quitar:bg-foreground group-active/quitar:scale-90">
                    <XIcon aria-hidden className="size-4" strokeWidth={2.5} />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
