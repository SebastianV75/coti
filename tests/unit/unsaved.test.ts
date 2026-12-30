import { beforeEach, describe, expect, it, vi } from "vitest";

const disk = new Map<string, unknown>();
let full = false;
vi.mock("@/lib/client/local-db", () => ({
  whenErased: vi.fn(),
  pageIsOld: false,
  pageMark: () => null,
  erase: async (prefixes: string[]) => {
    for (const k of [...disk.keys()]) if (prefixes.some((p) => k.startsWith(p))) disk.delete(k);
  },
  write: async (entries: [string, unknown][]) => {
    if (full && entries.some(([, v]) => v !== undefined)) throw new DOMException("No space", "QuotaExceededError");
    for (const [k, v] of entries) if (v === undefined) disk.delete(k);
    else disk.set(k, v);
  },
  change: async (prefix: string, to: (saved: [string, unknown][]) => [string, unknown][]) => {
    for (const [k, v] of to([...disk].filter(([k]) => k.startsWith(prefix)).map(([k, v]) => [k.slice(prefix.length), v]))) {
      if (v === undefined) disk.delete(prefix + k);
      else disk.set(prefix + k, v);
    }
  },
  readAll: async (prefix: string) => [...disk].filter(([k]) => k.startsWith(prefix)).map(([k, v]) => [k.slice(prefix.length), v]),
}));

/** Another load of the page: only what was saved remains. */
async function load() {
  vi.resetModules();
  return import("@/lib/client/unsaved");
}

beforeEach(() => {
  disk.clear();
  full = false;
});

describe("what was typed and not saved", () => {
  it("comes back after closing the page, only to whoever wrote it", async () => {
    await (await load()).keepUnsaved("u1", "quote/q1", "Lorena");
    const { readUnsaved } = await load();
    expect([...(await readUnsaved("u1"))]).toEqual([["quote/q1", "Lorena"]]);
    expect((await readUnsaved("u2")).size).toBe(0);
    // Nor to one whose id starts the same.
    expect((await readUnsaved("u")).size).toBe(0);
  });

  it("does not come back once it is saved or discarded", async () => {
    const { keepUnsaved, readUnsaved } = await load();
    await keepUnsaved("u1", "quote/q1", "Lorena");
    await keepUnsaved("u1", "quote/q1", undefined);
    expect((await readUnsaved("u1")).size).toBe(0);
    expect(disk.size).toBe(0);
  });

  it("once saved, only that text is deleted and not what was written after it", async () => {
    const { forgetSaved, keepUnsaved, readUnsaved } = await load();
    await keepUnsaved("u1", "quote/q1/extra", "Contactos");
    await forgetSaved("u1", "quote/q1/extra", "Muro");
    expect((await readUnsaved("u1")).get("quote/q1/extra")).toBe("Contactos");
    // It may be apart, next to one that another tab left.
    disk.set("unsaved/u1/quote/q1/extra#1", { savedAt: Date.now(), shape: 1, text: "Contactos" });
    disk.set("unsaved/u1/quote/q1/extra#2", { savedAt: Date.now(), shape: 1, text: "Barda" });
    await forgetSaved("u1", "quote/q1/extra", "Contactos");
    expect([...disk.keys()]).toEqual(["unsaved/u1/quote/q1/extra#2"]);
  });

  it("deleting it on signing out leaves the work of the others, and what is on screen is not kept again", async () => {
    const { eraseUnsaved, keepUnsaved, readUnsaved, resumeUnsaved } = await load();
    await keepUnsaved("u1", "quote/q1", "Lorena");
    await keepUnsaved("u1", "onboarding", "Azoteas");
    await keepUnsaved("u2", "quote/q2", "Beatriz");
    await eraseUnsaved("u1");
    await keepUnsaved("u1", "onboarding", "Azoteas del Valle");
    expect([...disk.keys()]).toEqual(["unsaved/u2/quote/q2"]);
    // The session could not be closed: the person goes on.
    resumeUnsaved();
    await keepUnsaved("u1", "onboarding", "Azoteas del Valle");
    expect((await readUnsaved("u1")).get("onboarding")).toBe("Azoteas del Valle");
  });

  it("is not taken for the /nueva draft, nor deleted with it", async () => {
    await (await load()).keepUnsaved("b1", "quote/q1", "Lorena");
    const { readCapture, readDraft } = await import("@/components/new-quote/capture");
    const { localWork, openOutbox } = await import("@/lib/client/outbox");
    vi.stubGlobal("window", new EventTarget());
    vi.stubGlobal("document", new EventTarget());
    vi.stubGlobal("BroadcastChannel", undefined);
    await openOutbox("b1", vi.fn());
    readCapture("b1");
    expect(await readDraft()).toBeNull();
    expect((await localWork()).draft).toBe(false);
    expect(disk.size).toBe(1);
    vi.unstubAllGlobals();
  });

  it("what nobody came back for in 30 days is deleted, whoever's it is", async () => {
    const { readUnsaved } = await load();
    const day = 24 * 3600 * 1000;
    disk.set("unsaved/u2/quote/q2", { savedAt: Date.now() - 31 * day, shape: 1, text: "Beatriz" });
    disk.set("unsaved/u1/quote/q1", { savedAt: Date.now() - 29 * day, shape: 1, text: "Lorena" });
    expect((await readUnsaved("u1")).size).toBe(1);
    await vi.waitFor(() => expect([...disk.keys()]).toEqual(["unsaved/u1/quote/q1"]));
  });

  it("one kept by a version with another shape is not read", async () => {
    disk.set("unsaved/u1/quote/q1", { savedAt: Date.now(), shape: 0, text: "{}" });
    expect((await (await load()).readUnsaved("u1")).size).toBe(0);
  });

  it("one that cannot be read is deleted, and the others still come back", async () => {
    const { readUnsaved } = await load();
    disk.set("unsaved/u1/quote/q1", null);
    disk.set("unsaved/u1/quote/q2", { savedAt: Date.now(), shape: 1 });
    disk.set("unsaved/u1/quote/q3", { savedAt: Date.now(), shape: 1, text: "Lorena" });
    expect([...(await readUnsaved("u1"))]).toEqual([["quote/q3", "Lorena"]]);
    await vi.waitFor(() => expect([...disk.keys()]).toEqual(["unsaved/u1/quote/q3"]));
  });

  it("a full phone says so, and what it had stays", async () => {
    const { keepUnsaved, readUnsaved } = await load();
    await keepUnsaved("u1", "quote/q1", "Lore");
    full = true;
    await expect(keepUnsaved("u1", "quote/q1", "Lorena")).rejects.toThrow();
    expect((await readUnsaved("u1")).get("quote/q1")).toBe("Lore");
  });
});
