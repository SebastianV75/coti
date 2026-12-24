import type { Page } from "@playwright/test";
import { createQuote, expect, getQuote, mx2, openMoreActions, test } from "./base";
import { hydrated } from "./hydrated";

/** Opens the quote from the dashboard, like a person: that is where "Atrás" must lead with nothing open. */
async function openFromDashboard(page: Page, id: string) {
  await page.goto("/");
  const link = page.locator(`main a[href="/cotizacion/${id}"]`).first();
  await hydrated(link);
  await link.click();
  await expect(page).toHaveURL(`/cotizacion/${id}`);
  await hydrated(page.getByRole("button", { name: "Más acciones" }));
}

/** One single "Atrás" leaves the quote: closing left nothing extra behind. */
async function oneBackLeaves(page: Page) {
  // The step that closing takes back in the history is not instant.
  await expect.poll(() => page.evaluate(() => history.state?.sheet ?? 0)).toBe(0);
  await page.goBack();
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("heading", { level: 1, name: "Cotizaciones" })).toBeVisible();
}

test.describe("Atrás with a sheet open", { tag: "@mobile" }, () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== "mobile", "“Más acciones” only exists on phones"));

  for (const width of [360, 390]) {
    test(`closes only the sheet at ${width} px, and the next one leaves the quote`, async ({ page, request }) => {
      await page.setViewportSize({ width, height: 780 });
      const { id } = await createQuote(request);
      await openFromDashboard(page, id);
      await page.evaluate(() => window.scrollTo(0, 300));
      const scroll = await page.evaluate(() => window.scrollY);
      expect(scroll).toBeGreaterThan(0);

      await openMoreActions(page);
      await page.goBack();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await expect(page).toHaveURL(`/cotizacion/${id}`);
      await expect(page.getByRole("button", { name: "Más acciones" })).toBeFocused();
      expect(await page.evaluate(() => window.scrollY)).toBe(scroll);

      // "Adelante" has nothing to show, and does not add a step either.
      await page.goForward();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await oneBackLeaves(page);
    });
  }

  test("closing it any other way leaves nothing extra behind", async ({ page, request }) => {
    const { id } = await createQuote(request);
    await openFromDashboard(page, id);
    const more = page.getByRole("dialog", { name: "Más acciones" });
    const adjust = page.getByRole("dialog", { name: "Ajustar total" });
    const closings: [string, () => Promise<void>][] = [
      ["Escape", () => page.keyboard.press("Escape")],
      ["the backdrop", () => page.mouse.click(180, 20)],
    ];
    for (const [name, close] of closings) {
      await test.step(name, async () => {
        await openMoreActions(page);
        await close();
        await expect(more).toHaveCount(0);
      });
    }
    await openMoreActions(page);
    await more.getByRole("button", { name: "Ajustar total" }).click();
    await adjust.getByRole("button", { name: "Cancelar" }).click();
    await expect(adjust).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(more).toHaveCount(0);
    await oneBackLeaves(page);
  });

  test("a sheet over another: each one takes its own Atrás", async ({ page, request }) => {
    const { id } = await createQuote(request);
    await openFromDashboard(page, id);
    const more = page.getByRole("dialog", { name: "Más acciones" });
    const adjust = page.getByRole("dialog", { name: "Ajustar total" });
    await openMoreActions(page);
    await more.getByRole("button", { name: "Ajustar total" }).click();
    await expect(adjust).toBeVisible();
    // Coming back to the app reads the page again: the open sheets must survive it.
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await page.waitForResponse((r) => r.url().includes("_rsc") && r.url().includes(id));
    await page.goBack();
    await expect(adjust).toHaveCount(0);
    await expect(more).toBeVisible();
    await expect(more.getByRole("button", { name: "Ajustar total" })).toBeFocused();
    await page.goBack();
    await expect(more).toHaveCount(0);
    await expect(page).toHaveURL(`/cotizacion/${id}`);
    await oneBackLeaves(page);
  });

  test("saving shows the new total, stays on the quote and leaves nothing extra behind", async ({ page, request }) => {
    const { id } = await createQuote(request);
    await openFromDashboard(page, id);
    await openMoreActions(page);
    await page.getByRole("button", { name: "Ajustar total" }).click();
    const adjust = page.getByRole("dialog", { name: "Ajustar total" });
    await adjust.getByRole("button", { name: "Quitar %" }).click();
    await adjust.getByLabel("Porcentaje de descuento").fill("10");
    await adjust.getByRole("button", { name: "Guardar" }).click();
    // Both close: the second one by itself, because the total changed.
    await expect(page.getByRole("dialog")).toHaveCount(0);
    const { total } = await getQuote(request, id);
    const paper = page.getByRole("region", { name: "Documento de la cotización" });
    await expect(paper).toContainText(mx2(total));
    await expect(page).toHaveURL(`/cotizacion/${id}`);
    // Going back in the history must not bring the old figures back.
    await page.waitForTimeout(500);
    await expect(paper).toContainText(mx2(total));
    await oneBackLeaves(page);
  });

  test("Atrás while it saves is like Escape: it closes and a notice tells the result", async ({ page, request }) => {
    const { id } = await createQuote(request);
    await openFromDashboard(page, id);
    let answer = () => {};
    const wait = new Promise<void>((r) => (answer = r));
    await page.route(`**/api/quotes/${id}`, async (route) => {
      await wait;
      await route.continue();
    });
    await openMoreActions(page);
    await page.getByRole("button", { name: "Ajustar total" }).click();
    const adjust = page.getByRole("dialog", { name: "Ajustar total" });
    await adjust.getByRole("button", { name: "Quitar %" }).click();
    await adjust.getByLabel("Porcentaje de descuento").fill("10");
    await adjust.getByRole("button", { name: "Guardar" }).click();
    await page.goBack();
    await expect(adjust).toHaveCount(0);
    answer();
    await expect(page.getByText(/^Total: \$/)).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page).toHaveURL(`/cotizacion/${id}`);
    await oneBackLeaves(page);
  });

  test("an action that opens another page: Atrás returns to the quote, and then leaves it", async ({ page, request }) => {
    const { id } = await createQuote(request);
    await openFromDashboard(page, id);
    await openMoreActions(page);
    await page.getByRole("dialog").getByRole("button", { name: "Duplicar" }).click();
    await expect(page).not.toHaveURL(`/cotizacion/${id}`);
    const copy = page.url();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.goBack();
    await expect(page).toHaveURL(`/cotizacion/${id}`);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.goForward();
    await expect(page).toHaveURL(copy);
    await page.goBack();
    await expect(page).toHaveURL(`/cotizacion/${id}`);
    await oneBackLeaves(page);
  });

  test("deleting from the sheet: Atrás does not lead to the deleted quote", async ({ page, request }) => {
    const { id } = await createQuote(request);
    await page.goto("/ayuda");
    await openFromDashboard(page, id);
    await openMoreActions(page);
    await page.getByRole("dialog").getByRole("button", { name: /^Borrar/ }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: /^(Sí, )?[Bb]orrar/ }).click();
    await expect(page).toHaveURL("/");
    await expect(page.getByText(/^Borraste la cotización/)).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL("/");
    await page.goBack();
    await expect(page).toHaveURL("/ayuda");
  });

  test("reloading with the sheet open leaves nothing extra behind", async ({ page, request }) => {
    const { id } = await createQuote(request);
    await openFromDashboard(page, id);
    await openMoreActions(page);
    await page.reload();
    await hydrated(page.getByRole("button", { name: "Más acciones" }));
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await oneBackLeaves(page);
  });

  test("a confirmation is answered with «no» by Atrás", async ({ page, request }) => {
    const { id } = await createQuote(request);
    for (const status of ["sent", "accepted"])
      expect((await request.patch(`/api/quotes/${id}`, { data: { status } })).ok()).toBe(true);
    await openFromDashboard(page, id);
    const received = page.getByRole("button", { name: "Ya recibí el anticipo" });
    await received.click();
    await expect(page.getByRole("alertdialog")).toBeVisible();
    await page.goBack();
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await expect(received).toBeFocused();
    expect((await getQuote(request, id)).status).toBe("accepted");
    await oneBackLeaves(page);
  });

  test("in Mis precios it closes the concept", async ({ page }) => {
    await page.goto("/");
    await page.goto("/precios");
    const row = page.locator("li[data-concept-id] button").first();
    await hydrated(row);
    await row.click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.goBack();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(row).toBeFocused();
    await expect(page).toHaveURL("/precios");
    await page.goBack();
    await expect(page).toHaveURL("/");
  });
});
