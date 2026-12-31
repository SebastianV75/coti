import { expect, it } from "vitest";
import { Browser, loadScreens } from "./capture-sequences/browser";
import { formOf } from "./capture-sequences/rule";
import { FakeFile } from "./capture-sequences/storage";

/** Two jobs wait in "Otros borradores" and the person taps "Volver a editar" twice before the first one is in the form. */
async function tapTwice(second: "the same" | "the other", gap: number, slow: boolean) {
  const quiet = () => {};
  const browser = new Browser(await loadScreens(), true, gap + 1, { changed: quiet, refused: quiet, closing: quiet, leaving: quiet, captured: (kind) => `${kind}-9`, note: quiet });
  try {
    browser.disk.slow = slow;
    const [tab] = browser.tabs;
    tab.open("/nueva");
    await browser.wait(6000);
    const page = tab.page!;
    for (const n of [1, 2]) {
      const saved = (field: string, value: unknown) => browser.disk.records.set(`draft/b1/s${n}/${field}`, { savedAt: browser.clock.now - 1000 * n, value, id: `${field}${n}` });
      saved("photos", [new FakeFile([`foto-${n}`], `${n}.jpg`, { type: "image/jpeg", weight: 1000, lastModified: n })]);
      saved("note", `muro-${n}`);
    }
    page.show(false);
    page.show(true);
    await browser.wait(3000);
    const buttons = [...page.document.querySelectorAll<HTMLButtonElement>('[aria-label="Otros borradores"] button')].filter((b) => b.textContent?.includes("Volver a editar"));
    expect(buttons).toHaveLength(2);
    buttons[0].click();
    await browser.wait(gap);
    const target = second === "the same" ? buttons[0] : buttons[1];
    if (target.isConnected) target.click();
    await browser.wait(5000);
    return { form: [...formOf(page)].sort(), photos: page.document.querySelectorAll("li img").length };
  } finally {
    await browser.end();
  }
}

it.each(["the same", "the other"] as const)("a second tap, on %s draft, while the first one opens does not mix or repeat anything", async (second) => {
  for (const slow of [false, true]) {
    for (const gap of [0, 5, 20, 50, 100, 200, 300]) {
      expect(await tapTwice(second, gap, slow), `${gap} ms${slow ? ", slow to save" : ""}`).toEqual({ form: ["foto-1", "muro-1"], photos: 1 });
    }
  }
}, 60_000);
