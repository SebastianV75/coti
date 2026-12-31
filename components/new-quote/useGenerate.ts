"use client";

import { useEffect, useRef, useState } from "react";
import { track, errorType } from "@/lib/client/analytics";
import { discard, forgetBackup, getPending, MAX_PENDING, release, send } from "@/lib/client/outbox";
import { useRefresh } from "@/lib/client/refresh";
import type { AgentProgress, AgentStep, Quote } from "@/lib/types";
import { handOff, keyOf, retireKey, returnToDraft, type Draft } from "@/components/new-quote/capture";

const SKIPPED_KEY = "coti:sin-voz";
/**
 * The person chose to go on without the voice note of the input with this key. It lasts as long as that input does,
 * also after leaving the screen or reloading: any change gives it another key, and the voice counts again.
 */
let skipped: string | null = null;
export function skipVoiceOf(key: string) {
  skipped = key;
  try {
    localStorage.setItem(SKIPPED_KEY, key);
  } catch {
    // Without storage it is remembered until the page is closed.
  }
}
function skipsVoice(key: string): boolean {
  try {
    skipped ??= localStorage.getItem(SKIPPED_KEY);
  } catch {}
  return skipped === key;
}

export type Phase = "idle" | "working" | "done" | "error";

/** What is happening right now. `send`: the photos and the voice are on their way and the server has not said anything yet. */
export type Doing = "send" | "listen" | "look";

/** Sends what was captured to the agent and tracks the progress, the result and the error. */
export function useGenerate({
  business,
  draft,
  signature,
  onStart,
  onQueued,
  onOvertaken,
  onReturned,
}: {
  business: string;
  draft: Draft;
  /** Identifies the current photos, audio and note. */
  signature: string;
  onStart: () => void;
  /** It could not be sent yet, or it failed with something else already on screen: `given` stays waiting in the outbox. */
  onQueued: (given: Draft) => void;
  /** It is a quote, but meanwhile the form changed: what is there is the next job. */
  onOvertaken: (given: Draft) => void;
  /** It was refused, and the phone has it again as the draft on screen. */
  onReturned: () => void;
}) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [doing, setDoing] = useState<Doing>("send");
  /** What was handed over: the form can already hold the next job. */
  const [captured, setCaptured] = useState<Draft | null>(null);
  const [steps, setSteps] = useState<AgentStep[]>([]);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [demo, setDemo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** What failed was hearing the voice note: the person can go on without it. */
  const [voiceFailed, setVoiceFailed] = useState(false);
  const [withoutVoice, setWithoutVoice] = useState(false);
  // Which photos, audio and note were handed to the outbox: without changes they are not a draft nor are they sent again.
  const [sentSignature, setSentSignature] = useState<string | null>(null);

  const refresh = useRefresh();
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
      // Leaving mid-way does not stop it: the outbox finishes and announces it.
      release();
    };
  }, []);

  // For the screen to say it: what is captured has a voice note that will not be sent.
  const [voiceSkipped, setVoiceSkipped] = useState(false);
  useEffect(() => {
    // While it is on its way, the form may be mixing it with the next job: its key is not asked for.
    if (phase === "working") return;
    // Not while rendering: asking for the key gives one to what is captured.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setVoiceSkipped(draft.audio !== null && skipsVoice(keyOf(draft)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, phase]);

  /** `skip`: only because the person chose it. The voice note stays in what was captured until there is a quote. */
  const generate = async (skip = false) => {
    if (submitting.current) return;
    if (getPending().length >= MAX_PENDING) {
      setError(`Ya tienes ${MAX_PENDING} cotizaciones por mandar. Espera a que salgan o descarta una.`);
      return;
    }
    submitting.current = true;
    // The same input always goes with the same key: if the server did finish, it is not built twice.
    const key = keyOf(draft);
    if (skip) skipVoiceOf(key);
    const skipVoice = skipsVoice(key);
    setPhase("working");
    setError(null);
    setVoiceFailed(false);
    setWithoutVoice(skipVoice);
    setSteps([]);
    setQuote(null);
    setDoing("send");
    setCaptured(draft);
    setSentSignature(signature);
    onStart();

    // Only what the server says it is doing or has done: nothing here advances with a clock.
    const onProgress = (progress: AgentProgress) => {
      if ("doing" in progress) setDoing(progress.doing);
      else setSteps((done) => [...done, progress.done]);
    };

    const shipment = { ...draft, id: key, key, createdAt: Date.now(), note: draft.note.trim(), withoutVoice: skipVoice };
    const outcome = await send(business, shipment, handOff(key), onProgress);
    // No signal, or an answer that passes on its own (Coti is full, a Wi-Fi sign-in page): it stays in the outbox.
    const waits = outcome.type === "offline" || (outcome.type === "rejected" && outcome.passing);
    if (waits || outcome.type === "ready") retireKey(key);
    if (outcome.type !== "ready") {
      const status = outcome.type === "rejected" ? outcome.status : undefined;
      track("quote_generation_failed", { error_type: errorType(status), status });
    }
    if (!mounted.current) return;

    if (outcome.type === "ready") {
      release();
      setQuote(outcome.quote);
      refresh();
      setDemo(outcome.demo);
      setSteps(outcome.quote.steps);
      setPhase("done");
      if (latest.current !== signature) onOvertaken(draft);
      submitting.current = false;
      return;
    }

    const queued = () => {
      submitting.current = false;
      setSentSignature(null);
      setPhase("idle");
      release();
      onQueued(draft);
    };
    // The form may already have something else: the one that failed stays in its notice, with its photos and its voice note.
    const unchanged = () => latest.current === signature;
    if (waits || !unchanged()) return queued();
    // The server answered that it cannot: it goes back to being the draft on screen, and the phone's copy is that draft.
    const back = await returnToDraft({ ...draft, id: key, key }, unchanged, () => mounted.current);
    if (!mounted.current) return;
    if (back === "kept") return queued();
    if (back === "unsaved") {
      // The phone has neither: the form is its only copy, with the draft it came from.
      forgetBackup(key);
      await discard(key);
      if (!mounted.current) return;
    }
    submitting.current = false;
    setSentSignature(null);
    release();
    if (back === "apart") {
      setPhase("idle");
      setError(outcome.message);
      return onOvertaken(draft);
    }
    if (back === "form") onReturned();
    const voice = Boolean(outcome.voice);
    setVoiceFailed(voice);
    // With the same recording it would fail again: the message already says what to do.
    setError(voice && outcome.status === 422 ? outcome.message : `${outcome.message} Toca “Generar cotización” otra vez.`);
    setPhase("error");
  };

  return {
    phase,
    doing,
    captured,
    steps,
    quote,
    demo,
    error,
    voiceFailed,
    withoutVoice,
    voiceSkipped,
    /** What is on screen was already handed over: another tap would only create a duplicate. */
    handedOff: sentSignature === signature,
    /** What was handed over is still in the outbox. False as soon as it goes back to being the draft on screen. */
    given: phase === "working" && sentSignature !== null ? captured : null,
    generate,
    /** Leaves the finished ticket behind to capture another job. */
    reset() {
      setPhase("idle");
      setQuote(null);
      setSteps([]);
      setSentSignature(null);
    },
    clearError: () => {
      setError(null);
      setVoiceFailed(false);
    },
  };
}
