"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRightIcon, CameraIcon, CheckIcon, MicIcon, RotateCcwIcon, SparklesIcon, SquareIcon, TriangleAlertIcon, XIcon } from "lucide-react";
import type { AgentStep, Quote } from "@/lib/types";
import { money } from "@/lib/format";
import { compressImages } from "@/lib/client/compress-image";
import { cn } from "@/lib/utils";
import Ruler from "@/components/Ruler";
import Folio from "@/components/Folio";
import { EJEMPLO } from "@/components/ejemplo-nueva";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";

type Photo = { file: File; url: string };

const PIPELINE = [
  "Escuchando la nota de voz",
  "Leyendo las fotos del trabajo",
  "Buscando en tus precios",
  "Armando el PDF",
];

/** Respuesta de error de la API (llegó al servidor): trae su mensaje y el código. */
class ApiFailure extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
  }
}

export default function NewQuoteClient() {
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [audio, setAudio] = useState<Blob | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [dragging, setDragging] = useState(false);

  const [phase, setPhase] = useState<"idle" | "working" | "done" | "error">("idle");
  const [waitIndex, setWaitIndex] = useState(0);
  const [steps, setSteps] = useState<AgentStep[]>([]);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [demo, setDemo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Si la API frenó la solicitud por límite de uso (429/503): esperar en vez de reintentar ya.
  const [limited, setLimited] = useState(false);
  const [example, setExample] = useState(false);
  const [loadingExample, setLoadingExample] = useState(false);

  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const reveal = useRef<ReturnType<typeof setInterval> | null>(null);
  const consoleRef = useRef<HTMLDivElement | null>(null);
  const generateRef = useRef<HTMLButtonElement | null>(null);
  const resultRef = useRef<HTMLDivElement | null>(null);
  // Evita dos envíos si tocan el botón dos veces antes de que se deshabilite.
  const submitting = useRef(false);

  // En celular la consola queda debajo del formulario: la traemos a la vista
  // para que se vea el avance y, al final, el total con el botón para enviar.
  const isStacked = () =>
    typeof window !== "undefined" && window.matchMedia("(max-width: 1023px)").matches;

  useEffect(() => {
    if (phase === "done" && isStacked()) {
      resultRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [phase]);

  useEffect(() => {
    return () => {
      if (timer.current) clearInterval(timer.current);
      if (reveal.current) clearInterval(reveal.current);
    };
  }, []);

  const addFiles = useCallback(async (files: FileList | File[]) => {
    const list = Array.from(files).filter((f) => f.type.startsWith("image/"));
    const compressed = await compressImages(list.slice(0, 6));
    setPhotos((prev) => {
      const next = [...prev];
      for (const file of compressed) {
        if (next.length >= 6) break;
        next.push({ file, url: URL.createObjectURL(file) });
      }
      return next;
    });
  }, []);

  /** La nota de voz que se va a enviar: la grabada o la del ejemplo. */
  const setVoice = (blob: Blob) => {
    setAudio(blob);
    setAudioUrl(URL.createObjectURL(blob));
  };

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      chunks.current = [];
      // Safari en iPhone no graba webm: ahí usamos mp4.
      const mimeType = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find((t) =>
        MediaRecorder.isTypeSupported(t)
      );
      const mr = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      mr.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.current.push(e.data);
      };
      mr.onstop = () => {
        const type = (mr.mimeType || mimeType || "audio/webm").split(";")[0];
        setVoice(new Blob(chunks.current, { type }));
        stream.getTracks().forEach((t) => t.stop());
      };
      mr.start();
      setExample(false);
      recorder.current = mr;
      setRecording(true);
      setSeconds(0);
      timer.current = setInterval(() => setSeconds((s) => s + 1), 1000);
    } catch {
      setError(
        "No se pudo usar el micrófono. Dale permiso al navegador o escribe la nota en el paso 3."
      );
    }
  };

  const stopRecording = () => {
    recorder.current?.stop();
    recorder.current = null;
    setRecording(false);
    if (timer.current) clearInterval(timer.current);
  };

  const resetAudio = () => {
    setAudio(null);
    setAudioUrl(null);
    setSeconds(0);
  };

  // El ejemplo usa la misma ruta que las fotos y la nota del usuario (compressImages,
  // el mismo audio, el mismo POST): solo cambia de dónde salen los archivos.
  const loadExample = async () => {
    setError(null);
    setLimited(false);
    setLoadingExample(true);
    try {
      const [foto, nota] = await Promise.all([fetch(EJEMPLO.foto.url), fetch(EJEMPLO.audio.url)]);
      if (!foto.ok || !nota.ok) throw new Error("ejemplo no disponible");
      const photo = new File([await foto.blob()], EJEMPLO.foto.nombre, { type: EJEMPLO.foto.tipo });
      const voice = new Blob([await nota.blob()], { type: "audio/webm" });

      setPhotos([]);
      await addFiles([photo]);
      setVoice(voice);
      setSeconds(EJEMPLO.audio.segundos);
      setNote(EJEMPLO.nota);
      setExample(true);
      // Que se vea lo cargado y el botón de generar quede a mano (sobre todo en celular).
      requestAnimationFrame(() => {
        generateRef.current?.focus({ preventScroll: true });
        if (isStacked()) generateRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      });
    } catch {
      setError("No se pudo cargar el ejemplo. Revisa tu conexión y vuelve a tocar “Probar con un ejemplo”.");
    } finally {
      setLoadingExample(false);
    }
  };

  const clearExample = () => {
    setPhotos([]);
    resetAudio();
    setNote("");
    setExample(false);
    setError(null);
    setLimited(false);
  };

  const submit = async () => {
    if (submitting.current) return;
    submitting.current = true;
    setPhase("working");
    setError(null);
    setLimited(false);
    setSteps([]);
    setQuote(null);
    setWaitIndex(0);
    if (isStacked()) {
      consoleRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }

    const wait = setInterval(
      () => setWaitIndex((i) => (i + 1) % PIPELINE.length),
      1400
    );

    try {
      const form = new FormData();
      photos.forEach((p) => form.append("photos", p.file));
      if (audio) form.append("audio", audio, audio.type.includes("mp4") ? "nota.m4a" : "nota.webm");
      if (note.trim()) form.append("note", note.trim());

      const res = await fetch("/api/quotes", { method: "POST", body: form });
      const data = (await res.json()) as {
        quote?: Quote;
        demo?: boolean;
        error?: string;
      };
      clearInterval(wait);

      if (!res.ok || !data.quote) {
        throw new ApiFailure(data.error || "No pude armar la cotización.", res.status);
      }

      setQuote(data.quote);
      setDemo(Boolean(data.demo));

      // Revelamos los pasos del agente uno por uno para que se vea el trabajo.
      let i = 0;
      reveal.current = setInterval(() => {
        i += 1;
        setSteps(data.quote!.steps.slice(0, i));
        if (i >= data.quote!.steps.length) {
          if (reveal.current) clearInterval(reveal.current);
          setPhase("done");
          submitting.current = false;
        }
      }, 620);
    } catch (e) {
      clearInterval(wait);
      if (e instanceof ApiFailure) {
        // La API ya dice qué pasó y, si hay que esperar, cuánto: se muestra tal cual.
        const hayQueEsperar = e.status === 429 || e.status === 503;
        setLimited(hayQueEsperar);
        setError(hayQueEsperar ? e.message : `${e.message} Toca “Generar cotización” otra vez.`);
      } else {
        setError("No hubo conexión con Coti. Revisa tu internet y toca “Generar cotización” otra vez.");
      }
      setPhase("error");
      submitting.current = false;
    }
  };

  const ready = photos.length > 0 || audio !== null || note.trim().length > 3;
  const busy = phase === "working";

  const statusLabel =
    phase === "done" ? "Listo" : busy ? "Trabajando" : phase === "error" ? "Se detuvo" : "Agente Coti";

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[1fr_420px] lg:gap-6">
      {/* Formulario */}
      <div className="flex flex-col gap-4">
        <section
          aria-labelledby="ejemplo-titulo"
          className="flex flex-col gap-4 rounded-2xl border border-primary/25 bg-primary-soft p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5"
        >
          <div className="flex items-start gap-3">
            <span
              aria-hidden
              className="flex size-10 shrink-0 items-center justify-center rounded-full bg-card text-primary-text shadow-sm"
            >
              <SparklesIcon className="size-5" />
            </span>
            <div className="flex min-w-0 flex-col gap-0.5">
              <h2 id="ejemplo-titulo" className="type-heading text-foreground">
                {example ? "Ejemplo cargado" : "¿No tienes una azotea a la mano?"}
              </h2>
              <p className="type-caption text-primary-soft-foreground">
                {example
                  ? "Una azotea con grietas en Zapopan: una foto y una nota de voz de 17 s. Revisa lo de abajo y toca “Generar cotización”."
                  : "Carga una foto y una nota de voz de ejemplo y mira a Coti armar la cotización completa."}
              </p>
            </div>
          </div>
          {example ? (
            <Button
              type="button"
              variant="outline"
              onClick={clearExample}
              disabled={busy}
              className="w-full sm:w-auto"
            >
              <XIcon data-icon="inline-start" />
              Quitar ejemplo
            </Button>
          ) : (
            <Button
              type="button"
              variant="outline"
              onClick={() => void loadExample()}
              disabled={busy || recording || loadingExample}
              className="w-full sm:w-auto"
            >
              {loadingExample ? (
                <>
                  <Spinner data-icon="inline-start" />
                  Cargando ejemplo…
                </>
              ) : (
                "Probar con un ejemplo"
              )}
            </Button>
          )}
        </section>

        <Card>
          <CardHeader>
            <StepTitle n={1}>Fotos del trabajo</StepTitle>
            <CardAction>
              <span className="type-code tnum text-muted-foreground">{photos.length}/6</span>
            </CardAction>
            <CardDescription>La azotea, el muro, la fuga. Lo que le tomarías a tu ayudante.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <label
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                addFiles(e.dataTransfer.files);
              }}
              className={cn(
                "flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed px-4 py-7 text-center transition-colors focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-ring",
                dragging
                  ? "border-primary bg-primary-soft"
                  : "border-input bg-background hover:border-foreground/50"
              )}
            >
              <input
                type="file"
                accept="image/*"
                capture="environment"
                multiple
                className="sr-only"
                onChange={(e) => {
                  if (e.target.files) void addFiles(e.target.files);
                  e.target.value = "";
                }}
              />
              <span className="mb-1 flex size-12 items-center justify-center rounded-full bg-card text-primary-text shadow-sm">
                <CameraIcon aria-hidden className="size-5" />
              </span>
              <span className="type-body font-semibold text-foreground">
                {photos.length > 0 ? "Agregar otra foto" : "Tomar o subir foto"}
              </span>
              <span className="type-caption text-muted-foreground">Hasta 6 fotos</span>
            </label>

            {photos.length > 0 && (
              <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                {photos.map((p, i) => (
                  <li key={p.url} className="relative aspect-square overflow-hidden rounded-lg">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={p.url}
                      alt={`Foto ${i + 1}`}
                      className="size-full object-cover outline outline-1 -outline-offset-1 outline-black/10"
                    />
                    {/* Siempre visible: en celular no existe el hover. */}
                    <button
                      type="button"
                      onClick={() => setPhotos((prev) => prev.filter((x) => x.url !== p.url))}
                      className="absolute right-0 top-0 flex size-11 items-start justify-end p-1.5"
                      aria-label={`Quitar foto ${i + 1}`}
                    >
                      <span className="flex size-7 items-center justify-center rounded-full bg-foreground/75 text-background">
                        <XIcon aria-hidden className="size-4" strokeWidth={2.5} />
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <StepTitle n={2}>Nota de voz</StepTitle>
            <CardDescription>Qué es, cuánto mide, para cuándo y cualquier detalle que importe.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex items-center gap-4 rounded-xl bg-background px-4 py-4">
              {!audio && !recording && (
                <Button
                  type="button"
                  size="icon-lg"
                  onClick={startRecording}
                  className="size-14 shrink-0 rounded-full shadow-sm"
                  aria-label="Grabar nota de voz"
                >
                  <MicIcon />
                </Button>
              )}

              {recording && (
                <Button
                  type="button"
                  variant="destructive"
                  size="icon-lg"
                  onClick={stopRecording}
                  className="size-14 shrink-0 rounded-full"
                  aria-label="Terminar grabación"
                >
                  <SquareIcon className="fill-current" />
                </Button>
              )}

              {audio && !recording && (
                <Button
                  type="button"
                  variant="outline"
                  size="icon-lg"
                  onClick={() => {
                    resetAudio();
                    startRecording();
                  }}
                  className="size-14 shrink-0 rounded-full"
                  aria-label="Borrar y grabar otra vez"
                >
                  <RotateCcwIcon />
                </Button>
              )}

              <div className="min-w-0 flex-1">
                {recording ? (
                  <div aria-live="polite" className="flex flex-col gap-0.5">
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
                  <div className="flex flex-col gap-1">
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

        <Card>
          <CardContent>
            <Field>
              <label htmlFor="nota-escrita" className="type-heading text-foreground">
                <StepNumber n={3} />
                Nota escrita <span className="font-normal text-muted-foreground">(opcional)</span>
              </label>
              <Textarea
                id="nota-escrita"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                rows={3}
                placeholder="Ej. El cliente es Roberto, su cel es 33 1677 2210 y quiere que sea para el viernes."
                className="resize-none"
              />
            </Field>
          </CardContent>
        </Card>

        {error && (
          <Alert variant="destructive">
            <TriangleAlertIcon />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <Button
            ref={generateRef}
            type="button"
            size="lg"
            onClick={submit}
            disabled={!ready || busy}
            className="w-full px-7 sm:w-auto"
          >
            {busy ? (
              <>
                <Spinner data-icon="inline-start" />
                Armando tu cotización…
              </>
            ) : (
              "Generar cotización"
            )}
          </Button>
          <p className="type-body-sm text-muted-foreground">
            {busy
              ? "Tarda unos segundos. No cierres la pantalla."
              : ready
                ? "Tarda unos segundos."
                : "Agrega al menos una foto, una nota de voz o una nota escrita."}
          </p>
        </div>
      </div>

      {/* Consola del agente */}
      <aside ref={consoleRef} className="flex scroll-mt-32 flex-col gap-3 lg:sticky lg:top-24" aria-live="polite">
        <div className="overflow-hidden rounded-2xl bg-console text-console-foreground shadow-lg">
          <div className="flex items-center justify-between gap-3 border-b border-console-line px-5 py-4">
            <div className="flex items-center gap-2.5">
              <span
                aria-hidden
                className={cn(
                  "size-2 rounded-[2px]",
                  busy
                    ? "animate-pulse-dot bg-console-active"
                    : phase === "done"
                      ? "bg-console-success"
                      : "bg-console-subtle"
                )}
              />
              <span className="type-eyebrow text-console-foreground">{statusLabel}</span>
            </div>
            {demo && <Badge variant="console">Demo</Badge>}
          </div>

          <div className="px-5 py-5">
            {phase === "idle" && (
              <div className="flex flex-col gap-4">
                <p className="type-body text-console-foreground">
                  Cuando le des generar, Coti va a hacer esto por ti:
                </p>
                <ol className="flex flex-col gap-3">
                  {[...PIPELINE, "Te la deja lista para mandar por WhatsApp"].map((p, i) => (
                    <li key={p} className="type-body-sm flex items-baseline gap-3 text-console-muted">
                      <span className="type-code w-6 shrink-0 text-console-subtle">
                        {String(i + 1).padStart(2, "0")}
                      </span>
                      {p}
                    </li>
                  ))}
                </ol>
              </div>
            )}

            {busy && steps.length === 0 && (
              <ol className="flex flex-col gap-3 py-1">
                {PIPELINE.map((p, i) => (
                  <li
                    key={p}
                    className={cn(
                      "type-body-sm flex items-center gap-3 transition-colors",
                      i === waitIndex ? "text-console-foreground" : "text-console-subtle"
                    )}
                  >
                    <span
                      aria-hidden
                      className={cn(
                        "size-1.5 rounded-[1px]",
                        i === waitIndex ? "animate-pulse-dot bg-console-active" : "bg-console-line"
                      )}
                    />
                    {p}
                  </li>
                ))}
              </ol>
            )}

            {(steps.length > 0 || phase === "done") && (
              <ol className="flex flex-col gap-4">
                {steps.map((s) => (
                  <li key={s.id} className="animate-rise flex items-start gap-3">
                    <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-[4px] bg-console-success/15 text-console-success">
                      <CheckIcon aria-hidden className="size-3.5" strokeWidth={3} />
                    </span>
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <p className="type-body font-medium text-console-foreground">{s.label}</p>
                      <p className="type-caption break-words text-console-muted">{s.detail}</p>
                      <p className="type-code mt-0.5 text-console-subtle">
                        {s.tool} · {stepTime(s)}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            )}

            {phase === "error" && (
              <div className="flex flex-col gap-2">
                <p className="type-body font-medium text-console-foreground">No se pudo armar esta vez.</p>
                <p className="type-body-sm text-console-muted">
                  {limited
                    ? "Tus fotos y tu nota siguen aquí. Espera unos minutos y toca “Generar cotización”."
                    : "Tus fotos y tu nota siguen aquí. Toca “Generar cotización” para intentarlo otra vez."}
                </p>
              </div>
            )}

            {phase === "done" && quote && (
              <div ref={resultRef} className="mt-5 flex flex-col gap-1 border-t border-console-line pt-5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="type-caption text-console-muted">Cotización lista</span>
                  <Folio className="text-console-active">{quote.folio}</Folio>
                </div>
                <p className="type-caption mt-2 text-console-muted">Total con IVA</p>
                <p className="type-amount-xl break-words">{money(quote.total)}</p>
                <p className="type-body text-console-muted">
                  Anticipo para arrancar:{" "}
                  <span className="tnum font-semibold text-console-foreground">{money(quote.anticipo)}</span>
                </p>
                <Ruler className="mt-3 text-console-line" />
                <Button asChild variant="paper" size="lg" className="mt-3 w-full">
                  <Link href={`/cotizacion/${quote.id}`}>
                    Ver y enviar la cotización
                    <ArrowRightIcon data-icon="inline-end" />
                  </Link>
                </Button>
              </div>
            )}
          </div>
        </div>

        <p className="type-caption px-1 text-muted-foreground">
          Coti no inventa precios: usa tu catálogo de{" "}
          <Link href="/precios" className="font-semibold text-foreground underline underline-offset-2">
            Mis precios
          </Link>
          . Si falta un dato, lo deja anotado para la visita.
        </p>
      </aside>
    </div>
  );
}

function StepNumber({ n }: { n: number }) {
  return (
    <span aria-hidden className="type-code mr-2 text-primary-text">
      {String(n).padStart(2, "0")}
    </span>
  );
}

function StepTitle({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <h2 className="type-heading text-foreground">
      <StepNumber n={n} />
      {children}
    </h2>
  );
}

/** Duración medida del paso; si se hizo dentro de otra llamada, lo dice en vez de inventar un tiempo. */
function stepTime(s: AgentStep): string {
  if (s.sharedWith) return `incluido en ${s.sharedWith}`;
  if (s.ms >= 1000) return `${(s.ms / 1000).toFixed(1)} s`;
  if (s.ms < 1) return "<1 ms";
  return `${Math.round(s.ms)} ms`;
}
