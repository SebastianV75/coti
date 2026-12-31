import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Quote } from "@/lib/types";

/** What the browser saves, shared by the "loads" of the page within a test. */
const disk = new Map<string, unknown>();
/** What the phone refuses to save, as when there is no space left. */
let refuses: (key: string) => boolean = () => false;
/** What the phone fails to read, as when Safari does not open the database in time. */
let unreadable: (prefix: string) => boolean = () => false;
/** A phone that takes its time to finish deleting. What is written meanwhile is saved after it. */
let erased: Promise<void> = Promise.resolve();
/** A phone that takes its time to answer a read, with what it had when it was asked. */
let held: Promise<void> = Promise.resolve();
/** A phone that does not finish saving: what is written is never answered. */
let stuck = false;
/** The mark of the last deletion on the phone, and the one this load of the page started with. */
let phoneMark: string | undefined;
let started: { mark: string | undefined } | undefined;
async function save(entriesOf: () => [string, unknown][]) {
  if (stuck) return new Promise<void>(() => {});
  started ??= { mark: phoneMark };
  const entries = entriesOf();
  // Everything or nothing, like an IndexedDB transaction.
  if (entries.some(([k, v]) => v !== undefined && refuses(k))) throw new DOMException("No space", "QuotaExceededError");
  for (const [k, v] of entries) if (v === undefined) disk.delete(k);
  else disk.set(k, v);
}
vi.mock("@/lib/client/local-db", () => ({
  whenErased: vi.fn(),
  pageMark: () => started && (started.mark ?? null),
  erase: async (prefixes: string[]) => {
    phoneMark = crypto.randomUUID();
    started = { mark: phoneMark };
    for (const k of [...disk.keys()]) if (prefixes.some((p) => k.startsWith(p))) disk.delete(k);
    await erased;
  },
  write: async (entries: [string, unknown][]) => save(() => entries),
  change: async (prefix: string, to: (saved: [string, unknown][]) => [string, unknown][]) =>
    save(() => to([...disk].filter(([k]) => k.startsWith(prefix)).map(([k, v]) => [k.slice(prefix.length), v])).map(([k, v]) => [prefix + k, v])),
  // A copy, like the browser's: changing what was read does not change what is saved.
  readAll: async (prefix: string) => {
    if (unreadable(prefix)) throw new Error("IndexedDB did not open");
    started ??= { mark: phoneMark };
    const found = [...disk].filter(([k]) => k.startsWith(prefix)).map(([k, v]) => [k.slice(prefix.length), { ...(v as object) }]);
    await held;
    return found;
  },
}));

const local = new Map<string, string>();
/** What localStorage refuses to save. */
let localFull = false;
const storage = {
  get length() {
    return local.size;
  },
  key: (i: number) => [...local.keys()][i] ?? null,
  getItem: (k: string) => local.get(k) ?? null,
  setItem: (k: string, v: string) => {
    if (localFull) throw new DOMException("No space", "QuotaExceededError");
    local.set(k, v);
  },
  removeItem: (k: string) => local.delete(k),
};
const nav = { onLine: true };
const server = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
const answer = (status: number, body: unknown) => new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
const ready = (id: string) => answer(200, { quote: { id, items: [], steps: [] } as unknown as Quote, demo: false });
const keyOf = (call: number) => new Headers(server.mock.calls[call][1].headers).get("idempotency-key");

const shipment = (key: string, createdAt = 1) => ({ id: key, key, createdAt, photos: [], audio: null, seconds: 0, note: `Trabajo ${key}`, example: false });

/** Another load of the page: the module starts from scratch and only what was saved remains. */
async function load() {
  vi.resetModules();
  started = undefined;
  return import("@/lib/client/outbox");
}

