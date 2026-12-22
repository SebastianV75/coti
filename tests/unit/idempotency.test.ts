import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as quotesRoute from "@/app/api/quotes/route";
import { PROGRESS_TYPE } from "@/lib/progress-stream";
import { getDb } from "@/lib/db/client";
import { runs } from "@/lib/db/schema";
import { listSummaries } from "@/lib/quote-store";
import { account, createAccount, request, setupDb } from "./helpers";

setupDb();
beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => undefined));
afterEach(() => vi.restoreAllMocks());

function post(headers: HeadersInit, cookie?: string, note = "Pintar la sala de Roberto, 40 metros") {
  const body = new FormData();
  body.append("note", note);
  return quotesRoute.POST(request("/api/quotes", { method: "POST", body, headers, ...(cookie ? { cookie } : {}) }));
}
const saved = () => listSummaries(account().businessId);
const countRuns = async () => (await getDb().select().from(runs)).length;

describe("POST /api/quotes with Idempotency-Key", () => {
  it("a resend returns the same quote, without another run or folio", async () => {
    const headers = { "Idempotency-Key": randomUUID() };
    const first = await (await post(headers)).json();
    const res = await post(headers);
    expect(res.status).toBe(200);
    const second = await res.json();
    expect(second.quote).toMatchObject({ id: headers["Idempotency-Key"], folio: first.quote.folio, steps: first.quote.steps });
    expect(second.quote.items.some((i: object) => "unitCost" in i)).toBe(false);
    expect(await saved()).toHaveLength(1);
    expect(await countRuns()).toBe(1);
  });

  it("two at once share a single run", async () => {
    const headers = { "Idempotency-Key": randomUUID() };
    const [a, b] = await Promise.all([post(headers), post(headers)]);
    expect((await a.json()).quote.folio).toBe((await b.json()).quote.folio);
    expect(await saved()).toHaveLength(1);
    expect(await countRuns()).toBe(1);
  });

  it("tells the progress line by line and ends with the same quote the plain answer gives", async () => {
    const headers = { "Idempotency-Key": randomUUID(), Accept: `${PROGRESS_TYPE}, application/json` };
    const res = await post(headers);
    expect(res.headers.get("content-type")).toBe(PROGRESS_TYPE);
    const lines = (await res.text()).trim().split("\n").map((l) => JSON.parse(l));
    const last = lines.pop();
    expect(lines[0]).toEqual({ progress: { doing: "look" } });
    expect(lines.slice(1).map((l) => l.progress.done.id)).toEqual(last.quote.steps.map((s: { id: string }) => s.id));
    expect(last.quote.items.some((i: object) => "unitCost" in i)).toBe(false);
    // Already built: there is nothing to tell.
    const again = await post(headers);
    expect(again.headers.get("content-type")).toContain("application/json");
    expect((await again.json()).quote.folio).toBe(last.quote.folio);
    expect(await countRuns()).toBe(1);
  });

  it("a cap keeps its HTTP status even when the browser asked for progress", async () => {
    vi.stubEnv("COTI_MAX_AGENT_RUNS_PER_HOUR", "0");
    const res = await post({ "Idempotency-Key": randomUUID(), Accept: PROGRESS_TYPE });
    vi.unstubAllEnvs();
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBeTruthy();
    expect(await res.json()).toEqual({ error: expect.any(String) });
  });

  it("if the browser leaves halfway, the quote is still built", async () => {
    const res = await post({ "Idempotency-Key": randomUUID(), Accept: PROGRESS_TYPE });
    await res.body!.cancel();
    await vi.waitFor(async () => expect(await saved()).toHaveLength(1), { timeout: 5000 });
  });

  it("another key is another quote, and without a key everything stays the same", async () => {
    const each: HeadersInit[] = [{ "Idempotency-Key": randomUUID() }, { "Idempotency-Key": randomUUID() }, {}, {}];
    for (const headers of each) {
      expect((await post(headers)).status).toBe(200);
    }
    expect(await saved()).toHaveLength(4);
  });

  it("only accepts a random UUID: the key becomes the secret of the client's link", async () => {
    for (const key of ["", "1", "00000000-0000-0000-0000-000000000000", "../../x"]) {
      expect((await post({ "Idempotency-Key": key })).status, key).toBe(400);
    }
    expect(await saved()).toHaveLength(0);
  });

  it("another business's key neither shows nor changes its quote", async () => {
    const headers = { "Idempotency-Key": randomUUID() };
    await post(headers);
    const other = await createAccount("otro@ejemplo.mx");
    const res = await post(headers, other.cookie, "Otra cosa distinta, 10 metros");
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: expect.any(String) });
    expect(await saved()).toHaveLength(1);
    expect(await listSummaries(other.businessId)).toHaveLength(0);
  });

  it("what was captured with another account is not saved in the one open now", async () => {
    const other = await createAccount("otro@ejemplo.mx");
    expect((await post({ "Coti-Business": account().businessId }, other.cookie)).status).toBe(409);
    expect((await post({ "Coti-Business": account().businessId })).status).toBe(200);
    expect(await listSummaries(other.businessId)).toHaveLength(0);
  });
});
