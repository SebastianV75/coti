import { describe, expect, it } from "vitest";
import {
  forgottenDrafts,
  draftDetail,
  FOLLOW_UP_DAYS,
  mxDay,
  isOverdue,
  followUpStatus,
  followUpDate,
  howLongAgo,
  pendingFollowUps,
  reminderMessage,
  greetingName,
} from "@/lib/seguimiento";
import { questionLink, waLink, waPhone } from "@/lib/whatsapp";
import { makeQuote } from "./helpers";

// 12 de diciembre de 2026, 10:00 en México (UTC-6) = 16:00 UTC.
const NOW = new Date("2026-12-12T16:00:00Z");
const q = (over: Record<string, unknown>) => makeQuote({ createdAt: "2026-12-01T16:00:00Z", ...over });

describe("pendientesDeSeguimiento", () => {
  it("incluye enviadas y aceptadas cuya fecha ya llegó, y deja fuera el resto de estados", () => {
    const overdue = "2026-12-10T16:00:00Z";
    const quotes = [
      q({ id: "a", status: "sent", followUpAt: overdue }),
      q({ id: "b", status: "accepted", followUpAt: overdue }),
      q({ id: "c", status: "draft", followUpAt: overdue }),
      q({ id: "d", status: "deposit_paid", followUpAt: overdue }),
      q({ id: "e", status: "lost", followUpAt: overdue }),
    ];
    expect(pendingFollowUps(quotes, NOW).map((p) => p.quote.id)).toEqual(["a", "b"]);
  });

  it("deja fuera las vencidas: el link del recordatorio ya no deja aceptar", () => {
    const quotes = [
      q({ id: "vigente", status: "sent", followUpAt: "2026-12-10T16:00:00Z" }),
      { ...q({ id: "overdue", status: "sent", followUpAt: "2026-12-10T16:00:00Z" }), overdue: true },
    ];
    expect(pendingFollowUps(quotes, NOW).map((p) => p.quote.id)).toEqual(["vigente"]);
  });

  it("estaVencida: solo enviadas, y vale todo el último día en hora de México", () => {
    // Hecha el 1 de diciembre con 10 días: vale hasta el 11; el 12 ya venció.
    expect(isOverdue("sent", "2026-12-01T16:00:00Z", 10, NOW)).toBe(true);
    expect(isOverdue("sent", "2026-12-01T16:00:00Z", 11, NOW)).toBe(false);
    for (const status of ["draft", "accepted", "deposit_paid", "lost"] as const) {
      expect(isOverdue(status, "2026-12-01T16:00:00Z", 10, NOW), status).toBe(false);
    }
  });

  it("una fecha futura todavía no cuenta; la de hoy sí, a cualquier hora del día", () => {
    const quotes = [
      q({ id: "manana", status: "sent", followUpAt: "2026-12-13T16:00:00Z" }),
      q({ id: "hoy-tarde", status: "sent", followUpAt: "2026-12-12T23:30:00Z" }),
      q({ id: "hoy-madrugada", status: "sent", followUpAt: "2026-12-12T07:00:00Z" }),
    ];
    expect(pendingFollowUps(quotes, NOW).map((p) => p.quote.id).sort()).toEqual([
      "hoy-madrugada",
      "hoy-tarde",
    ]);
  });

  it("el día se cuenta en hora de México, no en UTC", () => {
    // 13 de diciembre 03:00 UTC = 12 de diciembre 21:00 en México: sigue siendo "hoy" allá.
    const night = new Date("2026-12-13T03:00:00Z");
    expect(mxDay(night)).toBe("2026-12-12");
    // Seguimiento el 13 a las 02:00 UTC (= 12 a las 20:00 en México): ya toca.
    const a = q({ id: "a", status: "sent", followUpAt: "2026-12-13T02:00:00Z" });
    expect(pendingFollowUps([a], night).map((p) => p.quote.id)).toEqual(["a"]);
    // Seguimiento el 13 a las 07:00 UTC (= 13 a la 01:00 en México): todavía no.
    const b = q({ id: "b", status: "sent", followUpAt: "2026-12-13T07:00:00Z" });
    expect(pendingFollowUps([b], night)).toEqual([]);
  });

  it("ordena primero las más atrasadas y cuenta días desde el envío y de atraso", () => {
    const quotes = [
      q({ id: "reciente", status: "sent", sentAt: "2026-12-09T16:00:00Z", followUpAt: "2026-12-12T16:00:00Z" }),
      q({ id: "vieja", status: "sent", sentAt: "2026-12-02T16:00:00Z", followUpAt: "2026-12-05T16:00:00Z" }),
    ];
    const r = pendingFollowUps(quotes, NOW);
    expect(r.map((p) => p.quote.id)).toEqual(["vieja", "reciente"]);
    expect(r[0]).toMatchObject({ daysSinceSent: 10, daysOverdue: 7 });
    expect(r[1]).toMatchObject({ daysSinceSent: 3, daysOverdue: 0 });
  });

  it("sin followUpAt válido calcula 3 días después del envío (o de la creación)", () => {
    const noDate = q({ id: "a", status: "sent", followUpAt: "", createdAt: "2026-12-08T16:00:00Z" });
    expect(followUpDate(noDate)?.toISOString()).toBe("2026-12-11T16:00:00.000Z");
    const broken = q({ id: "b", status: "sent", followUpAt: "no es fecha", sentAt: "2026-12-10T16:00:00Z" });
    expect(followUpDate(broken)?.toISOString()).toBe("2026-12-13T16:00:00.000Z");
    expect(FOLLOW_UP_DAYS).toBe(3);
    // La primera ya venció (11 de diciembre); la segunda toca mañana.
    expect(pendingFollowUps([noDate, broken], NOW).map((p) => p.quote.id)).toEqual(["a"]);
  });

  it("sin cotizaciones, o con una hora inválida, devuelve vacío sin lanzar", () => {
    expect(pendingFollowUps([], NOW)).toEqual([]);
    expect(pendingFollowUps([q({ status: "sent" })], new Date("x"))).toEqual([]);
  });
});

