"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRightIcon, CameraIcon, CheckIcon, CircleAlertIcon, MicIcon, RotateCcwIcon, SquareIcon, TicketIcon, TriangleAlertIcon, XIcon } from "lucide-react";
import type { AgentStep, Quote } from "@/lib/types";
import { money2 } from "@/lib/format";
import { compressImages } from "@/lib/client/compress-image";
import { cn } from "@/lib/utils";
import Folio from "@/components/Folio";
import { EJEMPLO } from "@/components/ejemplo-nueva";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import { ButtonFaces } from "@/components/ui/button-faces";
import { Textarea } from "@/components/ui/textarea";

type Photo = { file: File; url: string };

/** Lo que se ve mientras Coti trabaja: en gerundio, porque está pasando. */
const PIPELINE = [
  "Escuchando la nota de voz",
  "Leyendo las fotos del trabajo",
  "Buscando en tus precios",
  "Armando el PDF",
];

/** Lo mismo antes de generar: en infinitivo, porque todavía no empieza. */
const PASOS_PREVIOS = [
  "Escuchar la nota de voz",
  "Leer las fotos del trabajo",
  "Buscar en tus precios",
  "Armar el PDF",
  "Dejártela lista para mandar por WhatsApp",
];

/** Límite de la nota escrita; el servidor recorta lo que pase de aquí (lib/schemas.ts). */
const NOTA_MAX = 2000;

/** Respuesta de error de la API (llegó al servidor): trae su mensaje y el código. */
class ApiFailure extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
  }
}

