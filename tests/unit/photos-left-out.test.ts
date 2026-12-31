import { afterEach, describe, expect, it } from "vitest";
import { Browser, loadScreens } from "./capture-sequences/browser";
import { FakeFile } from "./capture-sequences/storage";
import type { Route } from "./capture-sequences/page";

/* A photo that does not get to the draft is always told, on whatever screen the person is when it is known. */

let browser: Browser;
afterEach(() => browser.end());

const page = () => browser.tabs[0].page!;
const text = () => page().document.body.textContent!;
const strip = () => page().document.querySelector('[role="status"][aria-live="polite"]')!.textContent!;
async function start(phone: number) {
  const quiet = () => {};
  browser = new Browser(await loadScreens(), true, phone, { changed: quiet, refused: quiet, closing: quiet, leaving: quiet, captured: () => "", note: quiet });
  browser.tabs[0].open("/nueva");
  await browser.wait(6000);
}
async function go(route: Route, wait = 10_000) {
  page().push(route);
  await browser.wait(wait);
}
let made = 0;
/** Heavy ones take a while to be made smaller. */
function add(count: number, name = "IMG", type = "image/jpeg") {
  const input = page().document.querySelector<HTMLInputElement>('input[type="file"][multiple]')!;
  const files = Array.from({ length: count }, () => new FakeFile([`foto-${++made}`], `${name}_${made}.jpg`, { type, weight: 3_000_000, lastModified: 1 }));
  Object.defineProperty(input, "files", { value: files, configurable: true });
  input.dispatchEvent(new (page().window.Event)("change", { bubbles: true }) as unknown as Event);
  Reflect.deleteProperty(input, "files");
}

describe("the screen was left while the photos were being reduced", () => {
  it("the next one says how many did not fit, and /nueva with the photos, until others are added", async () => {
    for (let phone = 1; phone <= 8; phone++) {
      await start(phone);
      add(8);
      await go("/");
      expect(strip(), `phone ${phone}`).toContain("Solo caben 6 fotos; 2 no se añadieron.");
      await go("/nueva");
      expect(text().split("Solo caben 6 fotos; 2 no se añadieron.")).toHaveLength(2);
      expect(strip()).not.toContain("Solo caben");
      expect(page().document.querySelectorAll("li img")).toHaveLength(6);
      await go("/");
      expect(strip()).not.toContain("Solo caben");
      await browser.end();
    }
  }, 60_000);

  it("the ones of two times are added up", async () => {
    await start(1);
    add(7);
    add(3);
    await go("/");
    expect(strip()).toContain("Solo caben 6 fotos; 4 no se añadieron.");
  });
});

it("photos added twice before the first ones are ready are all told", async () => {
  for (let phone = 1; phone <= 8; phone++) {
    await start(phone);
    add(7);
    add(2);
    await browser.wait(10_000);
    expect(text(), `phone ${phone}`).toContain("Solo caben 6 fotos; 3 no se añadieron.");
    await browser.end();
  }
}, 60_000);

it("a photo that does not fit with the draft the phone was still reading is told", async () => {
  await start(1);
  add(6);
  await browser.wait(10_000);
  page().close();
  const { delay } = browser.disk;
  browser.disk.delay = () => 400;
  browser.tabs[0].open("/nueva");
  await browser.wait(300);
  add(2);
  await browser.wait(20_000);
  browser.disk.delay = delay;
  expect(page().document.querySelectorAll("li img")).toHaveLength(6);
  expect(text()).toContain("Solo caben 6 fotos; 2 no se añadieron.");
});
