import type { Page } from "@playwright/test";
import { expect, expectNoHorizontalOverflow, test } from "./base";

/** Enlaces internos del pie: cada uno abre una página que existe y, si lleva ancla, la sección existe. */
async function reviewFooter(page: Page) {
  const footer = page.getByRole("contentinfo");
  const hrefs = await footer.locator("a[href^='/']").evaluateAll((as) => as.map((a) => a.getAttribute("href")!));
  expect(hrefs.length).toBeGreaterThan(0);
  for (const href of hrefs) {
    const [route, anchor] = href.split("#");
    const r = await page.request.get(route || "/");
    expect(r.status(), `${href} debe abrir`).toBeLessThan(400);
    if (anchor) {
      const html = await r.text();
      expect(html, `${href}: la sección #${anchor} debe existir`).toContain(`id="${anchor}"`);
    }
  }
  return hrefs;
}

test.describe("Portada (/ sin sesión)", () => {
  test("dice qué es, para quién, y lleva a crear la cuenta", async ({ client: page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Cotizaciones en un dos por tres.");
    await expect(page.getByText("Foto + nota de voz = cotización.")).toBeVisible();
    await expect(page.getByText("Mándala antes de salir de la obra.")).toBeVisible();
    await expect(page.getByText(/impermeabilizadores, pintores, plomeros, electricistas y albañiles/)).toBeVisible();
    for (const id of ["como-funciona", "cliente", "incluye", "preguntas", "empezar", "oficios"]) {
      await expect(page.locator(`#${id}`)).toHaveCount(1);
    }
    await expectNoHorizontalOverflow(page);

    // El ancla del hero baja a los pasos sin salir de la página.
    await page.getByRole("link", { name: "Ver cómo funciona" }).click();
    await expect(page).toHaveURL(/#como-funciona$/);
    await expect(page.getByRole("heading", { name: "Le cuentas el trabajo" })).toBeInViewport();

    await page.getByRole("link", { name: "Crear mi cuenta gratis" }).first().click();
    await expect(page).toHaveURL(/\/entrar$/);
  });

  test("el pie no tiene enlaces rotos y da crédito a la foto", async ({ client: page }) => {
    await page.goto("/");
    const hrefs = await reviewFooter(page);
    expect(hrefs).toEqual(expect.arrayContaining(["/ayuda", "/entrar", "/privacidad", "/terminos"]));
    await expect(page.getByRole("contentinfo").getByRole("link", { name: "Adriano Agulló" })).toBeVisible();
  });

  test("ayuda y textos legales llevan el mismo pie, sin desbordar", async ({ client: page }) => {
    for (const route of ["/ayuda", "/privacidad", "/terminos"]) {
      await page.goto(route);
      await expect(page.getByRole("contentinfo").getByRole("link", { name: "Aviso de privacidad" })).toBeVisible();
      await expectNoHorizontalOverflow(page);
    }
  });
});

test.describe("Pie con sesión", () => {
  test("es una franja con ayuda y lo legal, sin repetir las pestañas ni llevar a la portada", async ({ page }) => {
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
  test("los temas se abren uno por uno y el ancla abre el suyo", async ({ page }) => {
    await page.goto("/ayuda");
    const topic = (name: string) => page.getByRole("button", { name: name, exact: true });
    // El primero llega abierto; los demás cerrados para ver la lista completa.
    await expect(topic("Hacer una cotización")).toHaveAttribute("aria-expanded", "true");
    await expect(topic("Cobrar el anticipo")).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByText(/Coti no lo cobra ni sabe si llegó/)).toHaveCount(0);

    await topic("Si algo no funciona").click();
    await expect(page.getByText("No me llega el código para entrar")).toBeVisible();

    await page.goto("/ayuda#anticipo");
    await expect(topic("Cobrar el anticipo")).toHaveAttribute("aria-expanded", "true");
    await expectNoHorizontalOverflow(page);
  });
});
