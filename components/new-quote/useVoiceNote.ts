"use client";

import { useEffect, useRef, useState } from "react";
import { saveCapture, readCapture } from "@/components/new-quote/capture";

/** The voice note: record it with the microphone, delete it or load the example's. */
export function useVoiceNote({
  onStart,
  onRecorded,
  onError,
}: {
  onStart: () => void;
  /** The freshly recorded note is already loaded. */
  onRecorded: () => void;
  onError: (message: string) => void;
}) {
  const [audio, setAudio] = useState(() => readCapture().audio);
  const [audioUrl, setAudioUrl] = useState(() => readCapture().audioUrl);
  const [seconds, setSeconds] = useState(() => readCapture().seconds);
  const [recording, setRecording] = useState(false);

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
      // Leaving mid-recording ends it: the microphone is turned off and what was recorded is kept.
      recorder.current?.stop();
      if (timer.current) clearInterval(timer.current);
    };
  }, []);

  const load = (blob: Blob, durationSeconds?: number) => {
    setAudio(blob);
    setAudioUrl(URL.createObjectURL(blob));
    if (durationSeconds !== undefined) setSeconds(durationSeconds);
  };

  const record = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      chunks.current = [];
      // Safari on iPhone does not record webm: there we use mp4.
      const mimeType = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find((t) =>
        MediaRecorder.isTypeSupported(t)
      );
      const mr = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      mr.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.current.push(e.data);
      };
      mr.onstop = () => {
        const type = (mr.mimeType || mimeType || "audio/webm").split(";")[0];
        const voice = new Blob(chunks.current, { type });
        stream.getTracks().forEach((t) => t.stop());
        if (!mounted.current) {
          saveCapture({ audio: voice, audioUrl: URL.createObjectURL(voice) });
          return;
        }
        justRecorded.current = true;
        load(voice);
      };
      mr.start();
      onStart();
      recorder.current = mr;
      setRecording(true);
      setSeconds(0);
      timer.current = setInterval(() => setSeconds((s) => s + 1), 1000);
    } catch {
      onError(
        "No se pudo usar el micrófono. Dale permiso al navegador o escribe la nota en el paso 3."
      );
    }
  };

  const finish = () => {
    recorder.current?.stop();
    recorder.current = null;
    setRecording(false);
    if (timer.current) clearInterval(timer.current);
  };

  const erase = () => {
    setAudio(null);
    setAudioUrl(null);
    setSeconds(0);
  };

  return { audio, audioUrl, seconds, recording, load, record, finish, erase };
}
