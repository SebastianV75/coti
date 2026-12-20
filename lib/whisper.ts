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

/** Loads the model on demand (the library is heavy) and retries if loading failed. */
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
 * Transcribes locally with Whisper (ONNX). The audio never leaves the machine:
 * ffmpeg converts it to 16 kHz PCM and the model runs on CPU.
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
      if ((err as NodeJS.ErrnoException)?.code === "ENOENT") throw new Error("ffmpeg is not installed");
      throw new Error("Could not read the audio (damaged or unsupported format)");
    }
    const pcm = await fs.readFile(raw);
    // It is copied into its own ArrayBuffer: the Buffer from readFile may be misaligned to 4 bytes.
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

/** Downloads and loads the model without transcribing anything, so the first voice note does not pay for that startup. */
export async function preloadWhisper(): Promise<void> {
  await getPipeline();
}
