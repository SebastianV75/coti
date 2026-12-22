"use client";

import { useEffect, useRef, useState } from "react";
import { track, errorType } from "@/lib/client/analytics";
import { discard, forgetBackup, getPending, MAX_PENDING, release, send } from "@/lib/client/outbox";
import { useRefresh } from "@/lib/client/refresh";
import type { AgentStep, Quote } from "@/lib/types";
import { handOff, keyOf, retireKey, type Draft } from "@/components/new-quote/capture";

export type Phase = "idle" | "working" | "done" | "error";

/** What is shown while Coti works: in the gerund, because it is happening. */
export const STEPS_IN_PROGRESS = [
  "Escuchando la nota de voz",
  "Leyendo las fotos del trabajo",
  "Buscando en tus precios",
  "Armando el PDF",
];

/** Sends what was captured to the agent and tracks the progress, the result and the error. */
export function useGenerate({
  business,
  draft,
  signature,
  onStart,
  onQueued,
}: {
  business: string;
  draft: Draft;
  /** Identifies the current photos, audio and note. */
  signature: string;
  onStart: () => void;
  /** There was no signal, or it failed with something else already on screen: it stays waiting in the outbox. `untouched`: the form still has that same input. */
  onQueued: (untouched: boolean) => void;
}) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [waitIndex, setWaitIndex] = useState(0);
  const [steps, setSteps] = useState<AgentStep[]>([]);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [demo, setDemo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // If the API stopped the request because of a usage limit (429/503): wait instead of retrying right away.
  const [limited, setLimited] = useState(false);
  // Which photos, audio and note were handed to the outbox: without changes they are not a draft nor are they sent again.
  const [sentSignature, setSentSignature] = useState<string | null>(null);

  const refresh = useRefresh();
  const timer = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  // Avoids two submissions if the button is tapped twice before it is disabled.
  const submitting = useRef(false);

  const latest = useRef(signature);
  useEffect(() => {
    latest.current = signature;
  }, [signature]);

  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      clearInterval(timer.current);
      // Leaving mid-way does not stop it: the outbox finishes and announces it.
      release();
    };
  }, []);

  const generate = async () => {
    if (submitting.current) return;
    if (getPending().length >= MAX_PENDING) {
      setError(`Ya tienes ${MAX_PENDING} cotizaciones por mandar. Espera a que salgan o descarta una.`);
      return;
    }
    submitting.current = true;
    setPhase("working");
    setError(null);
    setLimited(false);
    setSteps([]);
    setQuote(null);
    setWaitIndex(0);
    setSentSignature(signature);
    onStart();

    // Advances to the last step and stays there: going back to the first looks like it started over.
    timer.current = setInterval(() => setWaitIndex((i) => Math.min(i + 1, STEPS_IN_PROGRESS.length - 1)), 1400);

    // The same input always goes with the same key: if the server did finish, it is not built twice.
    const key = keyOf(draft);
    const outcome = await send(business, { ...draft, key, createdAt: Date.now(), note: draft.note.trim() }, handOff(key));
    if (outcome.type !== "rejected") retireKey(key);
    if (outcome.type !== "ready") {
      const status = outcome.type === "rejected" ? outcome.status : undefined;
      track("quote_generation_failed", { error_type: errorType(status), status });
    }
    if (!mounted.current) return;
    clearInterval(timer.current);

    if (outcome.type === "ready") {
      release();
      setQuote(outcome.quote);
      refresh();
      setDemo(outcome.demo);

      // We reveal the agent's steps one by one so the work can be seen.
      let i = 0;
      timer.current = setInterval(() => {
        i += 1;
        setSteps(outcome.quote.steps.slice(0, i));
        if (i >= outcome.quote.steps.length) {
          clearInterval(timer.current);
          setPhase("done");
          submitting.current = false;
        }
      }, 250);
      return;
    }

    submitting.current = false;
    setSentSignature(null);
    if (outcome.type === "offline") {
      setPhase("idle");
      release();
      onQueued(latest.current === signature);
      return;
    }
    if (latest.current !== signature) {
      // The form already has something else: the one that failed stays in its notice, with its photos and its voice note.
      setPhase("idle");
      release();
      onQueued(false);
      return;
    }
    // The server answered that it cannot: it goes back to being the draft on screen, and the phone's copy is that draft.
    forgetBackup(key);
    await discard(key);
    release();
    // The API already says what happened and, if there is a wait, how long: it is shown as is.
    const mustWait = outcome.status === 429 || outcome.status === 503;
    setLimited(mustWait);
    setError(mustWait ? outcome.message : `${outcome.message} Toca “Generar cotización” otra vez.`);
    setPhase("error");
  };

  return {
    phase,
    waitIndex,
    steps,
    quote,
    demo,
    error,
    limited,
    /** What is on screen was already handed over: another tap would only create a duplicate. */
    handedOff: sentSignature === signature,
    generate,
    setError,
    clearError() {
      setError(null);
      setLimited(false);
    },
  };
}
