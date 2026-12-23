import type { Page } from "@playwright/test";
import { GUIDES } from "../lib/guides";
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
    await expect(page.getByText(/la mandas por WhatsApp antes de salir de la obra/)).toBeVisible();
    await expect(page.getByText(/Para plomeros, electricistas, pintores, albañiles y más oficios/)).toBeVisible();
    for (const id of ["como-funciona", "por-que", "cliente", "incluye", "preguntas", "guias", "empezar", "oficios"]) {
      await expect(page.locator(`#${id}`)).toHaveCount(1);
    }
    for (const g of Object.values(GUIDES)) await expect(page.locator(`#contenido a[href="${g.path}"]`)).toHaveCount(1);
    await expectNoHorizontalOverflow(page);

    // The hero anchor scrolls down to the steps without leaving the page.
    await page.getByRole("link", { name: "Ver cómo funciona" }).click();
    await expect(page).toHaveURL(/#como-funciona$/);
    await expect(page.getByRole("heading", { name: "Le cuentas el trabajo" })).toBeInViewport();

    await page.getByRole("link", { name: "Crear mi cuenta gratis" }).first().click();
    await expect(page).toHaveURL(/\/entrar$/);
  });

  test("the questions open one by one, without overflowing at 320 px", async ({ client: page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await page.goto("/");
    await expect(page.getByRole("button", { name: "¿Cuánto cuesta?" })).toHaveAttribute("aria-expanded", "true");
    const answer = page.getByText(/Los copias y los pegas desde Excel/);
    // Closed, but in the HTML for search engines.
    await expect(answer).toHaveCount(1);
    await expect(answer).toBeHidden();
    await page.getByRole("button", { name: /Ya tengo mis precios en Excel/ }).click();
    await expect(answer).toBeVisible();
    await expectNoHorizontalOverflow(page);
  });

  test("a malformed anchor does not break the page", async ({ client: page }) => {
    await page.goto("/#%");
    // The first question answers to a tap: the page hydrated and did not fall to the error screen.
    const cost = page.getByRole("button", { name: "¿Cuánto cuesta?" });
    await cost.click();
    await expect(cost).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Cotizaciones en un dos por tres.");
  });

  test("the footer has no broken links and credits the photo", async ({ client: page }) => {
    await page.goto("/");
    const hrefs = await reviewFooter(page);
    expect(hrefs).toEqual(expect.arrayContaining(["/guias", "/ayuda", "/entrar", "/privacidad", "/terminos"]));
    await expect(page.getByRole("contentinfo").getByRole("link", { name: "Adriano Agulló" })).toBeVisible();
  });

  test("serves robots.txt, the sitemap and a healthcheck that only says its status", async ({ client: page }) => {
    const robots = await page.request.get("/robots.txt");
    expect(robots.status()).toBe(200);
    expect(await robots.text()).toContain("User-Agent: *");
    const sitemap = await page.request.get("/sitemap.xml");
    expect(sitemap.status()).toBe(200);
    const text = await sitemap.text();
    expect(text).toContain("/ayuda</loc>");
    expect(text).not.toMatch(/\/(pagar|cotizacion)\//);
    const health = await page.request.get("/api/health");
    expect(await health.json()).toEqual({ status: "ok" });

    // The brand in the footer is not a section of the page.
    await page.goto("/");
    await expect(page.getByRole("contentinfo").getByRole("heading", { name: "Coti", exact: true })).toHaveCount(0);
  });

  test("help and legal texts carry the same footer, without overflowing", async ({ client: page }) => {
    for (const route of ["/ayuda", "/privacidad", "/terminos"]) {
      await page.goto(route);
      await expect(page.getByRole("contentinfo").getByRole("link", { name: "Aviso de privacidad" })).toBeVisible();
      await expectNoHorizontalOverflow(page);
    }
  });
});

test.describe("Guías", { tag: "@mobile" }, () => {
  const guides = Object.values(GUIDES);

  test("the index leads to each guide", async ({ client: page }) => {
    await page.goto("/guias");
    for (const g of guides) await expect(page.getByRole("main").locator(`a[href="${g.path}"]`)).toHaveCount(1);
    await page.getByRole("link", { name: GUIDES.format.heading }).click();
    await expect(page.getByRole("heading", { level: 1, name: GUIDES.format.heading })).toBeVisible();
  });

  for (const g of guides) {
    test(`${g.path}: links work, one invitation, no overflow at 320 px`, async ({ client: page }) => {
      await page.setViewportSize({ width: 320, height: 700 });
      await page.goto(g.path);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(g.heading);
      await expectNoHorizontalOverflow(page);
      const main = page.getByRole("main");
      await expect(main.locator('a[href="/entrar"]')).toHaveCount(1);
      const others = guides.filter((o) => o !== g);
      for (const o of others) await expect(page.getByRole("region", { name: "Más guías" }).getByRole("link", { name: o.heading })).toBeVisible();
      const hrefs = await main.locator("a[href^='/'], a[href^='#']").evaluateAll((as) => as.map((a) => a.getAttribute("href")!));
      for (const href of hrefs) {
        const [route, anchor] = href.split("#");
        const r = await page.request.get(route || g.path);
        expect(r.status(), `${href} must open`).toBe(200);
        if (anchor) expect(await r.text(), `${href} must exist`).toContain(`id="${anchor}"`);
      }
    });
  }

  test("a message is copied as it reads", async ({ client: page }) => {
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto(GUIDES.whatsapp.path);
    await page.getByRole("button", { name: "Copiar: Seguimiento a los 3 días" }).click();
    await expect(page.getByText("Texto copiado")).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("¿Pudo revisar la cotización de [trabajo]");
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
