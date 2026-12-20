"use client";

import { useEffect, useRef, useState } from "react";
import { TriangleAlertIcon } from "lucide-react";
import { EXAMPLE_MEDIA } from "@/components/new-quote/example";
import AgentConsole from "@/components/new-quote/AgentConsole";
import ExampleCoupon from "@/components/new-quote/ExampleCoupon";
import PhotosStep from "@/components/new-quote/PhotosStep";
import NoteStep from "@/components/new-quote/NoteStep";
import VoiceStep from "@/components/new-quote/VoiceStep";
import { EMPTY, saveCapture, readCapture } from "@/components/new-quote/capture";
import { usePhotos } from "@/components/new-quote/usePhotos";
import { useGenerate } from "@/components/new-quote/useGenerate";
import { useVoiceNote } from "@/components/new-quote/useVoiceNote";
import type { NewQuoteExample } from "@/lib/templates";
import { cn } from "@/lib/utils";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ButtonFaces } from "@/components/ui/button-faces";
import { Spinner } from "@/components/ui/spinner";

// En celular la consola queda debajo del formulario: la traemos a la vista
// para que se vea el avance y, al final, el total con el botón para enviar.
const stacked = () => window.matchMedia("(max-width: 1023px)").matches;
const scroll = (): ScrollBehavior =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";

