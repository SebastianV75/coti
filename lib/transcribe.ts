import { hexInstalled, transcribeWithHex } from "./hex";
import { sttMode } from "./stt/config";
import { groqConfigured, transcribeWithGroq } from "./stt/groq";
import { preloadWhisper, transcribeBuffer } from "./whisper";

export type Transcription = {
  text: string;
  /** Engine that responded; "none" if all failed. */
  engine: "groq" | "hex" | "whisper" | "none";
  /** Message for the user when something did not go as expected. */
  warning?: string;
};

type Audio = { buffer: Buffer; mimeType: string };
type Engine = "groq" | "hex" | "whisper";

const NO_VOICE = "No se escuchó voz en la nota. Seguí con las fotos y la nota escrita.";
const NO_ENGINE = "No pude transcribir la nota de voz. Seguí con las fotos y la nota escrita.";

/** Engine chain according to COTI_STT. In "auto": Groq (if there is a key), Hex and local Whisper. */
function chain(): Engine[] {
  const mode = sttMode();
  if (mode === "none") return [];
  if (mode !== "auto") return [mode];
  return [...(groqConfigured() ? (["groq"] as const) : []), "hex", "whisper"];
}

/**
 * Whisper dictates phone numbers in groups and sometimes separates them with commas or periods
 * ("33, 12, 34, 56, 78"). A run of 3 or more short groups that adds up to 10 digits
 * (12 with the 52 prefix) at the end of the run is rewritten with spaces: "33 12 34 56 78". Amounts like
 * "1,200" do not change: there the comma has no space.
 */
export function mergePhones(text: string): string {
  return text.replace(/\d{1,4}(?:[,.]?\s+\d{1,4}){2,}/g, (run) => {
    const groups = run.split(/[,.]?\s+/);
    const seps = run.match(/[,.]?\s+/g) ?? [];
    // The phone is the tail of the run ("Patria 1200, 33, 12, …"): the start that leaves 10 or 12 digits at the end is searched for.
    const j = groups.length - 1;
    for (let i = 0; i <= j - 2; i++) {
      const digits = groups.slice(i).join("").length;
      if (digits === 10 || (digits === 12 && groups[i].startsWith("52"))) {
        let out = "";
        for (let k = 0; k < groups.length; k++) {
          out += groups[k];
          if (k < seps.length) out += k >= i ? " " : seps[k];
        }
        return out;
      }
    }
    return run;
  });
}

/** Returns the text, or null if the engine is not available (Hex not installed). */
async function run(engine: Engine, audio: Audio): Promise<string | null> {
  if (engine === "groq") return transcribeWithGroq(audio.buffer, audio.mimeType);
  if (engine === "hex") return transcribeWithHex(audio.buffer, audio.mimeType);
  return transcribeBuffer(audio.buffer);
}

/**
 * Transcribes with the first engine that works (see `chain`). Never throws: if
 * there is no way to transcribe it returns empty text and a notice, so the
 * flow continues with the written note and the photos.
 */
export async function transcribeAudio(audio: Audio): Promise<Transcription> {
  const failures: string[] = [];
  for (const engine of chain()) {
    try {
      const raw = await run(engine, audio);
      if (raw === null) continue;
      const text = mergePhones(raw);
      return text ? { text, engine } : { text: "", engine, warning: NO_VOICE };
    } catch (err) {
      failures.push(`${engine}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  if (failures.length) console.error("[coti] transcription failed:", failures.join("; "));
  return { text: "", engine: "none", warning: NO_ENGINE };
}

/**
 * Called once when the server starts. If Hex is not installed, the first
 * voice note would fall to Whisper and pay for downloading and loading the model (tens
 * of seconds the first time); here it is done beforehand, in the background. With Hex
 * installed nothing is done: loading Whisper would be wasted memory. Never throws.
 */
export async function warmUpTranscription(): Promise<"groq" | "hex" | "whisper" | "none" | "error"> {
  try {
    const engines = chain();
    // Whisper is only preloaded if it is the engine that will actually answer first.
    if (engines[0] === "groq") return "groq";
    if (!engines.includes("whisper")) return engines.length ? "hex" : "none";
    if (engines.includes("hex") && (await hexInstalled())) return "hex";
    await preloadWhisper();
    return "whisper";
  } catch (err) {
    console.error("[coti] could not preload Whisper:", err instanceof Error ? err.message : err);
    return "error";
  }
}
