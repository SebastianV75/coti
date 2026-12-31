import { afterEach, describe, expect, it } from "vitest";
import { Browser, loadScreens, tokensIn } from "./capture-sequences/browser";
import { FakeBlob, FakeFile } from "./capture-sequences/storage";
import type { Route } from "./capture-sequences/page";

/*
 * A quote the server refused goes back to the form, on its own or with "Volver a editar", at once and whatever the phone
 * does. On the phone it stays as sent until one write saves what replaces it and deletes it: its photos are always there
 * once, wherever the page closes. What is corrected meanwhile is noted, so on opening Coti again it is in the form. What
 * was sent or thrown away does not come back once the phone answers. On the real screens, over the phone of the random
 * sequences. Each number is a phone that answers in other milliseconds.
 */

const PHONES = Array.from({ length: 8 }, (_, i) => i + 1);
const REFUSED = "No se pudo armar";

let browser: Browser;
afterEach(() => browser.end());

const page = (tab = 0) => browser.tabs[tab].page!;
const text = (tab = 0) => page(tab).document.body.textContent!;
const field = (tab = 0) => page(tab).document.querySelector<HTMLTextAreaElement>("#written-note")!;
const waiting = (tab = 0) => page(tab).document.querySelector('[aria-label="Cotizaciones por mandar"]')?.textContent ?? "";
const others = (tab = 0) => page(tab).document.querySelector('[aria-label="Otros borradores"]')?.textContent ?? "";
const photosOf = (tab = 0) => [...page(tab).document.querySelectorAll("li img")].map((img) => page(tab).blobs.get(img.getAttribute("src")!)?.content);

