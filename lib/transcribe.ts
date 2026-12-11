import { transcribeWithHex } from "./hex";
import { sttMode } from "./stt/config";
import { groqConfigured, transcribeWithGroq } from "./stt/groq";
import { transcribeBuffer } from "./whisper";

export type Transcription = {
  text: string;
  /** Motor que respondió; "ninguno" si todos fallaron. */
  engine: "groq" | "hex" | "whisper" | "ninguno";
  /** Mensaje para el usuario cuando algo no salió como se esperaba. */
  warning?: string;
};

type Audio = { buffer: Buffer; mimeType: string };
type Engine = "groq" | "hex" | "whisper";

const NO_VOICE = "No se escuchó voz en la nota. Seguí con las fotos y la nota escrita.";
const NO_ENGINE = "No pude transcribir la nota de voz. Seguí con las fotos y la nota escrita.";

/** Cadena de motores según COTI_STT. En "auto": Groq (si hay llave), Hex y Whisper local. */
function chain(): Engine[] {
  const mode = sttMode();
  if (mode === "none") return [];
  if (mode !== "auto") return [mode];
  return [...(groqConfigured() ? (["groq"] as const) : []), "hex", "whisper"];
}

/** Devuelve el texto, o null si el motor no está disponible (Hex sin instalar). */
async function run(engine: Engine, audio: Audio): Promise<string | null> {
  if (engine === "groq") return transcribeWithGroq(audio.buffer, audio.mimeType);
  if (engine === "hex") return transcribeWithHex(audio.buffer, audio.mimeType);
  return transcribeBuffer(audio.buffer);
}

/**
 * Transcribe con el primer motor que funcione (ver `chain`). Nunca lanza: si
 * no hay forma de transcribir devuelve texto vacío y un aviso, para que el
 * flujo siga con la nota escrita y las fotos.
 */
export async function transcribeAudio(audio: Audio): Promise<Transcription> {
  const failures: string[] = [];
  for (const engine of chain()) {
    try {
      const text = await run(engine, audio);
      if (text === null) continue;
      return text ? { text, engine } : { text: "", engine, warning: NO_VOICE };
    } catch (err) {
      failures.push(`${engine}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  if (failures.length) console.error("[coti] transcripción fallida:", failures.join("; "));
  return { text: "", engine: "ninguno", warning: NO_ENGINE };
}
