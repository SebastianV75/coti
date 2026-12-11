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
      setError("No pude usar el micrófono. Revisa los permisos del navegador.");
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
      setError(e instanceof Error ? e.message : "Algo salió mal.");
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
          <div className="flex items-baseline justify-between">
            <h2 className="text-[14px] font-semibold text-ink">
              <span className="mr-2 text-[11px] font-bold tracking-[0.1em] text-accent">01</span>
              Fotos del trabajo
            </h2>
            <span className="text-[12px] text-muted">{photos.length}/6</span>
          </div>
          <p className="mt-1 text-[12.5px] text-muted">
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
            className={`mt-3 flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-4 py-7 text-center transition ${
              dragging
                ? "border-accent bg-[#fdf0e8]"
                : "border-[#d9cfbd] bg-[#fbf7ef] hover:border-[#c7b9a2]"
            }`}
          >
            <input
              type="file"
              accept="image/*"
              capture="environment"
              multiple
              className="hidden"
              onChange={(e) => e.target.files && addFiles(e.target.files)}
            />
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-accent shadow-sm">
              <CameraIcon />
            </span>
            <span className="mt-2 text-[13px] font-medium text-ink">
              Toma o sube una foto
            </span>
            <span className="text-[12px] text-muted">JPG o PNG · hasta 6</span>
          </label>

          {photos.length > 0 && (
            <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4">
              {photos.map((p, i) => (
                <div key={p.url} className="group relative aspect-square overflow-hidden rounded-lg border border-line">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.url} alt={`Foto ${i + 1}`} className="h-full w-full object-cover" />
                  <button
                    type="button"
                    onClick={() => setPhotos((prev) => prev.filter((x) => x.url !== p.url))}
                    className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-black/60 text-[12px] text-white opacity-0 transition group-hover:opacity-100"
                    aria-label="Quitar foto"
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="card p-5">
          <h2 className="text-[14px] font-semibold text-ink">
            <span className="mr-2 text-[11px] font-bold tracking-[0.1em] text-accent">02</span>
            Nota de voz
          </h2>
          <p className="mt-1 text-[12.5px] text-muted">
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
                aria-label="Detener grabación"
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
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-line bg-white text-ink"
                aria-label="Grabar otra vez"
              >
                <MicIcon />
              </button>
            )}

            <div className="min-w-0 flex-1">
              {recording ? (
                <div className="flex items-center gap-3">
                  <span className="flex h-6 items-center gap-[3px] text-accent">
                    {[0, 1, 2, 3, 4, 5, 6].map((i) => (
                      <span
                        key={i}
                        className="wave-bar"
                        style={{ height: 18, animationDelay: `${i * 90}ms` }}
                      />
                    ))}
                  </span>
                  <span className="tnum text-[13px] font-medium text-ink">
                    Grabando {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
                  </span>
                  <span className="text-[12px] text-muted">toca el cuadro para terminar</span>
                </div>
              ) : audio ? (
                <div>
                  <p className="text-[13px] font-medium text-ink">
                    Nota grabada · {Math.max(seconds, 1)} s
                  </p>
                  <audio src={audioUrl || undefined} controls className="mt-1 h-8 w-full max-w-[300px]" />
                </div>
              ) : (
                <div>
                  <p className="text-[13px] font-medium text-ink">Graba con tu voz</p>
                  <p className="text-[12px] text-muted">
                    Coti la transcribe y saca los datos. Toca el micrófono para empezar.
                  </p>
                </div>
              )}
            </div>
          </div>
        </section>

        <section className="card p-5">
          <h2 className="text-[14px] font-semibold text-ink">
            <span className="mr-2 text-[11px] font-bold tracking-[0.1em] text-accent">03</span>
            Nota escrita <span className="font-normal text-muted">(opcional)</span>
          </h2>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={3}
            placeholder="Ej. El cliente es Roberto, su cel es 33 1677 2210 y quiere que sea para el viernes."
            className="input mt-2 resize-none"
          />
        </section>

        {error && (
          <div className="rounded-xl border border-[#e5c3bb] bg-[#fbeeea] px-4 py-3 text-[13px] text-[#8d3b2c]">
            {error}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={submit}
            disabled={!ready || busy}
            className="btn btn-primary h-11 flex-1 px-6 text-[14px] sm:flex-none"
          >
            {busy ? "Coti está armando tu cotización…" : "Generar cotización"}
            {!busy && <span aria-hidden>↗</span>}
          </button>
          <span className="text-[12px] text-muted">
            {ready ? "Tarda unos segundos" : "Agrega una foto, un audio o una nota"}
          </span>
        </div>
      </div>

      {/* Consola del agente */}
      <aside className="lg:sticky lg:top-24 lg:self-start">
        <div className="console overflow-hidden rounded-2xl">
          <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
            <div className="flex items-center gap-2.5">
              <span
                className={`h-2 w-2 rounded-full ${
                  busy ? "pulse-dot bg-[#e8895e]" : phase === "done" ? "bg-[#7fc49a]" : "bg-white/30"
                }`}
              />
              <span className="text-[12px] font-semibold uppercase tracking-[0.12em] text-white/70">
                {phase === "done" ? "Listo" : busy ? "Trabajando" : "Agente Coti"}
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
                <p className="text-[13.5px] leading-relaxed text-white/75">
                  Cuando le des generar, Coti va a hacer esto por ti:
                </p>
                <ol className="space-y-3">
                  {PIPELINE.map((p, i) => (
                    <li key={p} className="flex items-start gap-3 text-[13px] text-white/55">
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-white/20 text-[10px]">
                        {i + 1}
                      </span>
                      {p}
                    </li>
                  ))}
                  <li className="flex items-start gap-3 text-[13px] text-white/55">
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
                    className={`flex items-center gap-3 text-[13px] transition ${
                      i === waitIndex ? "text-white" : "text-white/35"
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
                      <p className="text-[13px] font-medium text-white/90">{s.label}</p>
                      <p className="mt-0.5 text-[11.5px] leading-relaxed text-white/45">
                        {s.detail}
                      </p>
                      <p className="mt-1 font-mono text-[10px] uppercase tracking-wide text-white/25">
                        {s.tool} · {s.ms >= 1000 ? `${(s.ms / 1000).toFixed(1)}s` : `${s.ms}ms`}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {phase === "done" && quote && (
              <div className="mt-5 border-t border-white/10 pt-4">
                <p className="text-[11px] uppercase tracking-[0.12em] text-white/40">
                  Cotización {quote.folio}
                </p>
                <div className="mt-1 flex items-end justify-between gap-3">
                  <div>
                    <p className="tnum text-[26px] font-semibold text-white">
                      {money(quote.total)}
                    </p>
                    <p className="text-[12px] text-white/50">
                      Anticipo {money(quote.anticipo)} · IVA incluido
                    </p>
                  </div>
                </div>
                <Link
                  href={`/cotizacion/${quote.id}`}
                  className="btn mt-4 w-full bg-[#f3ece1] text-[#17140f] hover:bg-white"
                >
                  Ver y enviar la cotización
                  <span aria-hidden>→</span>
                </Link>
              </div>
            )}
          </div>
        </div>

        <p className="mt-3 px-1 text-[11.5px] leading-relaxed text-muted">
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
