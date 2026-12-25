import { describe, expect, it } from "vitest";
import type { QuoteSummary } from "@/lib/quote-summary";
import { isMatch, matchesNumber, normalizeSearch, pageQuotes, searchNumbers, statusCounts } from "@/lib/search";

function summary(overrides: Partial<QuoteSummary> & { id: string }): QuoteSummary {
  return {
    folio: "COT-2026-0001",
    createdAt: "2026-02-01T12:00:00.000Z",
    status: "sent",
    client: { name: "Laura Mendoza", phone: "523312345678" },
    job: { trade: "pintura", description: "Pintura de fachada" },
    subtotal: 10000,
    iva: 1600,
    total: 11600,
    extrasTotal: 0,
    deposit: 5800,
    followUpAt: "2026-02-04T12:00:00.000Z",
    ...overrides,
  };
}

describe("buscar", () => {
  it("strips accents, case and extra spaces", () => {
    expect(normalizeSearch("  Plomería   Fina ")).toBe("plomeria fina");
  });

  it("finds all the words in any order", () => {
    const row = "Laura Mendoza COT-2026-0101 Impermeabilización de azotea";
    expect(isMatch(row, "azotea laura")).toBe(true);
    expect(isMatch(row, "impermeabilizacion")).toBe(true);
    expect(isMatch(row, "0101")).toBe(true);
    expect(isMatch(row, "laura pintura")).toBe(false);
  });

  it("without a term, everything matches", () => {
    expect(isMatch("lo que sea", "   ")).toBe(true);
  });

  it("finds a quote by the client's phone or by the total, however they are written", () => {
    const row = searchNumbers("523312345678", 12500.5);
    for (const term of ["3312345678", "33 1234 5678", "33-1234-5678", "+52 (33) 1234 5678", "5678"]) {
      expect(matchesNumber(row, term), term).toBe(true);
    }
    for (const term of ["12500", "12,500", "$12,500.50", "$ 12,5", "125"]) expect(matchesNumber(row, term), term).toBe(true);
    // Few digits or a mix with letters is not a phone nor an amount.
    for (const term of ["12", "567", "500", "COT-2026-0101", "9999", ""]) expect(matchesNumber(row, term), term).toBe(false);
    expect(matchesNumber(searchNumbers("", 0), "3312")).toBe(false);
  });

  it("paginates, counts across the entire history and finds old quotes past the first 50", () => {
    const all: QuoteSummary[] = Array.from({ length: 80 }, (_, i) =>
      summary({
        id: `q-${i + 1}`,
        folio: `COT-2026-${String(80 - i).padStart(4, "0")}`,
        status: i % 4 === 0 ? "finished" : "closed",
        client: { name: `Cliente ${80 - i}`, phone: `52551000${String(80 - i).padStart(4, "0")}` },
        total: (80 - i) * 1000 + 37,
      })
    );

    expect(statusCounts(all)).toEqual({ finished: 20, closed: 60 });

    // Page 1 of 50 keeps full counts across all 80 quotes.
    const first = pageQuotes(all, { offset: 0, limit: 50 });
    expect(first.quotes).toHaveLength(50);
    expect(first.total).toBe(80);
    expect(first.hasMore).toBe(true);
    expect(first.counts).toEqual({ finished: 20, closed: 60 });

    // Status filter returns all 20 finished quotes across the full list, not only those in the first 50.
    const finished = pageQuotes(all, { status: "finished", offset: 0, limit: 50 });
    expect(finished.quotes).toHaveLength(20);
    expect(finished.total).toBe(20);
    expect(finished.matchTotal).toBe(80);
    expect(finished.hasMore).toBe(false);

    // Search finds an old quote past row 50 by folio, phone or total.
    for (const q of ["COT-2026-0005", "55 1000 0005", "$5,037.00"]) {
      const found = pageQuotes(all, { q, offset: 0, limit: 50 });
      expect(found.quotes.map((x) => x.folio), q).toEqual(["COT-2026-0005"]);
      expect(found.matchTotal, q).toBe(1);
      expect(found.allCounts, q).toEqual({ finished: 20, closed: 60 });
    }
  });

  it("finds a quote with accepted extras by its total including extras", () => {
    const withExtra = summary({ id: "con-extra", folio: "COT-2026-0200", status: "deposit_paid", total: 10000, extrasTotal: 8765 });
    const other = summary({ id: "sin-extra", folio: "COT-2026-0201", status: "sent", total: 10000, extrasTotal: 0 });
    const found = pageQuotes([withExtra, other], { q: "$18,765.00" });
    expect(found.quotes.map((x) => x.id)).toEqual(["con-extra"]);
    expect(found.quotes[0].extrasTotal).toBe(8765);
  });

  it("separates overdue sent quotes from valid sent quotes, counts them disjointly, paginates and searches them", () => {
    const overdueList: QuoteSummary[] = Array.from({ length: 55 }, (_, i) =>
      summary({
        id: `ov-${i + 1}`,
        folio: `COT-2026-${String(500 + i).padStart(4, "0")}`,
        status: "sent",
        overdue: true,
        client: { name: i === 52 ? "Lucía Vencida" : `Vencido ${i + 1}`, phone: `52552000${String(i + 1).padStart(4, "0")}` },
      })
    );
    const validSent = summary({ id: "sent-ok", folio: "COT-2026-0700", status: "sent", client: { name: "Lucía Vigente", phone: "525530000001" } });
    // Even if another status ever carried overdue: true, it must never be classified as overdue.
    const nonSent = (["draft", "accepted", "deposit_paid", "finished", "closed", "lost"] as const).map((status, idx) =>
      summary({
        id: `other-${status}`,
        folio: `COT-2026-080${idx}`,
        status,
        overdue: true,
        client: { name: `Otro ${status}`, phone: `52554000000${idx}` },
      })
    );
    const all = [...overdueList, validSent, ...nonSent];

    const counts = statusCounts(all);
    expect(counts).toEqual({
      overdue: 55,
      sent: 1,
      draft: 1,
      accepted: 1,
      deposit_paid: 1,
      finished: 1,
      closed: 1,
      lost: 1,
    });
    expect(Object.values(counts).reduce((a, b) => a + (b ?? 0), 0)).toBe(all.length);

    // Paging through > 50 overdue quotes.
    const page1 = pageQuotes(all, { status: "overdue", offset: 0, limit: 50 });
    expect(page1.quotes).toHaveLength(50);
    expect(page1.total).toBe(55);
    expect(page1.matchTotal).toBe(all.length);
    expect(page1.hasMore).toBe(true);
    expect(page1.quotes.every((q) => q.status === "sent" && q.overdue === true)).toBe(true);

    const page2 = pageQuotes(all, { status: "overdue", offset: 50, limit: 50 });
    expect(page2.quotes).toHaveLength(5);
    expect(page2.hasMore).toBe(false);

    // "sent" returns only valid sent quotes, never overdue ones.
    const sentOnly = pageQuotes(all, { status: "sent", offset: 0, limit: 50 });
    expect(sentOnly.quotes.map((q) => q.id)).toEqual(["sent-ok"]);
    expect(sentOnly.total).toBe(1);

    // Search + overdue filter narrows to matching overdue quotes while chip counts stay disjoint.
    const searched = pageQuotes(all, { status: "overdue", q: "lucia", offset: 0, limit: 50 });
    expect(searched.quotes.map((q) => q.id)).toEqual(["ov-53"]);
    expect(searched.total).toBe(1);
    expect(searched.matchTotal).toBe(2);
    expect(searched.counts).toEqual({ overdue: 1, sent: 1 });
  });
});
