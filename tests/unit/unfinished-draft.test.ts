import { beforeEach, describe, expect, it, vi } from "vitest";
import { noteUnfinished, readFinished } from "@/components/new-quote/unfinished";

/** What IndexedDB has, with the mark of the last deletion, and whether this page has read that mark already. */
const disk = new Map<string, unknown>();
let mark: string | null;
let answered: boolean;
/** What happens between asking the phone and its answer. */
let meanwhile = () => {};
vi.mock("@/lib/client/local-db", () => ({
  pageMark: () => (answered ? mark : undefined),
  readAll: async (prefix: string) => {
    answered = true;
    const found = [...disk].filter(([k]) => k.startsWith(prefix)).map(([k, v]) => [k.slice(prefix.length), v]);
    meanwhile();
    return found;
  },
  change: async (prefix: string, to: (saved: [string, unknown][]) => [string, unknown][]) =>
    to([...disk].filter(([k]) => k.startsWith(prefix)).map(([k, v]) => [k.slice(prefix.length), v])).forEach(([k, v]) => (v === undefined ? disk.delete(prefix + k) : disk.set(prefix + k, v))),
}));

const local = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (k: string) => local.get(k) ?? null,
  setItem: (k: string, v: string) => local.set(k, v),
  removeItem: (k: string) => local.delete(k),
});

const has = (field: string, value: unknown, business = "b1") => disk.set(`draft/${business}/${field}`, { savedAt: 1, value, id: "old" });
const read = async (business = "b1") =>
  Object.fromEntries((await readFinished(business)).map(([key, record]) => [key, (record as { value: unknown }).value]));
const kept = (field: string, business = "b1") => (disk.get(`draft/${business}/${field}`) as { value: unknown } | undefined)?.value;

beforeEach(() => {
  disk.clear();
  local.clear();
  mark = "m1";
  answered = true;
  meanwhile = () => {};
});

describe("What the page left halfway in the draft", () => {
  it("is completed when it is read, is saved, and nothing is left waiting", async () => {
    has("note", "Barda");
    has("audio", new Blob(["voz"]));
    noteUnfinished("b1", { note: "Barda de Ofelia", audio: null });
    expect(await read()).toEqual({ "b1/note": "Barda de Ofelia" });
    await vi.waitFor(() => expect(local.size).toBe(0));
    expect([kept("note"), kept("audio")]).toEqual(["Barda de Ofelia", undefined]);
  });

  it("does not save what an open page notes in another slot meanwhile: that page will", async () => {
    const change = { id: "old", savedAt: 1, value: "Barda" };
    local.set("coti:unfinished-draft", JSON.stringify([{ business: "b1", page: "closed", slot: "", known: [], changes: { note: change } }]));
    meanwhile = () => void noteUnfinished("b1", { note: "Bajada" }, { slot: "s2", known: [], ids: { note: "new" }, key: undefined });
    expect(await read()).toEqual({ "b1/note": "Barda" });
    await vi.waitFor(() => expect(local.get("coti:unfinished-draft")).not.toContain("Barda"));
    expect([...disk.keys()]).toEqual(["draft/b1/note"]);
    expect(local.get("coti:unfinished-draft")).toContain("Bajada");
  });

  it("leaves nothing of a draft that was deleted whole", async () => {
    for (const [field, value] of [["note", "Barda"], ["seconds", 4], ["key", { key: "k1" }]] as const) has(field, value);
    has("note", "De otro negocio", "b2");
    noteUnfinished("b1", { note: "" });
    expect(Object.keys(await read())).toEqual(["b2/note"]);
    await vi.waitFor(() => expect([...disk.keys()]).toEqual(["draft/b2/note"]));
  });

  it("takes out only the removed photo, even if two are the same", async () => {
    const [a, b] = ["a.jpg", "b.jpg"].map((name) => new File([name], name, { lastModified: 1 }));
    has("photos", [a, a, b]);
    noteUnfinished("b1", { photos: [a, b] });
    expect((await read())["b1/photos"]).toEqual([a, b]);
  });

  it("does not touch a new recording that does get saved after deleting the previous one", async () => {
    noteUnfinished("b1", { audio: null });
    noteUnfinished("b1", { audio: new Blob(["otra"]) });
    const voice = new Blob(["otra"]);
    has("audio", voice);
    expect(await read()).toEqual({ "b1/audio": voice });
  });

  it("waits no longer once the phone answers, but a later change does", async () => {
    const first = noteUnfinished("b1", { note: "Bar" });
    const second = noteUnfinished("b1", { note: "Barda" });
    first();
    expect(await read()).toEqual({ "b1/note": "Barda" });
    second();
    expect(local.size).toBe(0);
  });

  it("an earlier save of the same words does not forget that they were written again", async () => {
    const as = (note: string) => ({ slot: "", known: ["n1", "n2"], ids: { note }, key: undefined });
    const first = noteUnfinished("b1", { note: "Barda" }, as("n1"));
    noteUnfinished("b1", { note: "" }, as("n2"));
    noteUnfinished("b1", { note: "Barda" }, as("n1"));
    first();
    expect(await read()).toMatchObject({ "b1/note": "Barda" });
  });

  it("does not replace what this page saves while the phone answers", async () => {
    has("note", "Barda");
    noteUnfinished("b1", { note: "" });
    meanwhile = () => {
      const answered = noteUnfinished("b1", { note: "Lo nuevo" });
      has("note", "Lo nuevo");
      answered();
    };
    expect(await read()).toEqual({});
    await Promise.resolve();
    expect(kept("note")).toBe("Lo nuevo");
  });

  it("never reaches another business, and what was deleted when signing out does not come back", async () => {
    noteUnfinished("b1", { note: "Reja de Celia" });
    expect(await read("b2")).toEqual({});
    expect(await read("b1")).toEqual({ "b1/note": "Reja de Celia" });
    disk.clear();
    noteUnfinished("b1", { note: "Reja de Celia" });
    mark = "m2";
    expect(await read("b1")).toEqual({});
    expect([disk.size, local.size]).toEqual([0, 0]);
  });

  it("keeps what was changed before the phone answered for the first time", async () => {
    answered = false;
    noteUnfinished("b1", { note: "Reja de Celia" });
    expect(await read()).toEqual({ "b1/note": "Reja de Celia" });
  });

  it("does not let a change made before that answer drop or bring back the ones already waiting", async () => {
    const photo = new File(["foto"], "a.jpg", { lastModified: 1 });
    has("photos", [photo]);
    noteUnfinished("b1", { photos: [] });
    answered = false;
    noteUnfinished("b1", { note: "Barda" });
    expect(await read()).toEqual({ "b1/note": "Barda" });

    disk.clear();
    local.clear();
    noteUnfinished("b1", { note: "Lo borrado" });
    mark = "m2";
    answered = false;
    noteUnfinished("b1", { seconds: 0 });
    expect(await read()).toEqual({});
  });

  it("drops what was noted before the first deletion on the phone", async () => {
    mark = null;
    noteUnfinished("b1", { note: "Lo borrado" });
    mark = "m1";
    expect(await read()).toEqual({});
    expect(local.size).toBe(0);
  });
});
