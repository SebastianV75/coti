"use client";

import { useEffect, useRef, useState } from "react";
import { MicIcon, SquareIcon, TriangleAlertIcon } from "lucide-react";
import PhotoDropzone, { dropTile, dropTileIcon } from "@/components/PhotoDropzone";
import { useRecorder } from "@/components/prices/useRecorder";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { apiError } from "@/lib/client/api-error";
import { compressImages } from "@/lib/client/compress-image";
import type { DraftRow, PriceRead } from "@/lib/price-rows";
import { cn } from "@/lib/utils";

/** Like the rest of the app's photos (MAX_PHOTOS in lib/schemas.ts, which would bring the whole API validation here). */
const MAX_PHOTOS = 6;
const MAX_SECONDS = 120;

type Status = { is: "idle" } | { is: "reading"; what: "photo" | "voice" } | { is: "error"; message: string; retry?: FormData };

/** What was read, ready to review: each row with its key and the price as the text of its field. */
export type ReadList = Omit<PriceRead, "rows"> & { rows: DraftRow[] };

/**
 * Reads prices from photos or from a dictation. It only reads: whoever uses it shows the rows to review and
 * saves them. If it fails, what was sent stays here to try again.
 */
export default function PriceReader({ onRead }: { onRead: (read: ReadList) => void }) {
  const [status, setStatus] = useState<Status>({ is: "idle" });
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  const fail = (message: string, retry?: FormData) => setStatus({ is: "error", message, retry });

  async function read(form: FormData) {
    const controller = new AbortController();
    request.current = controller;
    // Warm up the row validator (uses zod) while the server reads the photo or audio.
    void import("@/lib/price-rows").catch(() => {});
    setStatus({ is: "reading", what: form.has("audio") ? "voice" : "photo" });
    try {
      const res = await fetch("/api/catalogo/leer", { method: "POST", body: form, signal: controller.signal });
      if (!res.ok) return fail(await apiError(res, "No se pudo leer. Inténtalo de nuevo."), form);
      const { rows, ...rest } = (await res.json()) as PriceRead;
      setStatus({ is: "idle" });
      onRead({
        ...rest,
        rows: rows.map((r) => ({ ...r, key: crypto.randomUUID(), price: r.price === null ? "" : String(r.price) })),
      });
    } catch {
      if (controller.signal.aborted) return;
      fail("Revisa tu internet e inténtalo otra vez. Lo que mandaste sigue aquí.", form);
    }
  }

  async function readPhotos(files: FileList) {
    const photos = Array.from(files);
    if (!photos.length) return;
    if (photos.length > MAX_PHOTOS) return fail(`Manda hasta ${MAX_PHOTOS} fotos a la vez.`);
    setStatus({ is: "reading", what: "photo" });
    const compressed = await compressImages(photos);
    const form = new FormData();
    for (const [i, file] of compressed.entries()) {
      if (!file?.type.startsWith("image/")) return fail(`No pude abrir «${photos[i].name}». Usa una foto JPG o PNG.`);
      form.append("photos", file);
    }
    await read(form);
  }

  const voice = useRecorder({
    maxSeconds: MAX_SECONDS,
    onRecorded: (audio) => {
      const form = new FormData();
      form.append("audio", audio, "dictado");
      void read(form);
    },
    onError: fail,
  });

  function cancel() {
    request.current?.abort();
    setStatus({ is: "idle" });
  }

  return (
    <div className="flex flex-col gap-3" data-testid="price-reader">
      {voice.recording ? (
        <div className="animate-fade-in flex items-center gap-4 rounded-xl bg-muted p-4">
          <Button
            type="button"
            size="icon-lg"
            variant="destructive"
            autoFocus
            onClick={voice.finish}
            aria-label="Terminar y leer"
          >
            <SquareIcon className="fill-current" />
          </Button>
          <span role="status" className="sr-only">
            Grabando
          </span>
          <div className="flex min-w-0 flex-1 flex-col">
            <p className="type-body tnum font-semibold text-foreground">
              Grabando {Math.floor((voice.seconds ?? 0) / 60)}:{String((voice.seconds ?? 0) % 60).padStart(2, "0")}
            </p>
            <p className="type-caption text-muted-foreground">Di el trabajo, la unidad y el precio. Al terminar, toca el botón rojo.</p>
          </div>
          <Button type="button" variant="ghost-muted" className="-mr-2 px-3" onClick={voice.cancel}>
            Cancelar
          </Button>
        </div>
      ) : status.is === "reading" ? (
        <div className="animate-fade-in flex flex-col gap-4 rounded-xl bg-muted p-4">
          <div className="flex items-center justify-between gap-4">
            <p role="status" className="type-body-sm font-semibold text-foreground">
              {status.what === "voice" ? "Escuchando tus precios…" : "Leyendo tu lista…"}
            </p>
            <Button type="button" variant="ghost-muted" className="-my-2 -mr-2 px-3" onClick={cancel}>
              Cancelar
            </Button>
          </div>
          {[0.6, 0.45, 0.55].map((w) => (
            <div key={w} aria-hidden className="flex items-center justify-between gap-6">
              <Skeleton className="h-4" style={{ width: `${w * 100}%` }} />
              <Skeleton className="h-4 w-16" />
            </div>
          ))}
        </div>
      ) : status.is === "error" ? (
        <div className="animate-fade-in flex flex-col gap-3">
          <Alert variant="destructive">
            <TriangleAlertIcon />
            <AlertTitle>No se leyeron los precios</AlertTitle>
            <AlertDescription>{status.message}</AlertDescription>
          </Alert>
          <div className="flex flex-wrap gap-2">
            {status.retry && (
              <Button type="button" variant="outline" onClick={() => read(status.retry!)}>
                Intentar de nuevo
              </Button>
            )}
            <Button type="button" variant={status.retry ? "ghost-muted" : "outline"} onClick={() => setStatus({ is: "idle" })}>
              Usar otra foto o dictar
            </Button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 pointer-coarse:grid-cols-1">
          <PhotoDropzone title="Subir fotos" note="Lista, recibo o cotización" onFiles={readPhotos} />
          <Button
            type="button"
            variant="ghost"
            onClick={voice.start}
            className={cn(dropTile, "h-auto px-4 py-4 whitespace-normal hover:border-foreground/60 hover:bg-muted sm:py-7 pointer-coarse:py-3")}
          >
            <span className={dropTileIcon}>
              <MicIcon aria-hidden className="size-5" />
            </span>
            <span className="type-body text-foreground">Dictar precios</span>
            <span className="type-caption font-normal text-muted-foreground">«Pintura, metro, 95 pesos»</span>
          </Button>
        </div>
      )}
      <p className="type-caption text-muted-foreground">
        La foto y el audio no se guardan. Tú revisas cada precio antes de guardarlo.
      </p>
    </div>
  );
}
