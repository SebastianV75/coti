import { describe, expect, it } from "vitest";
import {
  borradoresOlvidados,
  detalleBorrador,
  DIAS_SEGUIMIENTO,
  diaMx,
  estaVencida,
  estadoDeSeguimiento,
  fechaSeguimiento,
  haceCuanto,
  pendientesDeSeguimiento,
  recordatorioMensaje,
  saludoNombre,
} from "@/lib/seguimiento";
import { linkDeDuda, waLink, waPhone } from "@/lib/whatsapp";
import { makeQuote } from "./helpers";

// 12 de diciembre de 2026, 10:00 en México (UTC-6) = 16:00 UTC.
const AHORA = new Date("2026-12-12T16:00:00Z");
const q = (over: Record<string, unknown>) => makeQuote({ createdAt: "2026-12-01T16:00:00Z", ...over });

describe("pendientesDeSeguimiento", () => {
  it("incluye enviadas y aceptadas cuya fecha ya llegó, y deja fuera el resto de estados", () => {
    const vencida = "2026-12-10T16:00:00Z";
    const quotes = [
      q({ id: "a", status: "enviada", followUpAt: vencida }),
      q({ id: "b", status: "aceptada", followUpAt: vencida }),
      q({ id: "c", status: "borrador", followUpAt: vencida }),
      q({ id: "d", status: "anticipo_pagado", followUpAt: vencida }),
      q({ id: "e", status: "perdida", followUpAt: vencida }),
    ];
    expect(pendientesDeSeguimiento(quotes, AHORA).map((p) => p.quote.id)).toEqual(["a", "b"]);
  });

  it("deja fuera las vencidas: el link del recordatorio ya no deja aceptar", () => {
    const quotes = [
      q({ id: "vigente", status: "enviada", followUpAt: "2026-12-10T16:00:00Z" }),
      { ...q({ id: "vencida", status: "enviada", followUpAt: "2026-12-10T16:00:00Z" }), vencida: true },
    ];
    expect(pendientesDeSeguimiento(quotes, AHORA).map((p) => p.quote.id)).toEqual(["vigente"]);
  });

  it("estaVencida: solo enviadas, y vale todo el último día en hora de México", () => {
    // Hecha el 1 de diciembre con 10 días: vale hasta el 11; el 12 ya venció.
    expect(estaVencida("enviada", "2026-12-01T16:00:00Z", 10, AHORA)).toBe(true);
    expect(estaVencida("enviada", "2026-12-01T16:00:00Z", 11, AHORA)).toBe(false);
    for (const status of ["borrador", "aceptada", "anticipo_pagado", "perdida"] as const) {
      expect(estaVencida(status, "2026-12-01T16:00:00Z", 10, AHORA), status).toBe(false);
    }
  });

  it("una fecha futura todavía no cuenta; la de hoy sí, a cualquier hora del día", () => {
    const quotes = [
      q({ id: "manana", status: "enviada", followUpAt: "2026-12-13T16:00:00Z" }),
      q({ id: "hoy-tarde", status: "enviada", followUpAt: "2026-12-12T23:30:00Z" }),
      q({ id: "hoy-madrugada", status: "enviada", followUpAt: "2026-12-12T07:00:00Z" }),
    ];
    expect(pendientesDeSeguimiento(quotes, AHORA).map((p) => p.quote.id).sort()).toEqual([
      "hoy-madrugada",
      "hoy-tarde",
    ]);
  });

  it("el día se cuenta en hora de México, no en UTC", () => {
    // 13 de diciembre 03:00 UTC = 12 de diciembre 21:00 en México: sigue siendo "hoy" allá.
    const noche = new Date("2026-12-13T03:00:00Z");
    expect(diaMx(noche)).toBe("2026-12-12");
    // Seguimiento el 13 a las 02:00 UTC (= 12 a las 20:00 en México): ya toca.
    const a = q({ id: "a", status: "enviada", followUpAt: "2026-12-13T02:00:00Z" });
    expect(pendientesDeSeguimiento([a], noche).map((p) => p.quote.id)).toEqual(["a"]);
    // Seguimiento el 13 a las 07:00 UTC (= 13 a la 01:00 en México): todavía no.
    const b = q({ id: "b", status: "enviada", followUpAt: "2026-12-13T07:00:00Z" });
    expect(pendientesDeSeguimiento([b], noche)).toEqual([]);
  });

  it("ordena primero las más atrasadas y cuenta días desde el envío y de atraso", () => {
    const quotes = [
      q({ id: "reciente", status: "enviada", enviadaAt: "2026-12-09T16:00:00Z", followUpAt: "2026-12-12T16:00:00Z" }),
      q({ id: "vieja", status: "enviada", enviadaAt: "2026-12-02T16:00:00Z", followUpAt: "2026-12-05T16:00:00Z" }),
    ];
    const r = pendientesDeSeguimiento(quotes, AHORA);
    expect(r.map((p) => p.quote.id)).toEqual(["vieja", "reciente"]);
    expect(r[0]).toMatchObject({ diasDesdeEnvio: 10, diasVencido: 7 });
    expect(r[1]).toMatchObject({ diasDesdeEnvio: 3, diasVencido: 0 });
  });

  it("sin followUpAt válido calcula 3 días después del envío (o de la creación)", () => {
    const sinFecha = q({ id: "a", status: "enviada", followUpAt: "", createdAt: "2026-12-08T16:00:00Z" });
    expect(fechaSeguimiento(sinFecha)?.toISOString()).toBe("2026-12-11T16:00:00.000Z");
    const rota = q({ id: "b", status: "enviada", followUpAt: "no es fecha", enviadaAt: "2026-12-10T16:00:00Z" });
    expect(fechaSeguimiento(rota)?.toISOString()).toBe("2026-12-13T16:00:00.000Z");
    expect(DIAS_SEGUIMIENTO).toBe(3);
    // La primera ya venció (11 de diciembre); la segunda toca mañana.
    expect(pendientesDeSeguimiento([sinFecha, rota], AHORA).map((p) => p.quote.id)).toEqual(["a"]);
  });

  it("sin cotizaciones, o con una hora inválida, devuelve vacío sin lanzar", () => {
    expect(pendientesDeSeguimiento([], AHORA)).toEqual([]);
    expect(pendientesDeSeguimiento([q({ status: "enviada" })], new Date("x"))).toEqual([]);
  });
});

