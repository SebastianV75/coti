import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const disk = new Map<string, unknown>();
let full = false;
vi.mock("@/lib/client/local-db", () => ({
  whenErased: vi.fn(),
  pageIsOld: false,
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

  describe("noted in localStorage, because the phone did not get to save it", () => {
    const notes = new Map<string, string>();
    const note = (user: string, by: string, text: string, more = {}) =>
      notes.set(`coti:unsaved/${user}/quote/q1/extra#${by}`, JSON.stringify({ savedAt: Date.now(), shape: 1, text, by, ...more }));
    beforeEach(() => {
      notes.clear();
      vi.stubGlobal("localStorage", {
        get length() {
          return notes.size;
        },
        key: (i: number) => [...notes.keys()][i] ?? null,
        getItem: (key: string) => notes.get(key) ?? null,
        setItem: (key: string, value: string) => void notes.set(key, value),
        removeItem: (key: string) => void notes.delete(key),
      });
    });
    afterEach(() => vi.unstubAllGlobals());
    const texts = async (user: string) => [...(await (await load()).readUnsaved(user)).values()];

    it("comes back only to whoever wrote it, and the phone saves it then", async () => {
      note("u1", "a", "Muro");
      note("u2", "b", "Barda");
      expect(await texts("u1")).toEqual(["Muro"]);
      await vi.waitFor(() => expect([...notes.keys()]).toEqual(["coti:unsaved/u2/quote/q1/extra#b"]));
      expect(await texts("u1")).toEqual(["Muro"]);
    });

    it("takes the place of the one it was written over, and of no other", async () => {
      disk.set("unsaved/u1/quote/q1/extra", { savedAt: Date.now() - 2000, shape: 1, text: "Muro" });
      disk.set("unsaved/u1/quote/q1/extra#1", { savedAt: Date.now() - 1000, shape: 1, text: "Barda" });
      note("u1", "a", "Muro con aplanado", { over: [{ savedAt: Date.now() - 2000, text: "Muro" }] });
      expect(await texts("u1")).toEqual(["Muro con aplanado", "Barda"]);
      await vi.waitFor(() => expect(notes.size).toBe(0));
      expect(await texts("u1")).toEqual(["Muro con aplanado", "Barda"]);
    });

    it("does not take the place of what another tab saved after it, even with the text it began with", async () => {
      note("u1", "a", "Muro con aplanado", { over: [{ savedAt: Date.now() - 2000, text: "Muro" }], savedAt: Date.now() - 1000 });
      disk.set("unsaved/u1/quote/q1/extra", { savedAt: Date.now(), shape: 1, text: "Muro", by: "b" });
      expect(await texts("u1")).toEqual(["Muro", "Muro con aplanado"]);
      await vi.waitFor(() => expect(notes.size).toBe(0));
      expect(await texts("u1")).toEqual(["Muro", "Muro con aplanado"]);
    });

    it("does not come back if it was sent", async () => {
      note("u1", "a", "Muro");
      await (await load()).forgetSaved("u1", "quote/q1/extra", "Muro");
      expect(notes.size).toBe(0);
    });

    it("deleting it on signing out leaves the ones of the others, and another tab does not note it again", async () => {
      await load();
      const other = await import("@/lib/client/unsaved-notes");
      note("u1", "a", "Muro");
      note("u2", "b", "Barda");
      const { eraseUnsaved } = await load();
      const mine = await import("@/lib/client/unsaved-notes");
      await eraseUnsaved("u1");
      const saved = { savedAt: Date.now(), shape: 1, text: "Muro", by: "a" };
      expect(other.note("u1", "quote/q1/extra", saved)).toBe(false);
      expect(JSON.stringify([...notes])).not.toMatch(/u1|Muro/);
      expect(await texts("u2")).toEqual(["Barda"]);
      // The session could not be closed: the one that deleted it goes on.
      expect(mine.note("u1", "quote/q1/extra", saved)).toBe(true);
    });

    it.each(["with space", "on a full phone"])("one that another tab was noting while they were deleted does not stay, %s", async (how) => {
      await load();
      const other = await import("@/lib/client/unsaved-notes");
      await load();
      const mine = await import("@/lib/client/unsaved-notes");
      note("u1", "b", "Barda");
      const saved = { savedAt: Date.now(), shape: 1, text: "Muro", by: "a" };
      const { setItem, removeItem } = localStorage;
      let marks = 0;
      if (how === "with space") {
        // All the deleting happens after the other tab checked and before it notes.
        localStorage.setItem = (key, value) => {
          localStorage.setItem = setItem;
          mine.eraseNotes("u1");
          setItem(key, value);
        };
        expect(other.note("u1", "quote/q1/extra", saved)).toBe(false);
      } else {
        // The mark only fits once there are notes deleted, and the other tab notes just before it.
        localStorage.setItem = (key, value) => {
          if (key === "coti:unsaved-erased" && marks++ === 0) throw new DOMException("No space", "QuotaExceededError");
          setItem(key, value);
        };
        localStorage.removeItem = (key) => {
          localStorage.removeItem = removeItem;
          removeItem(key);
          expect(other.note("u1", "quote/q1/extra", saved)).toBe(true);
        };
        mine.eraseNotes("u1");
        expect(marks).toBe(2);
      }
      expect([...notes.keys()]).toEqual(["coti:unsaved-erased"]);
    });
  });

  it("a full phone says so, and what it had stays", async () => {
    const { keepUnsaved, readUnsaved } = await load();
    await keepUnsaved("u1", "quote/q1", "Lore");
    full = true;
    await expect(keepUnsaved("u1", "quote/q1", "Lorena")).rejects.toThrow();
    expect((await readUnsaved("u1")).get("quote/q1")).toBe("Lore");
  });
});
