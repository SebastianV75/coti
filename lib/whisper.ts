import { execFile } from "child_process";
import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { promisify } from "util";
import { env, pipeline, type AutomaticSpeechRecognitionPipeline } from "@huggingface/transformers";

const run = promisify(execFile);

env.cacheDir = path.join(process.cwd(), ".cache");

let asr: Promise<AutomaticSpeechRecognitionPipeline> | null = null;

function getPipeline(): Promise<AutomaticSpeechRecognitionPipeline> {
  if (!asr) {
    asr = pipeline("automatic-speech-recognition", "onnx-community/whisper-base", {
      dtype: "q8",
    }) as Promise<AutomaticSpeechRecognitionPipeline>;
  }
  return asr;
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
    await run("ffmpeg", [
      "-y",
      "-i", input,
      "-f", "f32le",
      "-ac", "1",
      "-ar", "16000",
      raw,
    ]);
    const pcm = await fs.readFile(raw);
    const audio = new Float32Array(pcm.buffer, pcm.byteOffset, pcm.byteLength / 4);
    const model = await getPipeline();
    const out = (await model(audio, {
      language: "es",
      task: "transcribe",
      chunk_length_s: 30,
    })) as { text?: string };
    return (out.text || "").trim();
  } finally {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

export function whisperReady(): boolean {
  return true;
}