describe("textos de la fila", () => {
  it("haceCuanto usa días calendario", () => {
    expect(howLongAgo(0)).toBe("hoy");
    expect(howLongAgo(1)).toBe("ayer");
    expect(howLongAgo(4)).toBe("hace 4 días");
    expect(howLongAgo(21)).toBe("hace 3 semanas");
    expect(howLongAgo(90)).toBe("hace 3 meses");
  });

  it("distingue enviada de aceptada sin anticipo", () => {
    expect(followUpStatus("sent", 4)).toBe("Enviada hace 4 días");
    expect(followUpStatus("accepted", 1)).toBe("Aceptada, falta el anticipo · enviada ayer");
  });
});

describe("recordatorioMensaje", () => {
  const base = q({
    folio: "COT-2026-0121",
    total: 29823.6,
    deposit: 14911.8,
    client: { name: "Roberto Salas", phone: "5213316772210", address: "" },
    job: { trade: "pintura", description: "Pintura de casa completa por dentro", areaM2: 210, notes: "", timing: "" },
  });
  const url = "https://coti.mx/pagar/seed-2";

  it("enviada: saluda por nombre, usa las cifras de la cotización y lleva el link de pago", () => {
    const m = reminderMessage({ ...base, status: "sent" }, url);
    expect(m).toContain("Hola Roberto, ¿cómo está?");
    expect(m).toContain("la cotización COT-2026-0121 de pintura de casa completa por dentro");
    expect(m).toContain("$29,823.60");
    expect(m).toContain("$14,911.80");
    expect(m).toContain(url);
  });

  it("aceptada: pide el anticipo", () => {
    const m = reminderMessage({ ...base, status: "accepted" }, url);
    expect(m).toContain("Gracias por aceptar");
    expect(m).toContain("solo falta el anticipo de $14,911.80");
    expect(m).toContain(url);
  });

  it("no inventa cifras: todas las cantidades de dinero salen de la cotización", () => {
    for (const status of ["sent", "accepted"] as const) {
      const m = reminderMessage({ ...base, status }, url);
      const figures = m.match(/\$[\d,]+\.\d{2}/g) ?? [];
      expect(figures.length).toBeGreaterThan(0);
      for (const c of figures) expect(["$29,823.60", "$14,911.80"]).toContain(c);
    }
  });

  it("saludo: un negocio se deja completo y un nombre vacío no deja huecos", () => {
    expect(greetingName("Casa Ferretera del Sur")).toBe("Casa Ferretera del Sur");
    expect(greetingName("Ana Karen Ríos")).toBe("Ana");
    expect(greetingName("  ")).toBe("");
    const m = reminderMessage({ ...base, status: "sent", client: { name: "" } }, url);
    expect(m.startsWith("Hola, ¿cómo está?")).toBe(true);
  });

  it("recorta una descripción muy larga", () => {
    const long = "Impermeabilización " + "de una azotea muy grande ".repeat(8);
    const m = reminderMessage({ ...base, status: "sent", job: { description: long } }, url);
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
      q({ id: "reciente", status: "draft", createdAt: "2026-12-12T14:00:00Z" }), // hace 2 h
      q({ id: "manana", status: "draft", createdAt: "2026-12-12T12:30:00Z" }), // hace 3.5 h
      q({ id: "ayer", status: "draft", createdAt: "2026-12-11T20:00:00Z" }),
      q({ id: "sent", status: "sent", createdAt: "2026-12-01T16:00:00Z" }),
    ];
    const r = forgottenDrafts(quotes, NOW);
    expect(r.map((b) => b.quote.id)).toEqual(["ayer", "manana"]);
    expect(r[0]).toMatchObject({ days: 1, hours: 20 });
    expect(r[1]).toMatchObject({ days: 0, hours: 3 });
  });

  it("dice cuándo se hizo: horas el mismo día, luego ayer y días", () => {
    expect(draftDetail(0, 5)).toBe("La hiciste hace 5 horas y no la mandaste");
    expect(draftDetail(1, 20)).toBe("La hiciste ayer y no la mandaste");
    expect(draftDetail(4, 100)).toBe("La hiciste hace 4 días y no la mandaste");
  });
});

describe("linkDeDuda", () => {
  it("abre WhatsApp al negocio con el folio; sin teléfono no hay link", () => {
    expect(questionLink("33 3615 2048", "COT-2026-0001")).toBe(
      waLink("33 3615 2048", "Hola, tengo una duda sobre la cotización COT-2026-0001.")
    );
    expect(questionLink("", "COT-2026-0001")).toBeNull();
    expect(questionLink("3615", "COT-2026-0001")).toBeNull();
    // Con la extensión pegada sería otro número: mejor sin link.
    expect(questionLink("(33) 3615-2048 ext. 5", "COT-2026-0001")).toBeNull();
    expect(questionLink("+52 1 33 3615 2048", "COT-2026-0001")).toMatch(/^https:\/\/wa\.me\/523336152048\?/);
  });
});
