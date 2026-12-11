/** Se ejecuta una vez al arrancar el servidor (no en el navegador ni en el build). */
export async function register() {
  // Next solo elimina el import del bundle de edge con esta forma exacta del if;
  // con un return temprano intenta resolver child_process y el dev server da 500.
  if (process.env.NEXT_RUNTIME === "nodejs") {
    // Sin llave de IA la app corre en modo demo y nunca transcribe; COTI_PRELOAD=0 lo apaga.
    if (!process.env.ANTHROPIC_API_KEY || process.env.COTI_PRELOAD === "0") return;
    const { warmUpTranscription } = await import("./lib/transcribe");
    void warmUpTranscription();
  }
}
