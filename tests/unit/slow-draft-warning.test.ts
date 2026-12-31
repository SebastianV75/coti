import { afterEach, expect, it } from "vitest";
import { SLOW_READ_MS } from "@/components/new-quote/capture";
import { Browser, loadScreens } from "./capture-sequences/browser";
import { FakeFile } from "./capture-sequences/storage";

/*
 * While the phone does not give back its draft, what is written is only on the page. Coti says so once the read has
 * taken `SLOW_READ_MS`, and says nothing on a phone that answers before.
 */

const NOTICE = "No cierres Coti hasta generar";
let browser: Browser;
afterEach(() => browser.end());

const page = () => browser.tabs[0].page!;
const says = () => page().document.body.textContent!.includes(NOTICE);
async function open(phone: number, prepare: () => void) {
  const quiet = () => {};
  browser = new Browser(await loadScreens(), true, phone, { changed: quiet, refused: quiet, closing: quiet, leaving: quiet, captured: () => "", note: quiet });
  browser.disk.records.set("draft/b1/note", { savedAt: browser.clock.now - 60_000, value: "Viejo", id: "old-note" });
  prepare();
  browser.tabs[0].open("/nueva");
  for (let i = 0; i < 4000 && !page().ready; i++) await browser.wait(1);
}
function write(value: string) {
  const { HTMLTextAreaElement, Event: InPage } = page().window;
  const field = page().document.querySelector<HTMLTextAreaElement>("#written-note")!;
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(field, value);
  field.dispatchEvent(new InPage("input", { bubbles: true }) as unknown as Event);
}
async function addPhoto() {
  const input = page().document.querySelector<HTMLInputElement>('input[type="file"][multiple]')!;
  const file = new FakeFile(["foto-01"], "IMG_01.jpg", { type: "image/jpeg", weight: 3_000_000, lastModified: 1 });
  Object.defineProperty(input, "files", { value: [file], configurable: true });
  const { Event: InPage } = page().window;
  input.dispatchEvent(new InPage("change", { bubbles: true }) as unknown as Event);
  Reflect.deleteProperty(input, "files");
  await browser.settle();
}

it("says that what is written is not saved one second after asking a phone that does not answer", async () => {
  await open(1, () => browser.disk.stop());
  await browser.wait(50);
  write("Nuevo");
  await browser.wait(SLOW_READ_MS - 150);
  expect(says(), "before that second").toBe(false);
  await browser.wait(250);
  expect(says(), "after it").toBe(true);
});

it("says it at once when it is written after that second", async () => {
  await open(1, () => browser.disk.stop());
  await browser.wait(SLOW_READ_MS + 200);
  expect(says(), "with nothing written").toBe(false);
  write("Nuevo");
  await browser.wait(100);
  expect(says()).toBe(true);
});

it("also says it on the screen the person goes to meanwhile", async () => {
  await open(1, () => browser.disk.stop());
  await browser.wait(50);
  write("Nuevo");
  page().push("/");
  await browser.wait(SLOW_READ_MS + 100);
  expect(page().document.querySelector("#written-note")).toBeNull();
  expect(says()).toBe(true);
});

it("keeps saying it until the phone has the photo, also on leaving and coming back", async () => {
  const anyScreen = /No cierres Coti|no se guarda si cierras Coti/i;
  const told = () => anyScreen.test(page().document.body.textContent!);
  const saved = () => [...browser.disk.records.keys()].some((key) => key.endsWith("photos"));
  for (let phone = 1; phone <= 4; phone++) {
    await open(phone, () => browser.disk.stop());
    await browser.wait(1800);
    await addPhoto();
    for (let i = 0; i < 24 && !told(); i++) await browser.wait(50);
    expect(told(), `phone ${phone}, with the photo added`).toBe(true);
    page().push("/negocio");
    let toldFor = 0;
    for (let ms = 0; ms < 9000; ms += 50) {
      if (ms === 600) page().push("/nueva");
      if (ms === 6000) browser.disk.answers = true;
      await browser.wait(50);
      if (saved()) break;
      expect(told(), `phone ${phone}, ${ms} ms after leaving`).toBe(true);
      toldFor = ms;
    }
    expect(toldFor).toBeGreaterThan(3000);
    await browser.end();
  }
}, 60_000);

it("says nothing at any moment on a phone that answers, even if it is slow to save, nor on leaving and coming back", async () => {
  for (const slow of [false, true]) {
    for (let phone = 1; phone <= 10; phone++) {
      await open(phone, () => void (browser.disk.slow = slow));
      write("Nuevo");
      for (let i = 0; i < 150; i++) {
        if (i === 20) page().push("/negocio");
        if (i === 60) page().push("/nueva");
        await browser.wait(20);
        expect(says(), `phone ${phone}, ${slow ? "slow" : "normal"}, ${i * 20} ms`).toBe(false);
      }
      await browser.end();
    }
  }
}, 60_000);
