/** Se ejecuta una vez al arrancar el servidor (no en el navegador ni en el build). */
export async function register() {
  // El import va dentro del `if` para que el bundle de edge (middleware) lo elimine:
  // lib/transcribe usa fs y child_process, que no existen en ese runtime.
  if (process.env.NEXT_RUNTIME === "nodejs") {
    // Sin llave de IA la app corre en modo demo y nunca transcribe; COTI_PRELOAD=0 lo apaga.
    if (!process.env.ANTHROPIC_API_KEY || process.env.COTI_PRELOAD === "0") return;
    const { warmUpTranscription } = await import("./lib/transcribe");
    void warmUpTranscription();
  }
}
