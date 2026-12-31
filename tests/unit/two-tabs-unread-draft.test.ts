import { afterEach, describe, expect, it } from "vitest";
import { Browser, loadScreens } from "./capture-sequences/browser";
import { FakeBlob } from "./capture-sequences/storage";
import type { Route } from "./capture-sequences/page";

/*
 * What is written in a tab that has not been able to read the draft of the phone is only the work of that tab: another
 * one that opens Coti meanwhile does not save it, so once it is sent or erased it does not come back. On the real
 * screens, over the phone of the random sequences. Each number is a phone that answers in other milliseconds.
 */

const PHONES = Array.from({ length: 10 }, (_, i) => i + 1);
type How = "fails" | "is slow" | "waits for a recording";
type End = "generating it" | "erasing it";

let browser: Browser;
afterEach(() => browser.end());

const page = (tab = 0) => browser.tabs[tab].page!;
const field = (tab = 0) => page(tab).document.querySelector<HTMLTextAreaElement>("#written-note")!;
async function open(tab: number, route: Route, wait: number) {
  browser.tabs[tab].open(route);
  for (let i = 0; i < 1000 && !page(tab).ready; i++) await browser.wait(5);
  await browser.wait(wait);
}
async function write(value: string, wait = 300) {
  const { HTMLTextAreaElement, Event: InPage } = page().window;
  field().dispatchEvent(new InPage("beforeinput", { bubbles: true }) as unknown as Event);
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(field(), value);
  field().dispatchEvent(new InPage("input", { bubbles: true }) as unknown as Event);
  await browser.wait(wait);
}
async function tap(name: string, wait: number) {
  const place = [...page().document.querySelectorAll('[role="alertdialog"]')].at(-1) ?? page().document;
  const target = [...place.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") ?? b.textContent)?.includes(name));
  if (!target) throw new Error(`There is no button “${name}”`);
  target.click();
  await browser.wait(wait);
}
/** Everything the phone would give back to whoever opens Coti later. */
const onPhone = () => JSON.stringify([[...browser.disk.records].filter(([key]) => key.startsWith("draft/")).map(([, record]) => (record as { value: unknown }).value), browser.disk.local.get("coti:unfinished-draft") ?? ""]);

async function check(phone: number, how: How, other: Route, end: End, leaves = false) {
  const quiet = () => {};
  browser = new Browser(await loadScreens(), true, phone, { changed: quiet, refused: quiet, closing: quiet, leaving: quiet, captured: () => "voz-01", note: quiet });
  const { disk } = browser;
  const savedAt = browser.clock.now - 60_000;
  disk.records.set("draft/b1/note", { savedAt, value: "Viejo", id: "old-note" });
  if (how === "waits for a recording") {
    disk.records.set("draft/b1/audio", { savedAt, value: new FakeBlob(["voz-90"], { type: "audio/webm", weight: 30_000 }), id: "old-voice" });
    disk.records.set("draft/b1/seconds", { savedAt, value: 4, id: "old-seconds" });
  }

  if (how === "fails") disk.stop();
  else disk.slow = true;
  await open(0, "/nueva", how === "fails" ? 5000 : 1);
  if (how === "waits for a recording") {
    disk.slow = false;
    await tap("Grabar nota de voz", 4000);
  }
  await write("Nuevo", how === "is slow" ? 5 : 300);
  disk.answers = true;
  if (leaves) {
    page().push("/");
    await browser.wait(3000);
    expect(onPhone(), `phone ${phone}: saved in its own place`).toContain("Nuevo");
  }
  await open(1, other, 3000);
  disk.slow = false;
  if (leaves) {
    page().push("/nueva");
    await browser.wait(3000);
    expect(field().value).toBe("Nuevo");
  }

  if (how === "waits for a recording") await tap("Terminar grabación", 1000);
  if (end === "erasing it") await write("", 3000);
  else await tap("Generar cotización", 15_000);

  expect(onPhone(), `phone ${phone}: what the tab leaves on the phone`).not.toContain("Nuevo");
  for (const tab of browser.tabs) tab.page?.close();
  await open(0, "/nueva", 8000);
  expect(page().document.body.textContent! + field().value, `phone ${phone}: on opening Coti again`).not.toContain("Nuevo");
  expect(browser.server.quotes.filter((q) => q.note.includes("Nuevo"))).toHaveLength(end === "generating it" ? 1 : 0);
  await browser.end();
}

const HOW: How[] = ["fails", "is slow", "waits for a recording"];
describe.each(HOW)("when the read %s", (how) => {
  for (const other of ["/nueva", "/"] as const) {
    for (const end of ["generating it", "erasing it"] as const) {
      it(`does not come back after ${end}, with another tab in ${other}`, async () => {
        for (const phone of PHONES) await check(phone, how, other, end);
      }, 60_000);
    }
  }
});

describe("what was saved apart on leaving the screen", () => {
  for (const other of ["/nueva", "/"] as const) {
    for (const end of ["generating it", "erasing it"] as const) {
      it(`does not come back after returning and ${end}, with another tab in ${other}`, async () => {
        for (const phone of PHONES) await check(phone, "fails", other, end, true);
      }, 60_000);
    }
  }
});
