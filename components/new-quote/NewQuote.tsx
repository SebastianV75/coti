"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { toast } from "sonner";
import { HistoryIcon, TriangleAlertIcon } from "lucide-react";
import { EXAMPLE_MEDIA } from "@/components/new-quote/example";
import AgentConsole from "@/components/new-quote/AgentConsole";
import ConfirmDiscard from "@/components/new-quote/ConfirmDiscard";
import ExampleCoupon from "@/components/new-quote/ExampleCoupon";
import OtherDrafts from "@/components/new-quote/OtherDrafts";
import PendingQuotes from "@/components/new-quote/PendingQuotes";
import PhotosStep from "@/components/new-quote/PhotosStep";
import NoteStep from "@/components/new-quote/NoteStep";
import VoiceStep from "@/components/new-quote/VoiceStep";
import {
  afterWord,
  captureScreen,
  discardOtherDraft,
  draftReadState,
  draftRestored,
  dropUnfinished,
  EMPTY,
  findOtherDrafts,
  getNoOtherDrafts,
  getOtherDrafts,
  joinNotes,
  isDraftUnsaved,
  keepDraftUnread,
  keepKey,
  openOtherDraft,
  readCapture,
  readDraft,
  returnToDraft,
  saveCapture,
  subscribeDraftUnsaved,
  subscribeOtherDrafts,
  type Draft,
  type OtherDraft,
} from "@/components/new-quote/capture";
import { usePhotos } from "@/components/new-quote/usePhotos";
import { useGenerate } from "@/components/new-quote/useGenerate";
import { useVoiceNote } from "@/components/new-quote/useVoiceNote";
import type { NewQuoteExample } from "@/lib/templates";
import { discard, type Pending } from "@/lib/client/outbox";
import { cn } from "@/lib/utils";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ButtonFaces } from "@/components/ui/button-faces";
import { Spinner } from "@/components/ui/spinner";

// On phones there is a single column: while Coti works and when the ticket is ready, the console takes
// the place of the form (`focused`), so there is only one thing on screen.
const stacked = () => window.matchMedia("(max-width: 1023px)").matches;
const scroll = (): ScrollBehavior =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";

