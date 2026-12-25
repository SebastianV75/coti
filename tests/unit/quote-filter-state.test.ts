import { describe, expect, it } from "vitest";
import { deriveQuoteFilterView, mergeUniqueQuotes, type FetchedQuotes, type QuoteFetchError } from "@/lib/quote-filter-state";
import type { QuoteSummary } from "@/lib/quote-summary";

function makeQuotes(count: number, prefix = "q"): QuoteSummary[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `${prefix}-${i + 1}`,
    folio: `COT-2026-${String(count - i).padStart(4, "0")}`,
    createdAt: "2026-02-01T12:00:00.000Z",
    status: i % 3 === 0 ? "accepted" : i % 3 === 1 ? "finished" : "closed",
    client: { name: `Cliente ${i + 1}`, phone: `52551000${String(i + 1).padStart(4, "0")}` },
    job: { trade: "pintura", description: `Trabajo ${i + 1}` },
    subtotal: 10000,
    iva: 1600,
    total: 11600,
    extrasTotal: 0,
    deposit: 5800,
    followUpAt: "2026-02-04T12:00:00.000Z",
  }));
}

describe("deriveQuoteFilterView", () => {
  it("never plans a fetch for small accounts where every quote is already loaded", () => {
    const initialQuotes = makeQuotes(6);
    const view = deriveQuoteFilterView({
      initialQuotes,
      total: 6,
      initialCounts: { accepted: 2, finished: 2, closed: 2 },
      filter: "accepted",
      term: "Cliente 1",
      wanted: {},
      fetched: null,
      error: null,
      pageSize: 50,
    });
    expect(view.allLoaded).toBe(true);
    expect(view.plan).toBeNull();
    expect(view.isFetching).toBe(false);
    expect(view.isLoadingMore).toBe(false);
    expect(view.shownQuotes.map((q) => q.id)).toEqual(["q-1"]);
  });

  it("restores fresh server counts when clearing a search without keeping stale remote counts", () => {
    const initialQuotes = makeQuotes(50);
    const oldSearch: FetchedQuotes = {
      key: "all\0COT-2026-0050",
      snapshot: initialQuotes,
      requested: 50,
      quotes: [initialQuotes[0]],
      total: 1,
      matchTotal: 1,
      counts: { accepted: 1 },
      hasMore: false,
    };
    const view = deriveQuoteFilterView({
      initialQuotes,
      total: 160,
      initialCounts: { accepted: 54, finished: 53, closed: 53 },
      filter: "all",
      term: "",
      wanted: {},
      fetched: oldSearch,
      error: null,
      pageSize: 50,
    });
    expect(view.plan).toBeNull();
    expect(view.shownQuotes).toHaveLength(50);
    expect(view.matchTotal).toBe(160);
    expect(view.counts).toEqual({ accepted: 54, finished: 53, closed: 53 });
  });

  it("re-fetches expanded default rows against the new snapshot when returning from a filter after refresh", () => {
    const snap1 = makeQuotes(100);
    const snap2 = makeQuotes(100).map((q, i) => (i === 0 ? { ...q, status: "deposit_paid" as const } : q));
    const filteredAfterRefresh: FetchedQuotes = {
      key: "accepted\0",
      snapshot: snap2,
      requested: 50,
      quotes: snap2.filter((q) => q.status === "accepted").slice(0, 50),
      total: 53,
      matchTotal: 160,
      counts: { accepted: 53, deposit_paid: 1, finished: 53, closed: 53 },
      hasMore: true,
    };

    const view = deriveQuoteFilterView({
      initialQuotes: snap2,
      total: 160,
      initialCounts: { accepted: 53, deposit_paid: 1, finished: 53, closed: 53 },
      filter: "all",
      term: "",
      wanted: { "all\0": 150 },
      fetched: filteredAfterRefresh,
      error: null,
      pageSize: 50,
    });
    expect(view.isLoadingMore).toBe(true);
    expect(view.plan).toEqual({
      key: "all\0",
      filter: "all",
      term: "",
      offset: 100,
      count: 50,
      prefix: snap2,
      requested: 150,
      isLoadMore: true,
    });
    // While fetching the extra 50 rows, page 1 already displays fresh snap2.
    expect(view.shownQuotes).toBe(snap2);
    expect(view.shownQuotes[0].status).toBe("deposit_paid");
  });

  it("shows fresh page 1 and stops spinning when reloading extra rows fails after a refresh", () => {
    const snap1 = makeQuotes(100);
    const snap2 = makeQuotes(100).map((q, i) => (i === 0 ? { ...q, status: "deposit_paid" as const } : q));
    const staleFetched: FetchedQuotes = {
      key: "all\0",
      snapshot: snap1,
      requested: 150,
      quotes: mergeUniqueQuotes(snap1, makeQuotes(50, "extra")),
      total: 160,
      matchTotal: 160,
      counts: { accepted: 54, finished: 53, closed: 53 },
      hasMore: true,
    };
    const failedReload: QuoteFetchError = {
      key: "all\0",
      snapshot: snap2,
      requested: 150,
      offline: true,
      message: "Sin conexión.",
    };

    const view = deriveQuoteFilterView({
      initialQuotes: snap2,
      total: 160,
      initialCounts: { accepted: 53, deposit_paid: 1, finished: 53, closed: 53 },
      filter: "all",
      term: "",
      wanted: { "all\0": 150 },
      fetched: staleFetched,
      error: failedReload,
      pageSize: 50,
    });
    expect(view.plan).toBeNull();
    expect(view.isLoadingMore).toBe(false);
    expect(view.shownQuotes).toBe(snap2);
    expect(view.shownQuotes[0].status).toBe("deposit_paid");
    expect(view.hasMore).toBe(true);
  });

  it("falls back to filtering already-loaded rows of the current snapshot when offline", () => {
    const snap = makeQuotes(50);
    const offlineErr: QuoteFetchError = {
      key: "finished\0",
      snapshot: snap,
      requested: 50,
      offline: true,
      message: "Sin conexión.",
    };
    const view = deriveQuoteFilterView({
      initialQuotes: snap,
      total: 160,
      initialCounts: { accepted: 54, finished: 53, closed: 53 },
      filter: "finished",
      term: "",
      wanted: {},
      fetched: null,
      error: offlineErr,
      pageSize: 50,
    });
    expect(view.activeError).toBe(offlineErr);
    expect(view.plan).toBeNull();
    expect(view.isFetching).toBe(false);
    expect(view.shownQuotes).toHaveLength(snap.filter((q) => q.status === "finished").length);
    expect(view.counts).toEqual({ accepted: 54, finished: 53, closed: 53 });
  });
});
