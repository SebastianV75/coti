"use client";

import { useEffect, useRef, useState } from "react";
import { track, errorType } from "@/lib/client/analytics";
import { useRefresh } from "@/lib/client/refresh";
import type { AgentStep, Quote } from "@/lib/types";
import { EMPTY, saveCapture, type Photo } from "@/components/new-quote/capture";

export type Phase = "idle" | "working" | "done" | "error";

/** What is shown while Coti works: in the gerund, because it is happening. */
export const STEPS_IN_PROGRESS = [
  "Escuchando la nota de voz",
  "Leyendo las fotos del trabajo",
  "Buscando en tus precios",
  "Armando el PDF",
];

/** Error response from the API (it reached the server): carries its message and the code. */
class ApiFailure extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
  }
}

/** There was a response, but it could not be read (a 502 from the proxy, an HTML page...). */
const UNREADABLE_RESPONSE = "Coti no respondió bien. Inténtalo en un momento y toca “Generar cotización” otra vez.";

/** Sends what was captured to the agent and tracks the progress, the result and the error. */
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
  /** Identifies the current photos, audio and note. */
  signature: string;
  onStart: () => void;
}) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [waitIndex, setWaitIndex] = useState(0);
  const [steps, setSteps] = useState<AgentStep[]>([]);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [demo, setDemo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // If the API stopped the request because of a usage limit (429/503): wait instead of retrying right away.
  const [limited, setLimited] = useState(false);
  // With which photos, audio and note the last quote was built: without changes it is not generated again.
  const [generatedSignature, setGeneratedSignature] = useState<string | null>(null);

  const refresh = useRefresh();
  const reveal = useRef<ReturnType<typeof setInterval> | null>(null);
  // Avoids two submissions if the button is tapped twice before it is disabled.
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

    // Advances to the last step and stays there: going back to the first looks like it started over.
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
        // Something arrived that is not Coti's response: it is not the fault of the person's internet.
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

      // We reveal the agent's steps one by one so the work can be seen.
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
        // The API already says what happened and, if there is a wait, how long: it is shown as is.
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
    // It was already built with this same input: another tap would only create a duplicate.
    generated: generatedSignature === signature,
    generate,
    setError,
    clearError() {
      setError(null);
      setLimited(false);
    },
  };
}
