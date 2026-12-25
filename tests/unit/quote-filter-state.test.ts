import { describe, expect, it } from "vitest";
import {
  derivePagedList,
  deriveQuoteFilterView,
  mergeUniqueQuotes,
  offlineFallbackDetail,
  type FetchedQuotes,
  type PagedBatch,
  type PagedError,
} from "@/lib/quote-filter-state";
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
      wanted: 50,
      nextOffset: 1,
      items: [initialQuotes[0]],
      total: 1,
      hasMore: false,
      meta: { matchTotal: 1, counts: { accepted: 1 } },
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
    const snap2 = makeQuotes(100).map((q, i) => (i === 0 ? { ...q, status: "deposit_paid" as const } : q));
    const filteredAfterRefresh: FetchedQuotes = {
      key: "accepted\0",
      snapshot: snap2,
      wanted: 50,
      nextOffset: 50,
      items: snap2.filter((q) => q.status === "accepted").slice(0, 50),
      total: 53,
      hasMore: true,
      meta: { matchTotal: 160, counts: { accepted: 53, deposit_paid: 1, finished: 53, closed: 53 } },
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
      wanted: 150,
      isLoadMore: true,
      isSwitching: false,
    });
    expect(view.shownQuotes).toBe(snap2);
    expect(view.shownQuotes[0].status).toBe("deposit_paid");
  });

  it("shows fresh page 1 merged with previous extra rows and stops spinning when reloading extra rows fails after a refresh", () => {
    const snap1 = makeQuotes(100);
    const snap2 = makeQuotes(100).map((q, i) => (i === 0 ? { ...q, status: "deposit_paid" as const } : q));
    const staleFetched: FetchedQuotes = {
      key: "all\0",
      snapshot: snap1,
      wanted: 150,
      nextOffset: 150,
      items: mergeUniqueQuotes(snap1, makeQuotes(50, "extra")),
      total: 160,
      hasMore: true,
      meta: { matchTotal: 160, counts: { accepted: 54, finished: 53, closed: 53 } },
    };
    const failedReload: PagedError = {
      key: "all\0",
      snapshot: snap2,
      wanted: 150,
      retry: 0,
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
      retry: 0,
      fetched: staleFetched,
      error: failedReload,
      pageSize: 50,
    });
    expect(view.plan).toBeNull();
    expect(view.isLoadingMore).toBe(false);
    // Page 1 is fresh snap2, previous 50 extra rows remain below without duplicating page 1.
    expect(view.shownQuotes).toHaveLength(150);
    expect(view.shownQuotes[0].status).toBe("deposit_paid");
    expect(view.hasMore).toBe(true);
    expect(view.activeError).toBeNull();
  });

  it("falls back to filtering already-loaded rows of the current snapshot when offline on a never-loaded filter", () => {
    const snap = makeQuotes(50);
    const offlineErr: PagedError = {
      key: "finished\0",
      snapshot: snap,
      wanted: 50,
      retry: 0,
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
      retry: 0,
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

  it("keeps the loaded filtered rows and hides the local-fallback notice when Ver más fails inside a filter", () => {
    const snap = makeQuotes(50, "draft").map((q) => ({ ...q, status: "draft" as const }));
    const loadedSent = makeQuotes(50, "sent").map((q) => ({ ...q, status: "sent" as const }));
    const prevFetched: FetchedQuotes = {
      key: "sent\0",
      snapshot: snap,
      wanted: 50,
      nextOffset: 50,
      items: loadedSent,
      total: 80,
      hasMore: true,
      meta: { matchTotal: 130, counts: { draft: 50, sent: 80 } },
    };
    const loadMoreErr: PagedError = {
      key: "sent\0",
      snapshot: snap,
      wanted: 100,
      retry: 1,
      offline: true,
      message: "Sin conexión.",
    };

    const view = deriveQuoteFilterView({
      initialQuotes: snap,
      total: 130,
      initialCounts: { draft: 50, sent: 80 },
      filter: "sent",
      term: "",
      wanted: { "sent\0": 100 },
      retry: 1,
      fetched: prevFetched,
      error: loadMoreErr,
      pageSize: 50,
    });

    expect(view.shownQuotes).toHaveLength(50);
    expect(view.shownQuotes.every((q) => q.status === "sent")).toBe(true);
    expect(view.activeError).toBeNull();
    expect(view.hasMore).toBe(true);
    expect(view.plan).toBeNull();

    // Tapping "Ver 30 más" again bumps retry and wanted -> plans a fresh fetch immediately.
    const retried = deriveQuoteFilterView({
      initialQuotes: snap,
      total: 130,
      initialCounts: { draft: 50, sent: 80 },
      filter: "sent",
      term: "",
      wanted: { "sent\0": 150 },
      retry: 2,
      fetched: prevFetched,
      error: loadMoreErr,
      pageSize: 50,
    });
    expect(retried.plan).not.toBeNull();
    expect(retried.plan?.offset).toBe(50);
    expect(retried.isLoadingMore).toBe(true);
  });

  it("keeps showing the current filter's rows while refreshing instead of flashing unfiltered initialQuotes", () => {
    const snap1 = makeQuotes(50, "d1").map((q) => ({ ...q, status: "draft" as const }));
    const snap2 = makeQuotes(50, "d2").map((q) => ({ ...q, status: "draft" as const }));
    const loadedSent = makeQuotes(80, "s").map((q) => ({ ...q, status: "sent" as const }));
    const fetchedBeforeRefresh: FetchedQuotes = {
      key: "sent\0",
      snapshot: snap1,
      wanted: 80,
      nextOffset: 80,
      items: loadedSent,
      total: 80,
      hasMore: false,
      meta: { matchTotal: 130, counts: { draft: 50, sent: 80 } },
    };

    const view = deriveQuoteFilterView({
      initialQuotes: snap2,
      total: 130,
      initialCounts: { draft: 50, sent: 80 },
      filter: "sent",
      term: "",
      wanted: { "sent\0": 80 },
      fetched: fetchedBeforeRefresh,
      error: null,
      pageSize: 50,
    });

    expect(view.plan).not.toBeNull();
    expect(view.shownQuotes).toHaveLength(80);
    expect(view.shownQuotes.every((q) => q.status === "sent")).toBe(true);
    expect(view.isFetching).toBe(false);
  });

  it("keeps expanded count in Todas while refreshing by merging fresh page 1 with previous extra rows", () => {
    const snap1 = makeQuotes(50, "q");
    const extra1 = makeQuotes(100, "extra");
    const snap2 = snap1.map((q, i) => (i === 0 ? { ...q, status: "deposit_paid" as const } : q));
    const fetchedBeforeRefresh: FetchedQuotes = {
      key: "all\0",
      snapshot: snap1,
      wanted: 150,
      nextOffset: 150,
      items: mergeUniqueQuotes(snap1, extra1),
      total: 200,
      hasMore: true,
      meta: { matchTotal: 200, counts: { accepted: 67, finished: 67, closed: 66 } },
    };

    const view = deriveQuoteFilterView({
      initialQuotes: snap2,
      total: 200,
      initialCounts: { accepted: 66, deposit_paid: 1, finished: 67, closed: 66 },
      filter: "all",
      term: "",
      wanted: { "all\0": 150 },
      fetched: fetchedBeforeRefresh,
      error: null,
      pageSize: 50,
    });

    expect(view.shownQuotes).toHaveLength(150);
    expect(view.shownQuotes[0].status).toBe("deposit_paid");
    expect(view.plan).not.toBeNull();
  });

  it("keeps Ver más alive when a new quote is created elsewhere and raises total past the SSR page total", () => {
    const snap = makeQuotes(50, "q");
    const extra = makeQuotes(69, "e");
    const fetchedWithHigherTotal: FetchedQuotes = {
      key: "all\0",
      snapshot: snap,
      wanted: 120,
      nextOffset: 120,
      items: mergeUniqueQuotes(snap, extra),
      total: 121,
      hasMore: true,
      meta: { matchTotal: 121, counts: { accepted: 41, finished: 40, closed: 40 } },
    };

    const view = deriveQuoteFilterView({
      initialQuotes: snap,
      total: 120,
      initialCounts: { accepted: 40, finished: 40, closed: 40 },
      filter: "all",
      term: "",
      wanted: { "all\0": 170 },
      retry: 1,
      fetched: fetchedWithHigherTotal,
      error: null,
      pageSize: 50,
    });

    expect(view.hasMore).toBe(true);
    expect(view.activeTotal).toBe(121);
    expect(view.plan).not.toBeNull();
    expect(view.plan?.offset).toBe(120);
    expect(view.isLoadingMore).toBe(true);
  });

  it("uses the latest API total in derivePagedList for TodayList too when new pending items arrive elsewhere", () => {
    const snap = makeQuotes(5, "t");
    const extra = makeQuotes(24, "te");
    const batch: PagedBatch<QuoteSummary> = {
      key: "today",
      snapshot: snap,
      wanted: 30,
      nextOffset: 30,
      items: mergeUniqueQuotes(snap, extra),
      total: 31,
      hasMore: true,
      meta: undefined,
    };

    const view = derivePagedList({
      key: "today",
      isDefault: true,
      initialItems: snap,
      initialTotal: 30,
      wanted: 50,
      retry: 1,
      batch,
      error: null,
      pageSize: 20,
      idOf: (q) => q.id,
    });

    expect(view.activeTotal).toBe(31);
    expect(view.hasMore).toBe(true);
    expect(view.plan).not.toBeNull();
    expect(view.plan?.offset).toBe(30);
    expect(view.isLoadingMore).toBe(true);
  });

  it("drops a handled row in Hoy when every pending item left fits in the first page", () => {
    const before = makeQuotes(6, "t");
    const left = before.slice(1);
    const view = derivePagedList({
      key: "today",
      isDefault: true,
      initialItems: left,
      initialTotal: 5,
      wanted: 25,
      retry: 1,
      batch: { key: "today", snapshot: before.slice(0, 5), wanted: 25, nextOffset: 6, items: before, total: 6, hasMore: false, meta: undefined },
      error: null,
      pageSize: 20,
      idOf: (q) => q.id,
    });

    expect(view.shownItems).toEqual(left);
    expect(view.activeTotal).toBe(5);
    expect(view.hasMore).toBe(false);
    expect(view.plan).toBeNull();
  });

  it("filters overdue quotes locally on small accounts and offline fallback on large accounts", () => {
    const quotes: QuoteSummary[] = [
      { ...makeQuotes(1, "v")[0], status: "sent" },
      { ...makeQuotes(1, "o")[0], status: "sent", overdue: true },
      { ...makeQuotes(1, "a")[0], status: "accepted" },
    ];
    const small = deriveQuoteFilterView({
      initialQuotes: quotes,
      total: 3,
      initialCounts: { sent: 1, overdue: 1, accepted: 1 },
      filter: "overdue",
      term: "",
      wanted: {},
      fetched: null,
      error: null,
      pageSize: 50,
    });
    expect(small.plan).toBeNull();
    expect(small.shownQuotes.map((q) => q.id)).toEqual(["o-1"]);
    expect(small.counts).toEqual({ sent: 1, overdue: 1, accepted: 1 });

    const offlineErr: PagedError = {
      key: "overdue\0",
      snapshot: quotes,
      wanted: 50,
      retry: 0,
      offline: true,
      message: "Sin conexión.",
    };
    const offline = deriveQuoteFilterView({
      initialQuotes: quotes,
      total: 120,
      initialCounts: { sent: 40, overdue: 40, accepted: 40 },
      filter: "overdue",
      term: "",
      wanted: {},
      retry: 0,
      fetched: null,
      error: offlineErr,
      pageSize: 50,
    });
    expect(offline.activeError).toBe(offlineErr);
    expect(offline.shownQuotes.map((q) => q.id)).toEqual(["o-1"]);
  });

  it("uses singular Spanish phrasing when offline fallback finds 1 match", () => {
    expect(offlineFallbackDetail(1, 50)).toBe("Solo se muestra 1 coincidencia entre las 50 cotizaciones ya cargadas; puede haber más.");
    expect(offlineFallbackDetail(2, 50)).toBe("Solo se muestran 2 coincidencias entre las 50 cotizaciones ya cargadas; puede haber más.");
    expect(offlineFallbackDetail(0, 50)).toBe("No hay coincidencias entre las 50 cotizaciones ya cargadas; puede haber más cuando vuelva la señal.");
  });
});
