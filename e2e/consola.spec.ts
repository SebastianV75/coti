import { expect, expectNoHorizontalOverflow, test } from "./base";

// El fixture `consoleGuard` (auto) falla cualquier test con errores de consola, errores de
// página o de hidratación. Este recorrido visita cada página principal para que eso se revise
// con la página recién cargada, desde cero y con una recarga.
const PAGINAS: { ruta: string; titulo: string | RegExp }[] = [
  { ruta: "/", titulo: /Sebastián/ },
  { ruta: "/nueva", titulo: "Cuéntale el trabajo a Coti." },
  { ruta: "/precios", titulo: "Lo que Coti usa para cotizar." },
  { ruta: "/cotizacion/e2e-enviada", titulo: /Roberto Salas/ },
  { ruta: "/cotizacion/e2e-pagada", titulo: /Laura Mendoza/ },
  { ruta: "/pagar/e2e-aceptada", titulo: "" },
];

test.describe("Sin errores de consola ni de hidratación", () => {
  for (const { ruta, titulo } of PAGINAS) {
    test(`${ruta}`, async ({ page }) => {
      const res = await page.goto(ruta);
      expect(res?.status()).toBe(200);
      if (titulo) await expect(page.getByRole("heading", { level: 1, name: titulo })).toBeVisible();
      else await expect(page.getByRole("button", { name: /^Pagar / })).toBeVisible();
      await page.waitForLoadState("networkidle");

      await page.reload();
      await page.waitForLoadState("networkidle");
      await expectNoHorizontalOverflow(page);
    });
  }
});
