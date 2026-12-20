import type { Page } from "@playwright/test";
import { expect, expectNoHorizontalOverflow, test } from "./base";

// El fixture `consoleGuard` (auto) falla cualquier test con errores de consola, errores de
// página o de hidratación. Este recorrido visita cada página principal para que eso se revise
// con la página recién cargada, desde cero y con una recarga.
// El tablero no muestra título (solo lo leen los lectores de pantalla): se revisa que exista.
const PAGES: { route: string; title: string | RegExp; screenReaderOnly?: boolean }[] = [
  { route: "/", title: "Tablero de cotizaciones", screenReaderOnly: true },
  { route: "/nueva", title: "Cuéntale el trabajo a Coti." },
  { route: "/precios", title: "Mis precios" },
  { route: "/negocio", title: "Mi negocio" },
  { route: "/ayuda", title: "Ayuda" },
  { route: "/cotizacion/e2e-enviada", title: /Roberto Salas/ },
  { route: "/cotizacion/e2e-pagada", title: /Laura Mendoza/ },
  { route: "/pagar/e2e-aceptada", title: /^Su cotización de / },
];

/** Lo que se abre sin cuenta. */
const PUBLIC: { route: string; title: string | RegExp }[] = [
  { route: "/", title: /./ },
  { route: "/entrar", title: "Entra o crea tu cuenta" },
  { route: "/pagar/e2e-enviada", title: /^Su cotización de / },
];

async function visit(page: Page, route: string, title: string | RegExp, screenReaderOnly = false) {
  const res = await page.goto(route);
  expect(res?.status()).toBe(200);
  const h1 = page.getByRole("heading", { level: 1, name: title });
  await (screenReaderOnly ? expect(h1).toBeAttached() : expect(h1).toBeVisible());
  await page.waitForLoadState("networkidle");

  await page.reload();
  await page.waitForLoadState("networkidle");
  await expectNoHorizontalOverflow(page);
}

test.describe("Sin errores de consola ni de hidratación", () => {
  for (const { route, title, screenReaderOnly } of PAGES) {
    test(`${route}`, async ({ page }) => {
      await visit(page, route, title, screenReaderOnly);
    });
  }

  for (const { route, title } of PUBLIC) {
    test(`sin sesión: ${route}`, async ({ client }) => {
      await visit(client, route, title);
    });
  }
});
