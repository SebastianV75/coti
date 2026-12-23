export type SttMode = "auto" | "groq" | "hex" | "whisper" | "none";

/** Provider forced with COTI_STT; any unknown value counts as "auto". */
export function sttMode(): SttMode {
  const raw = process.env.COTI_STT?.trim().toLowerCase();
  return raw === "groq" || raw === "hex" || raw === "whisper" || raw === "none" ? raw : "auto";
}
