import { afterEach, describe, expect, it } from "vitest";
import { Browser, loadScreens, type Page } from "./capture-sequences/browser";
import type { Route } from "./capture-sequences/page";
import { extraFieldOf } from "./capture-sequences/rule";

/*
 * Once an extra is sent or cancelled, no older version of it comes back: sending that one would charge it twice. On
 * the real screens, over the phone of the random sequences, which here goes wrong at an exact moment.
 */

const MURO = ["Muro del patio", "1000"] as const;
const APLANADO = ["Muro con aplanado", "1500"] as const;
const EXTRA = "/cotizacion/q1";

let browser: Browser;
async function start() {
  const quiet = () => {};
  browser = new Browser(await loadScreens(), true, 1, { changed: quiet, refused: quiet, closing: quiet, leaving: quiet, captured: () => "", note: quiet });
  return browser;
}
afterEach(() => browser.end());

const page = () => browser.tabs[0].page!;
async function load(route: Route = EXTRA, tab = 0): Promise<Page> {
  browser.tabs[tab].open(route);
  // Enough for the screen to stop waiting for a phone that does not answer.
  await browser.wait(8000);
  return browser.tabs[tab].page!;
}
async function tap(name: string, on = page(), wait = 1000) {
  const place = [...on.document.querySelectorAll('[role="alertdialog"], [role="dialog"]')].at(-1) ?? on.document;
  const target = [...place.querySelectorAll("button")].find((b) => b.textContent?.includes(name));
  if (!target) throw new Error(`There is no button “${name}”`);
  target.click();
  await browser.wait(wait);
}
const amountOf = (on: Page) => on.document.querySelector<HTMLInputElement>('form[aria-label="Cobrar un extra"] input')!;
function put(on: Page, field: HTMLTextAreaElement | HTMLInputElement, value: string) {
  const { HTMLTextAreaElement: area, HTMLInputElement: input } = on.window;
  Object.getOwnPropertyDescriptor((field.tagName === "TEXTAREA" ? area : input).prototype, "value")!.set!.call(field, value);
  field.dispatchEvent(new on.window.Event("input", { bubbles: true }) as unknown as Event);
}
async function write([concept, amount]: readonly [string, string], on = page()) {
  put(on, extraFieldOf(on)!, concept);
  await browser.wait(50);
  put(on, amountOf(on), amount);
  await browser.wait(500);
}
const shown = (on = page()) => [extraFieldOf(on)?.value, amountOf(on)?.value];
const NOTHING = ["", ""];
const sent = () => browser.server.extras.map((e) => [e.concept, String(e.total)]);
const notes = () => [...browser.disk.local.keys()].filter((key) => key.startsWith("coti:unsaved/"));
/** The phone works again and the form opens on a page just loaded. */
async function later() {
  browser.disk.answers = true;
  browser.disk.slow = false;
  browser.disk.free();
  await load();
  await tap("Cobrar un extra");
  await browser.wait(5000);
}

const send = () => tap("Mandar por WhatsApp", page(), 10_000);
const EXITS = {
  sent: async () => {
    await send();
    expect(sent()).toEqual([[...APLANADO]]);
  },
  cancelled: () => tap("Cancelar"),
};