/** `ejemplo`: un trabajo del oficio del negocio, para que la prueba salga con sus precios. */
export default function NewQuote({ initialExample }: { initialExample: NewQuoteExample | null }) {
  const [note, setNote] = useState(() => readCapture().note);
  const [example, setExample] = useState(() => readCapture().example);
  const [loadingExample, setLoadingExample] = useState(false);

  const consoleRef = useRef<HTMLElement | null>(null);
  const generateRef = useRef<HTMLButtonElement | null>(null);
  const resultRef = useRef<HTMLDivElement | null>(null);

  /** Deja a mano el botón de generar: lo enfoca y, en celular, lo trae a la vista si no se ve. */
  const focusGenerate = () =>
    requestAnimationFrame(() => {
      generateRef.current?.focus({ preventScroll: true });
      if (stacked()) generateRef.current?.scrollIntoView({ behavior: scroll(), block: "nearest" });
    });

  const photoState = usePhotos();
  const voiceNote = useVoiceNote({
    onStart: () => setExample(false),
    onRecorded: focusGenerate,
    onError: (message) => setError(message),
  });
  const { photos } = photoState;
  const { audio, audioUrl, seconds, recording } = voiceNote;

  const generation = useGenerate({
    photos,
    audio,
    note,
    signature: [photos.map((p) => p.url).join("|"), audioUrl ?? "", note.trim()].join("#"),
    onStart() {
      // La consola se muestra en celular hasta que empieza: se baja a ella ya pintada.
      if (stacked())
        requestAnimationFrame(() => consoleRef.current?.scrollIntoView({ behavior: scroll(), block: "start" }));
    },
  });
  const { phase, error, generated, generate, setError, clearError } = generation;

  useEffect(() => {
    if (phase !== "done") return;
    // El ticket tiene que verse salir. En celular subimos hasta la ranura; en
    // escritorio volvemos arriba, porque la consola fija es más alta que la
    // pantalla y desde el botón de generar el ticket queda fuera de la vista.
    if (stacked()) resultRef.current?.scrollIntoView({ behavior: scroll(), block: "start" });
    else window.scrollTo({ top: 0, behavior: scroll() });
  }, [phase]);

  // El ejemplo usa la misma ruta que las fotos y la nota del usuario (compressImages,
  // el mismo audio, el mismo POST): solo cambia de dónde salen los archivos.
  const loadExample = async () => {
    if (!initialExample) return;
    clearError();
    setLoadingExample(true);
    try {
      photoState.clear();
      if (initialExample.withMedia) {
        const { photo, audio: middle } = EXAMPLE_MEDIA;
        const [imageRes, audioRes] = await Promise.all([fetch(photo.url), fetch(middle.url)]);
        if (!imageRes.ok || !audioRes.ok) throw new Error("ejemplo no disponible");
        const file = new File([await imageRes.blob()], photo.name, { type: photo.type });
        const voice = new Blob([await audioRes.blob()], { type: "audio/webm" });
        await photoState.add([file]);
        voiceNote.load(voice, middle.secondsCount);
      } else {
        voiceNote.erase();
      }
      photoState.removeNotice();
      setNote(initialExample.note);
      setExample(true);
      // Que se vea lo cargado y el botón de generar quede a mano (sobre todo en celular).
      focusGenerate();
    } catch {
      setError("No se pudo cargar el ejemplo. Revisa tu conexión y vuelve a tocar “Usar el ejemplo”.");
    } finally {
      setLoadingExample(false);
    }
  };

  const clearExample = () => {
    photoState.clear();
    voiceNote.erase();
    setNote("");
    setExample(false);
    photoState.removeNotice();
    clearError();
  };

  const ready = photos.length > 0 || audio !== null || note.trim().length > 3;
  const busy = phase === "working";
  const alreadyGenerated = phase === "done" && generated;

  // Lo que ya se volvió cotización no se conserva: la próxima empieza en blanco.
  useEffect(() => {
    saveCapture(generated ? EMPTY : { photos, audio, audioUrl, seconds, note, example });
  }, [generated, photos, audio, audioUrl, seconds, note, example]);

  // En celular, con algo cargado, "Generar" se queda pegado abajo mientras se llena el formulario.
  const fixedBar = ready && !alreadyGenerated;

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[1fr_420px] lg:gap-6">
      <div className="flex flex-col gap-4">
        {initialExample && (
          <ExampleCoupon
            example={example}
            loading={loadingExample}
            busy={busy}
            recording={recording}
            onUse={() => void loadExample()}
            onRemove={clearExample}
          />
        )}
        <PhotosStep
          photos={photos}
          notice={photoState.notice}
          onAdd={(files) => void photoState.add(files)}
          onRemove={photoState.remove}
        />
        <VoiceStep voice={voiceNote} example={example} ready={ready} />
        <NoteStep note={note} onNote={setNote} />

        {error && (
          <Alert variant="destructive" className="animate-rise">
            <TriangleAlertIcon />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <div
          className={cn(
            "flex flex-col gap-3 sm:flex-row sm:items-center",
            // Barra pegada abajo en celular; respeta la zona del gesto de inicio del iPhone.
            fixedBar &&
              "max-sm:animate-rise max-sm:sticky max-sm:bottom-0 max-sm:z-20 max-sm:-mx-4 max-sm:gap-1.5 max-sm:border-t max-sm:bg-background/95 max-sm:px-4 max-sm:pt-3 max-sm:pb-[calc(0.75rem+env(safe-area-inset-bottom))] max-sm:shadow-[0_-6px_16px_-12px_rgb(0_0_0/0.25)] max-sm:backdrop-blur-sm"
          )}
        >
          <Button
            ref={generateRef}
            type="button"
            size="lg"
            // Con la cotización lista, el siguiente paso es el ticket: este baja a secundario.
            variant={phase === "done" ? "outline" : "default"}
            onClick={generate}
            disabled={!ready || busy || alreadyGenerated}
            aria-busy={busy}
            aria-describedby="generate-help"
            className="w-full px-7 sm:w-auto"
          >
            <ButtonFaces
              active={busy ? "busy" : "idle"}
              faces={{
                idle: "Generar cotización",
                busy: (
                  <>
                    <Spinner />
                    Armando tu cotización…
                  </>
                ),
              }}
            />
          </Button>
          <p id="generate-help" className={cn("type-body-sm text-muted-foreground", fixedBar && "max-sm:type-caption max-sm:text-center")}>
            {busy
              ? "Tarda unos segundos. No cierres la pantalla."
              : alreadyGenerated
                ? "Ya está lista. Cambia las fotos o las notas para armar otra."
                : ready
                ? "Tarda unos segundos."
                : "Agrega una foto, una nota de voz o una nota escrita."}
          </p>
        </div>
      </div>

      <AgentConsole generation={generation} ref={consoleRef} ticketRef={resultRef} />
    </div>
  );
}