/** `initialExample`: a job of the business's trade, so the test comes out with its prices. */
export default function NewQuote({ business, initialExample }: { business: string; initialExample: NewQuoteExample | null }) {
  const [written, setNote] = useState(() => readCapture(business).note);
  /** Note of the draft that is not in the field yet: it waits for the word being written. It already counts as captured. */
  const [draftNote, setDraftNote] = useState("");
  const note = joinNotes(draftNote, written);
  const [example, setExample] = useState(() => readCapture(business).example);
  const [recovered, setRecovered] = useState(false);
  // Whether the phone's saved draft has been checked. While reading, waiting for the form, or after a failed read, nothing overwrites it.
  const [draftState, setDraftState] = useState<"reading" | "ready" | "failed" | "waiting">(() => {
    const state = draftReadState();
    return state === "ok" ? "ready" : state === "failed" || state === "waiting" ? state : "reading";
  });
  const [checkingDraft, setCheckingDraft] = useState(false);
  // This phone does not let the draft be saved (private mode, no space left).
  const unsaved = useSyncExternalStore(subscribeDraftUnsaved, isDraftUnsaved, () => false);
  const [loadingExample, setLoadingExample] = useState(false);
  const [exampleError, setExampleError] = useState(false);

  const consoleRef = useRef<HTMLElement | null>(null);
  const formRef = useRef<HTMLDivElement | null>(null);
  const generateRef = useRef<HTMLButtonElement | null>(null);
  const pendingRef = useRef<HTMLDivElement | null>(null);
  const recoveredRef = useRef<HTMLDivElement | null>(null);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    captureScreen(true);
    return () => {
      mountedRef.current = false;
      captureScreen(false);
    };
  }, []);

  /** Keeps the generate button at hand: it focuses it and, on phones, brings it into view if it is not visible. */
  const focusGenerate = () =>
    requestAnimationFrame(() => {
      generateRef.current?.focus({ preventScroll: true });
      if (stacked()) generateRef.current?.scrollIntoView({ behavior: scroll(), block: "nearest" });
    });

  const photoState = usePhotos(business);
  const voiceNote = useVoiceNote({
    business,
    onStart: () => setExample(false),
    onRecorded: focusGenerate,
  });
  const { photos } = photoState;
  const { audio, audioUrl, seconds, recording } = voiceNote;
  const hasVoice = audio !== null || recording || voiceNote.asking;

  const reset = () => {
    photoState.clear();
    voiceNote.erase();
    setNote("");
    setDraftNote("");
    setExample(false);
    photoState.removeNotice();
    setRecovered(false);
  };

  /** Empties what was handed over and keeps the rest: on desktop the next job may already be in the form. */
  const clearHandedOver = (given: Draft) => {
    photoState.removeFiles(given.photos);
    voiceNote.eraseOnly(given.audio);
    setNote((written) => (written.trim() === given.note.trim() ? "" : written));
    if (given.example) setExample(false);
    setRecovered(false);
  };

  const applyDraft = (draft: Draft) => {
    photoState.restore(draft.photos);
    if (draft.audio) voiceNote.load(draft.audio, draft.seconds);
    setDraftNote(draft.note);
    setExample(draft.example && !hasVoice);
  };

  const generation = useGenerate({
    business,
    draft: { photos: photos.map((p) => p.file), audio, seconds, note, example },
    // A photo being added or a recording under way is already another job, even if the rest has not changed.
    signature: [photos.map((p) => p.url).join("|"), photoState.adding, voiceNote.asking || recording ? "recording" : (audioUrl ?? ""), note.trim()].join("#"),
    onStart() {
      // On phones the form and the button that was tapped give way to the console: focus goes with it.
      if (stacked())
        requestAnimationFrame(() => {
          window.scrollTo({ top: 0 });
          consoleRef.current?.focus({ preventScroll: true });
        });
    },
    onQueued(given) {
      // It is already safe in the outbox: the form is left free for the next job.
      clearHandedOver(given);
      requestAnimationFrame(() => {
        pendingRef.current?.focus({ preventScroll: true });
        pendingRef.current?.scrollIntoView({ behavior: scroll(), block: "center" });
      });
    },
    onOvertaken: clearHandedOver,
    // From here on what is captured has its own place, whatever happened with the draft that was on the phone.
    onReturned: () => setDraftState("ready"),
  });
  const { phase, error, voiceFailed, voiceSkipped, handedOff, generate, clearError } = generation;

  useEffect(() => {
    if (!draftNote) return;
    return afterWord(() => {
      setNote((written) => joinNotes(draftNote, written));
      setDraftNote("");
    });
  }, [draftNote]);

  const hasCaptured = photos.length > 0 || audio !== null || note.trim() !== "";
  const busy = phase === "working";
  const preparing = photoState.adding > 0;
  const free = !hasCaptured && !recording && !busy && !preparing && !handedOff;
  const canLoadDraft = free && !voiceNote.asking;
  // A refused quote is brought back by a tap, also while the microphone is asked for: its voice note stays.
  const freeRef = useRef(free);
  const canLoadDraftRef = useRef(canLoadDraft);
  const hasVoiceRef = useRef(hasVoice);
  const applyDraftRef = useRef(applyDraft);
  const appliedRef = useRef<Draft | null>(null);
  useEffect(() => {
    freeRef.current = free;
    canLoadDraftRef.current = canLoadDraft;
    hasVoiceRef.current = hasVoice;
    applyDraftRef.current = applyDraft;
  });

  const loadDraft = (retry: boolean) => {
    void readDraft().then(
      (draft) => {
        if (!mountedRef.current) {
          if (draft) keepDraftUnread();
          void saveCapture({});
          return;
        }
        if (draft && (retry ? !canLoadDraftRef.current : draft.audio !== null && hasVoiceRef.current)) {
          keepDraftUnread();
          setDraftState("waiting");
          setCheckingDraft(false);
          return;
        }
        draftRestored();
        setDraftState("ready");
        setCheckingDraft(false);
        if (!draft || appliedRef.current === draft) return;
        appliedRef.current = draft;
        applyDraftRef.current(draft);
        setRecovered(true);
      },
      () => {
        if (!mountedRef.current) return void saveCapture({});
        setDraftState("failed");
        setCheckingDraft(false);
      }
    );
  };

  // What was left half-done when the page was closed or reloaded.
  useEffect(() => {
    // If an earlier read failed or deferred a saved draft and another job is already in memory, wait until the form is free so they do not mix.
    const state = draftReadState();
    const retry = state === "failed" || state === "waiting";
    if (retry && hasCaptured) return;
    loadDraft(retry);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // When a failed or waiting draft is pending and the form becomes free again (after sending, queueing or clearing another job),
  // retry once from the current state so it never mixes into a new job or reads a stale closure.
  const wasFreeRef = useRef(canLoadDraft);
  useEffect(() => {
    const wasFree = wasFreeRef.current;
    wasFreeRef.current = canLoadDraft;
    if (canLoadDraft && (draftState === "waiting" || (draftState === "failed" && !wasFree))) loadDraft(true);
  }, [draftState, canLoadDraft]);

  // A phone that failed to read once may answer on returning to the app.
  useEffect(() => {
    if (draftState !== "failed" || !canLoadDraft) return;
    const onVisible = () => {
      if (document.visibilityState === "visible") loadDraft(true);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [draftState, canLoadDraft]);

  // The drafts of other tabs, and the ones that did not get to this form. They change while this screen is not in front.
  const otherDrafts = useSyncExternalStore(subscribeOtherDrafts, getOtherDrafts, getNoOtherDrafts);
  useEffect(() => {
    const look = () => {
      if (document.visibilityState === "visible") void findOtherDrafts();
    };
    look();
    document.addEventListener("visibilitychange", look);
    return () => document.removeEventListener("visibilitychange", look);
  }, [draftState]);
  // Until one is in the form, a second tap is ignored: it would mix two jobs, or add the same photos twice.
  const openingRef = useRef(false);
  const opening = async (open: () => Promise<Draft | null>) => {
    if (openingRef.current) return;
    openingRef.current = true;
    try {
      const draft = await open();
      // Painted before letting go: from there on the form is no longer free.
      if (draft) flushSync(() => applyDraftRef.current(draft));
    } finally {
      openingRef.current = false;
    }
  };
  const editOther = ({ slot }: OtherDraft) => opening(() => openOtherDraft(slot, () => mountedRef.current && canLoadDraftRef.current));
  const editRefused = (item: Pending) =>
    opening(async () => {
      const back = await returnToDraft(item, () => freeRef.current, () => mountedRef.current);
      if (back === "form") setDraftState("ready");
      if (back === "unsaved") {
        // The phone has neither: from here on the form is its only copy, and says so.
        keepKey(item);
        void discard(item.id);
      }
      if (back === "kept" && mountedRef.current) toast.error("Este teléfono no dejó pasarla al formulario. Sigue en “No se pudo armar”.");
      return back === "form" || back === "unsaved" ? item : null;
    });

  useEffect(() => {
    if (phase !== "done") return;
    // The ticket has to be seen coming out: the fixed console is taller than the
    // screen and from the generate button the ticket is out of view.
    window.scrollTo({ top: 0, behavior: scroll() });
  }, [phase]);

  // On phones the form comes back with the reason: focus, which was on the console, goes to the button to try again.
  useEffect(() => {
    if (phase !== "error" || !stacked()) return;
    generateRef.current?.focus({ preventScroll: true });
    generateRef.current?.scrollIntoView({ block: "center" });
  }, [phase]);

  // The example uses the same route as the user's photos and note (compressImages,
  // the same audio, the same POST): only where the files come from changes.
  const loadExample = async () => {
    if (!initialExample) return;
    clearError();
    setExampleError(false);
    setLoadingExample(true);
    try {
      photoState.clear();
      if (initialExample.withMedia) {
        const { photo, audio: voiceSample } = EXAMPLE_MEDIA;
        const [imageRes, audioRes] = await Promise.all([fetch(photo.url), fetch(voiceSample.url)]);
        if (!imageRes.ok || !audioRes.ok) throw new Error("example not available");
        const file = new File([await imageRes.blob()], photo.name, { type: photo.type });
        const voice = new Blob([await audioRes.blob()], { type: "audio/webm" });
        await photoState.add([file], false);
        voiceNote.load(voice, voiceSample.durationSeconds);
      } else {
        voiceNote.erase();
      }
      photoState.removeNotice();
      setNote(initialExample.note);
      setDraftNote("");
      setExample(true);
      // Show what was loaded and keep the generate button at hand (especially on phones).
      focusGenerate();
    } catch {
      setExampleError(true);
    } finally {
      setLoadingExample(false);
    }
  };

  // A photo still being reduced belongs to what is being emptied or replaced.
  const startOver = () => {
    dropUnfinished();
    reset();
    clearError();
    setExampleError(false);
  };

  // On reload the browser goes back to where the page was scrolled, with the notice out of view.
  useEffect(() => {
    if (recovered) recoveredRef.current?.scrollIntoView({ block: "center" });
  }, [recovered]);

  const ready = photos.length > 0 || audio !== null || note.trim().length > 3;
  // What is sent is always complete: neither a photo half-way nor a recording about to start.
  const settling = voiceNote.asking || preparing;
  const alreadyGenerated = phase === "done" && handedOff;
  const focused = busy || phase === "done";

  const another = () => {
    const before = generation.captured;
    if (before) clearHandedOver(before);
    if (photos.every((p) => before?.photos.includes(p.file))) photoState.removeNotice();
    generation.reset();
    // The button that was tapped leaves with the ticket: focus goes to the start of the form.
    requestAnimationFrame(() => {
      window.scrollTo({ top: 0 });
      formRef.current?.focus({ preventScroll: true });
    });
  };

  // What was already handed over is kept by the outbox until it is a quote: the next one starts blank.
  // While one is being prepared, only what is new is saved: leaving and coming back must not mix the two jobs.
  // While recording, useVoiceNote saves the audio so far.
  const { given } = generation;
  useEffect(() => {
    const sameVoice = given !== null && !recording && audio === given.audio;
    void saveCapture(
      handedOff
        ? EMPTY
        : {
            photos: given ? photos.filter((p) => !given.photos.includes(p.file)) : photos,
            seconds: sameVoice ? 0 : seconds,
            note: given && note.trim() === given.note.trim() ? "" : note,
            example: example && !given?.example,
            ...(recording ? {} : { audio: sameVoice ? null : audio, audioUrl: sameVoice ? null : audioUrl }),
          }
    );
  }, [handedOff, given, photos, audio, audioUrl, seconds, note, example, recording, draftState]);

  // On phones, with something loaded, "Generar" stays stuck to the bottom while the form is filled in.
  const fixedBar = ready && !alreadyGenerated;

  return (
    <div data-focused={focused || undefined} className="grid items-start gap-5 lg:grid-cols-[1fr_420px] lg:gap-6">
      <div
        ref={formRef}
        tabIndex={-1}
        role="group"
        aria-label="Datos del trabajo"
        className={cn("flex min-w-0 flex-col gap-4 outline-none", focused && "max-lg:hidden")}
      >
        <PendingQuotes ref={pendingRef} canEdit={free && draftState !== "reading"} onEdit={(item) => void editRefused(item)} />
        {recovered && !handedOff && (
          <Alert ref={recoveredRef} role="status" className="flex animate-rise items-center gap-2.5 py-2 pr-1">
            <HistoryIcon className="shrink-0" />
            <AlertDescription className="min-w-0 flex-1 text-foreground">
              <b className="font-semibold">Borrador recuperado.</b> Sigue donde te quedaste.
            </AlertDescription>
            <ConfirmDiscard
              title="¿Empezar de cero?"
              text="Se borran las fotos, la nota de voz y lo que escribiste."
              action="Empezar de cero"
              onConfirm={startOver}
            >
              <Button type="button" variant="ghost" size="sm" className="h-11 shrink-0">
                Empezar de cero
              </Button>
            </ConfirmDiscard>
          </Alert>
        )}
        <OtherDrafts drafts={otherDrafts} canEdit={canLoadDraft} onEdit={(draft) => void editOther(draft)} onDiscard={(draft) => void discardOtherDraft(draft)} />
        {draftState === "waiting" && !handedOff && (
          <Alert variant="warning" className="animate-rise">
            <TriangleAlertIcon />
            <AlertDescription>
              Tienes otro borrador guardado en este teléfono. Lo que captures aquí no lo borra, pero no se guarda si cierras Coti.
            </AlertDescription>
          </Alert>
        )}
        {draftState === "failed" && !handedOff && (
          <Alert variant="warning" className="animate-rise">
            <TriangleAlertIcon />
            <AlertDescription>
              {hasCaptured || recording
                ? "Este teléfono no dejó revisar si tenías un borrador guardado. Lo que captures aquí no borra el anterior, pero no se guarda si cierras Coti."
                : "Este teléfono no dejó revisar si tenías un borrador guardado. Si capturas otro trabajo, no se borra el anterior."}
              {canLoadDraft && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="mt-2 flex h-auto min-h-11 whitespace-normal"
                  aria-busy={checkingDraft}
                  aria-disabled={checkingDraft}
                  onClick={() => {
                    if (checkingDraft) return;
                    setCheckingDraft(true);
                    loadDraft(true);
                  }}
                >
                  {checkingDraft ? (
                    <>
                      <Spinner />
                      Revisando…
                    </>
                  ) : (
                    "Volver a revisar"
                  )}
                </Button>
              )}
            </AlertDescription>
          </Alert>
        )}
        {unsaved && draftState !== "failed" && draftState !== "waiting" && (ready || recording) && !handedOff && (
          <Alert variant="warning" className="animate-rise">
            <TriangleAlertIcon />
            <AlertDescription>Este teléfono no dejó guardar el borrador. No cierres Coti hasta generar la cotización.</AlertDescription>
          </Alert>
        )}
        {initialExample && (
          <ExampleCoupon
            example={example}
            // Loading the example replaces what is there: with a job of one's own, it would be lost.
            own={(ready || (preparing && !loadingExample)) && !example}
            loading={loadingExample}
            busy={busy}
            recording={recording}
            onUse={() => void loadExample()}
            onRemove={startOver}
          />
        )}
        {exampleError && !ready && (
          <Alert variant="destructive" className="animate-rise">
            <TriangleAlertIcon />
            <AlertDescription>No se pudo cargar el ejemplo. Revisa tu conexión y vuelve a tocar “Usar el ejemplo”.</AlertDescription>
          </Alert>
        )}
        {/* The voice says it all by itself; writing and photos are for whoever prefers them or wants to add something. */}
        <VoiceStep voice={voiceNote} example={example} ready={ready} />
        <Card>
          <CardContent className="flex flex-col gap-5">
            <NoteStep note={written} onNote={setNote} />
            <PhotosStep
              photos={photos}
              notice={photoState.notice}
              onAdd={(files) => void photoState.add(files)}
              onRemove={photoState.remove}
            />
          </CardContent>
        </Card>

        <div
          className={cn(
            "flex flex-col gap-3",
            // Bar stuck to the bottom on phones; it respects the iPhone's home gesture area.
            fixedBar &&
              "max-sm:animate-rise max-sm:sticky max-sm:bottom-0 max-sm:z-20 max-sm:-mx-4 max-sm:border-t max-sm:bg-background/95 max-sm:px-4 max-sm:pt-3 max-sm:pb-[calc(0.75rem+env(safe-area-inset-bottom))] max-sm:shadow-[0_-6px_16px_-12px_rgb(0_0_0/0.25)] max-sm:backdrop-blur-sm"
          )}
        >
          {/* Next to the button that caused it: above the bar, on a short phone it stayed off screen. */}
          {error && (
            <Alert variant="destructive" className="animate-rise">
              <TriangleAlertIcon />
              <AlertDescription>
                {error}
                {voiceFailed && audio && (photos.length > 0 || note.trim() !== "") && (
                  <Button type="button" variant="outline" size="sm" className="mt-2 flex h-11" disabled={recording || settling} onClick={() => void generate(true)}>
                    Seguir sin la nota de voz
                  </Button>
                )}
              </AlertDescription>
            </Alert>
          )}
          <div className={cn("flex flex-col gap-3 sm:flex-row sm:items-center", fixedBar && "max-sm:gap-1.5")}>
            <Button
              ref={generateRef}
              type="button"
              size="lg"
              // With the quote ready, the next step is the ticket: this one drops to secondary.
              variant={phase === "done" ? "outline" : "default"}
              onClick={() => void generate()}
              disabled={!ready || busy || alreadyGenerated || recording || settling}
              aria-busy={busy}
              aria-describedby="generate-help"
              className="h-auto min-h-14 w-full max-w-full px-[min(1.75rem,8vw)] py-2 text-center whitespace-normal sm:w-auto"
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
                ? "Tarda unos segundos. Si sales de aquí, se sigue armando."
                : recording
                  ? "Termina la grabación para generarla."
                  : voiceNote.asking
                    ? "Primero dale permiso al micrófono o cancela la grabación."
                    : preparing
                      ? "Preparando las fotos…"
                : alreadyGenerated
                  ? "Ya está lista. Cambia las fotos o las notas para armar otra."
                  : voiceSkipped
                  ? "Se arma sin esta nota de voz. Para usar tu voz, graba otra."
                  : ready
                  ? "Tarda unos segundos."
                  : "Con tu voz, un texto o una foto basta."}
            </p>
          </div>
        </div>
      </div>

      <AgentConsole generation={generation} ref={consoleRef} onAnother={another} />
    </div>
  );
}
