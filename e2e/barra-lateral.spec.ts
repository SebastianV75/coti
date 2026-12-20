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
    await page.mouse.move(700, 600);
    await expect(page.getByRole("tooltip")).toHaveCount(0);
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

  test("con la barra ancha, el ticket de la cotización se lee completo", async ({ page }) => {
    await page.goto("/cotizacion/e2e-enviada");
    await expect.poll(() => ancho(page)).toBe(240);
    // El ticket recorta lo que se sale: ningún texto suyo debe pasar de su borde.
    const cortados = await page.locator("main").evaluate((main) => {
      const ticket = main.querySelector(".edge-perforated")!;
      const borde = ticket.getBoundingClientRect();
      return [...ticket.querySelectorAll("*")]
        .filter((e) => e.childElementCount === 0 && e.textContent?.trim())
        .filter((e) => e.getBoundingClientRect().right > borde.right || e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== "inline")
        .map((e) => e.textContent);
    });
    expect(cortados).toEqual([]);
  });

  test("las zonas para tocar miden 44 px y no se enciman", async ({ page }) => {
    await page.goto("/");
    const zonas = await barra(page).locator("a:visible, button:visible").evaluateAll((controles) =>
      controles.map((c) => {
        const r = c.getBoundingClientRect();
        const alto = Math.max(r.height, parseFloat(getComputedStyle(c, "::after").height) || 0);
        return { alto: Math.round(alto), arriba: r.top + r.height / 2 - alto / 2, abajo: r.top + r.height / 2 + alto / 2, izquierda: r.left };
      })
    );
    for (const z of zonas) expect(z.alto).toBeGreaterThanOrEqual(44);
    const columna = zonas.filter((z) => z.izquierda < 40);
    for (let i = 1; i < columna.length; i++) expect(columna[i].arriba).toBeGreaterThanOrEqual(columna[i - 1].abajo - 0.5);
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
    for (const width of [1279, 900, 390]) {
      await page.setViewportSize({ width, height: 800 });
      await expect(barra(page)).toBeHidden();
      await expect(page.getByRole("navigation", { name: "Principal" })).toBeVisible();
      await expect.poll(() => inicioDelContenido(page)).toBe(0);
      await expectNoHorizontalOverflow(page);
    }
  });
});
