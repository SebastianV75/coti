import { execFile } from "child_process";
import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { promisify } from "util";

const run = promisify(execFile);

/**
 * Hex es el dictado local de la máquina (Parakeet v3, multilingüe).
 * Acepta webm/opus directo, así que no hay que convertir nada.
 * Devuelve null si Hex no está disponible, para caer a Whisper.
 */
export async function transcribeWithHex(buffer: Buffer, mimeType: string): Promise<string | null> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "coti-hex-"));
  const ext = mimeType.includes("webm")
    ? "webm"
    : mimeType.includes("ogg")
      ? "ogg"
      : mimeType.includes("mp4") || mimeType.includes("m4a")
        ? "m4a"
        : mimeType.includes("mp3")
          ? "mp3"
          : mimeType.includes("wav")
            ? "wav"
            : "webm";
  const file = path.join(dir, `nota.${ext}`);
  try {
    await fs.writeFile(file, buffer);
    const { stdout } = await run("hex", ["transcribe", file, "--language", "es", "--json"], {
      timeout: 120000,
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
      throw new Error(data.message || "Hex no pudo transcribir");
    }
    return (data.text || data.transcript || data.result?.text || data.result?.transcript || "").trim();
  } catch (err) {
    if (err instanceof Error && /ENOENT/.test(err.message)) return null;
    throw err;
  } finally {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}
