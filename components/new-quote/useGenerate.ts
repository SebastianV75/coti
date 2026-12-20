"use client";

import { useEffect, useRef, useState } from "react";
import { track, errorType } from "@/lib/client/analytics";
import { useRefresh } from "@/lib/client/refresh";
import type { AgentStep, Quote } from "@/lib/types";
import { EMPTY, saveCapture, type Photo } from "@/components/new-quote/capture";

export type Phase = "idle" | "working" | "done" | "error";

/** Lo que se ve mientras Coti trabaja: en gerundio, porque está pasando. */
export const STEPS_IN_PROGRESS = [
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

/** Hubo respuesta, pero no se pudo leer (un 502 del proxy, una página HTML…). */
const UNREADABLE_RESPONSE = "Coti no respondió bien. Inténtalo en un momento y toca “Generar cotización” otra vez.";

/** Manda lo capturado al agente y lleva el avance, el resultado y el error. */
export function useGenerate({
  photos,
  audio,
  note,
  signature,
  onStart,
}: {
  photos: Photo[];
  audio: Blob | null;
  note: string;
  /** Identifica las fotos, el audio y la nota actuales. */
  signature: string;
  onStart: () => void;
}) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [waitIndex, setWaitIndex] = useState(0);
  const [steps, setSteps] = useState<AgentStep[]>([]);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [demo, setDemo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Si la API frenó la solicitud por límite de uso (429/503): esperar en vez de reintentar ya.
  const [limited, setLimited] = useState(false);
  // Con qué fotos, audio y nota se armó la última cotización: sin cambios no se vuelve a generar.
  const [generatedSignature, setGeneratedSignature] = useState<string | null>(null);

  const refresh = useRefresh();
  const reveal = useRef<ReturnType<typeof setInterval> | null>(null);
  // Evita dos envíos si tocan el botón dos veces antes de que se deshabilite.
  const submitting = useRef(false);

  useEffect(
    () => () => {
      if (reveal.current) clearInterval(reveal.current);
    },
    []
  );

  const generate = async () => {
    if (submitting.current) return;
    submitting.current = true;
    setPhase("working");
    setError(null);
    setLimited(false);
    setSteps([]);
    setQuote(null);
    setWaitIndex(0);
    onStart();

    // Avanza hasta el último paso y se queda ahí: volver al primero parece que empezó otra vez.
    const wait = setInterval(
      () => setWaitIndex((i) => Math.min(i + 1, STEPS_IN_PROGRESS.length - 1)),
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
        throw new ApiFailure(UNREADABLE_RESPONSE, res.status);
      }
      clearInterval(wait);

      if (!res.ok || !data.quote) {
        throw new ApiFailure(
          typeof data.error === "string" && data.error.trim()
            ? `${data.error} Toca “Generar cotización” otra vez.`
            : UNREADABLE_RESPONSE,
          res.status
        );
      }

      track("quote_generated", {
        photos_count: photos.length,
        has_audio: Boolean(audio),
        has_text: Boolean(note.trim()),
        items_count: data.quote.items.length,
        demo: Boolean(data.demo),
      });
      saveCapture(EMPTY);
      setQuote(data.quote);
      refresh();
      setDemo(Boolean(data.demo));
      setGeneratedSignature(signature);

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
      const status = e instanceof ApiFailure ? e.status : undefined;
      track("quote_generation_failed", { error_type: errorType(status), status });
      if (e instanceof ApiFailure) {
        // La API ya dice qué pasó y, si hay que esperar, cuánto: se muestra tal cual.
        const mustWait = e.status === 429 || e.status === 503;
        setLimited(mustWait);
        setError(mustWait ? e.message.replace(/ Toca “Generar cotización” otra vez\.$/, "") : e.message);
      } else {
        setError("No hubo conexión con Coti. Revisa tu internet y toca “Generar cotización” otra vez.");
      }
      setPhase("error");
      submitting.current = false;
    }
  };

  return {
    phase,
    waitIndex,
    steps,
    quote,
    demo,
    error,
    limited,
    // Ya se armó con esto mismo: otro toque solo crearía un duplicado.
    generated: generatedSignature === signature,
    generate,
    setError,
    clearError() {
      setError(null);
      setLimited(false);
    },
  };
}