async function start(phone: number, computer = false) {
  const quiet = () => {};
  let voices = 0;
  browser = new Browser(await loadScreens(), !computer, phone, { changed: quiet, refused: quiet, closing: quiet, leaving: quiet, captured: () => `voz-0${++voices}`, note: quiet });
}
async function open(tab = 0, wait = 3000, route: Route = "/nueva") {
  browser.tabs[tab].open(route);
  for (let i = 0; i < 1000 && !page(tab).ready; i++) await browser.wait(5);
  await browser.wait(wait);
}
async function go(route: Route, wait = 1500) {
  page().push(route);
  await browser.wait(wait);
}
async function write(value: string, tab = 0, wait = 500) {
  const { HTMLTextAreaElement, Event: InPage } = page(tab).window;
  field(tab).dispatchEvent(new InPage("beforeinput", { bubbles: true }) as unknown as Event);
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(field(tab), value);
  field(tab).dispatchEvent(new InPage("input", { bubbles: true }) as unknown as Event);
  await browser.wait(wait);
}
const button = (name: string, tab = 0) => {
  const place = [...page(tab).document.querySelectorAll('[role="alertdialog"]')].at(-1) ?? page(tab).document;
  return [...place.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") ?? b.textContent)?.includes(name));
};
async function tap(name: string, wait = 1000, tab = 0) {
  const target = button(name, tab);
  if (!target) throw new Error(`There is no button “${name}”`);
  target.click();
  await browser.wait(wait);
}
async function photos(count: number, wait = 3000) {
  const input = page().document.querySelector<HTMLInputElement>('input[type="file"][multiple]')!;
  const files = Array.from({ length: count }, (_, i) => new FakeFile([`foto-0${i + 1}`], `IMG_${i + 1}.jpg`, { type: "image/jpeg", weight: 90_000, lastModified: 1 }));
  Object.defineProperty(input, "files", { value: files, configurable: true });
  input.dispatchEvent(new (page().window.Event)("change", { bubbles: true }) as unknown as Event);
  Reflect.deleteProperty(input, "files");
  await browser.wait(wait);
}
/** Waits until `done`, a millisecond at a time. */
async function until(done: () => boolean) {
  for (let i = 0; i < 60_000 && !done(); i++) await browser.wait(1);
  expect(done()).toBe(true);
}
/** From here on the phone does not save anything under those keys, though it deletes and reads. */
function doesNotSave(...prefixes: string[]) {
  browser.disk.fits = (changes) => ![...changes].some(([key, value]) => value !== undefined && prefixes.some((prefix) => key.startsWith(prefix)));
}
/** Where the phone has the photo. */
const places = () => [...browser.disk.records].filter(([, record]) => tokensIn(record).has("foto-01")).map(([key]) => key.split("/")[0]);
const saved = (prefix: string) => JSON.stringify([...browser.disk.records].filter(([key]) => key.startsWith(prefix)).map(([, record]) => record));
const seedDraft = (note: string, voice?: string) => {
  const savedAt = browser.clock.now - 60_000;
  browser.disk.records.set("draft/b1/note", { savedAt, value: note, id: "old-note" });
  if (!voice) return;
  browser.disk.records.set("draft/b1/audio", { savedAt, value: new FakeBlob([voice], { type: "audio/webm", weight: 30_000 }), id: "old-voice" });
  browser.disk.records.set("draft/b1/seconds", { savedAt, value: 4, id: "old-seconds" });
};
/** Everything works again and Coti is opened later, by itself. */
async function later(answer: typeof browser.network.answer = "works") {
  for (const tab of browser.tabs) tab.page?.close();
  Reflect.deleteProperty(browser.disk, "fits");
  browser.disk.slow = false;
  browser.disk.answers = true;
  browser.disk.free();
  browser.disk.resume();
  browser.network.answer = answer;
  await open(0, 12_000);
}
/** A quote that the server refused after leaving the screen: it waits in its notice. */
async function refusedOutside(note: string) {
  await photos(1);
  await write(note);
  browser.network.answer = 400;
  await tap("Generar cotización", 0);
  await go("/", 15_000);
  await go("/nueva");
  expect(waiting()).toContain(REFUSED);
}

/** What is in the form. */
const form = () => [field().value, ...photosOf()];
const UNSAVED = "No cierres Coti hasta generar";
/** The two ways back to the form. `meanwhile` happens to the phone right before it. */
const WAYS: [string, (meanwhile: () => void) => Promise<void>][] = [
  ["after the refusal", async (meanwhile) => {
    await photos(1);
    await write("Pintar la barda");
    browser.network.answer = 400;
    await tap("Generar cotización", 0);
    await until(() => places().join() === "outbox");
    meanwhile();
    await until(() => browser.network.flights.length === 0);
    await browser.wait(5);
  }],
  ["after “Volver a editar”", async (meanwhile) => {
    await refusedOutside("Pintar la barda");
    meanwhile();
    await tap("Volver a editar", 5);
  }],
];
const TROUBLES: [string, () => void][] = [
  ["does not open", () => browser.disk.stop()],
  ["opens and does not answer", () => browser.disk.hang()],
  ["is full", () => browser.disk.fill(100, true)],
];
const empty = async () => {
  await write("", 0, 0);
  await tap("Quitar foto", 10);
};

/** Corrected and closed before the phone saves it: the text is noted at once, so it is in the form, and the quote stays as sent, with its photos. */
const expectBoth = (note: string, phone: string) => {
  expect(form(), phone).toEqual([note]);
  expect(others(), phone).toBe("");
  expect(waiting(), phone).toContain(REFUSED);
  expect(waiting(), phone).toContain("“Pintar la barda”");
  expect(places(), phone).toEqual(["outbox"]);
};

describe.each(TROUBLES)("the phone’s database %s", (name, trouble) => {
  describe.each(WAYS)("%s", (_, back) => {
    const each = async (then: (phone: string) => Promise<void>) => {
      for (const phone of PHONES) {
        await start(phone);
        await open();
        await back(trouble);
        expect(form(), `phone ${phone}, at once`).toEqual(["Pintar la barda", "foto-01"]);
        expect(waiting(), `phone ${phone}, at once`).toBe("");
        await then(`phone ${phone}`);
        await browser.end();
      }
    };

    it("it is in the form at once, which says that it is not saved, and only there after leaving and coming back", async () => {
      await each(async (phone) => {
        await browser.wait(4000);
        expect(text(), phone).toContain(UNSAVED);
        await go("/", 5000);
        await go("/nueva", 5000);
        expect(form(), phone).toEqual(["Pintar la barda", "foto-01"]);
        expect(waiting() + others(), phone).toBe("");
        expect(text(), phone).toContain(UNSAVED);
        expect(places(), phone).toEqual(["outbox"]);
      });
    }, 60_000);

    it("corrected and sent, it is that quote", async () => {
      await each(async (phone) => {
        browser.network.answer = "works";
        await write("Pintar la barda de azul");
        await tap("Generar cotización", 15_000);
        expect(browser.server.quotes.map((q) => q.note), phone).toEqual(["Pintar la barda de azul"]);
      });
    }, 60_000);

    // One that does not open or is full answers that it could not save: the form says so, and what is noted is forgotten.
    const noted = name === "opens and does not answer";
    it(`closing Coti without having saved it leaves it as it was sent${noted ? ", and what was corrected in the form" : ""}`, async () => {
      await each(async (phone) => {
        await write("Pintar la barda de azul", 0, 5000);
        expect(text(), phone).toContain(UNSAVED);
        await later();
        expect(browser.server.quotes, phone).toEqual([]);
        if (noted) return expectBoth("Pintar la barda de azul", phone);
        expect(waiting(), phone).toContain(REFUSED);
        expect(waiting(), phone).toContain("“Pintar la barda”");
        expect(field().value + photosOf().join() + others(), phone).toBe("");
      });
    }, 60_000);

    it("once the phone works again, what is written next is saved in its place, and nothing says that it is not", async () => {
      await each(async (phone) => {
        await browser.wait(5000);
        browser.disk.free();
        browser.disk.answers = true;
        browser.disk.resume();
        await write("Pintar la barda de azul", 0, 5000);
        expect(text(), phone).not.toContain(UNSAVED);
        expect(places(), phone).toEqual(["draft"]);
        await later();
        expect(form(), phone).toEqual(["Pintar la barda de azul", "foto-01"]);
        expect(waiting() + others(), phone).toBe("");
      });
    }, 60_000);
  });
});

describe.each(WAYS)("%s, the phone answers late", (_, back) => {
  it.each<[string, () => Promise<void>, string[], string[]]>([
    ["it was corrected and sent", async () => {
      browser.network.answer = "works";
      await write("Pintar la barda de azul");
      await tap("Generar cotización", 15_000);
    }, [""], ["Pintar la barda de azul"]],
    ["it was sent again as it was", async () => {
      browser.network.answer = "works";
      await tap("Generar cotización", 15_000);
    }, [""], ["Pintar la barda"]],
    ["it was corrected, refused again and emptied", async () => {
      browser.network.answer = 400;
      await write("Pintar la barda de azul");
      await tap("Generar cotización", 15_000);
      expect(form()).toEqual(["Pintar la barda de azul", "foto-01"]);
      await empty();
    }, [""], []],
    ["it was emptied", empty, [""], []],
    ["it was emptied and another job was started", async () => {
      await empty();
      await write("Azotea");
    }, ["Azotea"], []],
    ["it was corrected", () => write("Pintar la barda de azul"), ["Pintar la barda de azul", "foto-01"], []],
    ["the screen was left", () => go("/", 5000), ["Pintar la barda", "foto-01"], []],
    ["the screen was left and opened again, and it was corrected", async () => {
      await go("/", 3000);
      await go("/nueva", 3000);
      await write("Pintar la barda de azul");
    }, ["Pintar la barda de azul", "foto-01"], []],
  ])("once %s: that is what stays", async (_, then, left, quotes) => {
    for (const phone of PHONES) {
      await start(phone);
      await open();
      await back(() => browser.disk.hang());
      await then();
      browser.disk.resume();
      await browser.wait(5000);
      expect(places(), `phone ${phone}`).toEqual(left.length > 1 ? ["draft"] : []);
      await later();
      expect(form(), `phone ${phone}`).toEqual(left);
      expect(waiting() + others(), `phone ${phone}`).toBe("");
      expect(browser.server.quotes.map((q) => q.note), `phone ${phone}`).toEqual(quotes);
      await browser.end();
    }
  }, 60_000);
});

describe.each(WAYS)("%s, corrected and closed before the phone saves it", (_, back) => {
  const SPEEDS: [string, () => void, number][] = [
    ["at once, on a usual phone", () => {}, 0],
    ["500 ms later, on a slow one", () => void (browser.disk.slow = true), 500],
    ["5 s later, on one that does not answer", () => browser.disk.hang(), 5000],
  ];
  /** Nothing written is lost, whatever the phone had saved by then: the last note is in the form, and the photo is somewhere, once. */
  const expectNothingLost = (note: string, phone: string) => {
    if (places().join() === "outbox") return expectBoth(note, phone);
    expect(form(), phone).toEqual([note, "foto-01"]);
    expect(places(), phone).toEqual(["draft"]);
    expect(waiting() + others(), phone).toBe("");
  };

  it.each(SPEEDS)("%s: what was corrected is in the form", async (_, phoneIs, ms) => {
    for (const phone of PHONES) {
      await start(phone);
      await open();
      await back(phoneIs);
      await write("Pintar la barda de azul", 0, ms);
      await later(400);
      expectNothingLost("Pintar la barda de azul", `phone ${phone}`);
      await browser.end();
    }
  }, 60_000);

  it.each(SPEEDS)("%s, while still typing: the last word is in the form", async (_, phoneIs) => {
    for (const phone of PHONES) {
      await start(phone);
      await open();
      await back(phoneIs);
      let note = "Pintar la barda";
      for (const letter of " de azul") await write((note += letter), 0, 60);
      await later(400);
      expectNothingLost("Pintar la barda de azul", `phone ${phone}`);
      await browser.end();
    }
  }, 60_000);

  // What is noted must be forgotten too, not only what the phone's database has.
  it.each<[string, () => Promise<void>, string[], string[]]>([
    ["sent", async () => {
      browser.network.answer = "works";
      await tap("Generar cotización", 15_000);
    }, [""], ["Pintar la barda de azul"]],
    ["emptied", empty, [""], []],
    ["emptied and another job started", async () => {
      await empty();
      await write("Azotea", 0, 0);
    }, ["Azotea"], []],
  ])("%s, and the phone finishes after it: what was noted does not come back", async (_, then, left, quotes) => {
    for (const slow of [false, true]) {
      for (const phone of PHONES) {
        await start(phone);
        await open();
        await back(() => (slow ? void (browser.disk.slow = true) : browser.disk.hang()));
        await write("Pintar la barda de azul", 0, 20);
        await then();
        browser.disk.resume();
        await browser.wait(15_000);
        expect(browser.disk.local.get("coti:unfinished-draft"), `phone ${phone}`).toBeUndefined();
        await later();
        expect(form(), `phone ${phone}`).toEqual(left);
        expect(waiting() + others(), `phone ${phone}`).toBe("");
        expect(browser.server.quotes.map((q) => q.note), `phone ${phone}`).toEqual(quotes);
        await browser.end();
      }
    }
  }, 60_000);

  it("saved late and changed after it: the earlier text does not come back", async () => {
    for (const phone of PHONES) {
      await start(phone);
      await open();
      await back(() => browser.disk.hang());
      await write("Pintar la barda de azul");
      browser.disk.resume();
      await write("Pintar la barda de verde", 0, 5000);
      expect(browser.disk.local.get("coti:unfinished-draft"), `phone ${phone}`).toBeUndefined();
      await later();
      expect(form(), `phone ${phone}`).toEqual(["Pintar la barda de verde", "foto-01"]);
      expect(waiting() + others(), `phone ${phone}`).toBe("");
      await browser.end();
    }
  }, 60_000);

  it("emptied on a phone that never answers: once closed, what was corrected does not come back to the form", async () => {
    for (const phone of PHONES) {
      await start(phone);
      await open();
      await back(() => browser.disk.hang());
      await write("Pintar la barda de azul");
      await empty();
      await later(400);
      expect(field().value + others(), `phone ${phone}`).toBe("");
      await browser.end();
    }
  }, 60_000);

  it("signing out before the phone saves it deletes what was noted too", async () => {
    for (const phone of PHONES) {
      await start(phone);
      await open();
      await back(() => browser.disk.hang());
      await write("Pintar la barda de azul");
      await go("/negocio");
      await tap("Cerrar sesión", 2000);
      browser.disk.resume();
      await browser.wait(5000);
      browser.network.answer = "works";
      await tap("Borrar y cerrar sesión", 8000);
      expect(browser.disk.local.get("coti:unfinished-draft"), `phone ${phone}`).toBeUndefined();
      await later();
      expect(waiting() + others() + field().value, `phone ${phone}`).toBe("");
      await browser.end();
    }
  }, 60_000);

  it("with another tab open, what one noted and sent does not come back in either", async () => {
    for (const phone of PHONES) {
      await start(phone, true);
      await open();
      await back(() => browser.disk.hang());
      await write("Pintar la barda de azul");
      browser.disk.resume();
      await open(1);
      browser.network.answer = "works";
      await tap("Generar cotización", 15_000);
      page().close();
      await browser.wait(1000);
      page(1).close();
      await later();
      expect(waiting() + others() + field().value, `phone ${phone}`).toBe("");
      expect(browser.server.quotes.map((q) => q.note), `phone ${phone}`).toEqual(["Pintar la barda de azul"]);
      await browser.end();
    }
  }, 60_000);
});

describe.each([400, 500] as const)("refused with a %i while the phone’s database fails, corrected and sent", (status) => {
  it.each(TROUBLES)("one that %s: on opening Coti the refused one is not sent on its own", async (_, trouble) => {
    for (const phone of PHONES) {
      await start(phone);
      await open();
      await photos(1);
      await write("Pintar la barda");
      browser.network.answer = status;
      await tap("Generar cotización", 0);
      await until(() => places().join() === "outbox");
      trouble();
      await until(() => browser.network.flights.length === 0);
      await browser.wait(5);
      expect(form(), `phone ${phone}`).toEqual(["Pintar la barda", "foto-01"]);
      browser.network.answer = "works";
      await write("Pintar la barda de azul");
      await tap("Generar cotización", 15_000);
      await later();
      await browser.wait(300_000);
      expect(browser.server.quotes.map((q) => q.note), `phone ${phone}`).toEqual(["Pintar la barda de azul"]);
      if (places().length > 0) expect(waiting(), `phone ${phone}`).toContain(REFUSED);
      expect([...browser.disk.local.keys()].filter((key) => key.startsWith("coti:refused/")), `phone ${phone}`).toEqual([]);
      await browser.end();
    }
  }, 60_000);
});

describe("closing Coti while it goes back to the form", () => {
  it.each([
    ["after the refusal", async () => {
      await photos(1);
      await write("Pintar la barda");
      browser.network.answer = 400;
      await tap("Generar cotización", 0);
      browser.disk.slow = true;
      await until(() => browser.network.flights.length === 0);
    }],
    ["after “Volver a editar”", async () => {
      await refusedOutside("Pintar la barda");
      browser.disk.slow = true;
      await tap("Volver a editar", 0);
    }],
  ])("%s: the phone always has it, and only once", async (_, back) => {
    const found = new Set<string>();
    for (const phone of [1, 2]) {
      for (let ms = 0; ms <= 1500; ms += 60) {
        await start(phone);
        await open();
        await back();
        await browser.wait(ms);
        page().close();
        const [place, ...more] = places();
        expect(place, `phone ${phone}, closed ${ms} ms later`).toBeDefined();
        expect(more, `phone ${phone}, closed ${ms} ms later`).toEqual([]);
        found.add(place);
        await browser.end();
      }
    }
    expect([...found].sort(), "closed before and after it").toEqual(["draft", "outbox"]);
  }, 60_000);
});

describe("another tab changed the draft it came from", () => {
  async function refusedInOne(before = () => {}) {
    seedDraft("Piso de Irma");
    await open(0);
    await open(1);
    await write("Barda de Rosa", 1);
    before();
    browser.network.answer = 400;
    await tap("Generar cotización", 15_000);
    expect(field().value).toBe("Piso de Irma");
    browser.network.answer = "works";
  }

  it.each([
    ["corrected and sent", async () => {
      await write("Piso de Irma y zoclo");
      await tap("Generar cotización", 15_000);
    }],
    ["thrown away", async () => {
      await tap("Empezar de cero");
      await tap("Empezar de cero");
    }],
  ])("once %s, the refused one does not come back", async (_, end) => {
    for (const phone of PHONES) {
      await start(phone);
      await refusedInOne();
      await end();
      await later();
      expect(waiting(), `phone ${phone}`).toBe("");
      expect(field().value + others(), `phone ${phone}`).toContain("Barda de Rosa");
      expect(field().value + others(), `phone ${phone}`).not.toContain("Irma");
      expect(browser.server.quotes.filter((q) => q.note === "Piso de Irma")).toEqual([]);
      await browser.end();
    }
  }, 60_000);

  it("if the phone did not save it as sent, closing Coti does not lose it", async () => {
    for (const phone of PHONES) {
      await start(phone);
      await refusedInOne(() => doesNotSave("outbox/"));
      expect(saved("draft/"), `phone ${phone}`).toContain("Piso de Irma");
      await later();
      expect(field().value + others(), `phone ${phone}`).toContain("Piso de Irma");
      expect(field().value + others(), `phone ${phone}`).toContain("Barda de Rosa");
      await browser.end();
    }
  }, 60_000);
});

describe("the draft the phone had is not in the form yet", () => {
  const VOICE = "Grabar nota de voz";
  /** Another job starts while the phone reads: the saved draft waits for the form, or could not be read. */
  async function another(how: "waits" | "failed") {
    seedDraft("Piso de Irma", "voz-90");
    if (how === "failed") browser.disk.stop();
    else browser.disk.slow = true;
    await open(0, how === "failed" ? 5000 : 1);
    browser.disk.answers = true;
    if (how === "waits") {
      await tap(VOICE, 4000);
      browser.disk.slow = false;
      await tap("Terminar grabación");
    }
    await write("Barda de Rosa");
    browser.network.answer = 400;
    await tap("Generar cotización", 15_000);
    expect(field().value).toBe("Barda de Rosa");
    browser.network.answer = "works";
  }

  describe.each(["waits", "failed"] as const)("it %s", (how) => {
    it("the refused one is saved, and once corrected and sent it does not come back", async () => {
      for (const phone of PHONES) {
        await start(phone);
        await another(how);
        expect(text(), `phone ${phone}`).not.toContain("no se guarda si cierras Coti");
        expect(saved("draft/"), `phone ${phone}`).toContain("Barda de Rosa");
        expect(saved("outbox/"), `phone ${phone}`).toBe("[]");
        await write("Barda de Rosa y portón");
        await tap("Generar cotización", 15_000);
        await later();
        expect(waiting(), `phone ${phone}`).toBe("");
        expect(field().value + others(), `phone ${phone}`).toBe("Piso de Irma");
        expect(browser.server.quotes.map((q) => q.note)).toEqual(["Barda de Rosa y portón"]);
        await browser.end();
      }
    }, 60_000);
  });

  it("still being read: the refused one stays in the form, and the other does not mix with it", async () => {
    for (const phone of PHONES) {
      await start(phone);
      seedDraft("Piso de Irma");
      // It opens its database at once and takes 20 s to read.
      const { disk } = browser;
      const usual = disk.delay;
      disk.delay = () => ((disk as unknown as { connections: unknown[] }).connections.length > 0 ? 20_000 : 1);
      await open(0, 1);
      await write("Barda de Rosa");
      browser.network.answer = 400;
      await tap("Generar cotización", 12_000);
      expect(field().value, `phone ${phone}`).toBe("Barda de Rosa");
      expect(waiting(), `phone ${phone}`).toBe("");
      disk.delay = usual;
      await browser.wait(200_000);
      expect(field().value, `phone ${phone}`).toBe("Barda de Rosa");
      expect(others(), `phone ${phone}`).toContain("Piso de Irma");
      expect(waiting(), `phone ${phone}`).toBe("");
      await later();
      expect(field().value + others(), `phone ${phone}`).toContain("Barda de Rosa");
      expect(field().value + others(), `phone ${phone}`).toContain("Piso de Irma");
      await browser.end();
    }
  }, 60_000);

  it("the read fails after the refused one took the form: what is written is saved all the same", async () => {
    for (const phone of PHONES) {
      await start(phone);
      seedDraft("Piso de Irma");
      const { disk } = browser;
      const usual = disk.delay;
      disk.delay = () => ((disk as unknown as { connections: unknown[] }).connections.length > 0 ? 20_000 : 1);
      await open(0, 1);
      await write("Barda de Rosa");
      browser.network.answer = 400;
      await tap("Generar cotización", 12_000);
      expect(form(), `phone ${phone}`).toEqual(["Barda de Rosa"]);
      // The phone cuts what it had under way, and works from then on.
      disk.stop();
      await browser.wait(30_000);
      disk.answers = true;
      disk.delay = usual;
      disk.free();
      await write("Barda de Rosa y portón", 0, 5000);
      expect(text(), `phone ${phone}`).not.toContain(UNSAVED);
      expect(saved("draft/"), `phone ${phone}`).toContain("Barda de Rosa y portón");
      await later();
      expect(field().value + others(), `phone ${phone}`).toContain("Barda de Rosa y portón");
      expect(field().value + others(), `phone ${phone}`).toContain("Piso de Irma");
      expect(waiting(), `phone ${phone}`).toBe("");
      await browser.end();
    }
  }, 60_000);
});

describe("a phone that does not let it be saved", () => {
  it("neither as sent nor as a draft: it goes to the form, which says not to close Coti", async () => {
    for (const phone of PHONES) {
      await start(phone);
      await open();
      doesNotSave("draft/", "outbox/");
      await refusedOutside("Pintar la barda");
      expect(waiting()).toContain("no cierres Coti.");
      await tap("Volver a editar");
      expect(waiting(), `phone ${phone}`).toBe("");
      expect([field().value, ...photosOf()]).toEqual(["Pintar la barda", "foto-01"]);
      expect(text()).toContain("No cierres Coti hasta generar");

      // Corrected and sent, nothing of it comes back.
      browser.network.answer = "works";
      await write("Pintar la barda de azul");
      await tap("Generar cotización", 15_000);
      await later();
      expect(waiting() + others() + field().value, `phone ${phone}`).toBe("");
      expect(browser.server.quotes.map((q) => q.note)).toEqual(["Pintar la barda de azul"]);
      await browser.end();
    }
  }, 60_000);

  it("the next job does not leave behind the draft of one that was not saved as sent", async () => {
    for (const phone of PHONES) {
      await start(phone);
      await open();
      doesNotSave("outbox/");
      await refusedOutside("Pintar la barda");
      Reflect.deleteProperty(browser.disk, "fits");
      // Another job takes the form, and leaves it.
      await write("Azotea");
      await write("");
      await tap("Volver a editar");
      await write("Pintar la barda de azul");
      browser.network.answer = "works";
      await tap("Generar cotización", 15_000);
      await later();
      expect(waiting() + others() + field().value, `phone ${phone}`).toBe("");
      expect(browser.server.quotes.map((q) => q.note)).toEqual(["Pintar la barda de azul"]);
      await browser.end();
    }
  }, 60_000);
});

describe("“Volver a editar” on a slow phone", () => {
  it("changed before the phone answers: what is saved is the last", async () => {
    for (const phone of PHONES) {
      await start(phone);
      await open();
      await refusedOutside("Pintar la barda");
      browser.disk.slow = true;
      await tap("Volver a editar", 0);
      await write("Azotea", 0, 5000);
      expect(form(), `phone ${phone}`).toEqual(["Azotea", "foto-01"]);
      expect(waiting() + others(), `phone ${phone}`).toBe("");
      await later();
      expect(form(), `phone ${phone}`).toEqual(["Azotea", "foto-01"]);
      expect(waiting() + others(), `phone ${phone}`).toBe("");
      await browser.end();
    }
  }, 60_000);

  it("sent again before the phone answers, it is one quote and nothing comes back", async () => {
    for (const phone of PHONES) {
      await start(phone);
      await open();
      await refusedOutside("Pintar la barda");
      browser.network.answer = "works";
      browser.disk.slow = true;
      await tap("Volver a editar", 0);
      await until(() => field().value !== "");
      await tap("Generar cotización", 20_000);
      expect(places(), `phone ${phone}`).toEqual([]);
      await later();
      expect(waiting() + others() + field().value, `phone ${phone}`).toBe("");
      expect(browser.server.quotes).toHaveLength(1);
      await browser.end();
    }
  }, 60_000);

  it.each([
    ["before the phone answers", async () => {
      await empty();
      await browser.wait(5000);
    }],
    // What is noted at once is enough: the phone no longer has it as sent.
    ["once it is saved, and Coti is closed right away", async () => {
      await until(() => places().join() === "draft");
      await browser.wait(300);
      await empty();
    }],
  ])("emptied %s, nothing comes back", async (_, then) => {
    for (const phone of PHONES) {
      await start(phone);
      await open();
      await refusedOutside("Pintar la barda");
      browser.disk.slow = true;
      await tap("Volver a editar", 5);
      await then();
      page().close();
      await later();
      expect(waiting() + others() + form().join(""), `phone ${phone}`).toBe("");
      await browser.end();
    }
  }, 60_000);
});

describe("leaving the screen before the phone answers", () => {
  it.each([
    ["after the refusal", async () => {
      await photos(1);
      await write("Pintar la barda");
      browser.network.answer = 400;
      await tap("Generar cotización", 0);
      browser.disk.slow = true;
      await until(() => browser.network.flights.length === 0);
      await browser.wait(5);
    }],
    ["after “Volver a editar”", async () => {
      await refusedOutside("Pintar la barda");
      browser.disk.slow = true;
      await tap("Volver a editar", 0);
    }],
  ])("%s: on coming back it is in the form, and corrected it is one quote", async (_, back) => {
    for (const phone of PHONES) {
      await start(phone);
      await open();
      await back();
      await go("/", 5000);
      browser.disk.slow = false;
      await go("/nueva", 3000);
      expect([field().value, ...photosOf()], `phone ${phone}`).toEqual(["Pintar la barda", "foto-01"]);
      expect(waiting() + others(), `phone ${phone}`).toBe("");
      expect(places(), `phone ${phone}`).toEqual(["draft"]);

      browser.network.answer = "works";
      await write("Pintar la barda de azul");
      await tap("Generar cotización", 15_000);
      await later();
      expect(waiting() + others() + field().value, `phone ${phone}`).toBe("");
      expect(browser.server.quotes.map((q) => q.note)).toEqual(["Pintar la barda de azul"]);
      await browser.end();
    }
  }, 60_000);
});

it("the other tab has the same quote, with the voice this one went on without: it is one quote", async () => {
  for (const phone of PHONES) {
    await start(phone);
    seedDraft("Piso de Irma", "voz-90");
    await open(0);
    await open(1);
    browser.network.answer = "voice";
    await tap("Generar cotización", 15_000, 1);
    await tap("Generar cotización", 15_000);
    browser.network.answer = 400;
    await tap("Seguir sin la nota de voz", 15_000);
    expect(field().value, `phone ${phone}`).toBe("Piso de Irma");
    browser.network.answer = "works";
    await tap("Generar cotización", 15_000);
    await tap("Generar cotización", 15_000, 1);
    expect(browser.server.quotes, `phone ${phone}`).toHaveLength(1);
    await later();
    expect(waiting() + others() + field().value, `phone ${phone}`).toBe("");
    await browser.end();
  }
}, 60_000);

describe("signing out", () => {
  const left = () => [...browser.disk.records.keys()].filter((key) => key !== "erased");

  it.each([
    ["once it is back in the form", async () => void (await tap("Volver a editar", 3000))],
    ["while it goes back", async () => {
      browser.disk.slow = true;
      await tap("Volver a editar", 5);
    }],
    ["while the phone does not answer", async () => {
      browser.disk.hang();
      await tap("Volver a editar", 3000);
      await write("Pintar la barda de azul");
      await go("/negocio");
      await tap("Cerrar sesión", 2000);
      browser.disk.resume();
    }],
    ["on a full phone", async () => {
      browser.disk.fill(100, true);
      await tap("Volver a editar", 3000);
    }],
  ])("%s, it asks and deletes everything", async (_, back) => {
    for (const phone of PHONES) {
      await start(phone);
      await open();
      await refusedOutside("Pintar la barda");
      await back();
      await go("/negocio", 700);
      if (button("Borrar y cerrar sesión")) await browser.wait(3000);
      else await tap("Cerrar sesión", 5000);
      expect(text(), `phone ${phone}`).toContain("Tienes trabajo sin terminar");
      browser.network.answer = "works";
      await tap("Borrar y cerrar sesión", 8000);
      expect(left(), `phone ${phone}`).toEqual([]);
      await later();
      expect(waiting() + others() + field().value, `phone ${phone}`).toBe("");
      await browser.end();
    }
  }, 60_000);

  it("without the voice, when another tab went on with that quote first, it asks and deletes the recording too", async () => {
    for (const phone of PHONES) {
      await start(phone);
      seedDraft("Piso de Irma", "voz-90");
      await open(0);
      await open(1);
      // One tab leaves it waiting on the phone without its voice, and closes.
      browser.network.answer = "voice";
      await tap("Generar cotización", 15_000);
      browser.setOnline(false);
      await tap("Seguir sin la nota de voz", 5000);
      page().close();
      browser.setOnline(true);
      browser.network.answer = 400;
      await tap("Generar cotización", 15_000, 1);
      if (button("Empezar de cero", 1)) {
        await tap("Empezar de cero", 1000, 1);
        await tap("Empezar de cero", 1000, 1);
      }
      const there = JSON.stringify([...browser.disk.records]).includes("voz-90");
      page(1).push("/negocio");
      await browser.wait(1500);
      await tap("Cerrar sesión", 5000, 1);
      if (there) {
        expect(page(1).document.body.textContent, `phone ${phone}`).toContain("Tienes trabajo sin terminar");
        browser.network.answer = "works";
        await tap("Borrar y cerrar sesión", 8000, 1);
      }
      expect(left(), `phone ${phone}`).toEqual([]);
      await browser.end();
    }
  }, 60_000);
});

it("correcting it in one tab does not delete the same quote sent again from another tab", async () => {
  for (const phone of PHONES) {
    await start(phone, true);
    await open();
    await write("Pintar la barda");
    await photos(1);
    await open(1);
    browser.network.answer = 400;
    await tap("Generar cotización", 0);
    await go("/", 15_000);
    await go("/nueva");
    browser.disk.stop();
    await tap("Volver a editar", 4000);
    browser.disk.answers = true;
    browser.disk.free();
    // The other tab still has the same draft, so its quote has the same key.
    browser.network.answer = 503;
    await tap("Generar cotización", 3000, 1);
    await write("Corregida", 0, 2000);
    expect(saved("outbox/")).toContain("Pintar la barda");
    expect(saved("draft/")).toContain("Corregida");
    await browser.end();
  }
});
