import { afterEach, expect, it } from "vitest";
import { Browser, loadScreens } from "./capture-sequences/browser";

/** On a phone, the console takes the place of the form and of the notices of the quotes that are waiting. */
let browser: Browser;
afterEach(() => browser.end());

const page = () => browser.tabs[0].page!;
/** What the person can read on a phone. */
function shown() {
  const body = page().document.body.cloneNode(true) as HTMLElement;
  body.querySelectorAll('[class~="max-lg:hidden"]').forEach((hidden) => hidden.remove());
  return body.textContent!;
}
async function generate(note: string) {
  const { HTMLTextAreaElement, Event: InPage } = page().window;
  const field = page().document.querySelector<HTMLTextAreaElement>("#written-note")!;
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(field, note);
  field.dispatchEvent(new InPage("input", { bubbles: true }) as unknown as Event);
  await browser.wait(500);
  [...page().document.querySelectorAll("button")].find((b) => b.textContent?.includes("Generar cotización"))!.click();
}

it("a quote that only this page has keeps its warning while another one is made and once it is ready", async () => {
  const quiet = () => {};
  browser = new Browser(await loadScreens(), true, 1, { changed: quiet, refused: quiet, closing: quiet, leaving: quiet, captured: () => "", note: quiet });
  browser.tabs[0].open("/nueva");
  await browser.wait(6000);

  // On a full phone, the first quote waits only in this page: there is no signal, and then the server
  // takes minutes to answer.
  browser.disk.fill(0, true);
  browser.setOnline(false);
  await generate("Pintar la sala");
  await browser.wait(3000);
  browser.network.answer = "late";
  browser.setOnline(true);
  await browser.wait(3000);
  expect(shown()).toContain("Pintar la sala");
  expect(shown()).toContain("no cierres Coti.");

  // There is space again, and the second one is saved.
  browser.disk.free();
  browser.network.answer = "works";
  await generate("Impermeabilizar la azotea");
  await browser.wait(500);
  expect(shown()).not.toContain("Pintar la sala");
  expect(shown(), "while it is made").toContain("no cierres Coti.");
  await browser.wait(20_000);
  expect(shown()).toContain("Hacer otra");
  expect(shown()).not.toContain("Pintar la sala");
  expect(shown(), "once it is ready").toContain("no cierres Coti.");
});
