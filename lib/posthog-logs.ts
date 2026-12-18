import { BatchLogRecordProcessor, LoggerProvider } from "@opentelemetry/sdk-logs";
import { OTLPLogExporter } from "@opentelemetry/exporter-logs-otlp-http";
import { SeverityNumber, type AnyValueMap, type Logger } from "@opentelemetry/api-logs";
import { resourceFromAttributes } from "@opentelemetry/resources";

/**
 * Logs de PostHog (OTLP). Es un logger propio: solo se exportan las líneas que se emiten
 * con `logPostHog`. Los loggers y la salida existentes de la app no pasan por aquí.
 * Para enviar más, llama a `logPostHog` donde ya registras algo; nada se exporta por sí solo.
 */
let provider: LoggerProvider | null = null;
let logger: Logger | null = null;
let warned = false;

function getLogger(): Logger | null {
  if (logger) return logger;
  const token = process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN?.trim();
  if (!token) {
    if (!warned && process.env.NODE_ENV !== "production") {
      warned = true;
      console.warn(
        "NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN variable required by PostHog is missing or un-configured, this causes events to be silently missed. This error stops appearing once NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN is configured",
      );
    }
    return null;
  }
  const host = (process.env.NEXT_PUBLIC_POSTHOG_HOST?.trim() || "https://us.i.posthog.com").replace(/\/+$/, "");
  // El provider se construye aquí y el logger sale de él (no de la API global `logs`).
  provider = new LoggerProvider({
    resource: resourceFromAttributes({ "service.name": "coti" }),
    processors: [
      new BatchLogRecordProcessor({
        exporter: new OTLPLogExporter({
          url: `${host}/i/v1/logs`,
          headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
          timeoutMillis: 3000,
        }),
      }),
    ],
  });
  logger = provider.getLogger("coti");

  // Vacía el lote al apagar el servidor, con tope de tiempo; nunca se espera en el arranque.
  process.once("SIGTERM", () => {
    const p = provider;
    const done = () => {
      // Si nadie más escucha SIGTERM, devolvemos el comportamiento por defecto (terminar).
      if (process.listenerCount("SIGTERM") === 0) process.kill(process.pid, "SIGTERM");
    };
    if (!p) return done();
    void Promise.race([p.shutdown(), new Promise((r) => setTimeout(r, 2000))])
      .catch(() => undefined)
      .finally(done);
  });
  return logger;
}

/** Emite una línea de log hacia PostHog. Nunca lanza ni espera la entrega. */
export function logPostHog(
  level: "info" | "warn" | "error",
  body: string,
  attributes: AnyValueMap = {},
): void {
  try {
    getLogger()?.emit({
      body,
      severityText: level,
      severityNumber:
        level === "error" ? SeverityNumber.ERROR : level === "warn" ? SeverityNumber.WARN : SeverityNumber.INFO,
      attributes,
    });
  } catch {
    // El log nunca debe romper la respuesta.
  }
}
