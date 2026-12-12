import { expect, expectNoHorizontalOverflow, test } from "./base";

// El fixture `consoleGuard` (auto) falla cualquier test con errores de consola, errores de
// página o de hidratación. Este recorrido visita cada página principal para que eso se revise
// con la página recién cargada, desde cero y con una recarga.
// El tablero no muestra título (solo lo leen los lectores de pantalla): se revisa que exista.
const PAGINAS: { ruta: string; titulo: string | RegExp; soloLector?: boolean }[] = [
  { ruta: "/", titulo: "Tablero de cotizaciones", soloLector: true },
  { ruta: "/nueva", titulo: "Cuéntale el trabajo a Coti." },
  { ruta: "/precios", titulo: "Lo que Coti usa para cotizar." },
  { ruta: "/cotizacion/e2e-enviada", titulo: /Roberto Salas/ },
  { ruta: "/cotizacion/e2e-pagada", titulo: /Laura Mendoza/ },
  { ruta: "/pagar/e2e-aceptada", titulo: "" },
];

test.describe("Sin errores de consola ni de hidratación", () => {
  for (const { ruta, titulo, soloLector } of PAGINAS) {
    test(`${ruta}`, async ({ page }) => {
      const res = await page.goto(ruta);
      expect(res?.status()).toBe(200);
      if (titulo) {
        const h1 = page.getByRole("heading", { level: 1, name: titulo });
        await (soloLector ? expect(h1).toBeAttached() : expect(h1).toBeVisible());
      }
      else await expect(page.getByRole("button", { name: /^Pagar / })).toBeVisible();
      await page.waitForLoadState("networkidle");

      await page.reload();
      await page.waitForLoadState("networkidle");
      await expectNoHorizontalOverflow(page);
    });
  }
});
