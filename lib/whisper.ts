import { execFile } from "child_process";
import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { promisify } from "util";
import type { AutomaticSpeechRecognitionPipeline } from "@huggingface/transformers";

const run = promisify(execFile);

export const FFMPEG_TIMEOUT_MS = 60_000;
export const WHISPER_TIMEOUT_MS = 120_000;

let asr: Promise<AutomaticSpeechRecognitionPipeline> | null = null;

/** Carga el modelo bajo demanda (la librería es pesada) y reintenta si la carga falló. */
function getPipeline(): Promise<AutomaticSpeechRecognitionPipeline> {
  if (!asr) {
    asr = import("@huggingface/transformers")
      .then(({ env, pipeline }) => {
        env.cacheDir = path.join(process.cwd(), ".cache");
        return pipeline("automatic-speech-recognition", "onnx-community/whisper-base", {
          dtype: "q8",
        }) as Promise<AutomaticSpeechRecognitionPipeline>;
      })
      .catch((err) => {
        asr = null;
        throw err;
      });
  }
  return asr;
}

function withTimeout<T>(p: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: NodeJS.Timeout;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  return Promise.race([p, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Transcribe localmente con Whisper (ONNX). El audio nunca sale de la máquina:
 * ffmpeg lo pasa a PCM 16 kHz y el modelo corre en CPU.
 */
export async function transcribeBuffer(buffer: Buffer): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "coti-whisper-"));
  const input = path.join(dir, "nota");
  const raw = path.join(dir, "pcm.f32");

  try {
    await fs.writeFile(input, buffer);
    try {
      await run(
        "ffmpeg",
        ["-y", "-i", input, "-f", "f32le", "-ac", "1", "-ar", "16000", raw],
        { timeout: FFMPEG_TIMEOUT_MS, killSignal: "SIGKILL" }
      );
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code === "ENOENT") throw new Error("ffmpeg no está instalado");
      throw new Error("No pude leer el audio (formato dañado o no compatible)");
    }
    const pcm = await fs.readFile(raw);
    // Se copia a un ArrayBuffer propio: el Buffer de readFile puede estar desalineado a 4 bytes.
    const samples = Math.floor(pcm.byteLength / 4);
    if (samples === 0) return "";
    const audio = new Float32Array(
      pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + samples * 4) as ArrayBuffer
    );
    const model = await getPipeline();
    const out = (await withTimeout(
      model(audio, { language: "es", task: "transcribe", chunk_length_s: 30 }) as Promise<unknown>,
      WHISPER_TIMEOUT_MS,
      "Whisper tardó demasiado en transcribir"
    )) as { text?: string };
    return (out.text || "").trim();
  } finally {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

/** Descarga y carga el modelo sin transcribir nada, para que la primera nota de voz no pague ese arranque. */
export async function preloadWhisper(): Promise<void> {
  await getPipeline();
}

export function whisperReady(): boolean {
  return true;
}
