"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { ArrowRightIcon, PencilIcon, CameraIcon, CheckIcon, CircleAlertIcon, MicIcon, RotateCcwIcon, SquareIcon, TicketIcon, TriangleAlertIcon, XIcon } from "lucide-react";
import { useRefrescar } from "@/lib/client/refrescar";
import Enlace from "@/components/Enlace";
import type { AgentStep, Quote } from "@/lib/types";
import { money2 } from "@/lib/format";
import { faltaTelefono, normalizarTelefono } from "@/lib/cliente";
import { apiError } from "@/lib/client/api-error";
import { cambiarEstado, linkDePago, mensajeCotizacion, useOrigin } from "@/lib/client/enviar";
import { waLink } from "@/lib/whatsapp";
import WhatsAppIcon from "@/components/icons/WhatsAppIcon";
import { compressImages } from "@/lib/client/compress-image";
import { cn } from "@/lib/utils";
import Folio from "@/components/Folio";
import { EJEMPLO_MEDIOS } from "@/components/ejemplo-nueva";
import type { EjemploNueva } from "@/lib/plantillas";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { Field, FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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

/**
 * Lo capturado y sin generar. Vive fuera del componente para que siga ahí si la persona va a
 * revisar un precio y regresa; al recargar la página o cambiar de cuenta se borra.
 */
type Captura = { photos: Photo[]; audio: Blob | null; audioUrl: string | null; seconds: number; note: string; example: boolean };
const VACIA: Captura = { photos: [], audio: null, audioUrl: null, seconds: 0, note: "", example: false };
let captura = VACIA;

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

/** `ejemplo`: un trabajo del oficio del negocio, para que la prueba salga con sus precios. */
export default function NewQuoteClient({ ejemplo }: { ejemplo: EjemploNueva | null }) {
  const [photos, setPhotos] = useState(captura.photos);
  const [audio, setAudio] = useState(captura.audio);
  const [audioUrl, setAudioUrl] = useState(captura.audioUrl);
  const [note, setNote] = useState(captura.note);
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(captura.seconds);
  const [dragging, setDragging] = useState(false);

  const [phase, setPhase] = useState<"idle" | "working" | "done" | "error">("idle");
  const [waitIndex, setWaitIndex] = useState(0);
  const [steps, setSteps] = useState<AgentStep[]>([]);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [demo, setDemo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Si la API frenó la solicitud por límite de uso (429/503): esperar en vez de reintentar ya.
  const [limited, setLimited] = useState(false);
  const [example, setExample] = useState(captura.example);
  const [loadingExample, setLoadingExample] = useState(false);
  // Archivos que no eran imágenes: se avisa en vez de ignorarlos callados.
  const [aviso, setAviso] = useState<string | null>(null);
  // Con qué fotos, audio y nota se armó la última cotización: sin cambios no se vuelve a generar.
  const [firmaGenerada, setFirmaGenerada] = useState<string | null>(null);

  const refrescar = useRefrescar();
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

  /** Deja a mano el botón de generar: lo enfoca y, en celular, lo trae a la vista si no se ve. */
  const enfocarGenerar = () =>
    requestAnimationFrame(() => {
      generateRef.current?.focus({ preventScroll: true });
      if (isStacked()) generateRef.current?.scrollIntoView({ behavior: desplazar(), block: "nearest" });
    });

  // Al terminar de grabar, lo siguiente es generar. Se espera a que la nota quede cargada:
  // antes, el botón sigue desactivado y no recibe el foco.
  const recienGrabada = useRef(false);
  useEffect(() => {
    if (!audio || !recienGrabada.current) return;
    recienGrabada.current = false;
    enfocarGenerar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audio]);

  const montada = useRef(false);
  useEffect(() => {
    montada.current = true;
    return () => {
      montada.current = false;
      // Salir a media grabación la termina: el micrófono se apaga y lo grabado se conserva.
      recorder.current?.stop();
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
        const voz = new Blob(chunks.current, { type });
        stream.getTracks().forEach((t) => t.stop());
        if (!montada.current) {
          captura = { ...captura, audio: voz, audioUrl: URL.createObjectURL(voz) };
          return;
        }
        recienGrabada.current = true;
        setVoice(voz);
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
    if (!ejemplo) return;
    setError(null);
    setLimited(false);
    setLoadingExample(true);
    try {
      setPhotos([]);
      if (ejemplo.conMedios) {
        const { foto, audio: voz } = EJEMPLO_MEDIOS;
        const [imagen, nota] = await Promise.all([fetch(foto.url), fetch(voz.url)]);
        if (!imagen.ok || !nota.ok) throw new Error("ejemplo no disponible");
        const photo = new File([await imagen.blob()], foto.nombre, { type: foto.tipo });
        const voice = new Blob([await nota.blob()], { type: "audio/webm" });
        await addFiles([photo]);
        setVoice(voice);
        setSeconds(voz.segundos);
      } else {
        resetAudio();
      }
      setAviso(null);
      setNote(ejemplo.nota);
      setExample(true);
      // Que se vea lo cargado y el botón de generar quede a mano (sobre todo en celular).
      enfocarGenerar();
    } catch {
      setError("No se pudo cargar el ejemplo. Revisa tu conexión y vuelve a tocar “Usar el ejemplo”.");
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

      captura = VACIA;
      setQuote(data.quote);
      refrescar();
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
      }, 250);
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
  const generada = firmaGenerada === firmaActual;
  const yaGenerada = phase === "done" && generada;

  // Lo que ya se volvió cotización no se conserva: la próxima empieza en blanco.
  useEffect(() => {
    captura = generada ? VACIA : { photos, audio, audioUrl, seconds, note, example };
  }, [generada, photos, audio, audioUrl, seconds, note, example]);

  // En celular, con algo cargado, "Generar" se queda pegado abajo mientras se llena el formulario.
  const barraFija = ready && !yaGenerada;

  const statusLabel =
    phase === "done" ? "Listo" : busy ? "Trabajando" : phase === "error" ? "Se detuvo" : "Agente Coti";

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[1fr_420px] lg:gap-6">
      {/* Formulario */}
      <div className="flex flex-col gap-4">
        {ejemplo && <section
          aria-labelledby="ejemplo-titulo"
          /* Cupón recortable: plano y punteado, para no competir con los tres pasos. En celular, una sola línea. */
          className="flex items-center justify-between gap-3 rounded-xl border-[1.5px] border-dashed border-primary/45 bg-primary-soft/60 py-2 pl-3 pr-2 sm:gap-4 sm:p-5"
        >
          <div className="flex min-w-0 items-center gap-2.5 sm:items-start sm:gap-3">
            <TicketIcon aria-hidden className="size-5 shrink-0 -rotate-12 text-primary-text sm:mt-0.5 sm:size-6" />
            <div className="flex min-w-0 flex-col gap-0.5">
              <h2 id="ejemplo-titulo" className="type-body-sm font-semibold text-foreground sm:type-heading">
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
              onClick={clearExample}
              disabled={busy}
              className="h-11 shrink-0 sm:h-10 sm:px-4"
            >
              <XIcon data-icon="inline-start" />
              Quitar ejemplo
            </Button>
          ) : (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void loadExample()}
              disabled={busy || recording || loadingExample}
              aria-busy={loadingExample}
              className="h-11 shrink-0 sm:h-10 sm:px-4"
            >
              <ButtonFaces
                active={loadingExample ? "busy" : "idle"}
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
        </section>}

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
                "group/drop flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-[1.5px] border-dashed px-4 py-4 text-center sm:py-7 inset-shadow-well transition-[border-color,background-color,scale] duration-200 ease-out active:scale-[0.99] focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-ring",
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

        <div
          className={cn(
            "flex flex-col gap-3 sm:flex-row sm:items-center",
            // Barra pegada abajo en celular; respeta la zona del gesto de inicio del iPhone.
            barraFija &&
              "max-sm:animate-rise max-sm:sticky max-sm:bottom-0 max-sm:z-20 max-sm:-mx-4 max-sm:gap-1.5 max-sm:border-t max-sm:bg-background/95 max-sm:px-4 max-sm:pt-3 max-sm:pb-[calc(0.75rem+env(safe-area-inset-bottom))] max-sm:shadow-[0_-6px_16px_-12px_rgb(0_0_0/0.25)] max-sm:backdrop-blur-sm"
          )}
        >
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
          <p id="generar-ayuda" className={cn("type-body-sm text-muted-foreground", barraFija && "max-sm:type-caption max-sm:text-center")}>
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
          <Enlace href="/precios" className="font-semibold text-foreground underline underline-offset-2">
            Mis precios
          </Enlace>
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

            {quote.items.length > 0 ? (
              <EnviarDesdeTicket quote={quote} />
            ) : (
              <div className="mt-4 flex flex-col gap-2">
                <p className="type-body-sm text-muted-foreground">
                  No reconocí ninguno de tus conceptos. Agrégalos y la puedes mandar.
                </p>
                <Button asChild size="lg" className="w-full">
                  <Enlace href={`/cotizacion/${quote.id}`}>Agregar los conceptos</Enlace>
                </Button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Mandar sin salir de /nueva. Con teléfono, "Enviar por WhatsApp" abre el chat con el mismo
 * mensaje que la página de la cotización y la marca como enviada. Sin teléfono, primero se
 * guarda (la misma ruta que "Coti pregunta") y luego aparece el botón: abrir WhatsApp después
 * de esperar al servidor lo bloquearía el navegador como ventana emergente.
 */
function EnviarDesdeTicket({ quote }: { quote: Quote }) {
  const uid = useId();
  const [telefono, setTelefono] = useState(quote.cliente.telefono);
  const [escrito, setEscrito] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [enviada, setEnviada] = useState(false);
  const [recienGuardado, setRecienGuardado] = useState(false);
  const enviarRef = useRef<HTMLAnchorElement | null>(null);
  const refrescar = useRefrescar();

  // El campo desaparece al guardar: el foco pasa al botón que lo reemplaza.
  useEffect(() => {
    if (recienGuardado) enviarRef.current?.focus();
  }, [recienGuardado]);

  const payUrl = linkDePago(useOrigin(), quote.id);
  const href = waLink(telefono, mensajeCotizacion(quote, payUrl));
  const conTelefono = !faltaTelefono({ ...quote.cliente, telefono });
  const inputId = `${uid}-telefono`;

  async function guardarTelefono(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!normalizarTelefono(escrito)) {
      setError("Escribe el teléfono a 10 dígitos, por ejemplo 33 1234 5678.");
      document.getElementById(inputId)?.focus();
      return;
    }
    setError(null);
    setGuardando(true);
    try {
      const res = await fetch(`/api/quotes/${quote.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cliente: { telefono: escrito } }),
      });
      if (res.ok) {
        const data = (await res.json()) as { quote: Quote };
        setTelefono(data.quote.cliente.telefono);
        refrescar();
        setRecienGuardado(true);
      } else {
        setError(await apiError(res, "No se pudo guardar el teléfono. Inténtalo otra vez."));
      }
    } catch {
      setError("Revisa tu internet e inténtalo otra vez.");
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div className="mt-4 flex flex-col gap-2">
      {conTelefono ? (
        <Button asChild size="lg" variant={enviada ? "outline" : "default"} className="w-full">
          <a
            ref={enviarRef}
            href={href}
            target="_blank"
            rel="noreferrer"
            onClick={async () => {
              if (enviada) return;
              setEnviada(true);
              const r = await cambiarEstado(quote.id, "enviada");
              if (r.ok) return refrescar();
              setEnviada(false);
              toast.error(r.titulo, { description: r.detalle });
            }}
          >
            <WhatsAppIcon data-icon="inline-start" />
            {enviada ? "Reenviar por WhatsApp" : "Enviar por WhatsApp"}
          </a>
        </Button>
      ) : (
        <form onSubmit={guardarTelefono} noValidate aria-label="Teléfono para mandarla" className="flex flex-col gap-2">
          <Label htmlFor={inputId}>¿A qué número se la mando?</Label>
          <div className="flex gap-2">
            <Input
              id={inputId}
              type="tel"
              inputMode="tel"
              autoComplete="off"
              value={escrito}
              onChange={(e) => setEscrito(e.target.value)}
              placeholder="33 1234 5678"
              maxLength={20}
              className="min-w-0 flex-1"
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${inputId}-error` : undefined}
            />
            <Button type="submit" variant="outline" className="h-10 shrink-0" disabled={guardando} aria-busy={guardando}>
              {guardando ? <Spinner /> : "Guardar"}
            </Button>
          </div>
          {error && <FieldError id={`${inputId}-error`}>{error}</FieldError>}
          <Button type="button" size="lg" className="w-full" disabled aria-describedby={`${inputId}-falta`}>
            <WhatsAppIcon data-icon="inline-start" />
            Enviar por WhatsApp
          </Button>
          <p id={`${inputId}-falta`} className="type-caption text-center text-muted-foreground">
            La nota no traía el teléfono del cliente.
          </p>
        </form>
      )}
      {enviada && (
        <p role="status" className="animate-rise type-caption text-center text-muted-foreground">
          Quedó como enviada. Coti te recuerda darle seguimiento.
        </p>
      )}
      <Button asChild variant="outline" className="h-11 w-full">
        <Enlace href={`/cotizacion/${quote.id}#editar`} pronto>
          <PencilIcon data-icon="inline-start" />
          Editar cotización
        </Enlace>
      </Button>
      <Button asChild variant="ghost-muted" className="h-11 w-full">
        <Enlace href={`/cotizacion/${quote.id}`} pronto>
          Ver la cotización completa
          <ArrowRightIcon data-icon="inline-end" />
        </Enlace>
      </Button>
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
