import { getPostHogServer } from "./posthog-server";

/**
 * PostHog AI Observability for the Anthropic calls. The app calls the API with fetch
 * (no Anthropic SDK), so each call is reported as a $ai_generation event.
 *
 * Privacy: the prompt and the response carry client and business data. They are only sent with
 * POSTHOG_IA_CONTENIDO=1 (read when serving; off by default); photos, never. Without it the
 * model, tokens, cost, latency and errors are sent.
 */

/** An agent run is one turn: one `traceId` for all its calls (retry included). */
export type AiObservation = {
  traceId: string;
  /** Id of the app user (never the email). */
  distinctId: string;
  /** What the call was for; without it, reading a job. */
  spanName?: string;
  /** Messages sent to the model, without the images. */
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

function contentOf(obs: AiObservation, r: GenerationResult) {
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

/** Reports a call to the model. Never throws or waits for PostHog: if it fails, the quote continues. */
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
        // Quoting is a single turn, without a conversation: there is no session.
        $ai_session_id: null,
        $ai_span_name: obs.spanName ?? "analizar_trabajo",
        $ai_model: r.model,
        $ai_provider: r.provider ?? "anthropic",
        ...(process.env.POSTHOG_IA_CONTENIDO === "1" ? contentOf(obs, r) : {}),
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
    /* observability must never break a quote */
  }
}
