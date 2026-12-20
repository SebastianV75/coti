import { execFile } from "child_process";
import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { promisify } from "util";

const run = promisify(execFile);

export const HEX_TIMEOUT_MS = 60_000;

/**
 * Hex is the machine's local dictation (Parakeet v3, multilingual).
 * It accepts webm/opus directly, so nothing needs to be converted.
 * Returns null if Hex is not available, to fall back to Whisper.
 */
export async function transcribeWithHex(buffer: Buffer, mimeType: string): Promise<string | null> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "coti-hex-"));
  const ext = mimeType.includes("webm")
    ? "webm"
    : mimeType.includes("ogg")
      ? "ogg"
      : mimeType.includes("mp4") || mimeType.includes("m4a")
        ? "m4a"
        : mimeType.includes("mp3") || mimeType.includes("mpeg")
          ? "mp3"
          : mimeType.includes("wav")
            ? "wav"
            : "webm";
  const file = path.join(dir, `nota.${ext}`);
  try {
    await fs.writeFile(file, buffer);
    const { stdout } = await run("hex", ["transcribe", file, "--language", "es", "--json"], {
      timeout: HEX_TIMEOUT_MS,
      killSignal: "SIGKILL",
      maxBuffer: 8 * 1024 * 1024,
    });
    const data = JSON.parse(stdout) as {
      status?: string;
      text?: string;
      transcript?: string;
      message?: string;
      result?: { text?: string; transcript?: string };
    };
    if (data.status === "error") {
      if (data.message?.includes("no speech")) return "";
      throw new Error(data.message || "Hex could not transcribe");
    }
    return (data.text || data.transcript || data.result?.text || data.result?.transcript || "").trim();
  } catch (err) {
    // Hex is not installed: the caller falls back to Whisper.
    if ((err as NodeJS.ErrnoException)?.code === "ENOENT") return null;
    throw err;
  } finally {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

/** Is the `hex` command installed? It only tells "does not exist" from "exists". */
export async function hexInstalled(): Promise<boolean> {
  try {
    await run("hex", ["--help"], { timeout: 10_000, killSignal: "SIGKILL" });
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException)?.code !== "ENOENT";
  }
}
