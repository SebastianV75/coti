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
  nextStep,
  todayList,
} from "@/lib/follow-up";
import { quoteMessage } from "@/lib/client/send";
import { questionLink, waLink, waPhone } from "@/lib/whatsapp";
import { makeQuote } from "./helpers";

// December 12, 2026, 10:00 in Mexico (UTC-6) = 16:00 UTC.
const NOW = new Date("2026-12-12T16:00:00Z");
const q = (over: Record<string, unknown>) => makeQuote({ createdAt: "2026-12-01T16:00:00Z", ...over });

describe("pendientesDeSeguimiento", () => {
  it("includes sent and accepted ones whose date has arrived, and leaves out the other statuses", () => {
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

  it("leaves out the expired ones: the reminder link no longer allows accepting", () => {
    const quotes = [
      q({ id: "vigente", status: "sent", followUpAt: "2026-12-10T16:00:00Z" }),
      { ...q({ id: "overdue", status: "sent", followUpAt: "2026-12-10T16:00:00Z" }), overdue: true },
    ];
    expect(pendingFollowUps(quotes, NOW).map((p) => p.quote.id)).toEqual(["vigente"]);
  });

  it("isOverdue: only sent ones, and the whole last day counts in Mexico time", () => {
    // Made on December 1 with 10 days: valid until the 11th; on the 12th it has expired.
    expect(isOverdue("sent", "2026-12-01T16:00:00Z", 10, NOW)).toBe(true);
    expect(isOverdue("sent", "2026-12-01T16:00:00Z", 11, NOW)).toBe(false);
    for (const status of ["draft", "accepted", "deposit_paid", "lost"] as const) {
      expect(isOverdue(status, "2026-12-01T16:00:00Z", 10, NOW), status).toBe(false);
    }
  });

  it("a future date does not count yet; today's does, at any time of day", () => {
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

  it("the day is counted in Mexico time, not UTC", () => {
    // December 13 03:00 UTC = December 12 21:00 in Mexico: it is still "today" there.
    const night = new Date("2026-12-13T03:00:00Z");
    expect(mxDay(night)).toBe("2026-12-12");
    // Follow-up on the 13th at 02:00 UTC (= the 12th at 20:00 in Mexico): it is due.
    const a = q({ id: "a", status: "sent", followUpAt: "2026-12-13T02:00:00Z" });
    expect(pendingFollowUps([a], night).map((p) => p.quote.id)).toEqual(["a"]);
    // Follow-up on the 13th at 07:00 UTC (= the 13th at 01:00 in Mexico): not yet.
    const b = q({ id: "b", status: "sent", followUpAt: "2026-12-13T07:00:00Z" });
    expect(pendingFollowUps([b], night)).toEqual([]);
  });

  it("orders the most overdue first and counts days since sending and of delay", () => {
    const quotes = [
      q({ id: "reciente", status: "sent", sentAt: "2026-12-09T16:00:00Z", followUpAt: "2026-12-12T16:00:00Z" }),
      q({ id: "vieja", status: "sent", sentAt: "2026-12-02T16:00:00Z", followUpAt: "2026-12-05T16:00:00Z" }),
    ];
    const r = pendingFollowUps(quotes, NOW);
    expect(r.map((p) => p.quote.id)).toEqual(["vieja", "reciente"]);
    expect(r[0]).toMatchObject({ daysSinceSent: 10, daysOverdue: 7 });
    expect(r[1]).toMatchObject({ daysSinceSent: 3, daysOverdue: 0 });
  });

  it("without a valid followUpAt it computes 3 days after sending (or creation)", () => {
    const noDate = q({ id: "a", status: "sent", followUpAt: "", createdAt: "2026-12-08T16:00:00Z" });
    expect(followUpDate(noDate)?.toISOString()).toBe("2026-12-11T16:00:00.000Z");
    const broken = q({ id: "b", status: "sent", followUpAt: "no es fecha", sentAt: "2026-12-10T16:00:00Z" });
    expect(followUpDate(broken)?.toISOString()).toBe("2026-12-13T16:00:00.000Z");
    expect(FOLLOW_UP_DAYS).toBe(3);
    // The first has expired (December 11); the second is due tomorrow.
    expect(pendingFollowUps([noDate, broken], NOW).map((p) => p.quote.id)).toEqual(["a"]);
  });

  it("without quotes, or with an invalid time, it returns empty without throwing", () => {
    expect(pendingFollowUps([], NOW)).toEqual([]);
    expect(pendingFollowUps([q({ status: "sent" })], new Date("x"))).toEqual([]);
  });
});

describe("row texts", () => {
  it("howLongAgo uses calendar days", () => {
    expect(howLongAgo(0)).toBe("hoy");
    expect(howLongAgo(1)).toBe("ayer");
    expect(howLongAgo(4)).toBe("hace 4 días");
    expect(howLongAgo(21)).toBe("hace 3 semanas");
    expect(howLongAgo(90)).toBe("hace 3 meses");
  });

  it("distinguishes sent from accepted without a deposit", () => {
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

  it("sent: greets by name, uses the quote's figures and carries the payment link", () => {
    const m = reminderMessage({ ...base, status: "sent" }, url);
    expect(m).toContain("Hola Roberto, ¿cómo está?");
    expect(m).toContain("la cotización COT-2026-0121 de pintura de casa completa por dentro");
    expect(m).toContain("$29,823.60");
    expect(m).toContain("$14,911.80");
    expect(m).toContain(url);
  });

  it("accepted: asks for the deposit", () => {
    const m = reminderMessage({ ...base, status: "accepted" }, url);
    expect(m).toContain("Gracias por aceptar");
    expect(m).toContain("solo falta el anticipo de $14,911.80");
    expect(m).toContain(url);
  });

  it("does not invent figures: all the money amounts come from the quote", () => {
    for (const status of ["sent", "accepted"] as const) {
      const m = reminderMessage({ ...base, status }, url);
      const figures = m.match(/\$[\d,]+\.\d{2}/g) ?? [];
      expect(figures.length).toBeGreaterThan(0);
      for (const c of figures) expect(["$29,823.60", "$14,911.80"]).toContain(c);
    }
  });

  it("greeting: a business is left complete and an empty name leaves no gaps", () => {
    expect(greetingName("Casa Ferretera del Sur")).toBe("Casa Ferretera del Sur");
    expect(greetingName("Ana Karen Ríos")).toBe("Ana");
    expect(greetingName("Sr. Roberto Salas")).toBe("Sr. Roberto");
    expect(greetingName("Doña Lupe")).toBe("Doña Lupe");
    expect(greetingName("  ")).toBe("");
    const m = reminderMessage({ ...base, status: "sent", client: { name: "" } }, url);
    expect(m.startsWith("Hola, ¿cómo está?")).toBe(true);
  });

  it.each([
    "Condominio Las Torres",
    "CONDOMINIO LAS TORRES",
    "Edificio Reforma 20",
    "Administración Coto Real",
    "Clínica Santa Fe",
    "Ferretería López",
    "Colegio Benito Juárez",
    "El Roble",
    "Familia Mendoza",
    "Vega y Asociados S.C.",
    "Aceros Vega S. de R.L.",
  ])("greeting: %s is not a person and is left whole", (name) => {
    expect(greetingName(name)).toBe(name);
  });

  it.each([
    ["Elena Ríos", "Elena"],
    ["Torres Mendoza", "Torres"],
    ["Rosa Casas", "Rosa"],
    ["Bárbara Plaza", "Bárbara"],
    ["Laura Clínica", "Laura"],
    ["Ing. Marcos Vega", "Ing. Marcos"],
    ["Sra. Mendoza", "Sra. Mendoza"],
  ])("greeting: %s is still a person", (name, expected) => {
    expect(greetingName(name)).toBe(expected);
  });

  it.each([
    // A surname that starts with "de" goes whole, with or without a title.
    ["Sra. de la Torre", "Sra. de la Torre"],
    ["Sra. De León", "Sra. De León"],
    ["Sr. de los Santos Pérez", "Sr. de los Santos"],
    ["Ing. Del Valle", "Ing. Del Valle"],
    ["De León", "De León"],
    ["De la Torre Ruiz", "De la Torre"],
    // Names of a development that start with a word that is also a surname.
    ["Torres del Valle", "Torres del Valle"],
    ["TORRES DEL VALLE", "TORRES DEL VALLE"],
    ["Villa de las Flores", "Villa de las Flores"],
    ["Lomas del Bosque", "Lomas del Bosque"],
    // People: "de" after a first name, or a surname alone, changes nothing.
    ["María de la Luz Pérez", "María"],
    ["Sra. María de la Luz", "Sra. María"],
    ["Rosa del Valle", "Rosa"],
    ["Laura de la Torre", "Laura"],
    ["Denise Torres", "Denise"],
    ["Delia Ríos", "Delia"],
    ["Laura Mendoza", "Laura"],
    ["Villa Ruiz", "Villa"],
    ["Sr. Torres del Valle", "Sr. Torres"],
  ])("greeting: %s, with a \"de\" or a place in the name", (name, expected) => {
    expect(greetingName(name)).toBe(expected);
  });

  it("every reminder greets a building by its whole name, and a company type does not leave two periods", () => {
    for (const status of ["sent", "accepted", "deposit_paid", "finished", "closed"] as const) {
      expect(reminderMessage({ ...base, status, client: { name: "Condominio Las Torres" } }, url)).toMatch(/^Hola Condominio Las Torres[.,] /);
    }
    const m = reminderMessage({ ...base, status: "closed", client: { name: "Constructora Vega S.A. de C.V." } }, url);
    expect(m).toMatch(/^Hola Constructora Vega S\.A\. de C\.V\. Ya /);
  });

  it.each([
    ["Condominio Las Torres", "Hola Condominio, le comparto", "Hola Condominio Las Torres, le comparto"],
    ["Condominio Las Torres", "Buenas tardes, condominio Las: le comparto", "Buenas tardes, Condominio Las Torres: le comparto"],
    ["Condominio Las Torres", "Hola Condominio Las Torres, le comparto", "Hola Condominio Las Torres, le comparto"],
    ["Condominio Las Torres", "Hola, le comparto la del Condominio", "Hola, le comparto la del Condominio"],
    ["Condominio Las Torres", "Hola Condominios, le comparto", "Hola Condominios, le comparto"],
    ["Roberto Salas", "Hola Roberto, le comparto", "Hola Roberto, le comparto"],
    ["Sra. Laura Mendoza", "Hola Sra. Mendoza, le comparto", "Hola Sra. Mendoza, le comparto"],
    ["Torres del Valle", "Hola Torres, le comparto", "Hola Torres del Valle, le comparto"],
    ["De León", "Hola De, le comparto", "Hola De León, le comparto"],
    ["Sra. de la Torre", "Hola Sra. de, le comparto", "Hola Sra. de la Torre, le comparto"],
    ["Sra. de la Torre", "Hola Sra. de la Torre, le comparto", "Hola Sra. de la Torre, le comparto"],
    ["Sra. de la Torre", "Hola Sra. de Torre, le comparto", "Hola Sra. de Torre, le comparto"],
    // Text that only starts like the name, or another name, is not a greeting cut short.
    ["De León", "Hola, de acuerdo a lo platicado le comparto", "Hola, de acuerdo a lo platicado le comparto"],
    ["De León", "Hola de nuevo, le comparto", "Hola de nuevo, le comparto"],
    ["De León", "Hola De Leon, le comparto", "Hola De Leon, le comparto"],
    ["De la Torre", "Hola, de la visita de ayer le comparto", "Hola, de la visita de ayer le comparto"],
    ["Torres del Valle", "Hola Torres Mendoza, le comparto", "Hola Torres Mendoza, le comparto"],
    ["El Roble", "Hola, el presupuesto", "Hola, el presupuesto"],
    ["El Roble", "Hola El, le comparto", "Hola El Roble, le comparto"],
    ["Condominio Las Torres", "Hola Condominio", "Hola Condominio Las Torres"],
    ["SRA. DE LA TORRE", "Hola Sra. de la Torre, le comparto", "Hola Sra. de la Torre, le comparto"],
    ["María de la Luz Pérez", "Hola María, le comparto", "Hola María, le comparto"],
    ["", "Hola, le comparto", "Hola, le comparto"],
  ])("the first message to %s, saved as «%s»", (name, message, expected) => {
    const sent = quoteMessage(makeQuote({ client: { name, phone: "", address: "" }, message }), url);
    expect(sent.split("\n")[0]).toBe(expected);
  });

  it("trims a very long description", () => {
    const long = "Impermeabilización " + "de una azotea muy grande ".repeat(8);
    const m = reminderMessage({ ...base, status: "sent", job: { description: long } }, url);
    expect(m).toContain("…");
    expect(m.length).toBeLessThan(500);
  });
});

describe("whatsapp", () => {
  it("10 digits get the 52 country code; the old mobile 1 is removed; spaces and signs are removed", () => {
    expect(waPhone("33 1234 5678")).toBe("523312345678");
    expect(waPhone("33-1234-5678")).toBe("523312345678");
    expect(waPhone("5213318425590")).toBe("523318425590");
    expect(waPhone("+52 1 33 1842 5590")).toBe("523318425590");
    expect(waPhone("+52 (33) 1842-5590")).toBe("523318425590");
  });

  it("builds the link with the encoded message", () => {
    expect(waLink("33 1234 5678", "Hola, ¿qué tal?")).toBe(
      `https://wa.me/523312345678?text=${encodeURIComponent("Hola, ¿qué tal?")}`
    );
  });
});

describe("borradoresOlvidados", () => {
  it("includes drafts older than 3 hours, the oldest first", () => {
    const quotes = [
      q({ id: "reciente", status: "draft", createdAt: "2026-12-12T14:00:00Z" }), // 2 h ago
      q({ id: "manana", status: "draft", createdAt: "2026-12-12T12:30:00Z" }), // 3.5 h ago
      q({ id: "ayer", status: "draft", createdAt: "2026-12-11T20:00:00Z" }),
      q({ id: "sent", status: "sent", createdAt: "2026-12-01T16:00:00Z" }),
    ];
    const r = forgottenDrafts(quotes, NOW);
    expect(r.map((b) => b.quote.id)).toEqual(["ayer", "manana"]);
    expect(r[0]).toMatchObject({ days: 1, hours: 20 });
    expect(r[1]).toMatchObject({ days: 0, hours: 3 });
  });

  it("says when it was made: hours the same day, then yesterday and days", () => {
    expect(draftDetail(0, 5)).toBe("La hiciste hace 5 horas y no la mandaste");
    expect(draftDetail(1, 20)).toBe("La hiciste ayer y no la mandaste");
    expect(draftDetail(4, 100)).toBe("La hiciste hace 4 días y no la mandaste");
  });
});

describe("linkDeDuda", () => {
  it("opens WhatsApp to the business with the folio; without a phone there is no link", () => {
    expect(questionLink("33 3615 2048", "COT-2026-0001")).toBe(
      waLink("33 3615 2048", "Hola, tengo una duda sobre la cotización COT-2026-0001.")
    );
    expect(questionLink("", "COT-2026-0001")).toBeNull();
    expect(questionLink("3615", "COT-2026-0001")).toBeNull();
    // With the extension attached it would be another number: better with no link.
    expect(questionLink("(33) 3615-2048 ext. 5", "COT-2026-0001")).toBeNull();
    expect(questionLink("+52 1 33 3615 2048", "COT-2026-0001")).toMatch(/^https:\/\/wa\.me\/523336152048\?/);
  });
});

describe("nextStep", () => {
  const due = "2026-12-10T16:00:00Z";
  const later = "2026-12-20T16:00:00Z";
  const kind = (quotes: (ReturnType<typeof q> & { overdue?: boolean })[]) => {
    const s = nextStep(quotes, NOW);
    return s.kind === "new" ? "new" : `${s.kind}:${s.quote.id}`;
  };

  it("without quotes, or with only lost ones, it asks for a new quote", () => {
    expect(kind([])).toBe("new");
    expect(kind([q({ id: "x", status: "lost" })])).toBe("new");
  });

  it("goes in order: deposit, overdue follow-up, draft, expired, waiting, paid", () => {
    const accepted = q({ id: "accepted", status: "accepted", followUpAt: later });
    const sentDue = q({ id: "due", status: "sent", followUpAt: due });
    const draft = q({ id: "draft", status: "draft", createdAt: "2026-12-12T15:30:00Z" });
    const expired = { ...q({ id: "expired", status: "sent", followUpAt: due }), overdue: true };
    const waiting = q({ id: "waiting", status: "sent", followUpAt: later, sentAt: "2026-12-11T16:00:00Z" });
    const paid = q({ id: "paid", status: "deposit_paid" });
    const all = [paid, waiting, expired, draft, sentDue, accepted];
    // Each step is handled in turn: the next one comes up.
    const order: string[] = [];
    for (let rest = all, s = nextStep(rest, NOW); s.kind !== "new"; s = nextStep(rest, NOW)) {
      order.push(`${s.kind}:${s.quote.id}`);
      const done = s.quote;
      rest = rest.filter((x) => x !== done);
    }
    expect(order).toEqual(["deposit:accepted", "follow-up:due", "draft:draft", "expired:expired", "waiting:waiting", "paid:paid"]);
  });

  it("a just-made draft says it is not sent yet; a forgotten one says since when", () => {
    const fresh = nextStep([q({ id: "d", status: "draft", createdAt: "2026-12-12T15:30:00Z" })], NOW);
    expect(fresh).toMatchObject({ kind: "draft", detail: "Está en borrador: tu cliente todavía no la ve" });
    const old = nextStep([q({ id: "d", status: "draft", createdAt: "2026-12-11T16:00:00Z" })], NOW);
    expect(old).toMatchObject({ kind: "draft", detail: "La hiciste ayer y no la mandaste" });
  });

  it("counts the days a waiting client has had the quote", () => {
    const s = nextStep([q({ id: "w", status: "sent", followUpAt: later, sentAt: "2026-12-11T16:00:00Z" })], NOW);
    expect(s).toMatchObject({ kind: "waiting", daysSinceSent: 1 });
  });
});

describe("todayList", () => {
  const due = "2026-12-10T16:00:00Z";
  const later = "2026-12-20T16:00:00Z";
  const ids = (quotes: ReturnType<typeof q>[]) => todayList(quotes, NOW).map((i) => `${i.kind}:${i.quote.id}`);

  it("puts the next step first and lists each quote once", () => {
    const sent = q({ id: "sent", status: "sent", followUpAt: "2026-12-05T16:00:00Z" });
    const accepted = q({ id: "accepted", status: "accepted", followUpAt: due });
    const draft = q({ id: "draft", status: "draft" });
    expect(ids([draft, sent, accepted])).toEqual(["deposit:accepted", "follow-up:sent", "draft:draft"]);
  });

  it("money to collect leads before its reminder is due, and then there is nothing to postpone", () => {
    const accepted = q({ id: "accepted", status: "accepted", followUpAt: later });
    const sent = q({ id: "sent", status: "sent", followUpAt: due });
    expect(todayList([sent, accepted], NOW).map((i) => i.quote.id)).toEqual(["accepted", "sent"]);
    const finished = q({ id: "finished", status: "finished", followUpAt: later, finishedAt: "2026-12-11T16:00:00Z" });
    expect(todayList([finished], NOW)).toMatchObject([{ kind: "balance", daysSinceSent: 1 }]);
  });

  it("is empty when nothing waits for the contractor", () => {
    expect(ids([])).toEqual([]);
    expect(ids([
      q({ id: "waiting", status: "sent", followUpAt: later, sentAt: "2026-12-11T16:00:00Z" }),
      q({ id: "fresh", status: "draft", createdAt: "2026-12-12T15:30:00Z" }),
      q({ id: "paid", status: "deposit_paid" }),
      q({ id: "lost", status: "lost" }),
    ])).toEqual([]);
  });
});
