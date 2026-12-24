import type { Page } from "@playwright/test";
import { expect, expectNoHorizontalOverflow, test } from "./base";
import { ID } from "./seed";

const sidebar = (page: Page) => page.locator('[data-slot="sidebar"]');
const width = (page: Page) => sidebar(page).evaluate((b) => Math.round(b.getBoundingClientRect().width));
const contentStart = (page: Page) =>
  page.locator("main").evaluate((m) => Math.round(m.getBoundingClientRect().left - parseFloat(getComputedStyle(m).marginLeft)));

test.describe("Desktop sidebar", () => {
  test.beforeEach(({}, info) => {
    test.skip(info.project.name !== "desktop", "on phones the sections are at the bottom");
  });

  test("collapses to named icons, gives its width to the content and is remembered between visits", async ({ page }) => {
    await page.goto("/");
    await expect.poll(() => width(page)).toBe(240);
    expect(await contentStart(page)).toBe(240);

    await page.getByRole("button", { name: "Contraer la barra" }).click();
    await expect.poll(() => width(page)).toBe(64);
    await expect.poll(() => contentStart(page)).toBe(64);
    await expectNoHorizontalOverflow(page);
    const button = (await page.getByRole("button", { name: "Expandir la barra" }).boundingBox())!;
    expect(button.x + button.width, "the button fits in the narrow bar").toBeLessThanOrEqual(64);

    await page.reload();
    expect(await width(page), "narrow from the moment it loads").toBe(64);
    await expect(page.getByRole("button", { name: "Expandir la barra" })).toBeVisible();

    const nav = page.getByRole("navigation", { name: "Principal" });
    await nav.getByRole("link", { name: "Mis precios" }).hover();
    await expect(page.getByRole("tooltip", { name: "Mis precios" })).toBeVisible();
    await page.mouse.move(700, 600);
    await expect(page.getByRole("tooltip")).toHaveCount(0);
    await nav.getByRole("link", { name: "Mis precios" }).click();
    await expect(page).toHaveURL(/\/precios$/);
    expect(await width(page)).toBe(64);

    await page.getByRole("button", { name: "Expandir la barra" }).click();
    await expect.poll(() => width(page)).toBe(240);
    await page.reload();
    expect(await width(page)).toBe(240);
  });

  test('the "[" shortcut collapses and expands it, but in a field it only types', async ({ page }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await page.keyboard.press("[");
    await expect.poll(() => width(page)).toBe(64);
    await page.keyboard.press("[");
    await expect.poll(() => width(page)).toBe(240);

    await page.goto("/negocio");
    await page.waitForLoadState("networkidle");
    const name = page.getByLabel("Nombre del negocio");
    await name.focus();
    await page.keyboard.press("End");
    await page.keyboard.press("[");
    await expect(name).toHaveValue(/\[$/);
    expect(await width(page)).toBe(240);
  });

  test("with the wide sidebar, the quote's ticket reads in full", async ({ page }) => {
    await page.goto(`/cotizacion/${ID.enviada}`);
    await expect.poll(() => width(page)).toBe(240);
    // The ticket clips what overflows: none of its text may go past its edge.
    const clipped = await page.locator("main").evaluate((main) => {
      const ticket = main.querySelector(".edge-perforated")!;
      const edge = ticket.getBoundingClientRect();
      return [...ticket.querySelectorAll("*")]
        .filter((e) => e.childElementCount === 0 && e.textContent?.trim())
        .filter((e) => e.getBoundingClientRect().right > edge.right || (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== "inline"))
        .map((e) => e.textContent);
    });
    expect(clipped).toEqual([]);
  });

  test("touch areas are 44 px and do not overlap", async ({ page }) => {
    await page.goto("/");
    const areas = await sidebar(page).locator("a:visible, button:visible").evaluateAll((controls) =>
      controls.map((c) => {
        const r = c.getBoundingClientRect();
        const height = Math.max(r.height, parseFloat(getComputedStyle(c, "::after").height) || 0);
        const middle = r.top + r.height / 2;
        return { height: Math.round(height), top: middle - height / 2, bottom: middle + height / 2, left: r.left };
      })
    );
    for (const a of areas) expect(a.height).toBeGreaterThanOrEqual(44);
    const column = areas.filter((a) => a.left < 40);
    for (let i = 1; i < column.length; i++) expect(column[i].top).toBeGreaterThanOrEqual(column[i - 1].bottom - 0.5);
  });

  test("with reduced motion the width changes without travel", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await page.getByRole("button", { name: "Contraer la barra" }).click();
    expect(await width(page)).toBe(64);
  });

  test("narrow on desktop, nothing changes on tablet or phone", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Contraer la barra" }).click();
    for (const viewport of [1279, 900, 390]) {
      await page.setViewportSize({ width: viewport, height: 800 });
      await expect(sidebar(page)).toBeHidden();
      await expect(page.getByRole("navigation", { name: "Principal" })).toBeVisible();
      await expect.poll(() => contentStart(page)).toBe(0);
      await expectNoHorizontalOverflow(page);
    }
  });

  test("on tablet, the top bar keeps every section on one line, with room for the button and the account", async ({ page }) => {
    await page.goto("/");
    const bar = page.locator('[data-slot="topbar"]');
    for (const viewport of [640, 767, 768, 1024]) {
      await page.setViewportSize({ width: viewport, height: 800 });
      const links = await bar.locator("a[data-tab]:visible, a[href='/nueva']:visible, a.ph-mask:visible").evaluateAll((all) =>
        all.map((a) => {
          const text = document.createRange();
          text.selectNodeContents(a.lastChild!); // the name, without the background of the marked one
          const { left, right } = a.getBoundingClientRect();
          return { name: a.textContent, left, right, lines: a.matches("[data-tab]") ? text.getClientRects().length : 1 };
        })
      );
      expect(links.length).toBe(viewport < 768 ? 5 : 6);
      expect(links.filter((l) => l.lines > 1).map((l) => l.name), `on two lines at ${viewport} px`).toEqual([]);
      for (let i = 0; i < links.length; i++) {
        expect(links[i].right - links[i].left, `${links[i].name} at ${viewport} px`).toBeGreaterThanOrEqual(44);
        if (i) expect(links[i].left, `${links[i].name} at ${viewport} px`).toBeGreaterThanOrEqual(links[i - 1].right);
      }
      await expect(bar.getByRole("link", { name: "Nueva cotización" })).toBeVisible();
      await expectNoHorizontalOverflow(page);
    }
  });
});
