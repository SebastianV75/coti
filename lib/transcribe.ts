import { hexInstalled, transcribeWithHex } from "./hex";
import { sttMode } from "./stt/config";
import { groqConfigured, transcribeWithGroq } from "./stt/groq";
import { preloadWhisper, transcribeBuffer } from "./whisper";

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

/**
 * Whisper dicta los teléfonos por grupos y a veces los separa con comas o puntos
 * ("33, 12, 34, 56, 78"). Una racha de 3 o más grupos cortos que suma 10 dígitos
 * (12 con lada 52) al final de la racha se reescribe con espacios: "33 12 34 56 78". Montos como
 * "1,200" no cambian: ahí la coma no lleva espacio.
 */
export function juntarTelefonos(text: string): string {
  return text.replace(/\d{1,4}(?:[,.]?\s+\d{1,4}){2,}/g, (run) => {
    const grupos = run.split(/[,.]?\s+/);
    const seps = run.match(/[,.]?\s+/g) ?? [];
    // El teléfono es la cola de la racha ("Patria 1200, 33, 12, …"): se busca el inicio que deja 10 o 12 dígitos al final.
    const j = grupos.length - 1;
    for (let i = 0; i <= j - 2; i++) {
      const digitos = grupos.slice(i).join("").length;
      if (digitos === 10 || (digitos === 12 && grupos[i].startsWith("52"))) {
        let out = "";
        for (let k = 0; k < grupos.length; k++) {
          out += grupos[k];
          if (k < seps.length) out += k >= i ? " " : seps[k];
        }
        return out;
      }
    }
    return run;
  });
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
      const raw = await run(engine, audio);
      if (raw === null) continue;
      const text = juntarTelefonos(raw);
      return text ? { text, engine } : { text: "", engine, warning: NO_VOICE };
    } catch (err) {
      failures.push(`${engine}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  if (failures.length) console.error("[coti] transcripción fallida:", failures.join("; "));
  return { text: "", engine: "ninguno", warning: NO_ENGINE };
}

/**
 * Se llama una vez al arrancar el servidor. Si Hex no está instalado, la primera
 * nota de voz caería a Whisper y pagaría la descarga y carga del modelo (decenas
 * de segundos la primera vez); aquí se hace antes, en segundo plano. Con Hex
 * instalado no se hace nada: cargar Whisper sería memoria gastada. Nunca lanza.
 */
export async function warmUpTranscription(): Promise<"groq" | "hex" | "whisper" | "none" | "error"> {
  try {
    const engines = chain();
    // Whisper solo se precarga si es el motor que de verdad va a contestar primero.
    if (engines[0] === "groq") return "groq";
    if (!engines.includes("whisper")) return engines.length ? "hex" : "none";
    if (engines.includes("hex") && (await hexInstalled())) return "hex";
    await preloadWhisper();
    return "whisper";
  } catch (err) {
    console.error("[coti] no pude precargar Whisper:", err instanceof Error ? err.message : err);
    return "error";
  }
}
