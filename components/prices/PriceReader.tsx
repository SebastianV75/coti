"use client";

import { useEffect, useRef, useState } from "react";
import { InfoIcon, MicIcon, SquareIcon, TriangleAlertIcon } from "lucide-react";
import PhotoDropzone, { dropTile, dropTileIcon } from "@/components/PhotoDropzone";
import { useRecorder } from "@/components/prices/useRecorder";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { apiError } from "@/lib/client/api-error";
import { compressImages } from "@/lib/client/compress-image";
import { PdfError, isPdf, pdfPages } from "@/lib/client/pdf-pages";
import type { DraftRow, PriceRead } from "@/lib/price-rows";
import { cn } from "@/lib/utils";

/** Like the rest of the app's photos (MAX_PHOTOS in lib/schemas.ts, which would bring the whole API validation here). */
const MAX_PHOTOS = 6;
const MAX_SECONDS = 120;

type Status =
  | { is: "idle"; notice?: string }
  | { is: "reading"; what: "photo" | "voice" }
  /** `aiDown`: it is not about what was sent, so another photo will not help either. */
  | { is: "error"; message: string; retry?: () => void; aiDown?: boolean };

/** What was read, ready to review: each row with its key and the price as the text of its field. */
export type ReadList = Omit<PriceRead, "rows"> & { rows: DraftRow[] };

/**
 * Reads prices from photos or from a dictation. It only reads: whoever uses it shows the rows to review and
 * saves them. If it fails, what was sent stays here to try again.
 */
export default function PriceReader({
  onRead,
  alternative,
  active = true,
}: {
  onRead: (read: ReadList) => void;
  /** What can be done on this screen while the AI is not available. */
  alternative: string;
  /** False when the panel it is in is closed: closing cancels, so it never records or reads out of sight. */
  active?: boolean;
}) {
  const [status, setStatus] = useState<Status>({ is: "idle" });
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (active) return;
    request.current?.abort();
    setStatus((prev) => (prev.is === "reading" ? { is: "idle" } : prev));
  }, [active]);

  const fail = (message: string, retry?: () => void, aiDown = false) => setStatus({ is: "error", message, retry, aiDown });

  function start(what: "photo" | "voice") {
    const controller = new AbortController();
    request.current = controller;
    setStatus({ is: "reading", what });
    return controller;
  }

  async function read(form: FormData, controller: AbortController, notice?: string) {
    const retry = () => void read(form, start(form.has("audio") ? "voice" : "photo"), notice);
    // Warm up the row validator (uses zod) while the server reads the photo or audio.
    void import("@/lib/price-rows").catch(() => {});
    try {
      const res = await fetch("/api/catalogo/leer", { method: "POST", body: form, signal: controller.signal });
      if (!res.ok) {
        const message = await apiError(res, "No se pudo leer. Inténtalo de nuevo.");
        if (controller.signal.aborted) return;
        return fail(message, retry, res.status === 429 || res.status >= 500);
      }
      const { rows, ...rest } = (await res.json()) as PriceRead;
      const warning = [notice, rest.warning].filter(Boolean).join(" ") || undefined;
      // Nothing to review: everything was already in the list.
      if (!rows.length) return setStatus({ is: "idle", notice: warning });
      setStatus({ is: "idle" });
      onRead({
        ...rest,
        warning,
        rows: rows.map((r) => ({ ...r, key: crypto.randomUUID(), price: r.price === null ? "" : r.price.toFixed(Number.isInteger(r.price) ? 0 : 2) })),
      });
    } catch {
      if (controller.signal.aborted) return;
      fail("Revisa tu internet e inténtalo otra vez. Lo que mandaste sigue aquí.", retry);
    }
  }

  async function readPhotos(files: FileList) {
    // Copied now: the input empties its list right after.
    const chosen = Array.from(files);
    if (!chosen.length) return;
    if (chosen.length > MAX_PHOTOS) return fail(`Manda hasta ${MAX_PHOTOS} fotos a la vez.`);
    const controller = start("photo");
    const { signal } = controller;
    const photos: File[] = [];
    let cut = false;
    try {
      for (const file of chosen) {
        if (!isPdf(file)) {
          photos.push(file);
          continue;
        }
        const { photos: pages, total } = await pdfPages(file, Math.max(0, MAX_PHOTOS - photos.length), signal);
        cut ||= total > pages.length;
        photos.push(...pages);
      }
    } catch (err) {
      if (signal.aborted) return;
      return fail(err instanceof PdfError ? err.message : "No pude abrir el archivo. Usa una foto JPG o PNG.");
    }
    cut ||= photos.length > MAX_PHOTOS;
    const sent = photos.slice(0, MAX_PHOTOS);
    const compressed = await compressImages(sent);
    // Canceled while the photos were being prepared: nothing is sent or spent.
    if (signal.aborted) return;
    const form = new FormData();
    for (const [i, file] of compressed.entries()) {
      if (!file?.type.startsWith("image/")) return fail(`No pude abrir «${sent[i].name}». Usa una foto JPG o PNG.`);
      form.append("photos", file);
    }
    await read(form, controller, cut ? `Leí las primeras ${MAX_PHOTOS} hojas. Manda el resto aparte.` : undefined);
  }

  const voice = useRecorder({
    maxSeconds: MAX_SECONDS,
    active,
    onRecorded: (audio) => {
      const form = new FormData();
      form.append("audio", audio, "dictado");
      void read(form, start("voice"));
    },
    onError: (message) => fail(message),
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
            <AlertDescription>
              <p>
                {status.message}
                {status.aiDown && ` ${alternative}`}
              </p>
            </AlertDescription>
          </Alert>
          <div className="flex flex-wrap gap-2">
            {status.retry && (
              <Button type="button" variant="outline" onClick={status.retry}>
                Intentar de nuevo
              </Button>
            )}
            <Button type="button" variant={status.retry ? "ghost-muted" : "outline"} onClick={() => setStatus({ is: "idle" })}>
              Usar otra foto o dictar
            </Button>
          </div>
        </div>
      ) : (
        <>
          {status.notice && (
            <Alert role="status">
              <InfoIcon />
              <AlertDescription>{status.notice}</AlertDescription>
            </Alert>
          )}
          <div className="grid grid-cols-2 gap-3 pointer-coarse:grid-cols-1">
            <PhotoDropzone
              title="Subir fotos o PDF"
              note="Lista, recibo o cotización"
              accept="image/*,application/pdf"
              uploadText="Foto o PDF"
              onFiles={readPhotos}
            />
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
        </>
      )}
      <p className="type-caption text-muted-foreground">
        La foto y el audio no se guardan. Tú revisas cada precio antes de guardarlo.
      </p>
    </div>
  );
}
