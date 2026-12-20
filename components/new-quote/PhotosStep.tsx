import { CircleAlertIcon, XIcon } from "lucide-react";
import PhotoDropzone from "@/components/PhotoDropzone";
import type { Photo } from "@/components/new-quote/capture";
import { StepTitle } from "@/components/new-quote/StepNumber";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardAction, CardContent, CardHeader } from "@/components/ui/card";

export default function PhotosStep({
  photos,
  notice,
  onAdd,
  onRemove,
}: {
  photos: Photo[];
  notice: string | null;
  onAdd: (files: FileList) => void;
  onRemove: (url: string) => void;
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
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <PhotoDropzone
          title={photos.length > 0 ? "Agregar otra foto" : "Tomar o subir foto"}
          note="Hasta 6 fotos"
          onFiles={onAdd}
        />

        {notice && (
          <Alert role="status" className="animate-rise">
            <CircleAlertIcon />
            <AlertDescription>{notice}</AlertDescription>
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
                  onClick={() => onRemove(p.url)}
                  className="group/remove absolute right-0 top-0 flex size-11 items-start justify-end p-1.5"
                  aria-label={`Quitar foto ${i + 1}`}
                >
                  <span className="flex size-7 items-center justify-center rounded-full bg-foreground/75 text-background transition-[scale,background-color] duration-150 ease-out group-hover/remove:bg-foreground group-active/remove:scale-90">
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
