import type { Page } from "@playwright/test";
import { expect, expectNoHorizontalOverflow, test } from "./base";

// El fixture `consoleGuard` (auto) falla cualquier test con errores de consola, errores de
// página o de hidratación. Este recorrido visita cada página principal para que eso se revise
// con la página recién cargada, desde cero y con una recarga.
// El tablero no muestra título (solo lo leen los lectores de pantalla): se revisa que exista.
const PAGINAS: { ruta: string; titulo: string | RegExp; soloLector?: boolean }[] = [
  { ruta: "/", titulo: "Tablero de cotizaciones", soloLector: true },
  { ruta: "/nueva", titulo: "Cuéntale el trabajo a Coti." },
  { ruta: "/precios", titulo: "Lo que Coti usa para cotizar." },
  { ruta: "/negocio", titulo: "Lo que ve tu cliente de ti." },
  { ruta: "/ayuda", titulo: "Cómo se usa Coti" },
  { ruta: "/cotizacion/e2e-enviada", titulo: /Roberto Salas/ },
  { ruta: "/cotizacion/e2e-pagada", titulo: /Laura Mendoza/ },
  { ruta: "/pagar/e2e-aceptada", titulo: /^Su cotización de / },
];

/** Lo que se abre sin cuenta. */
const PUBLICAS: { ruta: string; titulo: string | RegExp }[] = [
  { ruta: "/", titulo: /./ },
  { ruta: "/entrar", titulo: "Entra o crea tu cuenta" },
  { ruta: "/pagar/e2e-enviada", titulo: /^Su cotización de / },
];

async function visitar(page: Page, ruta: string, titulo: string | RegExp, soloLector = false) {
  const res = await page.goto(ruta);
  expect(res?.status()).toBe(200);
  const h1 = page.getByRole("heading", { level: 1, name: titulo });
  await (soloLector ? expect(h1).toBeAttached() : expect(h1).toBeVisible());
  await page.waitForLoadState("networkidle");

  await page.reload();
  await page.waitForLoadState("networkidle");
  await expectNoHorizontalOverflow(page);
}

test.describe("Sin errores de consola ni de hidratación", () => {
  for (const { ruta, titulo, soloLector } of PAGINAS) {
    test(`${ruta}`, async ({ page }) => {
      await visitar(page, ruta, titulo, soloLector);
    });
  }

  for (const { ruta, titulo } of PUBLICAS) {
    test(`sin sesión: ${ruta}`, async ({ cliente }) => {
      await visitar(cliente, ruta, titulo);
    });
  }
});
