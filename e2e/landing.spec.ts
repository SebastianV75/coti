import type { Page } from "@playwright/test";
import { expect, expectNoHorizontalOverflow, test } from "./base";

/** Internal footer links: each one opens a page that exists and, if it has an anchor, the section exists. */
async function reviewFooter(page: Page) {
  const footer = page.getByRole("contentinfo");
  const hrefs = await footer.locator("a[href^='/']").evaluateAll((as) => as.map((a) => a.getAttribute("href")!));
  expect(hrefs.length).toBeGreaterThan(0);
  for (const href of hrefs) {
    const [route, anchor] = href.split("#");
    const r = await page.request.get(route || "/");
    expect(r.status(), `${href} must open`).toBeLessThan(400);
    if (anchor) {
      const html = await r.text();
      expect(html, `${href}: section #${anchor} must exist`).toContain(`id="${anchor}"`);
    }
  }
  return hrefs;
}

test.describe("Landing page (/ signed out)", { tag: "@mobile" }, () => {
  test("says what it is, who it is for, and leads to creating the account", async ({ client: page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Cotizaciones en un dos por tres.");
    await expect(page.getByText("Foto + nota de voz = cotización.")).toBeVisible();
    await expect(page.getByText("Mándala antes de salir de la obra.")).toBeVisible();
    await expect(page.getByText(/impermeabilizadores, pintores, plomeros, electricistas y albañiles/)).toBeVisible();
    for (const id of ["como-funciona", "cliente", "incluye", "preguntas", "empezar", "oficios"]) {
      await expect(page.locator(`#${id}`)).toHaveCount(1);
    }
    await expectNoHorizontalOverflow(page);

    // The hero anchor scrolls down to the steps without leaving the page.
    await page.getByRole("link", { name: "Ver cómo funciona" }).click();
    await expect(page).toHaveURL(/#como-funciona$/);
    await expect(page.getByRole("heading", { name: "Le cuentas el trabajo" })).toBeInViewport();

    await page.getByRole("link", { name: "Crear mi cuenta gratis" }).first().click();
    await expect(page).toHaveURL(/\/entrar$/);
  });

  test("the footer has no broken links and credits the photo", async ({ client: page }) => {
    await page.goto("/");
    const hrefs = await reviewFooter(page);
    expect(hrefs).toEqual(expect.arrayContaining(["/ayuda", "/entrar", "/privacidad", "/terminos"]));
    await expect(page.getByRole("contentinfo").getByRole("link", { name: "Adriano Agulló" })).toBeVisible();
  });

  test("help and legal texts carry the same footer, without overflowing", async ({ client: page }) => {
    for (const route of ["/ayuda", "/privacidad", "/terminos"]) {
      await page.goto(route);
      await expect(page.getByRole("contentinfo").getByRole("link", { name: "Aviso de privacidad" })).toBeVisible();
      await expectNoHorizontalOverflow(page);
    }
  });
});

test.describe("Footer with a session", () => {
  test("it is a strip with help and legal, without repeating the tabs or leading to the landing page", async ({ page }) => {
    await page.goto("/");
    const footer = page.getByRole("contentinfo");
    await expect(footer.getByRole("link", { name: "Ayuda" })).toBeVisible();
    await expect(footer.getByRole("link", { name: "Aviso de privacidad" })).toBeVisible();
    await expect(footer.getByRole("link", { name: "Nueva cotización" })).toHaveCount(0);
    await expect(footer.getByRole("link", { name: "Cómo funciona" })).toHaveCount(0);
    await reviewFooter(page);
  });
});

test.describe("Ayuda", () => {
  test("topics open one by one and the anchor opens its own", async ({ page }) => {
    await page.goto("/ayuda");
    const topic = (name: string) => page.getByRole("button", { name: name, exact: true });
    // The first one arrives open; the others closed so the complete list is visible.
    await expect(topic("Hacer una cotización")).toHaveAttribute("aria-expanded", "true");
    await expect(topic("Cobrar el anticipo")).toHaveAttribute("aria-expanded", "false");
    // Closed, but in the HTML for search engines.
    await expect(page.getByText(/Coti no lo cobra ni sabe si llegó/)).toHaveCount(1);
    await expect(page.getByText(/Coti no lo cobra ni sabe si llegó/)).toBeHidden();

    await topic("Si algo no funciona").click();
    await expect(page.getByText("No me llega el código para entrar")).toBeVisible();

    await page.goto("/ayuda#anticipo");
    await expect(topic("Cobrar el anticipo")).toHaveAttribute("aria-expanded", "true");
    await expectNoHorizontalOverflow(page);
  });
});
