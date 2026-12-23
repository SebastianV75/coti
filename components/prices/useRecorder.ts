import { useEffect, useRef, useState } from "react";

/**
 * Records a dictation and hands it over when it ends. Nothing is kept: leaving the screen mid-recording
 * turns the microphone off and discards it.
 * shortcut: it repeats the recording part of new-quote/useVoiceNote, which is tied to the draft of
 * /nueva; merge them when that hook no longer saves by itself.
 */
export function useRecorder({
  maxSeconds,
  active,
  onRecorded,
  onError,
}: {
  maxSeconds: number;
  /** False while its panel is closed: the microphone turns off and what was recorded is discarded. */
  active: boolean;
  onRecorded: (audio: Blob) => void;
  onError: (message: string) => void;
}) {
  const [seconds, setSeconds] = useState<number | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const mounted = useRef(false);
  const activeNow = useRef(active);
  const starting = useRef(false);

  /** Ends the recording. Without `keep` what was recorded is discarded. */
  const stop = (keep: boolean) => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    const mr = recorder.current;
    recorder.current = null;
    if (mr) {
      if (!keep) mr.onstop = null;
      if (mr.state !== "inactive") mr.stop();
      mr.stream.getTracks().forEach((t) => t.stop());
    }
    if (mounted.current) setSeconds(null);
  };

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      stop(false);
    };
  }, []);

  // Not left to the unmount: a closing animation can delay it, or never end if the panel is hidden meanwhile.
  useEffect(() => {
    activeNow.current = active;
    if (!active) stop(false);
  }, [active]);

  const start = async () => {
    // A second tap while the browser asks for permission would leave a microphone open.
    if (starting.current || recorder.current) return;
    starting.current = true;
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      // The screen or its panel closed while the browser was asking for permission.
      if (!mounted.current || !activeNow.current) return stream.getTracks().forEach((t) => t.stop());
      // Safari on iPhone does not record webm: there we use mp4.
      const mimeType = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find((t) => MediaRecorder.isTypeSupported(t));
      const mr = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      const chunks: Blob[] = [];
      mr.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      mr.onstop = () => {
        // Closed between the tap on finish and the last piece of audio.
        if (!mounted.current || !activeNow.current) return;
        const type = (mr.mimeType || mimeType || "audio/webm").split(";")[0];
        const audio = new Blob(chunks, { type });
        if (audio.size > 0) onRecorded(audio);
        else onError("No se grabó nada. Inténtalo otra vez.");
      };
      mr.start();
      recorder.current = mr;
      setSeconds(0);
      const startedAt = Date.now();
      timer.current = setInterval(() => {
        const s = Math.floor((Date.now() - startedAt) / 1000);
        if (s >= maxSeconds) stop(true);
        else setSeconds(s);
      }, 500);
    } catch {
      stream?.getTracks().forEach((t) => t.stop());
      // Denied after closing: the error would be waiting the next time it opens.
      if (!mounted.current || !activeNow.current) return;
      onError("No se pudo usar el micrófono. Dale permiso al navegador o manda una foto.");
    } finally {
      starting.current = false;
    }
  };

  return { seconds, recording: seconds !== null, start, finish: () => stop(true), cancel: () => stop(false) };
}
