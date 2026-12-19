import { afterEach, describe, expect, it, vi } from "vitest";
import { tipoDeError } from "@/lib/client/analitica";
import { limpiarPropiedades, ocultarAtributo } from "@/lib/client/analitica-privacidad";

const ID = "3f2b8a1c-9d4e-4f6a-8b2c-1e5d7a9c0b3f";
const COTI = "https://coti.ejemplo.mx";

describe("lo que se quita antes de mandar a PostHog", () => {
  it("quita el título y el id de la cotización, también en las claves", () => {
    const limpio = limpiarPropiedades({
      title: "Laura · COT-0001",
      $current_url: `${COTI}/pagar/${ID}`,
      $heatmap_data: { [`${COTI}/cotizacion/${ID}`]: [{ x: 1 }] },
      items_count: 3,
    });
    expect(limpio).toEqual({
      $current_url: `${COTI}/pagar/:id`,
      $heatmap_data: { [`${COTI}/cotizacion/:id`]: [{ x: 1 }] },
      items_count: 3,
    });
  });

  it("tapa en la grabación los atributos con texto y los links que salen de Coti", () => {
    const ocultar = (nombre: string, valor: string) => ocultarAtributo(nombre, valor, COTI);
    expect(ocultar("href", "https://wa.me/523312345678?text=Total%20%244%2C500")).toBe("*");
    expect(ocultar("href", "tel:+523312345678")).toBe("*");
    expect(ocultar("aria-label", "Quitar Impermeabilizante")).toBe("*");
    expect(ocultar("content", "Total $4,500.00 con IVA.")).toBe("*");
    expect(ocultar("href", `${COTI}/api/quotes/${ID}/pdf`)).toBe(`${COTI}/api/quotes/:id/pdf`);
    expect(ocultar("class", "ph-mask")).toBe("ph-mask");
  });

  it("tapa en la grabación el id de la cotización en atributos como data-id", () => {
    expect(ocultarAtributo("data-id", ID, COTI)).toBe(":id");
    expect(ocultarAtributo("id", `fila-${ID}`, COTI)).toBe("fila-:id");
    expect(ocultarAtributo("data-state", "open", COTI)).toBe("open");
  });

  it("quita el id de la URL en los eventos de la grabación sin comprimir (meta) y deja los comprimidos", () => {
    const comprimido = { type: 2, cv: "2024-10", data: "H4sIAAAA" };
    const limpio = limpiarPropiedades({
      $snapshot_data: [
        { type: 4, data: { href: `${COTI}/pagar/${ID}`, width: 390, height: 844 }, timestamp: 1 },
        { type: 5, data: { tag: "$url_changed", payload: { href: `${COTI}/cotizacion/${ID}` } }, timestamp: 2 },
        comprimido,
      ],
    });
    const eventos = limpio.$snapshot_data as unknown as { data: { href?: string; payload?: { href: string } } }[];
    expect(eventos[0].data.href).toBe(`${COTI}/pagar/:id`);
    expect(eventos[1].data.payload?.href).toBe(`${COTI}/cotizacion/:id`);
    expect(eventos[2]).toBe(comprimido);
    expect(JSON.stringify(limpio)).not.toContain(ID);
  });

  it("clasifica la falla al generar", () => {
    expect([undefined, 429, 503, 500, 409, 200].map(tipoDeError)).toEqual([
      "network",
      "rate_limit",
      "unavailable",
      "server",
      "request",
      "bad_response",
    ]);
  });
});

describe("observabilidad de la IA", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.doUnmock("@/lib/posthog-server");
    vi.resetModules();
  });

  async function propiedadesEnviadas() {
    const captureAi = vi.fn();
    vi.resetModules();
    vi.doMock("@/lib/posthog-server", () => ({ getPostHogServer: () => ({ captureAi }) }));
    const { captureGeneration } = await import("@/lib/ai-observability");
    captureGeneration(
      { traceId: "t", distinctId: "u", input: "nota de Laura" },
      { model: "m", maxTokens: 1, latencyMs: 5, content: [{ type: "text", text: "Total" }], usage: { input_tokens: 7 } }
    );
    return captureAi.mock.calls[0][0].properties as Record<string, unknown>;
  }

  it("sin POSTHOG_IA_CONTENIDO no manda prompt ni respuesta", async () => {
    vi.stubEnv("POSTHOG_IA_CONTENIDO", "");
    const p = await propiedadesEnviadas();
    expect(p).not.toHaveProperty("$ai_input");
    expect(p).not.toHaveProperty("$ai_output_choices");
    expect(p).toMatchObject({ $ai_model: "m", $ai_input_tokens: 7, $ai_latency: 0.005 });
  });

  it("con POSTHOG_IA_CONTENIDO=1 los manda", async () => {
    vi.stubEnv("POSTHOG_IA_CONTENIDO", "1");
    const p = await propiedadesEnviadas();
    expect(p.$ai_input).toBe("nota de Laura");
    expect(p).toHaveProperty("$ai_output_choices");
  });

  it("los errores de la base van sin los parámetros de la consulta", async () => {
    const { sinParametros } = await import("@/lib/posthog-server");
    const evento = sinParametros({
      event: "$exception",
      properties: { $exception_list: [{ value: "Failed query: select 1\nparams: laura,3312345678" }] },
    });
    expect(evento.properties?.$exception_list).toEqual([{ value: "Failed query: select 1" }]);
  });
});
