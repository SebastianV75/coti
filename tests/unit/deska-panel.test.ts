import { describe, expect, it } from "vitest";
import "../../deska-panel/seguimiento.js";
import { borradoresOlvidados, detalleBorrador, estadoDeSeguimiento, pendientesDeSeguimiento, recordatorioMensaje } from "@/lib/seguimiento";
import type { Quote, QuoteStatus } from "@/lib/types";
import { waLink } from "@/lib/whatsapp";

type Aviso = { title: string; body: string };
type Estado = { pagadas: string[]; seguimientos: string[] };
const panel = (globalThis as unknown as {
  CotiSeguimiento: {
    pendientes(q: Quote[], now: Date): { quote: Quote; diasDesdeEnvio: number }[];
    borradores(q: Quote[], now: Date): { quote: Quote; dias: number; horas: number }[];
    detalleBorrador(dias: number, horas: number): string;
    detalle(status: QuoteStatus, dias: number): string;
    mensaje(q: Quote, payUrl: string): string;
    waLink(tel: string, texto: string): string | null;
    avisos(q: Quote[], previo: Estado | null, now: Date): { aviso: Aviso | null; estado: Estado };
  };
}).CotiSeguimiento;

const NOW = new Date("2026-12-11T18:00:00Z");

function quote(id: string, status: QuoteStatus, extra: Partial<Quote> = {}): Quote {
  return {
    id,
    folio: `COT-${id}`,
    status,
    createdAt: "2026-12-01T18:00:00Z",
    followUpAt: "2026-12-04T18:00:00Z",
    total: 1000,
    anticipo: 500,
    cliente: { nombre: "Rosa Jiménez", telefono: "33 1234 5678", direccion: "" },
    trabajo: { descripcion: "Pintura de casa completa por dentro" },
    ...extra,
  } as Quote;
}

const QUOTES = [
  quote("a", "enviada", { enviadaAt: "2026-12-05T18:00:00Z" }),
  quote("b", "aceptada", { followUpAt: "2026-11-20T18:00:00Z" }),
  quote("c", "enviada", { followUpAt: "2026-12-20T18:00:00Z" }),
  quote("d", "enviada", { followUpAt: "" }),
  quote("e", "borrador"),
  quote("f", "anticipo_pagado"),
  // 05:00 UTC del 12 todavía es 11 de diciembre en México: toca hoy.
  quote("g", "enviada", { followUpAt: "2026-12-12T05:00:00Z" }),
];

describe("panel de Deska: mismas reglas que la app", () => {
  it("elige y ordena los mismos seguimientos", () => {
    const app = pendientesDeSeguimiento(QUOTES, NOW);
    const suyo = panel.pendientes(QUOTES, NOW);
    expect(suyo.map((p) => [p.quote.id, p.diasDesdeEnvio])).toEqual(app.map((p) => [p.quote.id, p.diasDesdeEnvio]));
    expect(app.map((p) => p.quote.id)).toContain("g");
  });

  it("redacta el mismo mensaje, detalle y link", () => {
    for (const q of [QUOTES[0], QUOTES[1]]) {
      const texto = recordatorioMensaje(q, "https://coti.mx/pagar/x");
      expect(panel.mensaje(q, "https://coti.mx/pagar/x")).toBe(texto);
      expect(panel.waLink(q.cliente.telefono, texto)).toBe(waLink(q.cliente.telefono, texto));
      expect(panel.detalle(q.status, 4)).toBe(estadoDeSeguimiento(q.status, 4));
    }
    expect(panel.waLink("123", "hola")).toBeNull();
  });
});

describe("panel de Deska: borradores olvidados", () => {
  it("elige los mismos borradores y los describe igual que la app", () => {
    const quotes = [
      ...QUOTES,
      quote("h", "borrador", { createdAt: "2026-12-11T16:30:00Z" }), // hace 1.5 h: todavía no
      quote("i", "borrador", { createdAt: "2026-12-11T12:00:00Z" }), // hace 6 h
      quote("seed-x", "borrador", { createdAt: "2026-11-01T12:00:00Z" }),
    ];
    const app = borradoresOlvidados(quotes, NOW);
    const suyo = panel.borradores(quotes, NOW);
    expect(suyo.map((b) => [b.quote.id, b.dias, b.horas])).toEqual(app.map((b) => [b.quote.id, b.dias, b.horas]));
    expect(app.map((b) => b.quote.id)).toEqual(["e", "i"]);
    for (const b of app) expect(panel.detalleBorrador(b.dias, b.horas)).toBe(detalleBorrador(b.dias, b.horas));
  });
});

describe("panel de Deska: avisos", () => {
  it("la primera vez avisa seguimientos pero no anticipos viejos", () => {
    const { aviso } = panel.avisos(QUOTES, null, NOW);
    expect(aviso?.title).toBe("Seguimiento de hoy");
    expect(aviso?.body).not.toContain("pagó");
  });

  it("no repite y avisa un anticipo nuevo", () => {
    const { estado } = panel.avisos(QUOTES, null, NOW);
    expect(panel.avisos(QUOTES, estado, NOW).aviso).toBeNull();

    const pagada = QUOTES.map((q) => (q.id === "b" ? { ...q, status: "anticipo_pagado" as const } : q));
    const { aviso } = panel.avisos(pagada, estado, NOW);
    expect(aviso?.title).toBe("Anticipo pagado");
    expect(aviso?.body).toMatch(/^Rosa Jiménez pagó su anticipo de \$500\.00\.$/);
  });
});