describe.each(Object.keys(EXITS) as (keyof typeof EXITS)[])("an extra that was %s takes its older versions with it", (how) => {
  const exit = EXITS[how];
  /** The older version is in the database, and the phone did not let the new one take its place. */
  async function changedOnAFullPhone() {
    await start();
    await load();
    await tap("Cobrar un extra");
    await write(MURO);
    browser.disk.fill(0, false);
    await load();
    await tap("Cobrar un extra");
    expect(shown()).toEqual(MURO);
    await write(APLANADO);
  }
  const reopened = async () => {
    await load();
    await tap("Cobrar un extra");
    await browser.wait(5000);
    expect(shown()).toEqual(APLANADO);
  };

  it("recovered on a full phone", async () => {
    await changedOnAFullPhone();
    await reopened();
    await exit();
    await later();
    expect(shown()).toEqual(NOTHING);
    expect(notes()).toEqual([]);
  });

  it("recovered on a full phone, and changed once it has space", async () => {
    await changedOnAFullPhone();
    await reopened();
    browser.disk.free();
    await write(["Muro con aplanado fino", "1800"]);
    await (how === "sent" ? send() : exit());
    await later();
    expect(shown()).toEqual(NOTHING);
  });

  it("recovered twice, changed each time", async () => {
    await changedOnAFullPhone();
    await reopened();
    await write(["Muro con pintura", "1700"]);
    await load();
    await tap("Cobrar un extra");
    await write(APLANADO);
    await exit();
    await later();
    expect(shown()).toEqual(NOTHING);
  });

  it("while the database does not answer", async () => {
    await changedOnAFullPhone();
    browser.disk.stop();
    await reopened();
    await exit();
    await later();
    expect(shown()).toEqual(NOTHING);
    expect(notes()).toEqual([]);
  });

  it("when the database stops answering before the change, on the same page", async () => {
    await start();
    await load();
    await tap("Cobrar un extra");
    await write(MURO);
    browser.disk.stop();
    await write(APLANADO);
    await exit();
    await later();
    expect(shown()).toEqual(NOTHING);
  });

  it("with a database that takes seconds", async () => {
    await changedOnAFullPhone();
    browser.disk.free();
    const { delay } = browser.disk;
    browser.disk.delay = () => 1500;
    browser.tabs[0].open(EXTRA);
    await browser.wait(500);
    await tap("Cobrar un extra");
    for (let i = 0; i < 100 && shown()[0] === ""; i++) await browser.wait(100);
    expect(shown()).toEqual(APLANADO);
    await exit();
    // Closed before the phone finishes.
    browser.disk.delay = delay;
    await later();
    expect(shown()).toEqual(NOTHING);
  });

  it("and a new one written after it does come back, alone", async () => {
    await changedOnAFullPhone();
    browser.disk.stop();
    await reopened();
    await exit();
    await load();
    await tap("Cobrar un extra");
    await browser.wait(5000);
    expect(shown()).toEqual(NOTHING);
    await write(["Barda", "800"]);
    await later();
    expect(shown()).toEqual(["Barda", "800"]);
    await tap("Cancelar");
    await tap("Cobrar un extra");
    expect(shown()).toEqual(NOTHING);
  });

  it("on a phone whose clock went back", async () => {
    await changedOnAFullPhone();
    browser.clock.now -= 24 * 3600 * 1000;
    await reopened();
    await exit();
    await later();
    expect(shown()).toEqual(NOTHING);
  });

  it("on the next visit to the quote, with no storage at all", async () => {
    await changedOnAFullPhone();
    await reopened();
    browser.disk.stop();
    browser.disk.fill(0, true);
    await exit();
    page().push("/");
    await browser.wait(2000);
    browser.disk.answers = true;
    page().push(EXTRA);
    await browser.wait(5000);
    await tap("Cobrar un extra");
    await browser.wait(5000);
    expect(shown()).toEqual(NOTHING);
  });

  it("but what another tab wrote since stays", async () => {
    await start();
    await load();
    await tap("Cobrar un extra");
    await write(MURO);
    const other = await load(EXTRA, 1);
    await tap("Cobrar un extra", other);
    expect(shown(other)).toEqual(MURO);
    await write(APLANADO);
    await write(["Barda", "800"], other);
    await exit();
    other.close();
    await later();
    expect(shown()).toEqual(["Barda", "800"]);
  });
});

it("one sent from a screen that is gone when the server answers takes its older versions too", async () => {
  await start();
  await load();
  await tap("Cobrar un extra");
  await write(MURO);
  browser.disk.fill(0, false);
  await write(APLANADO);
  browser.network.slow = true;
  await tap("Mandar por WhatsApp");
  page().push("/");
  await browser.wait(20_000);
  expect(sent()).toEqual([[...APLANADO]]);
  await later();
  expect(shown()).toEqual(NOTHING);
});

it("one whose answer got lost is not offered when the form opens, nor its older version", async () => {
  await start();
  await load();
  await tap("Cobrar un extra");
  await write(MURO);
  browser.disk.fill(0, false);
  await write(APLANADO);
  browser.network.answer = "lost after saving";
  await tap("Mandar por WhatsApp");
  await browser.wait(60_000);
  expect(sent()).toEqual([[...APLANADO]]);
  await load();
  await tap("Cobrar un extra");
  await browser.wait(5000);
  expect(shown()).toEqual(NOTHING);
  await later();
  expect(shown()).toEqual(NOTHING);
});

it("says that the phone keeps nothing even if the person does not stop typing", async () => {
  await start();
  await load();
  await tap("Cobrar un extra");
  browser.disk.stop();
  browser.disk.fill(0, true);
  const { document } = page();
  const warned = () => document.body.textContent!.includes("Este teléfono no dejó guardar lo que escribes");
  let text = "";
  for (let i = 0; i < 6; i++) {
    put(page(), extraFieldOf(page())!, (text += "m"));
    await browser.wait(100);
  }
  expect(warned()).toBe(true);
  browser.disk.answers = true;
  browser.disk.free();
  put(page(), extraFieldOf(page())!, "Muro");
  await browser.wait(5000);
  expect(warned()).toBe(false);
});

it("deleting the work with localStorage full of a draft leaves nothing that another tab can note again", async () => {
  await start();
  const other = await load(EXTRA, 1);
  await tap("Cobrar un extra", other);
  await load("/negocio");
  await write(MURO, other);
  // A long note of "Nueva cotización" takes all the space there is.
  browser.disk.local.set("coti:unfinished-draft", JSON.stringify({ business: "b1", changes: { note: { id: "n", savedAt: browser.clock.now, value: "muro ".repeat(1000) } } }));
  const setItem = Map.prototype.set;
  browser.disk.local.set = function (key, value) {
    if (this.has("coti:unfinished-draft") && !this.has(key)) throw new DOMException("There is no space left", "QuotaExceededError");
    return setItem.call(this, key, value);
  };
  await tap("Cerrar sesión");
  await browser.wait(5000);
  await tap("Borrar y cerrar sesión", page(), 15_000);
  expect(page().shown.route).toBe("/");
  // The database no longer tells that tab anything.
  browser.disk.stop();
  await write(APLANADO, other);
  other.close();
  expect(notes()).toEqual([]);
});
