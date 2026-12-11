import { hexInstalled, transcribeWithHex } from "./hex";
import { preloadWhisper, transcribeBuffer } from "./whisper";

export type Transcription = {
  text: string;
  /** Motor que respondió; "ninguno" si todos fallaron. */
  engine: "hex" | "whisper" | "ninguno";
  /** Mensaje para el usuario cuando algo no salió como se esperaba. */
  warning?: string;
};

/**
 * Transcribe con Hex y, si no está o falla, con Whisper. Nunca lanza: si no
 * hay forma de transcribir devuelve texto vacío y un aviso, para que el flujo
 * siga con la nota escrita y las fotos.
 */
export async function transcribeAudio(audio: { buffer: Buffer; mimeType: string }): Promise<Transcription> {
  let hexError: string | undefined;
  try {
    const viaHex = await transcribeWithHex(audio.buffer, audio.mimeType);
    if (viaHex !== null) {
      return viaHex
        ? { text: viaHex, engine: "hex" }
        : { text: "", engine: "hex", warning: "No se escuchó voz en la nota. Seguí con las fotos y la nota escrita." };
    }
  } catch (err) {
    hexError = err instanceof Error ? err.message : String(err);
  }

  try {
    const text = await transcribeBuffer(audio.buffer);
    return text
      ? { text, engine: "whisper" }
      : { text: "", engine: "whisper", warning: "No se escuchó voz en la nota. Seguí con las fotos y la nota escrita." };
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    console.error("[coti] transcripción fallida:", hexError ? `hex: ${hexError}; ` : "", `whisper: ${detail}`);
    return {
      text: "",
      engine: "ninguno",
      warning: "No pude transcribir la nota de voz. Seguí con las fotos y la nota escrita.",
    };
  }
}

/**
 * Se llama una vez al arrancar el servidor. Si Hex no está instalado, la primera
 * nota de voz caería a Whisper y pagaría la descarga y carga del modelo (decenas
 * de segundos la primera vez); aquí se hace antes, en segundo plano. Con Hex
 * instalado no se hace nada: cargar Whisper sería memoria gastada. Nunca lanza.
 */
export async function warmUpTranscription(): Promise<"hex" | "whisper" | "error"> {
  try {
    if (await hexInstalled()) return "hex";
    await preloadWhisper();
    return "whisper";
  } catch (err) {
    console.error("[coti] no pude precargar Whisper:", err instanceof Error ? err.message : err);
    return "error";
  }
}
