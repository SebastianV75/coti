import { accessSync, constants } from "fs";
import path from "path";
import { groqConfigured } from "./groq";

export type SttMode = "auto" | "groq" | "hex" | "whisper" | "none";
export type SttProvider = "groq" | "hex" | "whisper" | "none";

/** Provider forced with COTI_STT; any unknown value counts as "auto". */
export function sttMode(): SttMode {
  const raw = process.env.COTI_STT?.trim().toLowerCase();
  return raw === "groq" || raw === "hex" || raw === "whisper" || raw === "none" ? raw : "auto";
}

function hexInstalled(): boolean {
  const dirs = (process.env.PATH ?? "").split(path.delimiter).filter(Boolean);
  return dirs.some((dir) => {
    try {
      accessSync(path.join(dir, "hex"), constants.X_OK);
      return true;
    } catch {
      return false;
    }
  });
}

/** Provider that would be used first, without transcribing anything (for /api/health). */
export function sttProvider(): SttProvider {
  const mode = sttMode();
  if (mode === "none") return "none";
  if (mode === "groq") return groqConfigured() ? "groq" : "none";
  if (mode === "hex") return hexInstalled() ? "hex" : "none";
  if (mode === "whisper") return "whisper";
  if (groqConfigured()) return "groq";
  if (hexInstalled()) return "hex";
  return "whisper";
}