/** Hubo respuesta, pero no se pudo leer (un 502 del proxy, una página HTML…). */
const RESPUESTA_ILEGIBLE = "Coti no respondió bien. Inténtalo en un momento y toca “Generar cotización” otra vez.";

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
  // Archivos que no eran imágenes: se avisa en vez de ignorarlos callados.
  const [aviso, setAviso] = useState<string | null>(null);
  // Con qué fotos, audio y nota se armó la última cotización: sin cambios no se vuelve a generar.
  const [firmaGenerada, setFirmaGenerada] = useState<string | null>(null);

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
  const desplazar = (): ScrollBehavior =>
    window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";

  useEffect(() => {
    if (phase !== "done") return;
    // El ticket tiene que verse salir. En celular subimos hasta la ranura; en
    // escritorio volvemos arriba, porque la consola fija es más alta que la
    // pantalla y desde el botón de generar el ticket queda fuera de la vista.
    if (isStacked()) resultRef.current?.scrollIntoView({ behavior: desplazar(), block: "start" });
    else window.scrollTo({ top: 0, behavior: desplazar() });
  }, [phase]);

  useEffect(() => {
    return () => {
      if (timer.current) clearInterval(timer.current);
      if (reveal.current) clearInterval(reveal.current);
    };
  }, []);

  const addFiles = useCallback(async (files: FileList | File[]) => {
    const todos = Array.from(files);
    const list = todos.filter((f) => f.type.startsWith("image/"));
    const fuera = todos.length - list.length;
    setAviso(
      fuera === 0
        ? null
        : fuera === 1 && todos.length === 1
          ? `“${todos[0].name}” no es una foto. Sube una imagen JPG, PNG o HEIC.`
          : `${fuera} ${fuera === 1 ? "archivo no es foto y no se agregó" : "archivos no son fotos y no se agregaron"}. Sube imágenes JPG, PNG o HEIC.`
    );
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
      setAviso(null);
      setNote(EJEMPLO.nota);
      setExample(true);
      // Que se vea lo cargado y el botón de generar quede a mano (sobre todo en celular).
      requestAnimationFrame(() => {
        generateRef.current?.focus({ preventScroll: true });
        if (isStacked()) generateRef.current?.scrollIntoView({ behavior: desplazar(), block: "center" });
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
    setAviso(null);
    setLimited(false);
  };

  const submit = async () => {
    if (submitting.current) return;
    submitting.current = true;
    const firma = firmaActual;
    setPhase("working");
    setError(null);
    setLimited(false);
    setSteps([]);
    setQuote(null);
    setWaitIndex(0);
    if (isStacked()) {
      consoleRef.current?.scrollIntoView({ behavior: desplazar(), block: "start" });
    }

    // Avanza hasta el último paso y se queda ahí: volver al primero parece que empezó otra vez.
    const wait = setInterval(
      () => setWaitIndex((i) => Math.min(i + 1, PIPELINE.length - 1)),
      1400
    );

    try {
      const form = new FormData();
      photos.forEach((p) => form.append("photos", p.file));
      if (audio) form.append("audio", audio, audio.type.includes("mp4") ? "nota.m4a" : "nota.webm");
      if (note.trim()) form.append("note", note.trim());

      const res = await fetch("/api/quotes", { method: "POST", body: form });
      let data: { quote?: Quote; demo?: boolean; error?: string };
      try {
        data = (await res.json()) as typeof data;
      } catch {
        // Llegó algo que no es la respuesta de Coti: no es culpa del internet de la persona.
        throw new ApiFailure(RESPUESTA_ILEGIBLE, res.status);
      }
      clearInterval(wait);

      if (!res.ok || !data.quote) {
        throw new ApiFailure(
          typeof data.error === "string" && data.error.trim()
            ? `${data.error} Toca “Generar cotización” otra vez.`
            : RESPUESTA_ILEGIBLE,
          res.status
        );
      }

      setQuote(data.quote);
      setDemo(Boolean(data.demo));
      setFirmaGenerada(firma);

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
        setError(hayQueEsperar ? e.message.replace(/ Toca “Generar cotización” otra vez\.$/, "") : e.message);
      } else {
        setError("No hubo conexión con Coti. Revisa tu internet y toca “Generar cotización” otra vez.");
      }
      setPhase("error");
      submitting.current = false;
    }
  };

  const ready = photos.length > 0 || audio !== null || note.trim().length > 3;
  const busy = phase === "working";
  const firmaActual = [photos.map((p) => p.url).join("|"), audioUrl ?? "", note.trim()].join("#");
  // Ya se armó con esto mismo: otro toque solo crearía un duplicado.
  const yaGenerada = phase === "done" && firmaGenerada === firmaActual;

  const statusLabel =
    phase === "done" ? "Listo" : busy ? "Trabajando" : phase === "error" ? "Se detuvo" : "Agente Coti";

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[1fr_420px] lg:gap-6">
      {/* Formulario */}
      <div className="flex flex-col gap-4">
        <section
          aria-labelledby="ejemplo-titulo"
          /* Cupón recortable: plano y punteado, para no competir con los tres pasos. */
          className="flex flex-col gap-4 rounded-xl border-[1.5px] border-dashed border-primary/45 bg-primary-soft/60 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5"
        >
          <div className="flex items-start gap-3">
            <TicketIcon aria-hidden className="mt-0.5 size-6 shrink-0 -rotate-12 text-primary-text" />
            <div className="flex min-w-0 flex-col gap-0.5">
              <h2 id="ejemplo-titulo" className="type-heading text-foreground">
                {example ? "Ejemplo cargado" : "¿No tienes una azotea a la mano?"}
              </h2>
              <p className="type-caption text-muted-foreground">
                {example
                  ? `Una azotea con grietas en Zapopan: una foto y una nota de voz de ${EJEMPLO.audio.segundos} s. Revisa lo de abajo y toca “Generar cotización”.`
                  : "Carga una foto y una nota de ejemplo y mira cómo sale el ticket."}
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
              aria-busy={loadingExample}
              className="w-full sm:w-auto"
            >
              <ButtonFaces
                active={loadingExample ? "busy" : "idle"}
                faces={{
                  idle: "Probar con un ejemplo",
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
                "group/drop flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-[1.5px] border-dashed px-4 py-7 text-center inset-shadow-well transition-[border-color,background-color,scale] duration-200 ease-out active:scale-[0.99] focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-ring",
                dragging
                  ? "border-primary bg-primary-soft"
                  : "border-input bg-muted hover:border-foreground/60"
              )}
            >
              <input
                type="file"
                accept="image/*"
                multiple
                className="sr-only"
                onChange={(e) => {
                  if (e.target.files) void addFiles(e.target.files);
                  e.target.value = "";
                }}
              />
              <span
                className={cn(
                  "key mb-2 flex size-12 items-center justify-center rounded-xl bg-card text-primary-text transition-[scale,translate,box-shadow] duration-150 ease-out group-active/drop:key-down",
                  dragging ? "scale-110" : "group-hover/drop:scale-105"
                )}
              >
                <CameraIcon aria-hidden className="size-5" />
              </span>
              <span className="type-body font-semibold text-foreground">
                {photos.length > 0 ? "Agregar otra foto" : "Tomar o subir foto"}
              </span>
              <span className="type-caption text-muted-foreground">Hasta 6 fotos</span>
            </label>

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
                      onClick={() => setPhotos((prev) => prev.filter((x) => x.url !== p.url))}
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

        <Card>
          <CardHeader>
            <StepTitle n={2} done={audio !== null}>
              Nota de voz
            </StepTitle>
            <CardDescription>Qué es, cuánto mide, para cuándo y cualquier detalle que importe.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex items-center gap-4 rounded-xl bg-muted px-4 py-4 inset-shadow-well">
              {/* Un solo botón que cambia de función: si fueran tres, el foco se perdería al tocarlo. */}
              <Button
                type="button"
                size="icon-lg"
                variant={recording ? "destructive" : audio || ready ? "outline" : "default"}
                onClick={
                  recording
                    ? stopRecording
                    : audio
                      ? () => {
                          resetAudio();
                          startRecording();
                        }
                      : startRecording
                }
                className="size-14 shrink-0 rounded-full"
                aria-label={
                  recording ? "Terminar grabación" : audio ? "Borrar y grabar otra vez" : "Grabar nota de voz"
                }
              >
                {/* El icono entra con escala y desenfoque: se lee como un solo botón que cambia, no dos que se cruzan. */}
                <span
                  key={recording ? "rec" : audio ? "otra" : "mic"}
                  className="flex transition-[opacity,scale,filter] duration-200 ease-out starting:scale-50 starting:opacity-0 starting:blur-[3px]"
                >
                  {recording ? <SquareIcon className="fill-current" /> : audio ? <RotateCcwIcon /> : <MicIcon />}
                </span>
              </Button>

              {/* Aviso para lector de pantalla: solo cambia al empezar o terminar, no cada segundo. */}
              <span role="status" className="sr-only">
                {recording ? "Grabando nota de voz" : audio ? "Nota de voz lista" : ""}
              </span>

              <div className="min-w-0 flex-1">
                {recording ? (
                  <div key="rec" className="animate-fade-in flex flex-col gap-0.5">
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
                  <div key="audio" className="animate-fade-in flex flex-col gap-1">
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
                <StepNumber n={3} done={note.trim().length > 3} />
                Nota escrita <span className="font-normal text-muted-foreground">(opcional)</span>
              </label>
              <Textarea
                id="nota-escrita"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                rows={3}
                maxLength={NOTA_MAX}
                aria-describedby={note.length > NOTA_MAX * 0.8 ? "nota-contador" : undefined}
                placeholder="Ej. El cliente es Roberto, su cel es 33 1677 2210 y quiere que sea para el viernes."
                className="resize-none"
              />
              {/* Solo aparece cerca del límite: casi nadie escribe tanto. */}
              {note.length > NOTA_MAX * 0.8 && (
                <p id="nota-contador" className="type-micro tnum text-right text-muted-foreground">
                  {note.length.toLocaleString("es-MX")} de {NOTA_MAX.toLocaleString("es-MX")} caracteres
                </p>
              )}
            </Field>
          </CardContent>
        </Card>

        {error && (
          <Alert variant="destructive" className="animate-rise">
            <TriangleAlertIcon />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <Button
            ref={generateRef}
            type="button"
            size="lg"
            // Con la cotización lista, el siguiente paso es el ticket: este baja a secundario.
            variant={phase === "done" ? "outline" : "default"}
            onClick={submit}
            disabled={!ready || busy || yaGenerada}
            aria-busy={busy}
            aria-describedby="generar-ayuda"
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
          <p id="generar-ayuda" className="type-body-sm text-muted-foreground">
            {busy
              ? "Tarda unos segundos. No cierres la pantalla."
              : yaGenerada
                ? "Ya está lista. Cambia las fotos o las notas para armar otra."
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
                  "size-2 rounded-[2px] transition-colors duration-300",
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

          {/* El ticket sale impreso por la ranura, arriba del registro de pasos. */}
          {phase === "done" && quote && <TicketImpreso ref={resultRef} quote={quote} />}

          <div className="px-5 py-5">
            {phase === "done" && <p className="type-eyebrow mb-4 text-console-subtle">Cómo la armé</p>}
            {phase === "idle" && (
              <div className="flex flex-col gap-4">
                <p className="type-body text-console-foreground">
                  Cuando le des generar, Coti va a hacer esto por ti:
                </p>
                <ol className="flex flex-col gap-3">
                  {PASOS_PREVIOS.map((p, i) => (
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
              <ol className="animate-fade-in flex flex-col gap-3 py-1">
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
                    <span className="animate-pop mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-[4px] bg-console-success/15 text-console-success [animation-delay:120ms]">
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
              <div className="animate-fade-in flex flex-col gap-2">
                <p className="type-body font-medium text-console-foreground">No se pudo armar esta vez.</p>
                <p className="type-body-sm text-console-muted">
                  {limited
                    ? "Tus fotos y tu nota siguen aquí. Espera unos minutos y toca “Generar cotización”."
                    : "Tus fotos y tu nota siguen aquí. Toca “Generar cotización” para intentarlo otra vez."}
                </p>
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

/** Lo que sale de la impresora: el resumen de la cotización en papel. */
function TicketImpreso({ quote, ref }: { quote: Quote; ref: React.Ref<HTMLDivElement> }) {
  return (
    <div ref={ref} className="scroll-mt-32 px-3 pt-3">
      {/* Labio de la impresora y ranura: el papel sale por debajo. */}
      <div aria-hidden className="rounded-full border-b border-console-subtle/60 bg-console-line p-1">
        <div className="h-1.5 rounded-full bg-inverse-edge" />
      </div>
      <div className="animate-print -mt-1">
        <div className="flex min-h-0 flex-col justify-end overflow-hidden">
          <div className="edge-torn mx-2.5 shrink-0 bg-card px-4 pt-5 pb-7 text-foreground">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="type-eyebrow text-muted-foreground">Cotización lista</span>
              <Folio>{quote.folio}</Folio>
            </div>
            <p className="type-heading mt-1 break-words">{quote.cliente.nombre || "Cliente sin nombre"}</p>

            <ul className="mt-3 flex flex-col gap-1.5 border-y-[1.5px] border-dashed border-cut py-3">
              {quote.items.map((it, i) => (
                <li key={i} className="flex items-baseline gap-2">
                  <span className="type-caption min-w-0 break-words text-muted-foreground">{it.descripcion}</span>
                  <span aria-hidden className="leader" />
                  <span className="type-caption tnum shrink-0 font-medium">{money2(it.total)}</span>
                </li>
              ))}
            </ul>

            <p className="type-eyebrow mt-3 text-muted-foreground">Total con IVA</p>
            <p className="type-amount-xl mt-1 break-words">{money2(quote.total)}</p>
            <p className="type-body mt-1 text-muted-foreground">
              Anticipo para arrancar:{" "}
              <span className="tnum font-semibold text-foreground">{money2(quote.anticipo)}</span>
            </p>

            <Button asChild size="lg" className="mt-4 w-full">
              <Link href={`/cotizacion/${quote.id}`}>
                Ver y enviar la cotización
                <ArrowRightIcon data-icon="inline-end" />
              </Link>
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Número del paso; al completarse se vuelve palomita para ver de un vistazo qué falta. */
function StepNumber({ n, done }: { n: number; done: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        "type-code mr-2.5 inline-flex size-7 items-center justify-center rounded-md align-[-0.4em] transition-colors duration-200",
        done ? "bg-success text-card" : "bg-primary-soft text-primary-text"
      )}
    >
      {done ? <CheckIcon className="size-4" strokeWidth={3} /> : String(n).padStart(2, "0")}
    </span>
  );
}

function StepTitle({ n, done, children }: { n: number; done: boolean; children: React.ReactNode }) {
  return (
    <h2 className="type-heading text-foreground">
      <StepNumber n={n} done={done} />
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
