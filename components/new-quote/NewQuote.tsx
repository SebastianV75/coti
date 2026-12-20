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

// On phones the console sits below the form: we bring it into view
// so the progress and, at the end, the total with the send button are visible.
const stacked = () => window.matchMedia("(max-width: 1023px)").matches;
const scroll = (): ScrollBehavior =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";

/** `example`: a job of the business's trade, so the test comes out with its prices. */
export default function NewQuote({ initialExample }: { initialExample: NewQuoteExample | null }) {
  const [note, setNote] = useState(() => readCapture().note);
  const [example, setExample] = useState(() => readCapture().example);
  const [loadingExample, setLoadingExample] = useState(false);

  const consoleRef = useRef<HTMLElement | null>(null);
  const generateRef = useRef<HTMLButtonElement | null>(null);
  const resultRef = useRef<HTMLDivElement | null>(null);

  /** Keeps the generate button at hand: it focuses it and, on phones, brings it into view if it is not visible. */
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
      // The console is shown on phones only once it starts: we scroll down to it already painted.
      if (stacked())
        requestAnimationFrame(() => consoleRef.current?.scrollIntoView({ behavior: scroll(), block: "start" }));
    },
  });
  const { phase, error, generated, generate, setError, clearError } = generation;

  useEffect(() => {
    if (phase !== "done") return;
    // The ticket has to be seen coming out. On phones we scroll up to the slot; on
    // desktop we go back to the top, because the fixed console is taller than the
    // screen and from the generate button the ticket is out of view.
    if (stacked()) resultRef.current?.scrollIntoView({ behavior: scroll(), block: "start" });
    else window.scrollTo({ top: 0, behavior: scroll() });
  }, [phase]);

  // The example uses the same route as the user's photos and note (compressImages,
  // the same audio, the same POST): only where the files come from changes.
  const loadExample = async () => {
    if (!initialExample) return;
    clearError();
    setLoadingExample(true);
    try {
      photoState.clear();
      if (initialExample.withMedia) {
        const { photo, audio: voiceSample } = EXAMPLE_MEDIA;
        const [imageRes, audioRes] = await Promise.all([fetch(photo.url), fetch(voiceSample.url)]);
        if (!imageRes.ok || !audioRes.ok) throw new Error("example not available");
        const file = new File([await imageRes.blob()], photo.name, { type: photo.type });
        const voice = new Blob([await audioRes.blob()], { type: "audio/webm" });
        await photoState.add([file]);
        voiceNote.load(voice, voiceSample.durationSeconds);
      } else {
        voiceNote.erase();
      }
      photoState.removeNotice();
      setNote(initialExample.note);
      setExample(true);
      // Show what was loaded and keep the generate button at hand (especially on phones).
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

  // What already became a quote is not kept: the next one starts blank.
  useEffect(() => {
    saveCapture(generated ? EMPTY : { photos, audio, audioUrl, seconds, note, example });
  }, [generated, photos, audio, audioUrl, seconds, note, example]);

  // On phones, with something loaded, "Generar" stays stuck to the bottom while the form is filled in.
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
            // Bar stuck to the bottom on phones; it respects the iPhone's home gesture area.
            fixedBar &&
              "max-sm:animate-rise max-sm:sticky max-sm:bottom-0 max-sm:z-20 max-sm:-mx-4 max-sm:gap-1.5 max-sm:border-t max-sm:bg-background/95 max-sm:px-4 max-sm:pt-3 max-sm:pb-[calc(0.75rem+env(safe-area-inset-bottom))] max-sm:shadow-[0_-6px_16px_-12px_rgb(0_0_0/0.25)] max-sm:backdrop-blur-sm"
          )}
        >
          <Button
            ref={generateRef}
            type="button"
            size="lg"
            // With the quote ready, the next step is the ticket: this one drops to secondary.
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
