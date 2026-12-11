import { STATUS_LABEL } from "../lib/types";
import { SEED } from "./seed";
import { expect, expectNoHorizontalOverflow, juntos, listQuotes, mx0, test } from "./base";

test.describe("Tablero (/)", () => {
  test("carga con saludo, cotizaciones y estados", async ({ page }) => {
    await page.goto("/");

    await expect(page).toHaveTitle(/Coti/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^(Buenos días|Buenas tardes|Buenas noches), Sebastián\.$/);
    await expect(page.getByRole("heading", { name: "Cotizaciones", level: 2 })).toBeVisible();

    for (const q of SEED) {
      // Hay más cotizaciones con el mismo cliente (las de otras pruebas): se ubica por su destino.
      const row = page.getByRole("link").and(page.locator(`a[href="/cotizacion/${q.id}"]`));
      await expect(row, `fila de ${q.cliente.nombre}`).toBeVisible();
      await expect(row).toHaveAccessibleName(new RegExp(q.cliente.nombre));
      await expect(row).toContainText(STATUS_LABEL[q.status]);
    }

    await expectNoHorizontalOverflow(page);
  });

  test("las métricas coinciden con los datos", async ({ page, request }) => {
    const quotes = await listQuotes(request);
    const valido = quotes.filter((q) => q.status !== "perdida");
    const cotizado = valido.reduce((s, q) => s + q.total, 0);
    const cobrado = quotes.filter((q) => q.status === "anticipo_pagado").reduce((s, q) => s + q.anticipo, 0);
    const porCobrar = quotes.filter((q) => q.status === "aceptada").reduce((s, q) => s + q.anticipo, 0);
    const cerradas = quotes.filter((q) => ["aceptada", "anticipo_pagado", "perdida"].includes(q.status));
    const ganadas = quotes.filter((q) => ["aceptada", "anticipo_pagado"].includes(q.status));
    const cierre = cerradas.length ? Math.round((ganadas.length / cerradas.length) * 100) : 0;

    await page.goto("/");
    const resumen = page.getByRole("region", { name: "Resumen" });
    await expect(resumen).toContainText(juntos("Anticipos por cobrar", mx0(porCobrar)));
    await expect(resumen).toContainText(juntos("Anticipos cobrados", mx0(cobrado)));
    await expect(resumen).toContainText(juntos("Total cotizado", mx0(cotizado)));
    await expect(resumen).toContainText(`${valido.length} cotizaciones vigentes`);
    await expect(resumen).toContainText(juntos("Trabajos ganados", `${cierre}%`));
    await expect(resumen).toContainText(`${ganadas.length} de ${cerradas.length} que ya decidieron`);
    await expect(page.getByText(`${quotes.length} en total`)).toBeVisible();
  });

  test("abrir una cotización desde el tablero", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("link", { name: /Roberto Salas/ }).click();
    await expect(page).toHaveURL(/\/cotizacion\/e2e-enviada$/);
    await expect(page.getByRole("heading", { level: 1, name: /Roberto Salas/ })).toBeVisible();
  });

  test("navegación principal y botón de nueva cotización", async ({ page }) => {
    await page.goto("/");
    const nav = page.getByRole("navigation", { name: "Principal" });
    await expect(nav.getByRole("link", { name: "Cotizaciones" })).toHaveAttribute("aria-current", "page");

    await nav.getByRole("link", { name: "Mis precios" }).click();
    await expect(page).toHaveURL(/\/precios$/);

    await page.getByRole("link", { name: "Nueva cotización" }).first().click();
    await expect(page).toHaveURL(/\/nueva$/);
    await expect(page.getByRole("heading", { level: 1, name: "Cuéntale el trabajo a Coti." })).toBeVisible();

    await page.getByRole("link", { name: "Coti, inicio" }).click();
    await expect(page).toHaveURL(/\/$/);
  });
});