describe("textos de la fila", () => {
  it("haceCuanto usa días calendario", () => {
    expect(haceCuanto(0)).toBe("hoy");
    expect(haceCuanto(1)).toBe("ayer");
    expect(haceCuanto(4)).toBe("hace 4 días");
    expect(haceCuanto(21)).toBe("hace 3 semanas");
    expect(haceCuanto(90)).toBe("hace 3 meses");
  });

  it("distingue enviada de aceptada sin anticipo", () => {
    expect(estadoDeSeguimiento("enviada", 4)).toBe("Enviada hace 4 días");
    expect(estadoDeSeguimiento("aceptada", 1)).toBe("Aceptada, falta el anticipo · enviada ayer");
  });
});

describe("recordatorioMensaje", () => {
  const base = q({
    folio: "COT-2026-0121",
    total: 29823.6,
    anticipo: 14911.8,
    cliente: { nombre: "Roberto Salas", telefono: "5213316772210", direccion: "" },
    trabajo: { oficio: "pintura", descripcion: "Pintura de casa completa por dentro", areaM2: 210, notas: "", cuando: "" },
  });
  const url = "https://coti.mx/pagar/seed-2";

  it("enviada: saluda por nombre, usa las cifras de la cotización y lleva el link de pago", () => {
    const m = recordatorioMensaje({ ...base, status: "enviada" }, url);
    expect(m).toContain("Hola Roberto, ¿cómo está?");
    expect(m).toContain("la cotización COT-2026-0121 de pintura de casa completa por dentro");
    expect(m).toContain("$29,823.60");
    expect(m).toContain("$14,911.80");
    expect(m).toContain(url);
  });

  it("aceptada: pide el anticipo", () => {
    const m = recordatorioMensaje({ ...base, status: "aceptada" }, url);
    expect(m).toContain("Gracias por aceptar");
    expect(m).toContain("solo falta el anticipo de $14,911.80");
    expect(m).toContain(url);
  });

  it("no inventa cifras: todas las cantidades de dinero salen de la cotización", () => {
    for (const status of ["enviada", "aceptada"] as const) {
      const m = recordatorioMensaje({ ...base, status }, url);
      const cifras = m.match(/\$[\d,]+\.\d{2}/g) ?? [];
      expect(cifras.length).toBeGreaterThan(0);
      for (const c of cifras) expect(["$29,823.60", "$14,911.80"]).toContain(c);
    }
  });

  it("saludo: un negocio se deja completo y un nombre vacío no deja huecos", () => {
    expect(saludoNombre("Casa Ferretera del Sur")).toBe("Casa Ferretera del Sur");
    expect(saludoNombre("Ana Karen Ríos")).toBe("Ana");
    expect(saludoNombre("  ")).toBe("");
    const m = recordatorioMensaje({ ...base, status: "enviada", cliente: { nombre: "" } }, url);
    expect(m.startsWith("Hola, ¿cómo está?")).toBe(true);
  });

  it("recorta una descripción muy larga", () => {
    const larga = "Impermeabilización " + "de una azotea muy grande ".repeat(8);
    const m = recordatorioMensaje({ ...base, status: "enviada", trabajo: { descripcion: larga } }, url);
    expect(m).toContain("…");
    expect(m.length).toBeLessThan(500);
  });
});

