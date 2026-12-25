import { checkRefusedKey } from "./ai";
import { VoiceError } from "./errors";
import { GroqError, groqConfigured, transcribeWithGroq } from "./stt/groq";

export type Transcription = {
  text: string;
  /** Message for the user when the audio was heard and there was no voice in it. */
  warning?: string;
};

const NO_VOICE = "No se escuchó voz en la nota. Seguí sin ella.";
const NO_KEY = "Coti no tiene activada la nota de voz. Escribe el trabajo o agrega fotos para seguir sin ella.";
const UNREADABLE = "No pude abrir tu grabación. Grábala otra vez, o escribe el trabajo para seguir sin ella.";
const FAILED = "No pude escuchar tu nota de voz en este momento. Tu grabación sigue aquí.";

/** What Groq answers when the problem is the audio and not the service: sending it again would give the same. */
const BAD_AUDIO = [400, 413, 422];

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

/**
 * Transcribes with Groq. Throws VoiceError if the note could not be heard, so nobody gets a quote that is missing
 * what they said without knowing it: carrying on without the voice is their decision. An audio without voice is not a
 * failure: it returns empty text and a notice.
 */
export async function transcribeAudio(audio: { buffer: Buffer; mimeType: string }): Promise<Transcription> {
  if (!groqConfigured()) throw new VoiceError(NO_KEY, 422);
  await checkRefusedKey();
  try {
    const text = mergePhones(await transcribeWithGroq(audio.buffer, audio.mimeType));
    return text ? { text } : { text: "", warning: NO_VOICE };
  } catch (err) {
    console.error("[coti] transcription failed:", err instanceof Error ? err.message : String(err));
    if (err instanceof GroqError && BAD_AUDIO.includes(err.status)) throw new VoiceError(UNREADABLE, 422);
    throw new VoiceError(FAILED, 502);
  }
}
