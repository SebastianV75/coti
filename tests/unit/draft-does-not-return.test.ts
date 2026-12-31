import { afterEach, expect, it } from "vitest";
import { Browser, loadScreens } from "./capture-sequences/browser";

/*
 * What is written before a slow phone gives back the draft joins it in the form, and is not one more draft: once that
 * job is sent or erased, no part of it comes back. On the real screens, over the phone of the random sequences. It
 * depends on what the phone finishes first, so each number is a phone that answers in other milliseconds.
 */

const PHONES = Array.from({ length: 50 }, (_, i) => i + 1);

let browser: Browser;
afterEach(() => browser.end());

const page = () => browser.tabs[0].page!;
const field = () => page().document.querySelector<HTMLTextAreaElement>("#written-note")!;
async function open() {
  browser.tabs[0].open("/nueva");
  for (let i = 0; i < 1000 && !page().ready; i++) await browser.wait(5);
}
async function write(value: string) {
  const { HTMLTextAreaElement, Event: InPage } = page().window;
  field().dispatchEvent(new InPage("beforeinput", { bubbles: true }) as unknown as Event);
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(field(), value);
  field().dispatchEvent(new InPage("input", { bubbles: true }) as unknown as Event);
  await browser.wait(10);
}
async function tap(name: string) {
  const place = [...page().document.querySelectorAll('[role="alertdialog"]')].at(-1) ?? page().document;
  const target = [...place.querySelectorAll("button")].find((b) => b.textContent?.includes(name));
  if (!target) throw new Error(`There is no button “${name}”`);
  target.click();
  await browser.wait(12_000);
}

async function check(phone: number, taps: string[]) {
  const quiet = () => {};
  browser = new Browser(await loadScreens(), true, phone, { changed: quiet, refused: quiet, closing: quiet, leaving: quiet, captured: () => "", note: quiet });
  // A tab closed before the phone saved its note.
  const note = { id: "old-note", noted: "old", savedAt: browser.clock.now, value: "Viejo" };
  browser.disk.local.set("coti:unfinished-draft", JSON.stringify([{ business: "b1", page: "closed", slot: "", known: [], changes: { note } }]));
  browser.disk.slow = true;
  await open();
  await write("Nuevo");
  expect(field().value, "the draft had not arrived yet").toBe("Nuevo");
  await browser.wait(6000);
  expect(field().value).toBe("Viejo\nNuevo");

  for (const name of taps) await tap(name);
  await open();
  await browser.wait(6000);
  expect(field().value, `phone ${phone}`).toBe("");
  expect(page().document.querySelector('[aria-label="Otros borradores"]')).toBeNull();
  expect([...browser.disk.records.keys()].filter((key) => key.startsWith("draft/"))).toEqual([]);
  expect(browser.disk.local.get("coti:unfinished-draft")).toBeUndefined();
  await browser.end();
}

it.each([
  ["generating it", ["Generar cotización"]],
  ["starting over", ["Empezar de cero", "Empezar de cero"]],
])("what was written while the draft arrived does not come back after %s", async (_, taps) => {
  for (const phone of PHONES) await check(phone, taps);
}, 60_000);
