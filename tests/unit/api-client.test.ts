import { afterEach, describe, expect, it, vi } from "vitest";
import { deleteQuote, patchQuote } from "@/lib/client/api";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

afterEach(() => vi.unstubAllGlobals());

describe("quote api client", () => {
  it("PATCHes JSON and returns the parsed body", async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ quote: { id: "q1" } }));
    vi.stubGlobal("fetch", fetchMock);
    const r = await patchQuote("q1", { status: "sent" });
    expect(r).toEqual({ ok: true, data: { quote: { id: "q1" } } });
    expect(fetchMock).toHaveBeenCalledWith("/api/quotes/q1", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "sent" }),
      // It must survive the jump to WhatsApp.
      keepalive: true,
    });
  });

  it("returns the API error message, or the fallback", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(json({ error: "Ya venció" }, 409)));
    expect(await patchQuote("q1", {})).toEqual({ ok: false, offline: false, status: 409, error: "Ya venció" });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(new Response("", { status: 500 })));
    expect(await patchQuote("q1", {}, "Otra vez")).toEqual({ ok: false, offline: false, status: 500, error: "Otra vez" });
  });

  it("flags network failures as offline without throwing", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));
    const r = await patchQuote("q1", {});
    expect(r).toMatchObject({ ok: false, offline: true });
  });

  it("DELETE tolerates an empty body", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await deleteQuote("q1")).toEqual({ ok: true, data: null });
    expect(fetchMock).toHaveBeenCalledWith("/api/quotes/q1", { method: "DELETE" });
  });
});
