import { getPostHogServer } from "./posthog-server";

/**
 * AI Observability de PostHog para las llamadas a Anthropic. La app llama a la API con fetch
 * (sin SDK de Anthropic), así que cada llamada se reporta como un evento $ai_generation.
 *
 * Privacidad: el prompt y la respuesta traen datos del cliente y del negocio. Solo se mandan con
 * POSTHOG_IA_CONTENIDO=1 (se lee al atender; apagado por defecto); las fotos, nunca. Sin ella van
 * modelo, tokens, costo, latencia y errores.
 */

/** Una corrida del agente es un turno: un `traceId` para todas sus llamadas (reintento incluido). */
export type AiObservation = {
  traceId: string;
  /** Id del usuario de la app (nunca el correo). */
  distinctId: string;
  /** Mensajes enviados al modelo, sin las imágenes. */
  input: unknown;
};

type AnthropicBlock = { type: string; name?: string; input?: unknown; text?: string };

export type GenerationResult = {
  model: string;
  provider?: string;
  maxTokens: number;
  latencyMs: number;
  httpStatus?: number;
  content?: AnthropicBlock[];
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
    cache_read_input_tokens?: number;
    cache_creation_input_tokens?: number;
  };
  stopReason?: string;
  error?: string;
};

function contenidoDe(obs: AiObservation, r: GenerationResult) {
  return {
    $ai_input: obs.input,
    $ai_output_choices: [
      {
        role: "assistant",
        content: (r.content ?? []).map((b) =>
          b.type === "tool_use"
            ? { type: "function", function: { name: b.name, arguments: b.input } }
            : { type: "text", text: b.text ?? "" }
        ),
      },
    ],
  };
}

/** Reporta una llamada al modelo. Nunca lanza ni espera a PostHog: si falla, la cotización sigue. */
export function captureGeneration(obs: AiObservation | undefined, r: GenerationResult): void {
  if (!obs) return;
  try {
    const posthog = getPostHogServer();
    if (!posthog) return;
    posthog.captureAi({
      distinctId: obs.distinctId,
      event: "$ai_generation",
      properties: {
        $ai_trace_id: obs.traceId,
        // Cotizar es un turno único, sin conversación: no hay sesión.
        $ai_session_id: null,
        $ai_span_name: "analizar_trabajo",
        $ai_model: r.model,
        $ai_provider: r.provider ?? "anthropic",
        ...(process.env.POSTHOG_IA_CONTENIDO === "1" ? contenidoDe(obs, r) : {}),
        $ai_input_tokens: r.usage?.input_tokens,
        $ai_output_tokens: r.usage?.output_tokens,
        $ai_cache_read_input_tokens: r.usage?.cache_read_input_tokens,
        $ai_cache_creation_input_tokens: r.usage?.cache_creation_input_tokens,
        $ai_latency: r.latencyMs / 1000,
        $ai_http_status: r.httpStatus,
        $ai_base_url: "https://api.anthropic.com/v1",
        $ai_request_url: "https://api.anthropic.com/v1/messages",
        $ai_max_tokens: r.maxTokens,
        $ai_stop_reason: r.stopReason,
        $ai_stream: false,
        ...(r.error ? { $ai_is_error: true, $ai_error: r.error } : {}),
      },
    });
  } catch {
    /* la observabilidad nunca debe romper una cotización */
  }
}
