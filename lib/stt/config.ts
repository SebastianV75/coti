import { accessSync, constants } from "fs";
import path from "path";
import { groqConfigured } from "./groq";

export type SttMode = "auto" | "groq" | "hex" | "whisper" | "none";
export type SttProvider = "groq" | "hex" | "whisper" | "none";

/** Proveedor forzado con COTI_STT; cualquier valor desconocido cuenta como "auto". */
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

/** Proveedor que se usaría primero, sin transcribir nada (para /api/health). */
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
