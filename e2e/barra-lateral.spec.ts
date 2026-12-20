import type { Page } from "@playwright/test";
import { expect, expectNoHorizontalOverflow, test } from "./base";

const barra = (page: Page) => page.locator('[data-slot="sidebar"]');
const ancho = (page: Page) => barra(page).evaluate((b) => Math.round(b.getBoundingClientRect().width));
const inicioDelContenido = (page: Page) =>
  page.locator("main").evaluate((m) => Math.round(m.getBoundingClientRect().left - parseFloat(getComputedStyle(m).marginLeft)));

test.describe("Barra lateral de escritorio", () => {
  test.beforeEach(({}, info) => {
    test.skip(info.project.name !== "escritorio", "en celular las secciones van abajo");
  });

  test("se contrae a íconos con nombre, deja su ancho al contenido y se recuerda entre visitas", async ({ page }) => {
    await page.goto("/");
    await expect.poll(() => ancho(page)).toBe(240);
    expect(await inicioDelContenido(page)).toBe(240);

    await page.getByRole("button", { name: "Contraer la barra" }).click();
    await expect.poll(() => ancho(page)).toBe(64);
    await expect.poll(() => inicioDelContenido(page)).toBe(64);
    await expectNoHorizontalOverflow(page);
    const boton = (await page.getByRole("button", { name: "Expandir la barra" }).boundingBox())!;
    expect(boton.x + boton.width, "el botón cabe en la barra angosta").toBeLessThanOrEqual(64);

    await page.reload();
    expect(await ancho(page), "angosta desde que carga").toBe(64);
    await expect(page.getByRole("button", { name: "Expandir la barra" })).toBeVisible();

    const nav = page.getByRole("navigation", { name: "Principal" });
    await nav.getByRole("link", { name: "Mis precios" }).hover();
    await expect(page.getByRole("tooltip", { name: "Mis precios" })).toBeVisible();
    await nav.getByRole("link", { name: "Mis precios" }).click();
    await expect(page).toHaveURL(/\/precios$/);
    expect(await ancho(page)).toBe(64);

    await page.getByRole("button", { name: "Expandir la barra" }).click();
    await expect.poll(() => ancho(page)).toBe(240);
    await page.reload();
    expect(await ancho(page)).toBe(240);
  });

  test('el atajo "[" la contrae y la expande, pero en un campo solo escribe', async ({ page }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await page.keyboard.press("[");
    await expect.poll(() => ancho(page)).toBe(64);
    await page.keyboard.press("[");
    await expect.poll(() => ancho(page)).toBe(240);

    await page.goto("/negocio");
    await page.waitForLoadState("networkidle");
    const nombre = page.getByLabel("Nombre del negocio");
    await nombre.focus();
    await page.keyboard.press("End");
    await page.keyboard.press("[");
    await expect(nombre).toHaveValue(/\[$/);
    expect(await ancho(page)).toBe(240);
  });

  test("con movimiento reducido cambia de ancho sin recorrido", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await page.getByRole("button", { name: "Contraer la barra" }).click();
    expect(await ancho(page)).toBe(64);
  });

  test("angosta en escritorio, no cambia nada en tableta ni en celular", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Contraer la barra" }).click();
    for (const width of [900, 390]) {
      await page.setViewportSize({ width, height: 800 });
      await expect(barra(page)).toBeHidden();
      await expect(page.getByRole("navigation", { name: "Principal" })).toBeVisible();
      await expect.poll(() => inicioDelContenido(page)).toBe(0);
      await expectNoHorizontalOverflow(page);
    }
  });
});