beforeEach(() => {
  disk.clear();
  refuses = () => false;
  unreadable = () => false;
  erased = Promise.resolve();
  held = Promise.resolve();
  stuck = false;
  phoneMark = undefined;
  started = undefined;
  local.clear();
  localFull = false;
  vi.stubGlobal("localStorage", storage);
  nav.onLine = true;
  server.mockReset();
  vi.useFakeTimers();
  vi.stubGlobal("navigator", nav);
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("document", Object.assign(new EventTarget(), { visibilityState: "visible" }));
  vi.stubGlobal("fetch", server);
  vi.stubGlobal("BroadcastChannel", undefined);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("outbox", () => {
  it("without signal it does not call the server; when signal returns it sends it once and announces it", async () => {
    const outbox = await load();
    const announced = vi.fn();
    await outbox.openOutbox("b1", announced);
    nav.onLine = false;
    expect((await outbox.send("b1", shipment("k1"))).type).toBe("offline");
    expect(server).not.toHaveBeenCalled();
    outbox.release();
    expect(outbox.getPending()).toMatchObject([{ key: "k1", sending: false }]);
    expect([...disk.keys()]).toEqual(["outbox/b1/k1"]);

    nav.onLine = true;
    server.mockResolvedValue(ready("k1"));
    window.dispatchEvent(new Event("online"));
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.waitFor(() => expect(announced).toHaveBeenCalledOnce());
    expect(server).toHaveBeenCalledOnce();
    expect(outbox.getPending()).toEqual([]);
    expect(disk.size).toBe(0);
  });

  it("if the response is lost, the resend after reloading carries the same key", async () => {
    let outbox = await load();
    await outbox.openOutbox("b1", vi.fn());
    server.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await outbox.send("b1", shipment("k1"));

    outbox = await load();
    const announced = vi.fn();
    server.mockResolvedValueOnce(ready("k1"));
    await outbox.openOutbox("b1", announced);
    expect(announced).toHaveBeenCalledOnce();
    expect([keyOf(0), keyOf(1)]).toEqual(["k1", "k1"]);
  });

  describe("with the progress line by line", () => {
    const streamed = (...chunks: string[]) =>
      new Response(
        new ReadableStream<Uint8Array>({
          start(c) {
            chunks.forEach((chunk) => c.enqueue(new TextEncoder().encode(chunk)));
            c.close();
          },
        }),
        { headers: { "content-type": "application/x-ndjson" } }
      );
    const result = JSON.stringify({ quote: { id: "k1", items: [], steps: [] }, demo: true });

    it("tells each one, even if the network splits a line, and gives the result", async () => {
      const outbox = await load();
      await outbox.openOutbox("b1", vi.fn());
      server.mockResolvedValueOnce(streamed('{"progress":{"doing":"listen"}}\n{"progr', 'ess":{"doing":"look"}}\n', `${result}\n`));
      const heard = vi.fn();
      expect(await outbox.send("b1", shipment("k1"), undefined, heard)).toMatchObject({ type: "ready", demo: true });
      expect(heard.mock.calls).toEqual([[{ doing: "listen" }], [{ doing: "look" }]]);
      expect(disk.size).toBe(0);
    });

    it("cut before the result, it stays waiting and is resent with the same key", async () => {
      const outbox = await load();
      const announced = vi.fn();
      await outbox.openOutbox("b1", announced);
      server.mockResolvedValueOnce(streamed('{"progress":{"doing":"look"}}\n')).mockResolvedValueOnce(ready("k1"));
      expect((await outbox.send("b1", shipment("k1"))).type).toBe("offline");
      outbox.release();
      await vi.advanceTimersByTimeAsync(outbox.RETRY_MS);
      expect(announced).toHaveBeenCalledOnce();
      expect([keyOf(0), keyOf(1)]).toEqual(["k1", "k1"]);
    });

    it("a connection that goes silent is given up, and the ones behind go out", async () => {
      const outbox = await load();
      const announced = vi.fn();
      await outbox.openOutbox("b1", announced);
      let connection!: ReadableStreamDefaultController<Uint8Array>;
      const say = (text: string) => connection.enqueue(new TextEncoder().encode(text));
      const hung = new ReadableStream<Uint8Array>({ start: (c) => void (connection = c) });
      server.mockResolvedValueOnce(new Response(hung, { headers: { "content-type": "application/x-ndjson" } }));
      server.mockImplementation(async (_, init) => ready(new Headers(init.headers).get("idempotency-key")!));
      const outcome = vi.fn();
      void outbox.send("b1", shipment("k1")).then(outcome);
      outbox.release();
      await vi.advanceTimersByTimeAsync(0);
      say('{"progress":{"doing":"look"}}\n');
      // The server's sign of life, while the AI takes its time, keeps it waiting.
      for (let i = 0; i < 6; i++) {
        await vi.advanceTimersByTimeAsync(outbox.SILENCE_MS - 1000);
        say(" ");
      }
      expect(outcome).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(outbox.SILENCE_MS + 1000);
      expect(outcome).toHaveBeenCalledWith({ type: "offline" });
      await vi.advanceTimersByTimeAsync(outbox.RETRY_MS);
      expect(announced).toHaveBeenCalledOnce();
      expect([keyOf(0), keyOf(1)]).toEqual(["k1", "k1"]);
    });

    it("a plain answer that downloads slowly but keeps arriving is not given up", async () => {
      const outbox = await load();
      await outbox.openOutbox("b1", vi.fn());
      let connection!: ReadableStreamDefaultController<Uint8Array>;
      const slow = new ReadableStream<Uint8Array>({ start: (c) => void (connection = c) });
      const text = await ready("k1").text();
      server.mockResolvedValueOnce(new Response(slow, { headers: { "content-type": "application/json" } }));
      const outcome = vi.fn();
      void outbox.send("b1", shipment("k1")).then(outcome);
      for (const part of [text.slice(0, 9), text.slice(9, 20), text.slice(20)]) {
        await vi.advanceTimersByTimeAsync(outbox.SILENCE_MS - 1000);
        connection.enqueue(new TextEncoder().encode(part));
      }
      connection.close();
      await vi.advanceTimersByTimeAsync(0);
      expect(outcome).toHaveBeenCalledWith(expect.objectContaining({ type: "ready" }));
    });

    it("a server that never answers does not leave it hanging", async () => {
      const outbox = await load();
      await outbox.openOutbox("b1", vi.fn());
      server.mockImplementationOnce(
        (_, init) => new Promise((_, fail) => init.signal!.addEventListener("abort", () => fail(init.signal!.reason)))
      );
      const outcome = vi.fn();
      void outbox.send("b1", shipment("k1")).then(outcome);
      await vi.advanceTimersByTimeAsync(outbox.ANSWER_MS - 1000);
      expect(outcome).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(2000);
      expect(outcome).toHaveBeenCalledWith({ type: "offline" });
    });

    it.each([
      [500, false],
      [503, true],
    ])("an error %i inside the answer counts like an HTTP one", async (status, passing) => {
      const outbox = await load();
      await outbox.openOutbox("b1", vi.fn());
      server.mockResolvedValueOnce(streamed('{"progress":{"doing":"look"}}\n', `${JSON.stringify({ error: "No se pudo.", status })}\n`));
      expect(await outbox.send("b1", shipment("k1"))).toEqual({ type: "rejected", message: "No se pudo.", status, passing });
    });
  });

  it("retries on its own even if the phone never announces that signal returned", async () => {
    const outbox = await load();
    await outbox.openOutbox("b1", vi.fn());
    server.mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValueOnce(ready("k1"));
    await outbox.send("b1", shipment("k1"));
    outbox.release();
    await vi.advanceTimersByTimeAsync(outbox.RETRY_MS);
    expect(server).toHaveBeenCalledTimes(2);
    expect(outbox.getPending()).toEqual([]);
  });

  it("what the server rejects is not resent on its own and does not stop the others", async () => {
    disk.set("outbox/b1/bad", shipment("bad", 1));
    disk.set("outbox/b1/good", shipment("good", 2));
    const outbox = await load();
    const announced = vi.fn();
    server.mockResolvedValueOnce(answer(400, { error: "No es una foto." })).mockResolvedValueOnce(ready("good"));
    await outbox.openOutbox("b1", announced);
    expect(announced).toHaveBeenCalledOnce();
    expect(outbox.getPending()).toMatchObject([{ key: "bad", failure: { message: "No es una foto.", fixable: true } }]);
    await outbox.flush();
    expect(server).toHaveBeenCalledTimes(2);

    await vi.advanceTimersByTimeAsync(outbox.RETRY_LATER_MS * 2);
    expect(server).toHaveBeenCalledTimes(2);

    // By hand, yes.
    server.mockResolvedValueOnce(answer(500, { error: "Algo salió mal." }));
    await outbox.deliver("bad");
    expect(outbox.getPending()[0].failure).toEqual({ message: "Algo salió mal.", fixable: false });
  });

  it.each([
    ["the sign-in page of a Wi-Fi network", 200, "<html>Entra a la red</html>"],
    ["the proxy during a deploy", 502, "<html>Bad Gateway</html>"],
    ["Coti being full", 503, { error: "Coti está ocupado." }],
    ["the usage limit", 429, { error: "Espera unos minutos." }],
  ])("if what answered was %s, it goes out on its own later with the same key", async (_, status, body) => {
    disk.set("outbox/b1/k1", shipment("k1"));
    const outbox = await load();
    const announced = vi.fn();
    server.mockResolvedValueOnce(answer(status, body)).mockResolvedValueOnce(ready("k1"));
    await outbox.openOutbox("b1", announced);
    expect(outbox.getPending()[0].failure?.retryAt).toBeGreaterThan(Date.now());
    // Coming back to the app right away does not hammer the server.
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(outbox.RETRY_MS);
    expect(server).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(outbox.RETRY_LATER_MS);
    expect(announced).toHaveBeenCalledOnce();
    expect([keyOf(0), keyOf(1)]).toEqual(["k1", "k1"]);
    expect(disk.size).toBe(0);
  });

  it("a voice note that could not be heard waits for the person: again with it or, if they say so, without it", async () => {
    let outbox = await load();
    await outbox.openOutbox("b1", vi.fn());
    const audio = new Blob(["voz"], { type: "audio/webm" });
    const sentAudio = (call: number) => (server.mock.calls[call][1].body as FormData).has("audio");
    server.mockImplementation(async () => answer(500, { error: "No pude escuchar tu nota de voz.", voice: true }));
    expect(await outbox.send("b1", { ...shipment("k1"), audio })).toMatchObject({ type: "rejected", voice: true, passing: false });
    outbox.release();
    expect(outbox.getPending()[0].failure).toEqual({ message: "No pude escuchar tu nota de voz.", voice: true, fixable: true });
    await vi.advanceTimersByTimeAsync(outbox.RETRY_LATER_MS * 2);
    expect(server).toHaveBeenCalledOnce();
    await outbox.deliver("k1");
    expect([sentAudio(0), sentAudio(1)]).toEqual([true, true]);

    // Without signal the choice is kept, also after a reload, and the recording is not deleted until there is a quote.
    server.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    expect((await outbox.deliverWithoutVoice("k1")).type).toBe("offline");
    expect(disk.get("outbox/b1/k1")).toMatchObject({ audio, withoutVoice: true });
    expect(disk.get("outbox/b1/k1")).not.toHaveProperty("failure");
    outbox = await load();
    server.mockImplementation(async () => ready("k1"));
    await outbox.openOutbox("b1", vi.fn());
    expect(server).toHaveBeenCalledTimes(4);
    expect([sentAudio(2), sentAudio(3)]).toEqual([false, false]);
    expect(new Set([0, 1, 2, 3].map(keyOf))).toEqual(new Set(["k1"]));
    expect(disk.size).toBe(0);
  });

  describe("what the server answered is remembered on the phone", () => {
    const audio = new Blob(["voz"], { type: "audio/webm" });
    const unheard = { error: "No pude escuchar tu nota de voz.", voice: true };
    /** Closes and opens the app. */
    const reopen = async (announced = vi.fn()) => {
      // What the closed page had scheduled dies with it. Clearing the timers also sets the clock back.
      const now = Date.now();
      vi.clearAllTimers();
      vi.setSystemTime(now);
      const outbox = await load();
      await outbox.openOutbox("b1", announced);
      return outbox;
    };
    /** One saved on the phone that the server turns down. */
    async function turnedDown(status = 500, body: object = unheard) {
      disk.set("outbox/b1/k1", { ...shipment("k1"), audio });
      server.mockResolvedValueOnce(answer(status, body));
      return reopen();
    }

    it("what it could not do waits for the person, however many times the app is opened", async () => {
      const failure = (await turnedDown()).getPending()[0].failure;
      expect(failure).toMatchObject({ message: "No pude escuchar tu nota de voz.", fixable: true, voice: true });
      for (let i = 0; i < 3; i++) {
        const outbox = await reopen();
        await vi.advanceTimersByTimeAsync(outbox.RETRY_LATER_MS * 2);
        window.dispatchEvent(new Event("online"));
        expect(outbox.getPending()).toMatchObject([{ key: "k1", audio, note: "Trabajo k1", sending: false, failure }]);
      }
      expect(server).toHaveBeenCalledOnce();

      const announced = vi.fn();
      const outbox = await reopen(announced);
      server.mockResolvedValueOnce(ready("k1"));
      await outbox.deliver("k1");
      expect(announced).toHaveBeenCalledOnce();
      expect([keyOf(0), keyOf(1)]).toEqual(["k1", "k1"]);
      expect(disk.size).toBe(0);
    });

    it("after reopening it can go on without the voice note or be discarded", async () => {
      await turnedDown();
      let outbox = await reopen();
      server.mockResolvedValueOnce(answer(500, { error: "La IA no respondió." }));
      await outbox.deliverWithoutVoice("k1");
      expect((server.mock.calls[1][1].body as FormData).has("audio")).toBe(false);
      outbox = await reopen();
      expect(outbox.getPending()).toMatchObject([{ audio, withoutVoice: true, failure: { message: "La IA no respondió." } }]);
      await outbox.discard("k1");
      expect(disk.size).toBe(0);
      expect((await reopen()).getPending()).toEqual([]);
      expect(server).toHaveBeenCalledTimes(2);
    });

    it("what passes on its own goes out after reopening, but not before its time", async () => {
      const first = await turnedDown(503, { error: "Coti está ocupado." });
      await vi.advanceTimersByTimeAsync(first.RETRY_LATER_MS / 2);
      const announced = vi.fn();
      const outbox = await reopen(announced);
      expect(outbox.getPending()[0].failure?.retryAt).toBeGreaterThan(Date.now());
      await vi.advanceTimersByTimeAsync(outbox.RETRY_LATER_MS / 2 - 1000);
      expect(server).toHaveBeenCalledOnce();
      server.mockResolvedValueOnce(ready("k1"));
      await vi.advanceTimersByTimeAsync(outbox.RETRY_MS);
      expect(announced).toHaveBeenCalledOnce();
      expect(disk.size).toBe(0);
    });

    it("a phone whose clock was set back does not leave it waiting for days", async () => {
      await turnedDown(503, { error: "Coti está ocupado." });
      vi.setSystemTime(Date.now() - 60 * 24 * 3600_000);
      const outbox = await reopen();
      server.mockResolvedValueOnce(ready("k1"));
      await vi.advanceTimersByTimeAsync(outbox.RETRY_LATER_MS - 1000);
      expect(server).toHaveBeenCalledOnce();
      await vi.advanceTimersByTimeAsync(1000);
      expect(server).toHaveBeenCalledTimes(2);
    });

    it("opening the app again and again after that does not put it off either", async () => {
      await turnedDown(503, { error: "Coti está ocupado." });
      vi.setSystemTime(Date.now() - 60 * 24 * 3600_000);
      const first = await reopen();
      await vi.advanceTimersByTimeAsync(first.RETRY_LATER_MS - 10_000);
      const again = await reopen();
      server.mockResolvedValueOnce(ready("k1"));
      await vi.advanceTimersByTimeAsync(again.RETRY_MS);
      expect(server).toHaveBeenCalledTimes(2);
    });

    it("if it is tried again and the answer is lost, it goes out on its own: the quote may already exist", async () => {
      await turnedDown();
      const outbox = await reopen();
      // The app is closed while the server works.
      server.mockReturnValueOnce(new Promise(() => {}));
      void outbox.deliver("k1");
      await vi.advanceTimersByTimeAsync(0);
      const announced = vi.fn();
      server.mockResolvedValueOnce(ready("k1"));
      await reopen(announced);
      expect(announced).toHaveBeenCalledOnce();
      expect(new Set([0, 1, 2].map(keyOf))).toEqual(new Set(["k1"]));
      expect(disk.size).toBe(0);
    });

    it("a tab that hears the failure late does not bring back what another one already sent", async () => {
      disk.set("outbox/b1/k1", shipment("k1"));
      let respond: (res: Response) => void = () => {};
      server.mockReturnValueOnce(new Promise((r) => (respond = r)));
      const slow = await load();
      const opened = slow.openOutbox("b1", vi.fn());
      await vi.advanceTimersByTimeAsync(0);
      server.mockResolvedValueOnce(ready("k1"));
      await reopen();
      respond(answer(500, unheard));
      await opened;
      expect((await reopen()).getPending()).toEqual([]);
      expect(server).toHaveBeenCalledTimes(2);
      // Its key is the one of the client's link: it does not stay on the phone.
      expect(disk.size).toBe(0);
    });

    it.each([401, 409])("a %i is about the account that is open: with the right one it goes out on its own, once", async (status) => {
      await turnedDown(status, { error: "Vuelve a entrar para continuar." });
      server.mockResolvedValueOnce(answer(500, unheard));
      expect((await reopen()).getPending()).toMatchObject([{ failure: { voice: true } }]);
      expect(server).toHaveBeenCalledTimes(2);
      // That answer is about the quote: from here on it waits for the person.
      await reopen();
      expect(server).toHaveBeenCalledTimes(2);
    });

    it("signing out deletes it too, also if the server answers afterwards", async () => {
      const outbox = await turnedDown();
      let respond: (res: Response) => void = () => {};
      server.mockReturnValueOnce(new Promise((r) => (respond = r)));
      const sent = outbox.deliver("k1");
      await outbox.eraseLocalWork();
      expect(disk.size).toBe(0);
      respond(answer(500, unheard));
      await sent;
      expect(disk.size).toBe(0);
    });

    it("signing out deletes it too if the server answers while the phone is still deleting", async () => {
      const outbox = await turnedDown();
      let respond: (res: Response) => void = () => {};
      server.mockReturnValueOnce(new Promise((r) => (respond = r)));
      const sent = outbox.deliver("k1");
      let finish = () => {};
      erased = new Promise((r) => (finish = r));
      const erasing = outbox.eraseLocalWork();
      respond(answer(500, unheard));
      await vi.advanceTimersByTimeAsync(0);
      finish();
      await Promise.all([erasing, sent]);
      expect(disk.size).toBe(0);
    });

    it("a second deletion under way still holds the answer if the first one fails", async () => {
      const outbox = await turnedDown();
      let respond: (res: Response) => void = () => {};
      server.mockReturnValueOnce(new Promise((r) => (respond = r)));
      const sent = outbox.deliver("k1");
      erased = Promise.reject(new Error("Not saved"));
      const first = outbox.eraseLocalWork();
      let finish = () => {};
      erased = new Promise((r) => (finish = r));
      const second = outbox.eraseLocalWork();
      await expect(first).rejects.toThrow("Not saved");
      respond(answer(500, unheard));
      await vi.advanceTimersByTimeAsync(0);
      finish();
      await Promise.all([second, sent]);
      expect(disk.size).toBe(0);
    });

    it("if the phone could not delete it, the failure that arrived meanwhile is remembered", async () => {
      const outbox = await turnedDown();
      let respond: (res: Response) => void = () => {};
      server.mockReturnValueOnce(new Promise((r) => (respond = r)));
      const sent = outbox.deliver("k1");
      let fail: (err: Error) => void = () => {};
      erased = new Promise((_, r) => (fail = r));
      const erasing = outbox.eraseLocalWork();
      respond(answer(500, { error: "La IA no respondió." }));
      await vi.advanceTimersByTimeAsync(0);
      fail(new Error("Not saved"));
      await expect(erasing).rejects.toThrow("Not saved");
      await sent;
      expect(disk.get("outbox-failure/b1/k1")).toMatchObject({ message: "La IA no respondió." });
    });

    it("if the phone cannot read the quotes once, their failures are kept and nothing is resent", async () => {
      await turnedDown();
      unreadable = (prefix) => prefix.startsWith("outbox/");
      expect((await reopen()).getPending()).toEqual([]);
      unreadable = () => false;
      expect((await reopen()).getPending()).toMatchObject([{ key: "k1", failure: { voice: true } }]);
      expect(server).toHaveBeenCalledOnce();
    });

    it("if the phone cannot read the failures once, a refused quote is not resent", async () => {
      await turnedDown();
      unreadable = (prefix) => prefix.startsWith("outbox-failure/");
      expect((await reopen()).getPending()).toEqual([]);
      unreadable = () => false;
      expect((await reopen()).getPending()).toMatchObject([{ key: "k1", failure: { voice: true } }]);
      expect(server).toHaveBeenCalledOnce();
    });
  });

  describe("a refusal the phone's database did not save", () => {
    const NOTE = "coti:refused/b1/k1";
    const notes = () => [...local.keys()].filter((key) => key.startsWith("coti:refused/"));
    /** The page is closed and Coti opens again, with the database working. */
    const reopen = async (business = "b1", announced = vi.fn()) => {
      const now = Date.now();
      vi.clearAllTimers();
      vi.setSystemTime(now);
      stuck = false;
      refuses = () => false;
      const outbox = await load();
      await outbox.openOutbox(business, announced);
      await vi.advanceTimersByTimeAsync(0);
      return outbox;
    };
    /** Saved on the phone, whose database then stops answering, and turned down by the server. */
    async function turnedDown(status = 400, trouble = () => void (stuck = true)) {
      const outbox = await load();
      await outbox.openOutbox("b1", vi.fn());
      let respond: (res: Response) => void = () => {};
      server.mockReturnValueOnce(new Promise((r) => (respond = r)));
      const sent = outbox.send("b1", shipment("k1"));
      await vi.advanceTimersByTimeAsync(0);
      expect(disk.has("outbox/b1/k1")).toBe(true);
      trouble();
      respond(answer(status, { error: "Revisa lo que mandaste." }));
      await sent;
      outbox.release();
      return outbox;
    }
    const noSpace = () => void (refuses = () => true);

    it.each([
      [400, "does not answer", undefined],
      [500, "does not answer", undefined],
      [400, "refuses", noSpace],
      [500, "refuses", noSpace],
    ])("a %i on one that %s: it is not sent again on its own, however many times Coti opens", async (status, _, trouble) => {
      await turnedDown(status, trouble);
      expect(disk.has("outbox-failure/b1/k1")).toBe(false);
      expect(local.get(NOTE)).not.toContain("Trabajo k1");
      for (let i = 0; i < 3; i++) {
        const outbox = await reopen();
        await vi.advanceTimersByTimeAsync(outbox.RETRY_LATER_MS * 2);
        expect(outbox.getPending()).toMatchObject([{ id: "k1", sending: false, failure: { message: "Revisa lo que mandaste.", fixable: status === 400 } }]);
        // From here on the database has it.
        expect(disk.has("outbox-failure/b1/k1")).toBe(true);
        expect(notes()).toEqual([]);
      }
      expect(server).toHaveBeenCalledOnce();
    });

    it("one that the database saves leaves no note", async () => {
      await turnedDown(400, () => {});
      expect(disk.has("outbox-failure/b1/k1")).toBe(true);
      expect(notes()).toEqual([]);
    });

    it("one that passes on its own still goes out when it is due, not before", async () => {
      const first = await turnedDown(503);
      await vi.advanceTimersByTimeAsync(first.RETRY_LATER_MS / 2);
      const announced = vi.fn();
      const outbox = await reopen("b1", announced);
      await vi.advanceTimersByTimeAsync(outbox.RETRY_LATER_MS / 2 - 1000);
      expect(server).toHaveBeenCalledOnce();
      server.mockResolvedValueOnce(ready("k1"));
      await vi.advanceTimersByTimeAsync(outbox.RETRY_MS);
      expect(announced).toHaveBeenCalledOnce();
      expect(disk.size + notes().length).toBe(0);
    });

    it("sent again here, with the answer lost, it goes out on its own: the quote may already exist", async () => {
      const outbox = await turnedDown();
      server.mockReturnValueOnce(new Promise(() => {}));
      void outbox.send("b1", shipment("k1", 2));
      await vi.advanceTimersByTimeAsync(0);
      expect(notes()).toEqual([]);
      const announced = vi.fn();
      server.mockResolvedValueOnce(ready("k1"));
      await reopen("b1", announced);
      expect(announced).toHaveBeenCalledOnce();
    });

    it("sent again here and refused again, the one the phone still has does not go out either", async () => {
      const outbox = await turnedDown();
      server.mockResolvedValueOnce(answer(400, { error: "Otra vez no." }));
      await outbox.send("b1", shipment("k1", 2));
      expect(disk.get("outbox/b1/k1")).toMatchObject({ createdAt: 1 });
      expect((await reopen()).getPending()).toMatchObject([{ id: "k1", failure: { message: "Otra vez no." } }]);
      expect(server).toHaveBeenCalledTimes(2);
    });

    it("sent again from another tab, the earlier note does not speak of that one", async () => {
      await turnedDown();
      const note = local.get(NOTE)!;
      stuck = false;
      disk.set("outbox/b1/k1", shipment("k1", 2));
      // The other tab started first and this one's refusal came later.
      local.set(NOTE, note);
      const announced = vi.fn();
      server.mockResolvedValueOnce(ready("k1"));
      await reopen("b1", announced);
      expect(announced).toHaveBeenCalledOnce();
      expect(notes()).toEqual([]);
    });

    it("discarded: the note goes once the database deletes the shipment, and until then it is not sent on its own", async () => {
      const outbox = await turnedDown();
      void outbox.discard("k1");
      await vi.advanceTimersByTimeAsync(0);
      expect(notes()).toEqual([NOTE]);
      const again = await reopen();
      expect(again.getPending()).toMatchObject([{ id: "k1", failure: { message: "Revisa lo que mandaste." } }]);
      expect(server).toHaveBeenCalledOnce();
      await again.discard("k1");
      expect(disk.size + notes().length).toBe(0);

      const full = await turnedDown(400, noSpace);
      expect(notes()).toEqual([NOTE]);
      await full.discard("k1");
      expect(disk.size + notes().length).toBe(0);
    });

    it("back in the form: the note goes when the phone deletes what it replaces", async () => {
      const outbox = await turnedDown(400, noSpace);
      const replaces = outbox.giveBack("k1");
      expect(notes()).toEqual([NOTE]);
      refuses = () => false;
      server.mockResolvedValueOnce(ready("k2"));
      await outbox.send("b1", shipment("k2"), replaces);
      expect(disk.size + notes().length).toBe(0);
    });

    it("signing out deletes the notes of that account, and leaves the ones of another", async () => {
      const outbox = await turnedDown(400, noSpace);
      const other = "coti:refused/b2/k9";
      local.set(other, JSON.stringify({ sent: [1], failure: { message: "No", fixable: true }, noted: "x" }));
      await outbox.eraseLocalWork();
      expect(notes()).toEqual([other]);
    });

    it("another account does not see it or delete it", async () => {
      await turnedDown();
      disk.set("outbox/b2/k9", shipment("k9"));
      const announced = vi.fn();
      server.mockResolvedValueOnce(ready("k9"));
      await reopen("b2", announced);
      expect(announced).toHaveBeenCalledOnce();
      expect(notes()).toEqual([NOTE]);
      expect((await reopen()).getPending()).toMatchObject([{ id: "k1", failure: { fixable: true } }]);
      expect(server).toHaveBeenCalledTimes(2);
    });

    it.each([
      ["full", () => void (localFull = true)],
      ["blocked", () => vi.stubGlobal("localStorage", undefined)],
    ])("with localStorage %s it goes on as before, without errors", async (_, trouble) => {
      const outbox = await turnedDown(400, () => {
        stuck = true;
        trouble();
      });
      expect(outbox.getPending()).toMatchObject([{ id: "k1", failure: { message: "Revisa lo que mandaste." } }]);
      expect(notes()).toEqual([]);
      const announced = vi.fn();
      server.mockResolvedValueOnce(ready("k1"));
      const again = await reopen("b1", announced);
      expect(announced).toHaveBeenCalledOnce();
      await again.eraseLocalWork();
    });

    it("a note without its shipment, or that cannot be read, is deleted", async () => {
      local.set(NOTE, JSON.stringify({ sent: [1], failure: { message: "No", fixable: true }, noted: "x" }));
      local.set("coti:refused/b1/k2", "{");
      disk.set("outbox/b1/k2", { ...shipment("k2") });
      const announced = vi.fn();
      server.mockResolvedValueOnce(ready("k2"));
      await reopen("b1", announced);
      expect(announced).toHaveBeenCalledOnce();
      expect(notes()).toEqual([]);
      expect(disk.size).toBe(0);
    });
  });

  describe("when the phone could not read what was saved", () => {
    const unheard = { message: "No pude escuchar tu nota de voz.", fixable: true, voice: true };
    const back = () => document.dispatchEvent(new Event("visibilitychange"));
    /** Opens the app with one quote saved and a phone that does not read it. */
    async function unread(prefix = "outbox/") {
      disk.set("outbox/b1/k1", shipment("k1"));
      unreadable = (asked) => asked.startsWith(prefix);
      const outbox = await load();
      const announced = vi.fn();
      await outbox.openOutbox("b1", announced);
      expect(outbox.getPending()).toEqual([]);
      return { outbox, announced };
    }

    it("reads it again on coming back to the app, and sends it", async () => {
      const { outbox, announced } = await unread();
      unreadable = () => false;
      server.mockResolvedValueOnce(ready("k1"));
      back();
      await vi.advanceTimersByTimeAsync(0);
      expect(announced).toHaveBeenCalledOnce();
      expect(server).toHaveBeenCalledOnce();
      expect(outbox.getPending()).toEqual([]);
      expect(disk.size).toBe(0);
    });

    it("reads it again before saying what is pending on signing out", async () => {
      const { outbox } = await unread();
      unreadable = () => false;
      nav.onLine = false;
      expect(await outbox.localWork()).toEqual({ pending: 1, unsaved: 0, draft: false, unread: false });
      expect(outbox.getPending()).toMatchObject([{ key: "k1" }]);
    });

    it.each(["outbox/", "outbox-failure/", "draft/"])("if %s still cannot be read, it does not say there is nothing", async (prefix) => {
      disk.set("outbox/b1/k1", shipment("k1"));
      unreadable = (asked) => asked.startsWith(prefix);
      server.mockResolvedValue(ready("k1"));
      const outbox = await load();
      await outbox.openOutbox("b1", vi.fn());
      back();
      await vi.advanceTimersByTimeAsync(0);
      expect(await outbox.localWork()).toMatchObject({ unread: true });
    });

    it("a refusal that was saved is not sent again when it is finally read", async () => {
      disk.set("outbox-failure/b1/k1", unheard);
      const { outbox } = await unread("outbox-failure/");
      back();
      unreadable = () => false;
      await vi.advanceTimersByTimeAsync(0);
      back();
      await vi.advanceTimersByTimeAsync(outbox.RETRY_LATER_MS * 2);
      expect(outbox.getPending()).toMatchObject([{ key: "k1", failure: unheard }]);
      expect(server).not.toHaveBeenCalled();
    });

    it("coming back twice and signing out at once shows it once and sends it once", async () => {
      const { outbox } = await unread();
      unreadable = () => false;
      server.mockReturnValue(new Promise(() => {}));
      back();
      window.dispatchEvent(new Event("online"));
      const work = outbox.localWork();
      back();
      await vi.advanceTimersByTimeAsync(0);
      expect(await work).toMatchObject({ pending: 1 });
      expect(outbox.getPending()).toHaveLength(1);
      expect(server).toHaveBeenCalledOnce();
    });

    it("does not give it to another business that signs in while it is being read", async () => {
      const { outbox } = await unread();
      unreadable = () => false;
      back();
      await outbox.openOutbox("b2", vi.fn());
      await vi.advanceTimersByTimeAsync(0);
      expect(outbox.getPending()).toEqual([]);
      expect(server).not.toHaveBeenCalled();
      expect(disk.has("outbox/b1/k1")).toBe(true);
    });

    it("does not bring back one that got sent while it was being read", async () => {
      const { outbox } = await unread();
      let respond: (res: Response) => void = () => {};
      server.mockReturnValueOnce(new Promise((r) => (respond = r)));
      const sent = outbox.send("b1", shipment("k2", 2));
      outbox.release();
      // The phone had the two when it was asked, and answers after the second one is a quote.
      unreadable = () => false;
      let answerRead = () => {};
      held = new Promise((r) => (answerRead = r));
      server.mockResolvedValue(ready("k1"));
      back();
      respond(ready("k2"));
      await sent;
      answerRead();
      await vi.advanceTimersByTimeAsync(0);
      expect(server.mock.calls.map((_, i) => keyOf(i))).toEqual(["k2", "k1"]);
      expect(outbox.getPending()).toEqual([]);
    });

    it("one that was refused and sent again with the same key is shown on returning to its account", async () => {
      const { outbox } = await unread();
      unreadable = () => false;
      disk.clear();
      nav.onLine = false;
      await outbox.send("b1", shipment("k1"));
      await outbox.discard("k1");
      await outbox.send("b1", shipment("k1"));
      outbox.release();
      await outbox.openOutbox("b2", vi.fn());
      expect(outbox.getPending()).toEqual([]);
      await outbox.openOutbox("b1", vi.fn());
      expect(outbox.getPending()).toMatchObject([{ key: "k1" }]);
    });

    it("if the first read never answers, signing out says it could not be read instead of waiting forever", async () => {
      disk.set("outbox/b1/k1", shipment("k1"));
      held = new Promise(() => {});
      const outbox = await load();
      void outbox.openOutbox("b1", vi.fn());
      held = Promise.resolve();
      const work = vi.fn();
      void outbox.localWork().then(work);
      await vi.advanceTimersByTimeAsync(outbox.READ_MS);
      expect(work).toHaveBeenCalledWith({ pending: 0, unsaved: 0, draft: false, unread: true });
    });

    it("does not bring back what was deleted while it was being read", async () => {
      const { outbox } = await unread();
      unreadable = () => false;
      let answerRead = () => {};
      held = new Promise((r) => (answerRead = r));
      back();
      await outbox.eraseLocalWork();
      answerRead();
      await vi.advanceTimersByTimeAsync(0);
      expect(outbox.getPending()).toEqual([]);
      expect(server).not.toHaveBeenCalled();
      expect(disk.size).toBe(0);
    });
  });

  it("if the phone does not save the choice to go on without the voice, it says so until it does", async () => {
    disk.set("outbox/b1/k1", { ...shipment("k1"), audio: new Blob(["voz"], { type: "audio/webm" }) });
    const outbox = await load();
    nav.onLine = false;
    await outbox.openOutbox("b1", vi.fn());
    refuses = (k) => k.startsWith("outbox/");
    await outbox.deliverWithoutVoice("k1");
    expect(outbox.getPending()).toMatchObject([{ withoutVoice: true, unsaved: true }]);
    refuses = () => false;
    await outbox.deliverWithoutVoice("k1");
    expect(outbox.getPending()).toMatchObject([{ withoutVoice: true, unsaved: false }]);
  });

  it("a photo that weighs too much for the proxy is not resent on its own", async () => {
    disk.set("outbox/b1/k1", shipment("k1"));
    const outbox = await load();
    server.mockResolvedValueOnce(answer(413, "<html>Too large</html>"));
    await outbox.openOutbox("b1", vi.fn());
    expect(outbox.getPending()[0].failure).toMatchObject({ fixable: true });
    expect(outbox.getPending()[0].failure?.retryAt).toBeUndefined();
  });

  it("signing out: it tells what the account has on the phone, and deleting it leaves the others' work", async () => {
    disk.set("outbox/b2/k9", shipment("k9"));
    disk.set("draft/b2/note", { savedAt: Date.now(), value: "de otra cuenta" });
    const outbox = await load();
    await outbox.openOutbox("b1", vi.fn());
    expect(await outbox.localWork()).toEqual({ pending: 0, unsaved: 0, draft: false, unread: false });
    nav.onLine = false;
    disk.set("draft/b1/seconds", { savedAt: Date.now(), value: 3 });
    await outbox.send("b1", shipment("k1"));
    expect(await outbox.localWork()).toEqual({ pending: 1, unsaved: 0, draft: false, unread: false });
    disk.set("draft/b1/note", { savedAt: Date.now(), value: "Pintar" });
    expect(await outbox.localWork()).toMatchObject({ draft: true });
    await outbox.eraseLocalWork();
    expect([...disk.keys()].sort()).toEqual(["draft/b2/note", "outbox/b2/k9"]);
    expect(outbox.getPending()).toEqual([]);
  });

  it("does not show or send what another business left on the same phone", async () => {
    disk.set("outbox/b1/k1", shipment("k1"));
    const outbox = await load();
    await outbox.openOutbox("b2", vi.fn());
    expect(outbox.getPending()).toEqual([]);
    expect(server).not.toHaveBeenCalled();
    expect(disk.has("outbox/b1/k1")).toBe(true);
  });

  it("if the account changes while it is being sent, the new one is not told and the old one keeps it", async () => {
    const outbox = await load();
    const announced = vi.fn();
    await outbox.openOutbox("b1", announced);
    let respond: (res: Response) => void = () => {};
    server.mockReturnValueOnce(new Promise((r) => (respond = r)));
    const sent = outbox.send("b1", shipment("k1"));
    outbox.release();
    await outbox.openOutbox("b2", announced);
    respond(ready("k1"));
    await sent;
    expect(announced).not.toHaveBeenCalled();
    expect(outbox.getPending()).toEqual([]);
    expect(disk.has("outbox/b1/k1")).toBe(true);
  });

  it("the one on screen is told by the screen, unless the person leaves before it finishes", async () => {
    const outbox = await load();
    const announced = vi.fn();
    await outbox.openOutbox("b1", announced);
    server.mockResolvedValueOnce(ready("k1"));
    const sent = outbox.send("b1", shipment("k1"));
    expect(outbox.getPending()).toEqual([]);
    expect((await sent).type).toBe("ready");
    expect(announced).not.toHaveBeenCalled();
    outbox.release();

    let respond: (res: Response) => void = () => {};
    server.mockReturnValueOnce(new Promise((r) => (respond = r)));
    const other = outbox.send("b1", shipment("k2"));
    outbox.release();
    expect(outbox.getPending()).toMatchObject([{ key: "k2", sending: true }]);
    respond(ready("k2"));
    await other;
    expect(announced).toHaveBeenCalledOnce();
  });

  it("discarding leaves the screen only once it is deleted from the phone, so a reload does not bring it back", async () => {
    let outbox = await load();
    await outbox.openOutbox("b1", vi.fn());
    nav.onLine = false;
    await outbox.send("b1", shipment("k1"));
    outbox.release();

    const discarding = outbox.discard("k1");
    // Still on screen while the delete is pending.
    expect(outbox.getPending()).toMatchObject([{ key: "k1" }]);
    await discarding;
    expect(outbox.getPending()).toEqual([]);
    expect(disk.size).toBe(0);

    outbox = await load();
    await outbox.openOutbox("b1", vi.fn());
    expect(outbox.getPending()).toEqual([]);
  });
});

describe("from the draft to the outbox", () => {
  const photo = new File(["foto"], "azotea.jpg", { type: "image/jpeg" });
  const captured = { photos: [{ file: photo, url: "blob:1" }], note: "Impermeabilizar azotea" };

  async function loadBoth() {
    const outbox = await load();
    const capture = await import("@/components/new-quote/capture");
    await outbox.openOutbox("b1", vi.fn());
    capture.readCapture("b1");
    return { outbox, capture };
  }
  type Modules = Awaited<ReturnType<typeof loadBoth>>;
  /** What the new quote screen does on "Generar cotización", also after "Seguir sin la nota de voz". */
  async function generate({ outbox, capture }: Modules, draft: { photos: File[]; audio: Blob | null; seconds?: number; note: string }, withoutVoice = false) {
    const key = capture.keyOf(draft);
    const sent = outbox.send("b1", { ...shipment(key), ...draft, withoutVoice }, capture.handOff(key));
    await capture.saveCapture(capture.EMPTY);
    const outcome = await sent;
    if (outcome.type !== "rejected" || outcome.passing) capture.retireKey(key);
    outbox.release();
    return { key, outcome };
  }
  const draft = { photos: [photo], audio: null, note: captured.note };

  describe("with /nueva open in two tabs, on a phone that is slow to save", () => {
    const added = "Impermeabilizar azotea y la bardita";
    /** The other tab noted a change to the note and was closed before the phone saved it. */
    async function closedTab(note: string) {
      const { noteUnfinished } = await import("@/components/new-quote/unfinished");
      noteUnfinished("b1", { note });
    }
    const reopened = async () => (await loadBoth()).capture.readDraft();

    it("what was noted before the draft was sent does not bring it back", async () => {
      const modules = await loadBoth();
      await modules.capture.saveCapture(captured);
      await closedTab(added);
      nav.onLine = false;
      await generate(modules, draft);
      expect(await reopened()).toBeNull();
      expect([...local.values()]).toEqual([]);
    });

    it("a note written after sending is kept", async () => {
      const modules = await loadBoth();
      await modules.capture.saveCapture(captured);
      await closedTab(added);
      nav.onLine = false;
      await generate(modules, draft);
      await closedTab("Pintar la barda");
      expect(await reopened()).toMatchObject({ note: "Pintar la barda" });
    });

    it("also if it was written while the shipment was still being saved", async () => {
      const modules = await loadBoth();
      await modules.capture.saveCapture(captured);
      await closedTab(added);
      nav.onLine = false;
      const sent = generate(modules, draft);
      await closedTab("Pintar la barda");
      await sent;
      expect(await reopened()).toMatchObject({ note: "Pintar la barda" });
    });

    it("if the shipment does not fit, what was noted stays", async () => {
      const modules = await loadBoth();
      await modules.capture.saveCapture(captured);
      await closedTab(added);
      refuses = (k) => k.startsWith("outbox/");
      nav.onLine = false;
      await generate(modules, draft);
      expect(await reopened()).toMatchObject({ note: added });
    });
  });

  describe("two jobs in two tabs", () => {
    const notes = () => [...disk].filter(([k]) => k.startsWith("draft/") && k.endsWith("/note")).map(([, r]) => (r as { value: string }).value);
    async function twoTabs() {
      const [one, two] = [await loadBoth(), await loadBoth()];
      await one.capture.saveCapture(captured);
      await two.capture.saveCapture({ note: "Piso de Irma" });
      return { one, two };
    }

    it("both are on the phone, and the last one goes to the form with the other listed", async () => {
      const { one } = await twoTabs();
      vi.setSystemTime(Date.now() + 1000);
      await one.capture.saveCapture({ note: "Impermeabilizar azotea y bajada" });
      const { capture } = await loadBoth();
      expect(await capture.readDraft()).toMatchObject({ photos: [photo], note: "Impermeabilizar azotea y bajada" });
      expect(capture.getOtherDrafts()).toMatchObject([{ note: "Piso de Irma" }]);
    });

    it("sending one leaves the other, also when both came from the same draft", async () => {
      const { one, two } = await twoTabs();
      nav.onLine = false;
      await generate(one, draft);
      expect(notes()).toEqual(["Piso de Irma"]);

      const three = await loadBoth();
      const same = (await three.capture.readDraft())!;
      three.capture.draftRestored();
      await three.capture.saveCapture({ note: `${same.note}, 20 metros` });
      await generate(two, { photos: [], audio: null, note: "Piso de Irma" });
      expect(notes()).toEqual(["Piso de Irma, 20 metros"]);
    });

    it("opening the draft of another tab without changing it does not make a second one", async () => {
      const one = await loadBoth();
      await one.capture.saveCapture({ note: "Piso de Irma" });
      const two = await loadBoth();
      const same = (await two.capture.readDraft())!;
      two.capture.draftRestored();
      await two.capture.saveCapture({ note: same.note });
      await one.capture.saveCapture({ note: "Piso de Irma, 20 metros" });
      expect(notes()).toEqual(["Piso de Irma, 20 metros"]);
      nav.onLine = false;
      const { key } = await generate(one, { photos: [], audio: null, note: "Piso de Irma, 20 metros" });
      expect([...disk.keys()]).toEqual([`outbox/b1/${key}`]);
    });

    it("undoing a change while it is being saved does not make another tab's save look like its own", async () => {
      const one = await loadBoth();
      await one.capture.saveCapture({ note: "Piso de Irma" });
      const a = await loadBoth();
      const opened = (await a.capture.readDraft())!;
      a.capture.draftRestored();
      await a.capture.saveCapture({ note: opened.note });
      // Two saves on their way: the change and its undo.
      const written = vi.spyOn(disk, "set");
      await Promise.all([
        a.capture.saveCapture({ note: "Piso de Irma, 20 metros" }),
        a.capture.saveCapture({ note: opened.note }),
      ]);
      const inBetween = written.mock.calls.map(([, record]) => record).find((r) => (r as { value: unknown }).value === "Piso de Irma, 20 metros");
      written.mockRestore();
      expect(inBetween).toBeDefined();
      // Another tab opened it in between and left it as it found it.
      disk.set("draft/b1/note", inBetween);
      await a.capture.saveCapture({ note: "Pintar la barda" });
      expect(notes().sort()).toEqual(["Pintar la barda", "Piso de Irma, 20 metros"]);
    });

    describe("both with the same draft open, and one lets go of it", () => {
      const irma = { photos: [], audio: null, note: "Piso de Irma" };
      async function sameDraft() {
        await (await loadBoth()).capture.saveCapture({ note: irma.note });
        const open = async () => {
          const modules = await loadBoth();
          const opened = (await modules.capture.readDraft())!;
          modules.capture.draftRestored();
          await modules.capture.saveCapture({ note: opened.note });
          return modules;
        };
        return { a: await open(), b: await open() };
      }

      it("its next job does not go over what the other one saved after undoing a change", async () => {
        const { a, b } = await sameDraft();
        nav.onLine = false;
        await generate(a, irma);
        await b.capture.saveCapture({ note: "Piso de Irma, 20 metros" });
        await b.capture.saveCapture({ note: irma.note });
        await a.capture.saveCapture({ note: "Pintar la barda" });
        expect(notes().sort()).toEqual(["Pintar la barda", irma.note]);
      });

      it("nor if the phone could not save the shipment and its quote arrived", async () => {
        const { a, b } = await sameDraft();
        refuses = (k) => k.startsWith("outbox/");
        server.mockResolvedValueOnce(ready("q1"));
        await generate(a, irma);
        expect(notes()).toEqual([]);
        await b.capture.saveCapture({ note: "Piso de Irma, 20 metros" });
        await b.capture.saveCapture({ note: irma.note });
        await a.capture.saveCapture({ note: "Pintar la barda" });
        expect(notes().sort()).toEqual(["Pintar la barda", irma.note]);
      });

      it.each(["sent", "emptied"])("the same words captured again after it was %s are another draft", async (how) => {
        const { a, b } = await sameDraft();
        nav.onLine = false;
        if (how === "sent") await generate(a, irma);
        else await a.capture.saveCapture(a.capture.EMPTY);
        await b.capture.saveCapture({ note: "Barda de Rosa" });
        expect(await a.capture.saveCapture({ note: irma.note })).toBe(true);
        expect(notes().sort()).toEqual(["Barda de Rosa", irma.note]);
      });
    });

    it("discarding the other one keeps what its tab wrote afterwards", async () => {
      const { one, two } = await twoTabs();
      await one.capture.readDraft();
      one.capture.draftRestored();
      await one.capture.findOtherDrafts();
      const [other] = one.capture.getOtherDrafts();
      vi.setSystemTime(Date.now() + 1000);
      await two.capture.saveCapture({ note: "Piso de Irma, 20 metros" });
      await one.capture.discardOtherDraft(other);
      expect(notes()).toContain("Piso de Irma, 20 metros");
      await one.capture.discardOtherDraft(one.capture.getOtherDrafts()[0]);
      expect(notes()).not.toContain("Piso de Irma, 20 metros");
      expect(one.capture.getOtherDrafts()).toEqual([]);
    });

    it("nor when both were saved in the same millisecond", async () => {
      const { one, two } = await twoTabs();
      await one.capture.readDraft();
      one.capture.draftRestored();
      const [other] = one.capture.getOtherDrafts();
      await two.capture.saveCapture({ note: "Piso de Irma, 20 metros" });
      await one.capture.discardOtherDraft(other);
      expect(notes()).toContain("Piso de Irma, 20 metros");
    });

    it("the other one stays listed and whole if the form was no longer free when the phone answered", async () => {
      const { one, two } = await twoTabs();
      await generate(two, { photos: [], audio: null, note: "Piso de Irma" });
      two.capture.draftRestored();
      await two.capture.findOtherDrafts();
      const [other] = two.capture.getOtherDrafts();
      expect(await two.capture.openOtherDraft(other.slot, () => false)).toBeNull();
      expect(two.capture.getOtherDrafts()).toMatchObject([{ photos: [photo], note: captured.note }]);
      await two.capture.saveCapture({ note: "Pintar la barda" });
      expect(notes().sort()).toEqual([captured.note, "Pintar la barda"]);
      expect(await one.capture.checkLiveDraft()).toMatchObject({ unsaved: false });
    });

    it("undoing a change before the phone saves it still leaves a single draft", async () => {
      await (await loadBoth()).capture.saveCapture({ note: "Piso de Irma" });
      const { capture } = await loadBoth();
      await capture.readDraft();
      capture.draftRestored();
      await Promise.all(["Piso de Irma", "Piso", "Piso de Irma"].map((note) => capture.saveCapture({ note })));
      await capture.saveCapture({ note: "Piso de Irma, 20 metros" });
      expect(notes()).toEqual(["Piso de Irma, 20 metros"]);
    });

    it("what one tab had not finished saving does not go over the draft of the other", async () => {
      const { two } = await twoTabs();
      vi.setSystemTime(Date.now() + 1000);
      stuck = true;
      void two.capture.saveCapture({ note: "Piso de Irma, 20 metros" });
      stuck = false;
      const { capture } = await loadBoth();
      expect(await capture.readDraft()).toMatchObject({ note: "Piso de Irma, 20 metros" });
      expect(capture.getOtherDrafts()).toContainEqual(expect.objectContaining({ photos: [photo], note: captured.note }));
    });
  });

  it("a draft saved by the previous version opens whole, with its key and what was left halfway", async () => {
    const at = { savedAt: Date.now() };
    disk.set("draft/b1/photos", { ...at, value: [photo], id: "p1" });
    disk.set("draft/b1/note", { ...at, value: "Impermeabilizar", id: "n1" });
    disk.set("draft/b1/key", { ...at, value: { key: "k1", of: { photos: "p1", note: "n1" } } });
    const first = await loadBoth();
    const back = (await first.capture.readDraft())!;
    expect(back).toMatchObject({ photos: [photo], note: "Impermeabilizar" });
    expect(first.capture.keyOf(back)).toBe("k1");

    local.set("coti:unfinished-draft", JSON.stringify({ business: "b1", changes: { note: { ...at, id: "n2", value: captured.note } } }));
    expect(await (await loadBoth()).capture.readDraft()).toMatchObject({ photos: [photo], note: captured.note });
    await vi.waitFor(() => expect(local.size).toBe(0));
    expect([...disk.keys()].sort()).toEqual(["draft/b1/key", "draft/b1/note", "draft/b1/photos"]);
  });

  it("the draft leaves the phone in the same write that saves the shipment", async () => {
    const modules = await loadBoth();
    await modules.capture.saveCapture(captured);
    expect(disk.has("draft/b1/photos")).toBe(true);
    nav.onLine = false;
    const { key } = await generate(modules, draft);
    expect([...disk.keys()]).toEqual([`outbox/b1/${key}`]);
  });

  it("deleting the work of the phone also deletes a note that was still being saved", async () => {
    const { outbox, capture } = await loadBoth();
    await capture.saveCapture(captured);
    stuck = true;
    void capture.saveCapture({ note: "Reja de Celia, cel 33 9999 0000" });
    expect([...local.values()].join()).toContain("33 9999 0000");
    stuck = false;
    await outbox.eraseLocalWork();
    expect([...local.values()]).toEqual([]);
    expect([...disk.keys()]).toEqual([]);
  });

  it("if the shipment does not fit, the draft stays, and after a reload it goes with the same key", async () => {
    let modules = await loadBoth();
    await modules.capture.saveCapture(captured);
    refuses = (k) => k.startsWith("outbox/");
    server.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const { key } = await generate(modules, draft);
    expect(modules.outbox.getPending()).toMatchObject([{ key, unsaved: true }]);
    expect(disk.has("draft/b1/photos")).toBe(true);

    modules = await loadBoth();
    const back = await modules.capture.readDraft();
    expect(back).toMatchObject({ note: captured.note, photos: [photo] });
    expect(modules.capture.keyOf(back!)).toBe(key);
  });

  it("if it does not fit but the quote arrives, the draft does not come back", async () => {
    const modules = await loadBoth();
    await modules.capture.saveCapture(captured);
    refuses = (k) => k.startsWith("outbox/");
    server.mockResolvedValueOnce(ready("x"));
    await generate(modules, draft);
    expect(disk.size).toBe(0);
  });

  it("what is captured next is not deleted when the one that did not fit gets sent", async () => {
    const modules = await loadBoth();
    await modules.capture.saveCapture(captured);
    refuses = (k) => k.startsWith("outbox/");
    server.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const { key } = await generate(modules, draft);
    await modules.capture.saveCapture({ ...modules.capture.EMPTY, note: "Otro trabajo" });
    // The phone only has the sent one as that draft: the next job goes to another place, and it is not listed as one more.
    expect(disk.get("draft/b1/photos")).toMatchObject({ value: [photo] });
    await modules.capture.findOtherDrafts();
    expect(modules.capture.getOtherDrafts()).toEqual([]);
    server.mockResolvedValueOnce(ready(key));
    await modules.outbox.deliver(key);
    const drafts = [...disk].filter(([k]) => /^draft\/.*(photos|audio|note)$/.test(k)).map(([, record]) => (record as { value: unknown }).value);
    expect(drafts).toEqual(["Otro trabajo"]);
  });

  it("a change of input gets another key; the same thing captured again later is another job", async () => {
    const modules = await loadBoth();
    const { capture } = modules;
    const key = capture.keyOf(draft);
    expect(capture.keyOf({ ...draft, note: ` ${draft.note} ` })).toBe(key);
    expect(capture.keyOf({ ...draft, note: "Otra" })).not.toBe(key);
    server.mockResolvedValueOnce(ready("x"));
    const { key: sent } = await generate(modules, draft);
    expect(capture.keyOf(draft)).not.toBe(sent);
  });

  it("what the phone refused once is saved with the next change", async () => {
    const { capture } = await loadBoth();
    refuses = (k) => k === "draft/b1/photos";
    expect(await capture.saveCapture(captured)).toBe(false);
    expect(disk.size).toBe(0);
    refuses = () => false;
    expect(await capture.saveCapture({ note: "Impermeabilizar azotea y bajada" })).toBe(true);
    expect(disk.get("draft/b1/photos")).toMatchObject({ value: [photo] });
  });

  it("a save that goes well does not hide that an earlier one failed", async () => {
    const { capture } = await loadBoth();
    refuses = (k) => k === "draft/b1/photos";
    const photos = capture.saveCapture({ photos: captured.photos });
    const note = capture.saveCapture({ note: "Pintar" });
    expect(await Promise.all([photos, note])).toEqual([false, false]);
    expect(capture.liveDraft()).toEqual({ draft: true, unsaved: true });
  });

  it("a key is not reused if another tab changed the draft it was saved with", async () => {
    const one = await loadBoth();
    await one.capture.saveCapture(captured);
    const key = one.capture.keyOf(draft);
    const reloaded = await loadBoth();
    expect(reloaded.capture.keyOf((await reloaded.capture.readDraft())!)).toBe(key);

    // Two tabs with the same draft, and each changes it: there are two drafts, whole and each with its key.
    const two = await loadBoth();
    const back = (await two.capture.readDraft())!;
    await two.capture.saveCapture({ photos: [{ file: back.photos[0], url: "blob:2" }], note: back.note });
    await two.capture.saveCapture({ note: "Pintar la barda" });
    const other = new File(["otra"], "barda.jpg", { type: "image/jpeg" });
    await one.capture.saveCapture({ photos: [{ file: other, url: "blob:3" }] });
    const keys = [one.capture.keyOf({ ...draft, photos: [other] }), two.capture.keyOf({ ...back, note: "Pintar la barda" })];

    const after = await loadBoth();
    const found = [(await after.capture.readDraft())!];
    const [second] = after.capture.getOtherDrafts();
    const foundKeys = [after.capture.keyOf(found[0])];
    found.push((await after.capture.openOtherDraft(second.slot, () => true))!);
    foundKeys.push(after.capture.keyOf(found[1]));
    expect(found).toMatchObject([{ photos: [photo], note: "Pintar la barda" }, { photos: [other], note: captured.note }]);
    expect(foundKeys).toEqual([keys[1], keys[0]]);
    expect(new Set([key, ...keys]).size).toBe(3);
  });

  it("what two tabs send from the same draft goes with one key, also after undoing a change", async () => {
    const one = await loadBoth();
    const spoken = { ...draft, audio: new Blob(["voz"], { type: "audio/webm" }), seconds: 4 };
    await one.capture.saveCapture({ photos: captured.photos, note: draft.note });
    const key = one.capture.keyOf(draft);
    const two = await loadBoth();
    const opened = (await two.capture.readDraft())!;

    // A tab that opens the recording gives it the key of the one that made it.
    await one.capture.saveCapture({ audio: spoken.audio, seconds: spoken.seconds });
    expect(one.capture.keyOf(spoken)).not.toBe(key);
    const three = await loadBoth();
    expect(three.capture.keyOf((await three.capture.readDraft())!)).toBe(one.capture.keyOf(spoken));

    // Without the recording, or with the note as it was, it is what the other tab has.
    expect(one.capture.keyOf({ ...draft, note: "Otra" })).not.toBe(key);
    expect([one.capture.keyOf(draft), two.capture.keyOf(opened)]).toEqual([key, key]);
    // Once sent, the same thing captured again is another job.
    one.capture.retireKey(key);
    expect(one.capture.keyOf(draft)).not.toBe(key);
  });

  it("going on without the voice from the notice keeps the key, also back in the form", async () => {
    const audio = new Blob(["voz"], { type: "audio/webm" });
    const spoken = { ...draft, audio };
    /** The text was a draft before it was recorded. The voice cannot be heard, and the shipment waits in its notice. */
    async function refused() {
      const modules = await loadBoth();
      const { capture, outbox } = modules;
      await capture.saveCapture({ photos: captured.photos, note: draft.note });
      await capture.saveCapture({ audio, seconds: 4 });
      const key = capture.keyOf(spoken);
      server.mockResolvedValueOnce(answer(500, { error: "No pude escuchar tu nota de voz.", voice: true }));
      await outbox.send("b1", { ...shipment(key), ...spoken }, capture.handOff(key));
      outbox.release();
      return { ...modules, key };
    }

    let { outbox, key } = await refused();
    nav.onLine = false;
    await outbox.deliverWithoutVoice(key);
    // One shipment, on the screen and on the phone, and also after a reload.
    expect([...disk.keys()]).toEqual([`outbox/b1/${key}`]);
    expect(outbox.getPending()).toMatchObject([{ id: key, key, withoutVoice: true, audio }]);
    const after = await loadBoth();
    const [item] = after.outbox.getPending();
    after.capture.keepKey(item);
    expect(after.capture.keyOf(item)).toBe(key);

    // If the phone does not save the change, the one it had is deleted when the quote arrives.
    disk.clear();
    nav.onLine = true;
    ({ outbox, key } = await refused());
    refuses = (k) => k.startsWith("outbox/");
    server.mockResolvedValueOnce(ready(key));
    await outbox.deliverWithoutVoice(key);
    expect(keyOf(server.mock.calls.length - 1)).toBe(key);
    expect([disk.size, outbox.getPending().length]).toEqual([0, 0]);
  });

  describe("with the same draft open in two tabs", () => {
    const written = { photos: [], audio: null, note: captured.note };
    const recording = (words: string) => new Blob([words], { type: "audio/webm" });
    const recordings = () => [...disk].flatMap(([k, v]) => (k.startsWith("outbox/") ? ((v as { audio: Blob | null }).audio ?? []) : []));
    /** Another load of the page that opens the draft. */
    async function tab() {
      const modules = await loadBoth();
      const { note } = (await modules.capture.readDraft())!;
      modules.capture.draftRestored();
      await modules.capture.saveCapture({ note });
      return modules;
    }
    async function twoTabs() {
      await (await loadBoth()).capture.saveCapture({ note: written.note });
      return [await tab(), await tab()];
    }
    async function record({ capture }: Modules, words: string) {
      const audio = recording(words);
      await capture.saveCapture({ audio, seconds: 4 });
      return { ...written, audio, seconds: 4 };
    }

    it("sending, discarding or taking back the text keeps the recording that waits in the other", async () => {
      const [one, two] = await twoTabs();
      nav.onLine = false;
      const spoken = await record(one, "voz");
      const first = await generate(one, spoken, true);
      const second = await generate(two, written);
      expect(recordings()).toEqual([spoken.audio]);
      // What its notice shows, and what is discarded, is the text.
      expect(two.outbox.getPending()).toMatchObject([{ id: second.key, audio: null }]);
      await two.outbox.discard(second.key);
      expect(two.outbox.getPending()).toEqual([]);
      expect([...disk.keys()].filter((k) => k.startsWith("outbox"))).toEqual([`outbox/b1/${first.key}`]);
      expect(disk.get(`outbox/b1/${first.key}`)).toMatchObject({ key: first.key, audio: spoken.audio, seconds: 4, withoutVoice: true });
    });

    it("the recording stays when the text is refused, and is refused on its own", async () => {
      const [one, two] = await twoTabs();
      nav.onLine = false;
      const { audio, ...spoken } = await record(one, "voz");
      const { key: id } = await generate(one, { ...spoken, audio }, true);
      nav.onLine = true;
      server.mockImplementation(async () => answer(400, { error: "No se pudo armar." }));
      const refused = await generate(two, written);
      expect(refused.outcome.type).toBe("rejected");
      // The screen brings it back to the form.
      await two.outbox.discard(refused.key);
      expect(two.outbox.getPending()).toEqual([]);
      const again = await loadBoth();
      await vi.waitFor(() => expect(again.outbox.getPending()).toMatchObject([{ id, key: id, audio, failure: { message: "No se pudo armar." } }]));
      // The tab that has the recording does take it whole.
      await again.outbox.discard(id);
      expect([...disk.keys()].filter((k) => k.startsWith("outbox"))).toEqual([]);
    });

    it.each(["from the form", "from the notice"])("if each one recorded and goes on without its voice, both recordings stay: %s", async (from) => {
      const [one, two] = await twoTabs();
      const [a, b] = [await record(one, "voz de una"), await record(two, "voz de otra")];
      nav.onLine = false;
      const first = await generate(one, a, true);
      const second = await generate(two, b, from === "from the form");
      if (from === "from the notice") await two.outbox.deliverWithoutVoice(second.key);
      expect(recordings()).toEqual([a.audio, b.audio]);

      // Each one goes with its key, and nothing is left waiting.
      nav.onLine = true;
      server.mockImplementation(async (_, init) => ready(new Headers(init.headers).get("idempotency-key")!));
      const after = await loadBoth();
      await vi.waitFor(() => expect(after.outbox.getPending()).toEqual([]));
      expect(server.mock.calls.map((_, i) => keyOf(i))).toEqual([first.key, second.key]);
      expect(recordings()).toEqual([]);
    });

    describe("one recorded note is one quote, with its voice or without it", () => {
      /** The quotes made, by key: like the route, the first body to arrive with a key is the one that counts. */
      let quotes: Map<string, { voice: boolean; note: unknown }>;
      let deaf: boolean;
      beforeEach(() => {
        quotes = new Map();
        deaf = true;
        server.mockImplementation(async (_, init) => {
          const key = new Headers(init.headers).get("idempotency-key")!;
          const form = init.body as FormData;
          if (!quotes.has(key)) {
            if (form.has("audio") && deaf) return answer(422, { error: "No se oye", voice: true });
            quotes.set(key, { voice: form.has("audio"), note: form.get("note") });
          }
          return ready(key);
        });
      });
      const made = () => [...quotes.values()];
      const text = { voice: false, note: written.note };
      const whole = { voice: true, note: written.note };

      /** The text was already a draft when the voice was recorded, and both tabs show the notice of that shipment. */
      async function twoNotices() {
        const [first] = await twoTabs();
        nav.onLine = false;
        const { key: id } = await generate(first, await record(first, "voz"));
        nav.onLine = true;
        const [one, two] = [await loadBoth(), await loadBoth()];
        for (const { outbox } of [one, two]) await vi.waitFor(() => expect(outbox.getPending()).toMatchObject([{ failure: { voice: true } }]));
        return { one, two, id };
      }
      /** Both open the draft with its voice. */
      async function twoForms() {
        const [first] = await twoTabs();
        await record(first, "voz");
        const open = async () => {
          const modules = await loadBoth();
          const opened = (await modules.capture.readDraft())!;
          modules.capture.draftRestored();
          await modules.capture.saveCapture({ note: opened.note, audio: opened.audio, seconds: opened.seconds });
          return { ...modules, opened };
        };
        return { one: await open(), two: await open() };
      }
      /** The screen brings back to the form what the server refused. */
      async function refused(modules: Modules, spoken: Parameters<typeof generate>[1]) {
        const { key, outcome } = await generate(modules, spoken);
        expect(outcome).toMatchObject({ type: "rejected", voice: true });
        await modules.outbox.discard(key);
      }

      it("from the notice: one goes on without the voice and then the other retries with it", async () => {
        const { one, two, id } = await twoNotices();
        expect((await one.outbox.deliverWithoutVoice(id)).type).toBe("ready");
        deaf = false;
        expect((await two.outbox.deliver(id)).type).toBe("ready");
        expect(made()).toEqual([text]);
      });

      it("from the notice: one retries with the voice and then the other goes on without it", async () => {
        const { one, two, id } = await twoNotices();
        deaf = false;
        await two.outbox.deliver(id);
        await one.outbox.deliverWithoutVoice(id);
        expect(made()).toEqual([whole]);
      });

      it("from the form: the voice is heard in one, and the other goes on without it", async () => {
        const { one, two } = await twoForms();
        await refused(one, one.opened);
        deaf = false;
        await generate(two, two.opened);
        expect((await generate(one, one.opened, true)).outcome.type).toBe("ready");
        expect(made()).toEqual([whole]);
      });

      it("also if the answer to the one with the voice was lost", async () => {
        const { one, two } = await twoForms();
        await refused(one, one.opened);
        deaf = false;
        const works = server.getMockImplementation()!;
        server.mockImplementationOnce(async (...request) => {
          await works(...request);
          throw new TypeError("Failed to fetch");
        });
        expect((await generate(two, two.opened)).outcome.type).toBe("offline");
        await generate(one, one.opened, true);
        expect(made()).toEqual([whole]);
      });

      it("also if one of them is refused while the other is still going up", async () => {
        const { one, two } = await twoForms();
        const works = server.getMockImplementation()!;
        let arrive = () => {};
        server.mockImplementationOnce(async (...request) => {
          await new Promise<void>((resolve) => (arrive = resolve));
          return works(...request);
        });
        // The one that is refused left first, and its answer comes with the other one on its way.
        const slow = generate(one, one.opened);
        let goOn = () => {};
        server.mockImplementationOnce(async (...request) => {
          await new Promise<void>((resolve) => (goOn = resolve));
          return works(...request);
        });
        const second = generate(two, two.opened);
        arrive();
        const { key: id } = await slow;
        await one.outbox.discard(id);
        deaf = false;
        goOn();
        await second;
        await generate(one, one.opened, true);
        expect(made()).toEqual([whole]);
      });

      /** The next request stays on its way until it is let go. */
      function held() {
        const works = server.getMockImplementation()!;
        let arrive = () => {};
        server.mockImplementationOnce(async (...request) => {
          await new Promise<void>((resolve) => (arrive = resolve));
          return works(...request);
        });
        return () => arrive();
      }

      it("from the form: the first to leave is heard after the other one was refused", async () => {
        const { one, two } = await twoForms();
        const arrive = held();
        const first = generate(one, one.opened);
        await vi.waitFor(() => expect(server).toHaveBeenCalledOnce());
        await refused(two, two.opened);
        deaf = false;
        arrive();
        expect((await first).outcome.type).toBe("ready");
        expect((await generate(two, two.opened, true)).outcome.type).toBe("ready");
        expect(made()).toEqual([whole]);
      });

      it("from the notice: the first to leave is heard after the other one was refused", async () => {
        const { one, two, id } = await twoNotices();
        server.mockClear();
        const arrive = held();
        const first = one.outbox.deliver(id);
        await vi.waitFor(() => expect(server).toHaveBeenCalledOnce());
        expect(await two.outbox.deliver(id)).toMatchObject({ type: "rejected", voice: true });
        deaf = false;
        arrive();
        expect((await first).type).toBe("ready");
        expect((await two.outbox.deliverWithoutVoice(id)).type).toBe("ready");
        expect(made()).toEqual([whole]);
      });

      it("brought back to the form after being refused without the voice, while the other tab is heard", async () => {
        const { one, two, id } = await twoNotices();
        server.mockResolvedValueOnce(answer(400, { error: "No alcanza." }));
        expect((await one.outbox.deliverWithoutVoice(id)).type).toBe("rejected");
        const [item] = one.outbox.getPending();
        one.capture.keepKey(item);
        await one.capture.saveCapture({ note: item.note, audio: item.audio, seconds: item.seconds });
        await one.outbox.discard(id);
        deaf = false;
        expect((await two.outbox.deliver(id)).type).toBe("ready");
        await generate(one, item, true);
        expect(made()).toEqual([whole]);
      });

      it("another recording over the same text, or other photos, is another quote", async () => {
        const [one, two] = await twoTabs();
        const [a, b] = [await record(one, "voz de una"), await record(two, "voz de otra")];
        await refused(one, a);
        await generate(one, a, true);
        deaf = false;
        await generate(two, b);
        expect(made()).toEqual([text, whole]);
        await generate(two, { ...b, photos: [photo] });
        expect(made()).toHaveLength(3);
      });
    });

    it("a shipment saved by an earlier version, without its own id, is sent and deleted from where it is", async () => {
      const { id, ...old } = { ...shipment("k1"), audio: recording("voz") };
      disk.set(`outbox/b1/${id}`, old);
      nav.onLine = false;
      const { outbox } = await loadBoth();
      expect(outbox.getPending()).toMatchObject([{ id: "k1", key: "k1", audio: old.audio }]);
      nav.onLine = true;
      server.mockResolvedValueOnce(ready("k1"));
      expect((await outbox.deliver("k1")).type).toBe("ready");
      expect([disk.size, outbox.getPending().length]).toEqual([0, 0]);
    });
  });

  it("what was deleted from the phone does not come back from memory", async () => {
    const { capture, outbox } = await loadBoth();
    await capture.saveCapture(captured);
    expect(capture.liveDraft()).toEqual({ draft: true, unsaved: false });
    const work = capture.currentWork();
    await outbox.eraseLocalWork();
    capture.forgetCapture();
    // What was still being prepared, like a photo, sees that its work is gone.
    expect(capture.currentWork()).not.toBe(work);
    expect(capture.liveDraft()).toEqual({ draft: false, unsaved: false });
    expect(capture.readCapture("b1")).toEqual(capture.EMPTY);
    expect(await capture.readDraft()).toBeNull();
  });

  it("a draft that could not be read is not overwritten or deleted when another job is sent, and comes back later", async () => {
    const first = await loadBoth();
    await first.capture.saveCapture(captured);
    const key = first.capture.keyOf(draft);

    const next = await loadBoth();
    unreadable = (p) => p.startsWith("draft/");
    await expect(next.capture.readDraft()).rejects.toThrow();

    // The read only failed once; the person captures and sends another job.
    unreadable = () => false;
    expect(await next.capture.saveCapture({ note: "Pintar la barda" })).toBe(false);
    expect(next.capture.liveDraft()).toEqual({ draft: true, unsaved: true });
    expect(disk.get("draft/b1/note")).toMatchObject({ value: captured.note });
    expect(disk.get("draft/b1/photos")).toMatchObject({ value: [photo] });

    server.mockResolvedValueOnce(ready("other"));
    await generate(next, { photos: [], audio: null, note: "Pintar la barda" });
    expect(disk.get("draft/b1/note")).toMatchObject({ value: captured.note });
    expect(disk.get("draft/b1/photos")).toMatchObject({ value: [photo] });

    // Reading again on the same load (or after reload) recovers the first draft with its key.
    const back = await next.capture.readDraft();
    expect(back).toMatchObject({ note: captured.note, photos: [photo] });
    expect(next.capture.keyOf(back!)).toBe(key);
  });

  it("a draft whose read has not answered yet is not overwritten or deleted if another job is sent first", async () => {
    await (await loadBoth()).capture.saveCapture(captured);

    const next = await loadBoth();
    let answerRead = () => {};
    held = new Promise((r) => (answerRead = r));
    const reading = next.capture.readDraft();

    expect(await next.capture.saveCapture({ note: "Pintar la barda" })).toBe(false);
    server.mockResolvedValueOnce(ready("other"));
    await generate(next, { photos: [], audio: null, note: "Pintar la barda" });

    answerRead();
    expect(await reading).toMatchObject({ note: captured.note, photos: [photo] });
    expect(disk.get("draft/b1/note")).toMatchObject({ value: captured.note });
    expect(disk.get("draft/b1/photos")).toMatchObject({ value: [photo] });
  });

  it("an unfinished note change survives sending another job while the draft could not be read", async () => {
    const first = await loadBoth();
    await first.capture.saveCapture(captured);
    const { noteUnfinished } = await import("@/components/new-quote/unfinished");
    noteUnfinished("b1", { note: "Impermeabilizar azotea y pretil" });

    const next = await loadBoth();
    unreadable = (p) => p.startsWith("draft/");
    await expect(next.capture.readDraft()).rejects.toThrow();

    unreadable = () => false;
    nav.onLine = false;
    await generate(next, { photos: [], audio: null, note: "Pintar la barda" });
    expect(await next.capture.readDraft()).toMatchObject({ note: "Impermeabilizar azotea y pretil", photos: [photo] });
  });

  it("detects when another tab deleted or replaced the draft on the phone, and lets a later save restore it", async () => {
    const tabB = await loadBoth();
    await tabB.capture.saveCapture(captured);
    expect(await tabB.capture.checkLiveDraft()).toEqual({ draft: true, unsaved: false, unread: false });

    // Tab A deletes the draft from the phone.
    const tabA = await loadBoth();
    const back = (await tabA.capture.readDraft())!;
    await tabA.capture.saveCapture({ photos: [{ file: back.photos[0], url: "blob:2" }], note: back.note });
    await tabA.capture.saveCapture(tabA.capture.EMPTY);
    expect([...disk.keys()]).toEqual([]);

    expect(await tabB.capture.checkLiveDraft()).toEqual({ draft: true, unsaved: true, unread: false });
    expect(tabB.capture.liveDraft()).toEqual({ draft: true, unsaved: true });

    // Returning to /nueva saves it back to the phone.
    expect(await tabB.capture.saveCapture({})).toBe(true);
    expect(await tabB.capture.checkLiveDraft()).toEqual({ draft: true, unsaved: false, unread: false });
    expect(disk.get("draft/b1/note")).toMatchObject({ value: captured.note });
    expect(disk.get("draft/b1/photos")).toMatchObject({ value: [photo] });

    // Another job in tab A is saved apart: the draft of tab B is still there.
    expect(await tabA.capture.saveCapture({ note: "Otro trabajo" })).toBe(true);
    expect(await tabB.capture.checkLiveDraft()).toEqual({ draft: true, unsaved: false, unread: false });
    expect([...disk].filter(([k]) => k.endsWith("/note")).map(([, r]) => (r as { value: string }).value)).toEqual([captured.note, "Otro trabajo"]);

    // If the phone fails to read during the check, it reports unread instead of claiming it is saved.
    expect(await tabB.capture.saveCapture({})).toBe(true);
    unreadable = (p) => p.startsWith("draft/");
    expect(await tabB.capture.checkLiveDraft()).toEqual({ draft: true, unsaved: false, unread: true });
  });

  it("saves what was captured during an empty initial read once it finishes, and keeps draftReadState reading until restored", async () => {
    const first = await loadBoth();
    let answerRead = () => {};
    held = new Promise((r) => (answerRead = r));
    const reading = first.capture.readDraft();
    expect(await first.capture.saveCapture({ note: "Pintar la sala" })).toBe(false);
    expect(disk.size).toBe(0);

    answerRead();
    expect(await reading).toBeNull();
    await vi.waitFor(() => expect(disk.get("draft/b1/note")).toMatchObject({ value: "Pintar la sala" }));
    expect(first.capture.draftReadState()).toBe("ok");

    // When a draft was found on disk, draftReadState does not report ok until the screen calls draftRestored().
    // Even if an unmounted handler called keepDraftUnread() first, draftRestored() clears it so edits save.
    const second = await loadBoth();
    expect(await second.capture.readDraft()).toMatchObject({ note: "Pintar la sala" });
    expect(second.capture.draftReadState()).toBe("reading");
    second.capture.keepDraftUnread();
    second.capture.draftRestored();
    expect(second.capture.draftReadState()).toBe("ok");
    expect(await second.capture.saveCapture({ note: "Pintar la sala grande" })).toBe(true);
    expect(disk.get("draft/b1/note")).toMatchObject({ value: "Pintar la sala grande" });
  });

  it("checkLiveDraft detects same-size media replacements and restores missing seconds and example metadata", async () => {
    const tabB = await loadBoth();
    const voiceA = new Blob(["uno"], { type: "audio/webm" });
    await tabB.capture.saveCapture({ audio: voiceA, seconds: 12, example: true });
    expect(await tabB.capture.checkLiveDraft()).toEqual({ draft: true, unsaved: false, unread: false });

    // Another tab replaces audio with a different recording of the same byte length and MIME type, and clears metadata.
    const tabA = await loadBoth();
    await tabA.capture.saveCapture({ audio: new Blob(["dos"], { type: "audio/webm" }), seconds: 0, example: false });
    disk.delete("draft/b1/seconds");
    disk.delete("draft/b1/example");

    expect(await tabB.capture.checkLiveDraft()).toEqual({ draft: true, unsaved: true, unread: false });
    expect(await tabB.capture.saveCapture({})).toBe(true);
    expect(disk.get("draft/b1/seconds")).toMatchObject({ value: 12 });
    expect(disk.get("draft/b1/example")).toMatchObject({ value: true });
    expect(await ((disk.get("draft/b1/audio") as { value: Blob }).value).text()).toBe("uno");
  });

  it("a deferred draft kept unread via keepDraftUnread survives saving and sending another job and comes back whole", async () => {
    const voiceA = new Blob(["voz-a"], { type: "audio/webm" });
    const voiceB = new Blob(["voz-b"], { type: "audio/webm" });
    const first = await loadBoth();
    await first.capture.saveCapture({ ...captured, audio: voiceA, seconds: 4 });
    const keyA = first.capture.keyOf({ ...draft, audio: voiceA });

    const next = await loadBoth();
    expect(await next.capture.readDraft()).toMatchObject({ note: captured.note, photos: [photo], seconds: 4 });
    next.capture.keepDraftUnread();
    expect(next.capture.draftReadState()).toBe("waiting");

    // Capturing and sending another job with voice must not overwrite or delete draft A.
    expect(await next.capture.saveCapture({ audio: voiceB, seconds: 1, note: "Pintar la barda" })).toBe(false);
    expect(next.capture.liveDraft()).toEqual({ draft: true, unsaved: true });
    expect(await ((disk.get("draft/b1/audio") as { value: Blob }).value).text()).toBe("voz-a");
    expect(disk.get("draft/b1/note")).toMatchObject({ value: captured.note });

    server.mockResolvedValueOnce(ready("other"));
    await generate(next, { photos: [], audio: voiceB, note: "Pintar la barda" });
    expect(await ((disk.get("draft/b1/audio") as { value: Blob }).value).text()).toBe("voz-a");
    expect(disk.get("draft/b1/note")).toMatchObject({ value: captured.note });
    expect(disk.get("draft/b1/photos")).toMatchObject({ value: [photo] });

    // Once the form is free, reading again recovers draft A whole with its original key.
    const back = await next.capture.readDraft();
    expect(back).toMatchObject({ note: captured.note, photos: [photo], seconds: 4 });
    expect(await back!.audio!.text()).toBe("voz-a");
    expect(next.capture.keyOf(back!)).toBe(keyA);
  });
});
