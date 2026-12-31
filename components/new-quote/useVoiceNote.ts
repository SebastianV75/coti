"use client";

import { useEffect, useRef, useState } from "react";
import { saveCapture, readCapture } from "@/components/new-quote/capture";

const SAVE_EVERY_MS = 3000;
const DOUBLE_TAP_MS = 600;

/** The voice note: record it with the microphone, delete it or load the example's. */
export function useVoiceNote({
  business,
  onStart,
  onRecorded,
}: {
  business: string;
  onStart: () => void;
  /** The freshly recorded note is already loaded. */
  onRecorded: () => void;
}) {
  const [audio, setAudio] = useState(() => readCapture(business).audio);
  const [audioUrl, setAudioUrl] = useState(() => readCapture(business).audioUrl);
  const [seconds, setSeconds] = useState(() => readCapture(business).seconds);
  const [recording, setRecording] = useState(false);
  /** The phone is asking for permission to use the microphone. */
  const [asking, setAsking] = useState(false);
  /** Why it could not record. It goes away on trying again or as soon as there is a note. */
  const [error, setError] = useState<string | null>(null);
  /** The permission may be answered late or never: only the latest request, and with the screen open, can record. */
  const request = useRef(0);
  const tappedAt = useRef(0);
  const cancelRequest = () => {
    request.current++;
    setAsking(false);
  };

  const live = useRef({ audio, audioUrl, recording });
  useEffect(() => {
    live.current = { audio, audioUrl, recording };
  }, [audio, audioUrl, recording]);

  /** A note that came from the phone or the outbox and is not on the screen yet: the button still says "Grabar nota de voz". */
  const arriving = useRef(false);
  useEffect(() => {
    arriving.current = false;
  }, [audio, audioUrl]);

  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  // When recording ends, the next thing is to generate. It waits for the note to be loaded:
  // before that, the button is still disabled and does not receive focus.
  const justRecorded = useRef(false);
  useEffect(() => {
    if (!audio || !justRecorded.current) return;
    justRecorded.current = false;
    onRecorded();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audio]);

  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      // It is a counter, not an element: its latest value is the one that matters.
      // eslint-disable-next-line react-hooks/exhaustive-deps
      request.current++;
      // Leaving mid-recording ends it: the microphone is turned off and what was recorded is kept.
      if (recorder.current && recorder.current.state !== "inactive") recorder.current.stop();
      if (timer.current) clearInterval(timer.current);
    };
  }, []);

  // Pocketing the phone or switching apps may close the page: what is recorded so far is asked for, to save it.
  useEffect(() => {
    const onHide = () => {
      if (document.hidden && recorder.current?.state === "recording") recorder.current.requestData();
    };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, []);

  const releaseUrl = () => {
    if (audioUrl) URL.revokeObjectURL(audioUrl);
  };

  const load = (blob: Blob, durationSeconds?: number) => {
    releaseUrl();
    setError(null);
    setAudio(blob);
    setAudioUrl(URL.createObjectURL(blob));
    if (durationSeconds !== undefined) setSeconds(durationSeconds);
  };

  const record = async () => {
    // Recording now would replace a note the person has not seen.
    if (arriving.current) return;
    // A second tap while the phone asks cancels it: whoever does not want to answer can still send the rest.
    // A double tap counts as one, both to ask and to cancel.
    if (Date.now() - tappedAt.current < DOUBLE_TAP_MS) return;
    tappedAt.current = Date.now();
    if (asking) return cancelRequest();
    setError(null);
    const mine = ++request.current;
    let stream: MediaStream | null = null;
    const turnOff = () => stream?.getTracks().forEach((t) => t.stop());
    try {
      setAsking(true);
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (mine !== request.current) return turnOff();
      chunks.current = [];
      // Safari on iPhone does not record webm: there we use mp4.
      const mimeType = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find((t) =>
        MediaRecorder.isTypeSupported(t)
      );
      const mr = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      const type = (mr.mimeType || mimeType || "audio/webm").split(";")[0];
      mr.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.current.push(e.data);
        if (mr.state === "recording" && chunks.current.length > 0) void saveCapture({ audio: new Blob(chunks.current, { type }) });
      };
      let stopped = false;
      const stopNow = (message?: string) => {
        if (stopped) return;
        stopped = true;
        turnOff();
        if (timer.current) clearInterval(timer.current);
        if (!mounted.current) return;
        recorder.current = null;
        setRecording(false);
        if (message) setError(message);
      };
      // Also when the phone stops it on its own (a call, the screen locking on iPhone).
      mr.onstop = () => {
        stopped = true;
        const voice = new Blob(chunks.current, { type });
        turnOff();
        if (timer.current) clearInterval(timer.current);
        if (!mounted.current) {
          if (voice.size > 0) void saveCapture({ audio: voice, audioUrl: URL.createObjectURL(voice) });
          return;
        }
        recorder.current = null;
        setRecording(false);
        if (voice.size === 0) {
          setSeconds(0);
          setError("No se grabó ningún sonido. Revisa que otra app no esté usando el micrófono o escribe la nota aquí abajo.");
          return;
        }
        justRecorded.current = true;
        load(voice);
      };
      mr.onerror = () => {
        if (mr.state !== "inactive") {
          try {
            mr.stop();
            return;
          } catch {
            // fall through to clean up
          }
        }
        // Most browsers fire onstop right after onerror; only clean up here if onstop never arrives.
        setTimeout(() => stopNow("No se pudo grabar la nota de voz. Inténtalo otra vez o escribe la nota aquí abajo."), 0);
      };
      // In pieces: if the phone dies or the browser closes the page, only the last seconds are missing.
      mr.start(SAVE_EVERY_MS);
      onStart();
      recorder.current = mr;
      setRecording(true);
      setSeconds(0);
      timer.current = setInterval(() => setSeconds((s) => s + 1), 1000);
    } catch {
      turnOff();
      if (mine !== request.current) return;
      setError(
        "No se pudo usar el micrófono. Dale permiso al navegador o escribe la nota aquí abajo."
      );
    } finally {
      if (mine === request.current) setAsking(false);
    }
  };

  /** The example's note or one that comes back from the outbox: a permission answered later must not record over it. */
  const loadSaved = (blob: Blob, durationSeconds: number) => {
    cancelRequest();
    arriving.current = true;
    load(blob, durationSeconds);
  };

  const finish = () => {
    const mr = recorder.current;
    if (!mr) return;
    recorder.current = null;
    if (timer.current) clearInterval(timer.current);
    if (mr.state === "inactive") {
      mr.stream.getTracks().forEach((t) => t.stop());
      setRecording(false);
      return;
    }
    try {
      mr.stop();
    } catch {
      mr.stream.getTracks().forEach((t) => t.stop());
      setRecording(false);
    }
  };

  const erase = () => {
    cancelRequest();
    arriving.current = false;
    setError(null);
    releaseUrl();
    setAudio(null);
    setAudioUrl(null);
    setSeconds(0);
  };

  /** Deletes this audio only if it is still the one loaded: another one, or a recording under way, is not touched. */
  const eraseOnly = (voice: Blob | null) => {
    if (!voice || live.current.audio !== voice) return;
    setError(null);
    if (live.current.audioUrl) URL.revokeObjectURL(live.current.audioUrl);
    setAudio(null);
    setAudioUrl(null);
    if (!recorder.current && !live.current.recording) setSeconds(0);
  };

  return { audio, audioUrl, seconds, recording, asking, error, load: loadSaved, record, finish, erase, eraseOnly };
}
