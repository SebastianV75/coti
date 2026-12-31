import { afterEach, describe, expect, it } from "vitest";
import { Browser, loadScreens, tokensIn } from "./capture-sequences/browser";
import { FakeBlob, FakeFile } from "./capture-sequences/storage";
import type { Route } from "./capture-sequences/page";

/*
 * A quote the server refused goes back to the form, on its own or with "Volver a editar". On the phone it stays as sent
 * until one write saves it as a draft and deletes it: it is always there once, wherever the page closes, and what was
 * corrected, sent or thrown away does not come back. On the real screens, over the phone of the random sequences. Each
 * number is a phone that answers in other milliseconds.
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
async function later() {
  for (const tab of browser.tabs) tab.page?.close();
  Reflect.deleteProperty(browser.disk, "fits");
  browser.disk.slow = false;
  browser.disk.answers = true;
  browser.network.answer = "works";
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

  it("still being read: the refused one waits in its notice and does not mix with it", async () => {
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
      expect(waiting(), `phone ${phone}`).toContain("Barda de Rosa");
      expect(button("Volver a editar"), `phone ${phone}`).toBeUndefined();
      disk.delay = usual;
      await browser.wait(60_000);
      expect(field().value, `phone ${phone}`).toBe("Piso de Irma");
      expect(waiting(), `phone ${phone}`).toContain("Barda de Rosa");
      await browser.end();
    }
  });
});

describe("a phone that does not let it be saved", () => {
  it("as a draft: it stays in its notice, with a way to try again, and the form is left free", async () => {
    for (const phone of PHONES) {
      await start(phone);
      await open();
      await refusedOutside("Pintar la barda");
      doesNotSave("draft/");
      await tap("Volver a editar");
      expect(waiting(), `phone ${phone}`).toContain("Pintar la barda");
      expect([field().value, ...photosOf()]).toEqual([""]);
      expect(text()).toContain("Este teléfono no dejó");
      expect(places()).toEqual(["outbox"]);

      Reflect.deleteProperty(browser.disk, "fits");
      await tap("Volver a editar");
      expect(waiting()).toBe("");
      expect([field().value, ...photosOf()]).toEqual(["Pintar la barda", "foto-01"]);
      expect(places()).toEqual(["draft"]);
      await browser.end();
    }
  }, 60_000);

  it("right after the refusal: the same, and leaving the screen meanwhile does not lose it either", async () => {
    for (const leaves of [false, true]) {
      for (const phone of PHONES) {
        await start(phone);
        await open();
        await photos(1);
        await write("Pintar la barda");
        doesNotSave("draft/");
        browser.network.answer = 400;
        await tap("Generar cotización", 0);
        browser.disk.slow = true;
        await until(() => browser.network.flights.length === 0);
        if (leaves) {
          await browser.wait(5);
          await go("/", 5000);
          await go("/nueva", 5000);
        } else await browser.wait(5000);
        expect(waiting(), `phone ${phone}`).toContain("Pintar la barda");
        expect([field().value, ...photosOf()], `phone ${phone}`).toEqual([""]);
        expect(places(), `phone ${phone}`).toEqual(["outbox"]);
        await browser.end();
      }
    }
  }, 60_000);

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
  it("another job started before the phone answers: they do not mix, and it is another draft", async () => {
    for (const phone of PHONES) {
      await start(phone);
      await open();
      await refusedOutside("Pintar la barda");
      browser.disk.slow = true;
      await tap("Volver a editar", 0);
      await write("Azotea", 0, 5000);
      expect(field().value, `phone ${phone}`).toBe("Azotea");
      expect(waiting(), `phone ${phone}`).toBe("");
      expect(others(), `phone ${phone}`).toContain("Pintar la barda");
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

  it("emptied before the phone answers, nothing comes back", async () => {
    for (const phone of PHONES) {
      await start(phone);
      await open();
      await refusedOutside("Pintar la barda");
      browser.disk.slow = true;
      await tap("Volver a editar", 0);
      await until(() => field().value !== "");
      await write("", 0, 0);
      await tap("Quitar foto", 10);
      page().close();
      await later();
      expect(waiting() + others() + field().value + photosOf().join(), `phone ${phone}`).toBe("");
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
  ])("%s, it asks and deletes everything", async (_, back) => {
    for (const phone of PHONES) {
      await start(phone);
      await open();
      await refusedOutside("Pintar la barda");
      await back();
      await go("/negocio", 700);
      await tap("Cerrar sesión", 5000);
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
