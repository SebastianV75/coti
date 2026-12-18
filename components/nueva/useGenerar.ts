"use client";

import { useEffect, useRef, useState } from "react";
import { registrar, tipoDeError } from "@/lib/client/analitica";
import { useRefrescar } from "@/lib/client/refrescar";
import type { AgentStep, Quote } from "@/lib/types";
import { VACIA, guardarCaptura, type Foto } from "@/components/nueva/captura";

export type Fase = "idle" | "working" | "done" | "error";

/** Lo que se ve mientras Coti trabaja: en gerundio, porque está pasando. */
export const PASOS_EN_CURSO = [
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
const RESPUESTA_ILEGIBLE = "Coti no respondió bien. Inténtalo en un momento y toca “Generar cotización” otra vez.";

/** Manda lo capturado al agente y lleva el avance, el resultado y el error. */
export function useGenerar({
  photos,
  audio,
  note,
  firma,
  onEmpezar,
}: {
  photos: Foto[];
  audio: Blob | null;
  note: string;
  /** Identifica las fotos, el audio y la nota actuales. */
  firma: string;
  onEmpezar: () => void;
}) {
  const [phase, setPhase] = useState<Fase>("idle");
  const [waitIndex, setWaitIndex] = useState(0);
  const [steps, setSteps] = useState<AgentStep[]>([]);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [demo, setDemo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Si la API frenó la solicitud por límite de uso (429/503): esperar en vez de reintentar ya.
  const [limited, setLimited] = useState(false);
  // Con qué fotos, audio y nota se armó la última cotización: sin cambios no se vuelve a generar.
  const [firmaGenerada, setFirmaGenerada] = useState<string | null>(null);

  const refrescar = useRefrescar();
  const reveal = useRef<ReturnType<typeof setInterval> | null>(null);
  // Evita dos envíos si tocan el botón dos veces antes de que se deshabilite.
  const submitting = useRef(false);

  useEffect(
    () => () => {
      if (reveal.current) clearInterval(reveal.current);
    },
    []
  );

  const generar = async () => {
    if (submitting.current) return;
    submitting.current = true;
    setPhase("working");
    setError(null);
    setLimited(false);
    setSteps([]);
    setQuote(null);
    setWaitIndex(0);
    onEmpezar();

    // Avanza hasta el último paso y se queda ahí: volver al primero parece que empezó otra vez.
    const wait = setInterval(
      () => setWaitIndex((i) => Math.min(i + 1, PASOS_EN_CURSO.length - 1)),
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

      registrar("quote_generated", {
        photos_count: photos.length,
        has_audio: Boolean(audio),
        has_text: Boolean(note.trim()),
        items_count: data.quote.items.length,
        demo: Boolean(data.demo),
      });
      guardarCaptura(VACIA);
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
      const status = e instanceof ApiFailure ? e.status : undefined;
      registrar("quote_generation_failed", { error_type: tipoDeError(status), status });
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

  return {
    phase,
    waitIndex,
    steps,
    quote,
    demo,
    error,
    limited,
    // Ya se armó con esto mismo: otro toque solo crearía un duplicado.
    generada: firmaGenerada === firma,
    generar,
    setError,
    limpiarError() {
      setError(null);
      setLimited(false);
    },
  };
}
