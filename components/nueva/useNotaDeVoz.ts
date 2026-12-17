"use client";

import { useEffect, useRef, useState } from "react";
import { guardarCaptura, leerCaptura } from "@/components/nueva/captura";

/** La nota de voz: grabarla con el micrófono, borrarla o cargar la del ejemplo. */
export function useNotaDeVoz({
  onEmpezar,
  onGrabada,
  onError,
}: {
  onEmpezar: () => void;
  /** La nota recién grabada ya está cargada. */
  onGrabada: () => void;
  onError: (mensaje: string) => void;
}) {
  const [audio, setAudio] = useState(() => leerCaptura().audio);
  const [audioUrl, setAudioUrl] = useState(() => leerCaptura().audioUrl);
  const [seconds, setSeconds] = useState(() => leerCaptura().seconds);
  const [recording, setRecording] = useState(false);

  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  // Al terminar de grabar, lo siguiente es generar. Se espera a que la nota quede cargada:
  // antes, el botón sigue desactivado y no recibe el foco.
  const recienGrabada = useRef(false);
  useEffect(() => {
    if (!audio || !recienGrabada.current) return;
    recienGrabada.current = false;
    onGrabada();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audio]);

  const montada = useRef(false);
  useEffect(() => {
    montada.current = true;
    return () => {
      montada.current = false;
      // Salir a media grabación la termina: el micrófono se apaga y lo grabado se conserva.
      recorder.current?.stop();
      if (timer.current) clearInterval(timer.current);
    };
  }, []);

  const cargar = (blob: Blob, segundos?: number) => {
    setAudio(blob);
    setAudioUrl(URL.createObjectURL(blob));
    if (segundos !== undefined) setSeconds(segundos);
  };

  const grabar = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      chunks.current = [];
      // Safari en iPhone no graba webm: ahí usamos mp4.
      const mimeType = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find((t) =>
        MediaRecorder.isTypeSupported(t)
      );
      const mr = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      mr.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.current.push(e.data);
      };
      mr.onstop = () => {
        const type = (mr.mimeType || mimeType || "audio/webm").split(";")[0];
        const voz = new Blob(chunks.current, { type });
        stream.getTracks().forEach((t) => t.stop());
        if (!montada.current) {
          guardarCaptura({ audio: voz, audioUrl: URL.createObjectURL(voz) });
          return;
        }
        recienGrabada.current = true;
        cargar(voz);
      };
      mr.start();
      onEmpezar();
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

  const terminar = () => {
    recorder.current?.stop();
    recorder.current = null;
    setRecording(false);
    if (timer.current) clearInterval(timer.current);
  };

  const borrar = () => {
    setAudio(null);
    setAudioUrl(null);
    setSeconds(0);
  };

  return { audio, audioUrl, seconds, recording, cargar, grabar, terminar, borrar };
}
