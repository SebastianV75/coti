import type { Locator, Page } from "@playwright/test";
import { setDeposit } from "./data";
import { ID } from "./seed";
import { expect, expectNoHorizontalOverflow, openMoreActions, settled, test } from "./base";

/** Text sizes of the phone, in percent, and the screens where they have to work. */
const SIZES = [100, 115, 125, 200];
const WIDTHS = [360, 390, 768];

const enlarge = (page: Page, size: number) => page.evaluate((s) => void (document.documentElement.style.fontSize = `${s}%`), size);

/** What a person could not read or tap among the controls of `root`: cut, off the screen, too small or covered by another. */
async function unusable(root: Locator): Promise<string[]> {
  await settled(root.page());
  return root.evaluate((r) => {
    const out: string[] = [];
    // "Saltar al contenido" is only seen with the keyboard.
    const controls = [...r.querySelectorAll<HTMLElement>('a:not([href="#contenido"]), button')]
      .filter((e) => e.offsetWidth > 2 && e.offsetHeight > 2)
      .map((e) => ({ e, name: e.textContent, box: e.getBoundingClientRect() }));
    for (const { e, name, box } of controls) {
      if (box.left < -0.5 || box.right > innerWidth + 0.5) out.push(`off the screen: ${name}`);
      if (box.width < 43.5 || box.height < 43.5) out.push(`small: ${name}`);
      const texts = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
      for (let node = texts.nextNode(); node; node = texts.nextNode()) {
        const text = document.createRange();
        text.selectNodeContents(node);
        // Text only for the screen reader is clipped to 1 px on purpose.
        if (node.parentElement!.offsetWidth <= 1) continue;
        if ([...text.getClientRects()].some((t) => t.left < box.left - 0.5 || t.right > box.right + 0.5)) out.push(`cut: ${name}`);
      }
    }
    controls.forEach((a, i) =>
      controls.slice(i + 1).forEach((b) => {
        const across = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left);
        const down = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top);
        if (across > 0.5 && down > 0.5) out.push(`on top of each other: ${a.name} / ${b.name}`);
      })
    );
    return out;
  });
}

test.describe("Large text", () => {
  for (const width of WIDTHS) {
    test(`the bars and "Marcar perdida" stay whole at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/");
      for (const size of SIZES) {
        await enlarge(page, size);
        expect(await unusable(page.locator('[data-slot="topbar"]')), `top bar at ${size}%`).toEqual([]);
        if (width < 640) expect(await unusable(page.locator('[data-slot="app-bar"]')), `section bar at ${size}%`).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth), `width of the page at ${size}%`).toBeLessThanOrEqual(width);
      }

      await page.goto(`/cotizacion/${ID.enviada}`);
      await openMoreActions(page);
      const sheet = page.getByRole("dialog", { name: "Más acciones" });
      const row = page.getByRole("button", { name: "Marcar perdida" }).locator("xpath=..");
      for (const size of SIZES) {
        await enlarge(page, size);
        expect(await unusable(row), `"Marcar perdida" at ${size}%`).toEqual([]);
        expect(await sheet.evaluate((s) => s.scrollWidth - s.clientWidth), `the sheet moves sideways at ${size}%`).toBe(0);
      }
    });

    test(`the totals of the dashboard fit on one line at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      for (const amount of [850, 5_619_669.3, 12_345_678.9]) {
        await setDeposit(ID.aceptada, amount);
        await setDeposit(ID.pagada, amount);
        await page.goto("/");
        for (const size of SIZES) {
          await enlarge(page, size);
          for (const total of await page.getByRole("region", { name: "Resumen" }).locator("dd").all()) {
            const seen = await total.evaluate((d) => {
              const text = document.createRange();
              text.selectNodeContents(d);
              return { lines: text.getClientRects().length, fits: text.getBoundingClientRect().width <= d.clientWidth + 0.5 };
            });
            expect(seen, `${amount} at ${size}%`).toEqual({ lines: 1, fits: true });
          }
        }
      }
      await expectNoHorizontalOverflow(page);
    });
  }
});
