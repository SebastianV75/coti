import type { Page } from "@playwright/test";
import { expect, expectNoHorizontalOverflow, test } from "./base";
import { ID, label } from "./seed";

// The `consoleGuard` fixture (auto) fails any test with console errors, page errors or
// hydration errors. This walkthrough visits each main page so that this is checked
// with the page freshly loaded, from scratch and with a reload.
// The dashboard shows no title (only screen readers read it): it is checked that it exists.
const PAGES: { route: string; title: string | RegExp; screenReaderOnly?: boolean }[] = [
  { route: "/", title: "Tablero de cotizaciones", screenReaderOnly: true },
  { route: "/nueva", title: "Cuéntale el trabajo a Coti." },
  { route: "/precios", title: "Mis precios" },
  { route: "/negocio", title: "Mi negocio" },
  { route: "/ayuda", title: "Ayuda" },
  { route: `/cotizacion/${ID.enviada}`, title: /Roberto Salas/ },
  { route: `/cotizacion/${ID.pagada}`, title: /Laura Mendoza/ },
  { route: `/pagar/${ID.aceptada}`, title: /^Su cotización de / },
];

/** What opens without an account. */
const PUBLIC: { route: string; title: string | RegExp }[] = [
  { route: "/", title: /./ },
  { route: "/entrar", title: "Entra o crea tu cuenta" },
  { route: `/pagar/${ID.enviada}`, title: /^Su cotización de / },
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

test.describe("No console or hydration errors", { tag: "@smoke" }, () => {
  for (const { route, title, screenReaderOnly } of PAGES) {
    test(`${label(route)}`, async ({ page }) => {
      await visit(page, route, title, screenReaderOnly);
    });
  }

  for (const { route, title } of PUBLIC) {
    test(`signed out: ${label(route)}`, async ({ client }) => {
      await visit(client, route, title);
    });
  }
});
