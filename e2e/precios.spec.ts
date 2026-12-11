import { CATALOG, OFICIO_LABEL, OFICIOS } from "../lib/catalog";
import { expect, expectNoHorizontalOverflow, mx0, test } from "./base";

test.describe("Mis precios (/precios)", () => {
  test("carga el catálogo completo por oficio", async ({ page }) => {
    await page.goto("/precios");
    await expect(page.getByRole("heading", { level: 1, name: "Lo que Coti usa para cotizar." })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Principal" }).getByRole("link", { name: "Mis precios" })).toHaveAttribute(
      "aria-current",
      "page"
    );

    for (const oficio of OFICIOS) {
      const seccion = page.getByRole("heading", { level: 2, name: OFICIO_LABEL[oficio] });
      await expect(seccion).toBeVisible();
    }

    for (const p of CATALOG) {
      const fila = page.getByText(p.concepto, { exact: true });
      await expect(fila, p.concepto).toBeVisible();
      const contenedor = fila.locator("..");
      await expect(contenedor).toContainText(mx0(p.precio));
      await expect(contenedor).toContainText(`por ${p.unidad}`);
    }
    await expectNoHorizontalOverflow(page);
  });
});