describe("whatsapp", () => {
  it("10 dígitos llevan la lada 52; el 1 de celular viejo se quita; se quitan espacios y signos", () => {
    expect(waPhone("33 1234 5678")).toBe("523312345678");
    expect(waPhone("33-1234-5678")).toBe("523312345678");
    expect(waPhone("5213318425590")).toBe("523318425590");
    expect(waPhone("+52 1 33 1842 5590")).toBe("523318425590");
    expect(waPhone("+52 (33) 1842-5590")).toBe("523318425590");
  });

  it("arma el link con el mensaje codificado", () => {
    expect(waLink("33 1234 5678", "Hola, ¿qué tal?")).toBe(
      `https://wa.me/523312345678?text=${encodeURIComponent("Hola, ¿qué tal?")}`
    );
  });
});

describe("borradoresOlvidados", () => {
  it("incluye los borradores de más de 3 horas, los más viejos primero", () => {
    const quotes = [
      q({ id: "reciente", status: "borrador", createdAt: "2026-12-12T14:00:00Z" }), // hace 2 h
      q({ id: "manana", status: "borrador", createdAt: "2026-12-12T12:30:00Z" }), // hace 3.5 h
      q({ id: "ayer", status: "borrador", createdAt: "2026-12-11T20:00:00Z" }),
      q({ id: "enviada", status: "enviada", createdAt: "2026-12-01T16:00:00Z" }),
    ];
    const r = borradoresOlvidados(quotes, AHORA);
    expect(r.map((b) => b.quote.id)).toEqual(["ayer", "manana"]);
    expect(r[0]).toMatchObject({ dias: 1, horas: 20 });
    expect(r[1]).toMatchObject({ dias: 0, horas: 3 });
  });

  it("dice cuándo se hizo: horas el mismo día, luego ayer y días", () => {
    expect(detalleBorrador(0, 5)).toBe("La hiciste hace 5 horas y no la mandaste");
    expect(detalleBorrador(1, 20)).toBe("La hiciste ayer y no la mandaste");
    expect(detalleBorrador(4, 100)).toBe("La hiciste hace 4 días y no la mandaste");
  });
});

describe("linkDeDuda", () => {
  it("abre WhatsApp al negocio con el folio; sin teléfono no hay link", () => {
    expect(linkDeDuda("33 3615 2048", "COT-2026-0001")).toBe(
      waLink("33 3615 2048", "Hola, tengo una duda sobre la cotización COT-2026-0001.")
    );
    expect(linkDeDuda("", "COT-2026-0001")).toBeNull();
    expect(linkDeDuda("3615", "COT-2026-0001")).toBeNull();
    // Con la extensión pegada sería otro número: mejor sin link.
    expect(linkDeDuda("(33) 3615-2048 ext. 5", "COT-2026-0001")).toBeNull();
    expect(linkDeDuda("+52 1 33 3615 2048", "COT-2026-0001")).toMatch(/^https:\/\/wa\.me\/523336152048\?/);
  });
});
