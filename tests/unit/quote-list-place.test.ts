import { describe, expect, it } from "vitest";
import { deriveQuoteFilterView } from "@/lib/quote-filter-state";
import {
  QUOTE_LIST_PLACE_MAX_AGE_MS,
  createQuoteListPlace,
  parseQuoteListPlace,
  quoteIdFromHref,
  restoreFilterState,
  returnHrefForPlace,
} from "@/lib/quote-list-place";
import type { QuoteSummary } from "@/lib/quote-summary";

function makeQuotes(count: number): QuoteSummary[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `q-${i + 1}`,
    folio: `COT-2026-${String(count - i).padStart(4, "0")}`,
    createdAt: "2026-02-01T12:00:00.000Z",
    status: i % 3 === 0 ? "accepted" : i % 3 === 1 ? "sent" : "closed",
    client: { name: i === 0 ? "Lidia Pérez" : `Cliente ${i + 1}`, phone: `52551000${String(i + 1).padStart(4, "0")}` },
    job: { trade: "pintura", description: `Trabajo ${i + 1}` },
    subtotal: 10000,
    iva: 1600,
    total: 11600,
    extrasTotal: 0,
    deposit: 5800,
    followUpAt: "2026-02-04T12:00:00.000Z",
  }));
}

describe("quote-list-place", () => {
  it("serializes and parses a valid saved place", () => {
    const now = 1_700_000_000_000;
    const place = createQuoteListPlace({
      businessId: "biz-1",
      quoteId: "q-42",
      allMode: true,
      filter: "sent",
      query: "Li",
      wanted: 150,
      scrollY: 1234.6,
      nowMs: now,
    });

    const parsed = parseQuoteListPlace(JSON.stringify(place), {
      businessId: "biz-1",
      quoteId: "q-42",
      nowMs: now + 10_000,
    });
    expect(parsed).toEqual({
      v: 1,
      businessId: "biz-1",
      quoteId: "q-42",
      allMode: true,
      filter: "sent",
      query: "Li",
      wanted: 150,
      scrollY: 1235,
      savedAt: now,
    });
  });

  it("isolates saved state by businessId so another account on the same phone never sees it", () => {
    const now = 1_700_000_000_000;
    const raw = JSON.stringify(
      createQuoteListPlace({
        businessId: "biz-1",
        quoteId: "q-42",
        allMode: false,
        filter: "sent",
        query: "Laura 3312345678",
        wanted: 100,
        scrollY: 500,
        nowMs: now,
      })
    );

    expect(parseQuoteListPlace(raw, { businessId: "biz-2", nowMs: now })).toBeNull();
    expect(parseQuoteListPlace(raw, { businessId: "biz-2", quoteId: "q-42", nowMs: now })).toBeNull();
    expect(parseQuoteListPlace(raw, { businessId: "", nowMs: now })).toBeNull();
  });

  it("matches only the quote opened from the list when quoteId is checked", () => {
    const now = 1_700_000_000_000;
    const raw = JSON.stringify(
      createQuoteListPlace({
        businessId: "biz-1",
        quoteId: "q-42",
        allMode: true,
        filter: "all",
        query: "",
        wanted: 150,
        scrollY: 900,
        nowMs: now,
      })
    );

    expect(parseQuoteListPlace(raw, { businessId: "biz-1", quoteId: "q-99", nowMs: now })).toBeNull();
    expect(parseQuoteListPlace(raw, { businessId: "biz-1", quoteId: "q-42", nowMs: now })?.allMode).toBe(true);
    // Dashboard restore omits quoteId and accepts the saved place for this business.
    expect(parseQuoteListPlace(raw, { businessId: "biz-1", nowMs: now })?.wanted).toBe(150);
  });

  it("rejects malformed, invalid-status, negative, and expired entries", () => {
    const now = 1_700_000_000_000;
    const base = createQuoteListPlace({
      businessId: "biz-1",
      quoteId: "q-1",
      allMode: false,
      filter: "sent",
      query: "Li",
      wanted: 100,
      scrollY: 400,
      nowMs: now,
    });

    expect(parseQuoteListPlace(null, { businessId: "biz-1", nowMs: now })).toBeNull();
    expect(parseQuoteListPlace("not-json", { businessId: "biz-1", nowMs: now })).toBeNull();
    expect(parseQuoteListPlace(JSON.stringify({ ...base, v: 99 }), { businessId: "biz-1", nowMs: now })).toBeNull();
    expect(parseQuoteListPlace(JSON.stringify({ ...base, filter: "bogus" }), { businessId: "biz-1", nowMs: now })).toBeNull();
    expect(parseQuoteListPlace(JSON.stringify({ ...base, scrollY: -10 }), { businessId: "biz-1", nowMs: now })).toBeNull();
    expect(parseQuoteListPlace(JSON.stringify({ ...base, wanted: -5 }), { businessId: "biz-1", nowMs: now })).toBeNull();
    expect(
      parseQuoteListPlace(JSON.stringify(base), {
        businessId: "biz-1",
        nowMs: now + QUOTE_LIST_PLACE_MAX_AGE_MS + 1,
      })
    ).toBeNull();
  });

  it("computes the return href for Ver todas vs default dashboard", () => {
    const base = createQuoteListPlace({
      businessId: "biz-1",
      quoteId: "q-1",
      allMode: false,
      filter: "all",
      query: "",
      wanted: 0,
      scrollY: 0,
    });

    expect(returnHrefForPlace(null)).toBe("/");
    expect(returnHrefForPlace(base)).toBe("/");
    expect(returnHrefForPlace({ ...base, allMode: true })).toBe("/?todas=1");
  });

  it("extracts quote ids only from internal /cotizacion/:id links", () => {
    expect(quoteIdFromHref("/cotizacion/abc-123")).toBe("abc-123");
    expect(quoteIdFromHref("/cotizacion/abc-123#editar")).toBe("abc-123");
    expect(quoteIdFromHref("http://localhost/cotizacion/abc-123", "http://localhost")).toBe("abc-123");
    expect(quoteIdFromHref("/")).toBeNull();
    expect(quoteIdFromHref("/?todas=1")).toBeNull();
    expect(quoteIdFromHref("/nueva")).toBeNull();
    expect(quoteIdFromHref("/pagar/abc-123")).toBeNull();
    expect(quoteIdFromHref("/cotizacion/abc-123/extra")).toBeNull();
    expect(quoteIdFromHref("https://evil.example/cotizacion/abc-123", "http://localhost")).toBeNull();
  });

  it("restores small accounts synchronously with zero server fetches and fresh status filtering", () => {
    const initialQuotes = makeQuotes(6);
    // Quote q-1 was accepted when opening it, and was marked deposit_paid inside the quote page.
    const freshQuotes = initialQuotes.map((q) => (q.id === "q-1" ? { ...q, status: "deposit_paid" as const } : q));
    const place = createQuoteListPlace({
      businessId: "biz-1",
      quoteId: "q-1",
      allMode: false,
      filter: "accepted",
      query: " Lidia ",
      wanted: 0,
      scrollY: 240,
    });

    const restored = restoreFilterState(place, { searchBox: true });
    expect(restored).toEqual({
      filter: "accepted",
      query: " Lidia ",
      wanted: {},
      scrollY: 240,
    });

    const view = deriveQuoteFilterView({
      initialQuotes: freshQuotes,
      total: 6,
      initialCounts: { accepted: 1, deposit_paid: 1, sent: 2, closed: 2 },
      filter: restored.filter,
      term: restored.query.trim(),
      wanted: restored.wanted,
      fetched: null,
      error: null,
      pageSize: 50,
    });
    expect(view.allLoaded).toBe(true);
    expect(view.plan).toBeNull();
    // q-1 is no longer accepted so it must not remain under the "accepted" filter.
    expect(view.shownQuotes).toHaveLength(0);
  });

  it("drops saved search text when the account no longer has a search box", () => {
    const place = createQuoteListPlace({
      businessId: "biz-1",
      quoteId: "q-1",
      allMode: false,
      filter: "sent",
      query: "Li",
      wanted: 0,
      scrollY: 120,
    });
    expect(restoreFilterState(place, { searchBox: false })).toEqual({
      filter: "sent",
      query: "",
      wanted: {},
      scrollY: 120,
    });
  });

  it("plans a single fresh fetch of the expanded count on large accounts for filtered and Ver más views", () => {
    const initialQuotes = makeQuotes(100);

    // 1. Filtered + searched + expanded via Ver más (100 rows wanted)
    const filteredPlace = createQuoteListPlace({
      businessId: "biz-1",
      quoteId: "q-75",
      allMode: false,
      filter: "sent",
      query: "Li",
      wanted: 100,
      scrollY: 3200,
    });
    const restoredFiltered = restoreFilterState(filteredPlace, { searchBox: true });
    const filteredView = deriveQuoteFilterView({
      initialQuotes: initialQuotes.slice(0, 50),
      total: 300,
      initialCounts: { accepted: 100, sent: 100, closed: 100 },
      filter: restoredFiltered.filter,
      term: restoredFiltered.query.trim(),
      wanted: restoredFiltered.wanted,
      fetched: null,
      error: null,
      pageSize: 50,
    });
    expect(filteredView.plan).toEqual({
      key: "sent\0Li",
      filter: "sent",
      term: "Li",
      offset: 0,
      count: 100,
      prefix: [],
      wanted: 100,
      isLoadMore: false,
      isSwitching: true,
    });

    // 2. Ver todas (100 initial) + Ver 50 más (150 rows wanted)
    const expandedPlace = createQuoteListPlace({
      businessId: "biz-1",
      quoteId: "q-140",
      allMode: true,
      filter: "all",
      query: "",
      wanted: 150,
      scrollY: 8500,
    });
    const restoredExpanded = restoreFilterState(expandedPlace, { searchBox: true });
    const expandedView = deriveQuoteFilterView({
      initialQuotes,
      total: 300,
      initialCounts: { accepted: 100, sent: 100, closed: 100 },
      filter: restoredExpanded.filter,
      term: restoredExpanded.query.trim(),
      wanted: restoredExpanded.wanted,
      fetched: null,
      error: null,
      pageSize: 50,
    });
    expect(expandedView.plan).toEqual({
      key: "all\0",
      filter: "all",
      term: "",
      offset: 100,
      count: 50,
      prefix: initialQuotes,
      wanted: 150,
      isLoadMore: true,
      isSwitching: false,
    });

    // 3. Ver todas (100 initial) without Ver más -> zero extra API fetches
    const plainTodasPlace = createQuoteListPlace({
      businessId: "biz-1",
      quoteId: "q-80",
      allMode: true,
      filter: "all",
      query: "",
      wanted: 0,
      scrollY: 4200,
    });
    const restoredPlain = restoreFilterState(plainTodasPlace, { searchBox: true });
    const plainView = deriveQuoteFilterView({
      initialQuotes,
      total: 300,
      initialCounts: { accepted: 100, sent: 100, closed: 100 },
      filter: restoredPlain.filter,
      term: restoredPlain.query.trim(),
      wanted: restoredPlain.wanted,
      fetched: null,
      error: null,
      pageSize: 50,
    });
    expect(plainView.plan).toBeNull();
  });

  it("persists and restores the overdue filter across both small and large accounts", () => {
    const now = 1_700_000_000_000;
    const place = createQuoteListPlace({
      businessId: "biz-1",
      quoteId: "q-ov",
      allMode: false,
      filter: "overdue",
      query: "Carlos",
      wanted: 100,
      scrollY: 1450,
      nowMs: now,
    });

    const parsed = parseQuoteListPlace(JSON.stringify(place), {
      businessId: "biz-1",
      quoteId: "q-ov",
      nowMs: now + 5_000,
    });
    expect(parsed?.filter).toBe("overdue");
    expect(parseQuoteListPlace(JSON.stringify(place), { businessId: "biz-2", nowMs: now })).toBeNull();

    const restored = restoreFilterState(parsed!, { searchBox: true });
    expect(restored).toEqual({
      filter: "overdue",
      query: "Carlos",
      wanted: { "overdue\0Carlos": 100 },
      scrollY: 1450,
    });

    const largeView = deriveQuoteFilterView({
      initialQuotes: makeQuotes(50),
      total: 300,
      initialCounts: { accepted: 100, sent: 50, overdue: 50, closed: 100 },
      filter: restored.filter,
      term: restored.query.trim(),
      wanted: restored.wanted,
      fetched: null,
      error: null,
      pageSize: 50,
    });
    expect(largeView.plan).toEqual({
      key: "overdue\0Carlos",
      filter: "overdue",
      term: "Carlos",
      offset: 0,
      count: 100,
      prefix: [],
      wanted: 100,
      isLoadMore: false,
      isSwitching: true,
    });
  });
});
