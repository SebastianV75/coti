import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/errors";
import { PROGRESS_TYPE, PULSE_MS, streamProgress } from "@/lib/progress-stream";

beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => undefined));
afterEach(() => vi.restoreAllMocks());

const lines = async (res: Response) => (await res.text()).trim().split("\n").map((l) => JSON.parse(l));

describe("streamProgress", () => {
  it("sends each line when it happens, not at the end", async () => {
    let finish!: () => void;
    const res = await streamProgress<string>(async (report) => {
      report("a");
      await new Promise<void>((r) => (finish = r));
      return { ok: true };
    }, "test");
    expect(res.headers.get("cache-control")).toContain("no-transform");
    const reader = res.body!.getReader();
    const read = async () => new TextDecoder().decode((await reader.read()).value);
    expect(await read()).toBe('{"progress":"a"}\n');
    finish();
    expect(await read()).toBe('{"ok":true}\n');
    expect((await reader.read()).done).toBe(true);
  });

  it("what fails before the first report keeps its HTTP status", async () => {
    await expect(streamProgress(async () => Promise.reject(new AppError("Lleno.", 503)), "test")).rejects.toThrow("Lleno.");
  });

  it("what fails afterwards comes as the last line, without internal details", async () => {
    const failing = (err: Error) =>
      streamProgress<string>(async (report) => {
        report("a");
        throw err;
      }, "test");
    expect((await lines(await failing(new AppError("Espera.", 429)))).at(-1)).toMatchObject({ error: "Espera.", status: 429 });
    const res = await failing(new Error("connect ECONNREFUSED db"));
    expect(res.headers.get("content-type")).toBe(PROGRESS_TYPE);
    const last = (await lines(res)).at(-1);
    expect(last.status).toBe(500);
    expect(last.error).not.toContain("ECONNREFUSED");
  });

  it("gives a sign of life while a step takes long, and the lines still read as JSON", async () => {
    vi.useFakeTimers();
    try {
      let finish!: () => void;
      const res = await streamProgress<string>(async (report) => {
        report("a");
        await new Promise<void>((r) => (finish = r));
        return { ok: true };
      }, "test");
      await vi.advanceTimersByTimeAsync(PULSE_MS * 3);
      finish();
      await vi.advanceTimersByTimeAsync(0);
      expect(vi.getTimerCount()).toBe(0);
      const text = await res.text();
      expect(text).toBe('{"progress":"a"}\n   {"ok":true}\n');
      expect(JSON.parse(text.split("\n")[1])).toEqual({ ok: true });
    } finally {
      vi.useRealTimers();
    }
  });

  it("without reports it is plain JSON", async () => {
    const res = await streamProgress(async () => ({ ok: true }), "test");
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(await res.json()).toEqual({ ok: true });
  });
});
