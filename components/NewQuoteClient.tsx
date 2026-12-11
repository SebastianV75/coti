"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { AgentStep, Quote } from "@/lib/types";
import { money } from "@/lib/format";

type Photo = { file: File; url: string };

const PIPELINE = [
  "Escuchando la nota de voz",
  "Leyendo las fotos del trabajo",
  "Buscando en tus precios",
  "Armando el PDF",
];

async function compressImage(file: File): Promise<File> {
  if (!file.type.startsWith("image/")) return file;
  const bitmap = await createImageBitmap(file);
  const max = 1600;
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) return file;
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((r) =>
    canvas.toBlob(r, "image/jpeg", 0.85)
  );
  if (!blob) return file;
  return new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", {
    type: "image/jpeg",
  });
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

  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const reveal = useRef<ReturnType<typeof setInterval> | null>(null);
  const consoleRef = useRef<HTMLDivElement | null>(null);
  const resultRef = useRef<HTMLDivElement | null>(null);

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
    const compressed = await Promise.all(list.slice(0, 6).map(compressImage));
    setPhotos((prev) => {
      const next = [...prev];
      for (const file of compressed) {
        if (next.length >= 6) break;
        next.push({ file, url: URL.createObjectURL(file) });
      }
      return next;
    });
  }, []);

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      chunks.current = [];
      const mr = new MediaRecorder(stream, {
        mimeType: MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
          ? "audio/webm;codecs=opus"
          : "audio/webm",
      });
      mr.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.current.push(e.data);
      };
      mr.onstop = () => {
        const blob = new Blob(chunks.current, { type: "audio/webm" });
        setAudio(blob);
        setAudioUrl(URL.createObjectURL(blob));
        stream.getTracks().forEach((t) => t.stop());
      };
      mr.start();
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

  const submit = async () => {
    setPhase("working");
    setError(null);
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
      if (audio) form.append("audio", audio, "nota.webm");
      if (note.trim()) form.append("note", note.trim());

      const res = await fetch("/api/quotes", { method: "POST", body: form });
      const data = (await res.json()) as {
        quote?: Quote;
        demo?: boolean;
        error?: string;
      };
      clearInterval(wait);

      if (!res.ok || !data.quote) {
        throw new Error(data.error || "No pude armar la cotización.");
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
        }
      }, 620);
    } catch (e) {
      clearInterval(wait);
      setError(
        e instanceof Error
          ? `${e.message} Revisa tu conexión y toca “Generar cotización” otra vez.`
          : "Algo salió mal. Toca “Generar cotización” otra vez."
      );
      setPhase("error");
    }
  };

  const ready = photos.length > 0 || audio !== null || note.trim().length > 3;
  const busy = phase === "working";

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_420px]">
      {/* Formulario */}
      <div className="space-y-4">
        <section className="card p-5">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-[16px] font-semibold text-ink">
              <span className="mr-2 text-[13px] font-bold text-accent">1.</span>
              Fotos del trabajo
            </h2>
            <span className="tnum shrink-0 text-[14px] text-muted">{photos.length} de 6</span>
          </div>
          <p className="mt-1 text-[14px] leading-snug text-muted">
            La azotea, el muro, la fuga. Lo que le tomarías a tu ayudante.
          </p>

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
            className={`mt-3 flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-7 text-center transition focus-within:outline focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-accent ${
              dragging
                ? "border-accent bg-[#fdf0e8]"
                : "border-[#b8a98f] bg-[#fbf7ef] hover:border-[#9c8c71]"
            }`}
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
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-accent shadow-sm">
              <CameraIcon />
            </span>
            <span className="mt-2 text-[16px] font-semibold text-ink">
              {photos.length > 0 ? "Agregar otra foto" : "Tomar o subir foto"}
            </span>
            <span className="text-[14px] text-muted">Hasta 6 fotos</span>
          </label>

          {photos.length > 0 && (
            <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4">
              {photos.map((p, i) => (
                <div key={p.url} className="group relative aspect-square overflow-hidden rounded-lg border border-line">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.url} alt={`Foto ${i + 1}`} className="h-full w-full object-cover" />
                  {/* Siempre visible: en celular no existe el hover. */}
                  <button
                    type="button"
                    onClick={() => setPhotos((prev) => prev.filter((x) => x.url !== p.url))}
                    className="absolute right-0 top-0 flex h-11 w-11 items-start justify-end p-1.5"
                    aria-label={`Quitar foto ${i + 1}`}
                  >
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-black/70 text-[18px] leading-none text-white">
                      ×
                    </span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="card p-5">
          <h2 className="text-[16px] font-semibold text-ink">
            <span className="mr-2 text-[13px] font-bold text-accent">2.</span>
            Nota de voz
          </h2>
          <p className="mt-1 text-[14px] leading-snug text-muted">
            Qué es, cuánto mide, para cuándo y cualquier detalle que importe.
          </p>

          <div className="mt-4 flex items-center gap-4 rounded-xl bg-[#fbf7ef] px-4 py-4">
            {!audio && !recording && (
              <button
                type="button"
                onClick={startRecording}
                className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-accent text-white shadow-sm transition hover:bg-[#a63f18]"
                aria-label="Grabar nota de voz"
              >
                <MicIcon />
              </button>
            )}

            {recording && (
              <button
                type="button"
                onClick={stopRecording}
                className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-[#b3261e] text-white"
                aria-label="Terminar grabación"
              >
                <span className="h-4 w-4 rounded-[3px] bg-white" />
              </button>
            )}

            {audio && !recording && (
              <button
                type="button"
                onClick={() => {
                  resetAudio();
                  startRecording();
                }}
                className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full border border-[#b8a98f] bg-white text-ink"
                aria-label="Borrar y grabar otra vez"
              >
                <MicIcon />
              </button>
            )}

            <div className="min-w-0 flex-1">
              {recording ? (
                <div aria-live="polite">
                  <div className="flex items-center gap-3">
                  <span aria-hidden className="flex h-6 items-center gap-[3px] text-accent">
                    {[0, 1, 2, 3, 4, 5, 6].map((i) => (
                      <span
                        key={i}
                        className="wave-bar"
                        style={{ height: 18, animationDelay: `${i * 90}ms` }}
                      />
                    ))}
                  </span>
                  <span className="tnum text-[16px] font-semibold text-ink">
                    Grabando {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
                  </span>
                  </div>
                  <p className="mt-0.5 text-[14px] text-muted">Toca el botón rojo para terminar.</p>
                </div>
              ) : audio ? (
                <div>
                  <p className="text-[16px] font-semibold text-ink">
                    Nota grabada · {Math.max(seconds, 1)} s
                  </p>
                  <audio src={audioUrl || undefined} controls className="mt-1 h-10 w-full max-w-[300px]" />
                  <p className="mt-1 text-[13px] text-muted">¿Salió mal? Toca el micrófono para grabar otra.</p>
                </div>
              ) : (
                <div>
                  <p className="text-[16px] font-semibold text-ink">Toca el micrófono y habla</p>
                  <p className="text-[14px] leading-snug text-muted">
                    Coti la escucha y saca los datos.
                  </p>
                </div>
              )}
            </div>
          </div>
        </section>

        <section className="card p-5">
          <label htmlFor="nota-escrita" className="block text-[16px] font-semibold text-ink">
            <span className="mr-2 text-[13px] font-bold text-accent">3.</span>
            Nota escrita <span className="font-normal text-muted">(opcional)</span>
          </label>
          <textarea
            id="nota-escrita"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={3}
            placeholder="Ej. El cliente es Roberto, su cel es 33 1677 2210 y quiere que sea para el viernes."
            className="input mt-2 resize-none"
          />
        </section>

        {error && (
          <div role="alert" className="rounded-xl border border-[#e5c3bb] bg-[#fbeeea] px-4 py-3 text-[15px] leading-snug text-[#8d3b2c]">
            {error}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={submit}
            disabled={!ready || busy}
            className="btn btn-primary h-14 w-full px-6 text-[17px] sm:w-auto"
          >
            {busy ? "Armando tu cotización…" : "Generar cotización"}
          </button>
          <span className="text-[14px] text-muted">
            {busy
              ? "Tarda unos segundos. No cierres la pantalla."
              : ready
                ? "Tarda unos segundos."
                : "Agrega al menos una foto, una nota de voz o una nota escrita."}
          </span>
        </div>
      </div>

      {/* Consola del agente */}
      <aside ref={consoleRef} className="scroll-mt-32 lg:sticky lg:top-24 lg:self-start" aria-live="polite">
        <div className="console overflow-hidden rounded-2xl">
          <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
            <div className="flex items-center gap-2.5">
              <span
                className={`h-2 w-2 rounded-full ${
                  busy ? "pulse-dot bg-[#e8895e]" : phase === "done" ? "bg-[#7fc49a]" : "bg-white/30"
                }`}
              />
              <span className="text-[13px] font-semibold uppercase tracking-[0.12em] text-white/80">
                {phase === "done" ? "Listo" : busy ? "Trabajando" : phase === "error" ? "Se detuvo" : "Agente Coti"}
              </span>
            </div>
            {demo && (
              <span className="rounded-full bg-white/10 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-white/70">
                Demo
              </span>
            )}
          </div>

          <div className="px-5 py-5">
            {phase === "idle" && (
              <div className="space-y-4">
                <p className="text-[15px] leading-relaxed text-white/85">
                  Cuando le des generar, Coti va a hacer esto por ti:
                </p>
                <ol className="space-y-3">
                  {PIPELINE.map((p, i) => (
                    <li key={p} className="flex items-start gap-3 text-[14px] text-white/75">
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-white/20 text-[10px]">
                        {i + 1}
                      </span>
                      {p}
                    </li>
                  ))}
                  <li className="flex items-start gap-3 text-[14px] text-white/75">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-white/20 text-[10px]">
                      5
                    </span>
                    Te la deja lista para mandar por WhatsApp
                  </li>
                </ol>
              </div>
            )}

            {busy && steps.length === 0 && (
              <div className="space-y-3 py-2">
                {PIPELINE.map((p, i) => (
                  <div
                    key={p}
                    className={`flex items-center gap-3 text-[14px] transition ${
                      i === waitIndex ? "text-white" : "text-white/55"
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        i === waitIndex ? "pulse-dot bg-[#e8895e]" : "bg-white/25"
                      }`}
                    />
                    {p}
                  </div>
                ))}
              </div>
            )}

            {(steps.length > 0 || phase === "done") && (
              <div className="space-y-4">
                {steps.map((s) => (
                  <div key={s.id} className="rise flex items-start gap-3">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#7fc49a]/15 text-[10px] text-[#9ed8b4]">
                      ✓
                    </span>
                    <div className="min-w-0">
                      <p className="text-[15px] font-medium text-white">{s.label}</p>
                      <p className="mt-0.5 break-words text-[13px] leading-relaxed text-white/70">
                        {s.detail}
                      </p>
                      <p className="mt-1 font-mono text-[11px] uppercase tracking-wide text-white/50">
                        {s.tool} · {stepTime(s)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {phase === "error" && (
              <div className="space-y-2">
                <p className="text-[15px] font-medium text-white">No se pudo armar esta vez.</p>
                <p className="text-[14px] leading-relaxed text-white/75">
                  Tus fotos y tu nota siguen aquí. Toca “Generar cotización” para intentarlo otra
                  vez.
                </p>
              </div>
            )}

            {phase === "done" && quote && (
              <div ref={resultRef} className="mt-5 border-t border-white/10 pt-4">
                <p className="text-[13px] text-white/70">
                  Cotización {quote.folio} lista
                </p>
                <div className="mt-1 flex items-end justify-between gap-3">
                  <div>
                    <p className="text-[13px] text-white/70">Total con IVA</p>
                    <p className="tnum break-words text-[32px] font-semibold leading-tight text-white">
                      {money(quote.total)}
                    </p>
                    <p className="mt-1 text-[15px] text-white/85">
                      Anticipo para arrancar:{" "}
                      <span className="tnum font-semibold text-white">{money(quote.anticipo)}</span>
                    </p>
                  </div>
                </div>
                <Link
                  href={`/cotizacion/${quote.id}`}
                  className="btn mt-4 h-14 w-full bg-[#f3ece1] text-[16px] text-[#17140f] hover:bg-white"
                >
                  Ver y enviar la cotización
                  <span aria-hidden>→</span>
                </Link>
              </div>
            )}
          </div>
        </div>

        <p className="mt-3 px-1 text-[13px] leading-relaxed text-muted">
          Coti no inventa precios: usa tu catálogo de <strong>“Mis precios”</strong>. Si falta un
          dato, lo deja anotado para la visita.
        </p>
      </aside>
    </div>
  );
}

function CameraIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path d="M4 7h3l1.5-2h7L17 7h3a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1Z" />
      <circle cx="12" cy="13" r="3.5" />
    </svg>
  );
}

function MicIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v3M9 21h6" />
    </svg>
  );
}

/** Duración medida del paso; si se hizo dentro de otra llamada, lo dice en vez de inventar un tiempo. */
function stepTime(s: AgentStep): string {
  if (s.sharedWith) return `incluido en ${s.sharedWith}`;
  if (s.ms >= 1000) return `${(s.ms / 1000).toFixed(1)} s`;
  if (s.ms < 1) return "<1 ms";
  return `${Math.round(s.ms)} ms`;
}
