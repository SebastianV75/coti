import AxeBuilder from "@axe-core/playwright";
import type { Result } from "axe-core";
import type { Page, TestInfo } from "@playwright/test";
import { expect, test } from "./base";
import { ID, label } from "./seed";
import { A11Y_BASELINE } from "./a11y-baseline";
import { GUIDES } from "../lib/guides";
import { codeFor } from "./code";
import { mockReading } from "./reading";

const PAGES = [
  { name: "dashboard", route: "/" },
  { name: "new-quote", route: "/nueva" },
  { name: "prices", route: "/precios" },
  { name: "business", route: "/negocio" },
  { name: "help", route: "/ayuda" },
  { name: "quote", route: `/cotizacion/${ID.enviada}` },
  { name: "design-system", route: "/sistema" },
];

/** What opens without an account. */
const PUBLIC_PAGES = [
  { name: "landing", route: "/" },
  { name: "sign-in", route: "/entrar" },
  { name: "privacy", route: "/privacidad" },
  { name: "terms", route: "/terminos" },
  { name: "guides", route: "/guias" },
  ...Object.values(GUIDES).map(({ path }) => ({ name: path.slice(1), route: path })),
  { name: "client-sent", route: `/pagar/${ID.enviada}` },
  { name: "client-accepted", route: `/pagar/${ID.aceptada}` },
];

async function review(page: Page): Promise<Result[]> {
  // Mid-transition, the measured contrast is not what is seen at the end. The ones driven by scroll
  // do not finish on their own (and do not touch opacity): only the timed ones are awaited.
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.timeline === document.timeline && a.effect?.getTiming().iterations !== Infinity)
        .map((a) => a.finished.catch(() => {}))
    )
  );
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
    .analyze();
  // Moderate and minor ones do not break the suite; they are kept as informational annotations.
  for (const v of violations.filter((x) => x.impact !== "serious" && x.impact !== "critical")) {
    test.info().annotations.push({
      type: "a11y-info",
      description: `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`,
    });
  }
  return violations.filter((v) => v.impact === "serious" || v.impact === "critical");
}

/**
 * Fails on any serious or critical violation that is NOT in the documented baseline
 * (e2e/a11y-baseline.ts). What is in the baseline is reported as a test annotation
 * for the UI agent to fix; once fixed, it is removed from the baseline.
 */
function check(name: string, project: string, found: Result[], info: TestInfo) {
  const newViolations: string[] = [];
  for (const v of found) {
    const targets = v.nodes.map((n) => n.target.join(" "));
    const known = A11Y_BASELINE[`${name}:${v.id}`] ?? [];
    const noBaseline = targets.filter((t) => !known.includes(t));
    if (known.length) {
      info.annotations.push({
        type: "a11y-baseline",
        description: `${v.id} (${v.impact}) en ${targets.length} elemento(s): ${targets.join(" | ")}`,
      });
    }
    if (noBaseline.length || !known.length) {
      newViolations.push(`${v.id} (${v.impact}): ${v.help}\n    ${noBaseline.join("\n    ")}`);
    }
  }
  expect(newViolations, `New accessibility violations in ${name} (${project})`).toEqual([]);
}

test.describe("Accessibility (axe, serious and critical)", { tag: "@mobile" }, () => {
  for (const { name, route } of PAGES) {
    test(`${name} (${label(route)})`, async ({ page }, info) => {
      await page.goto(route);
      await page.waitForLoadState("networkidle");
      check(name, info.project.name, await review(page), info);
    });
  }

  for (const { name, route } of PUBLIC_PAGES) {
    test(`signed out: ${name} (${label(route)})`, async ({ client }, info) => {
      await client.goto(route);
      await client.waitForLoadState("networkidle");
      check(name, info.project.name, await review(client), info);
    });
  }

  test("dashboard: narrow sidebar", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop", "there is no sidebar on phones");
    await page.goto("/");
    await page.getByRole("button", { name: "Contraer la barra" }).click();
    check("dashboard-rail", info.project.name, await review(page), info);
  });

  test("bienvenida: the two steps", async ({ client }, info) => {
    const email = `a11y-${info.project.name}-${Date.now()}@ejemplo.mx`;
    expect((await client.request.post("/api/acceso/codigo", { data: { email } })).ok()).toBe(true);
    const code = await codeFor(email);
    expect((await client.request.post("/api/acceso/entrar", { data: { email, code } })).ok()).toBe(true);

    await client.goto("/bienvenida");
    await client.getByRole("button", { name: "Continuar" }).click();
    await expect(client.getByLabel("Nombre del negocio")).toHaveAttribute("aria-invalid", "true");
    check("onboarding-1", info.project.name, await review(client), info);
    await client.getByLabel("Nombre del negocio").fill("Azoteas del Valle");
    await client.getByLabel("WhatsApp del negocio").fill("33 1111 2222");
    await client.getByLabel("Ciudad").fill("Guadalajara");
    await client.getByRole("button", { name: /Cambiar las condiciones/ }).click();
    check("onboarding-conditions", info.project.name, await review(client), info);
    await client.getByRole("button", { name: "Continuar" }).click();
    await expect(client.getByRole("heading", { level: 1, name: "¿Qué trabajos haces?" })).toBeFocused();
    await mockReading(client);
    await client.getByTestId("price-reader").locator('input[type="file"][multiple]').setInputFiles("public/ejemplo/azotea-mini.jpg");
    await expect(client.getByTestId("read-row")).toHaveCount(2);
    await client.getByRole("button", { name: "Pintura", exact: true }).click();
    check("onboarding-2", info.project.name, await review(client), info);
  });

  test("precios: reading and reviewing a photo", async ({ page }, info) => {
    await mockReading(page);
    await page.goto("/precios");
    await page.getByRole("button", { name: /Foto o voz/ }).click();
    check("prices-reader", info.project.name, await review(page), info);
    await page.getByTestId("price-reader").locator('input[type="file"][multiple]').setInputFiles("public/ejemplo/azotea-mini.jpg");
    await expect(page.getByTestId("read-review")).toBeVisible();
    check("prices-review", info.project.name, await review(page), info);
  });

  test("nueva: agent console with the quote ready", async ({ page }, info) => {
    await page.goto("/nueva");
    await page.getByLabel(/Nota escrita/).fill("Impermeabilizar la azotea de Laura, 78 metros");
    await page.getByRole("button", { name: "Generar cotización" }).click();
    await expect(page.getByRole("link", { name: /Ver la cotización completa/ })).toBeVisible();
    check("new-quote-ready", info.project.name, await review(page), info);
  });

  test("nueva: with the example loaded and with the quote ready", async ({ page }, info) => {
    await page.goto("/nueva");
    await page.getByRole("button", { name: "Usar el ejemplo" }).click();
    await expect(page.getByRole("heading", { name: "Ejemplo cargado" })).toBeVisible();
    check("new-quote-example", info.project.name, await review(page), info);
    await page.getByRole("button", { name: "Generar cotización" }).click();
    await expect(page.getByRole("link", { name: /Ver la cotización completa/ })).toBeVisible();
    check("new-quote-example-ready", info.project.name, await review(page), info);
  });

  test("nueva: with a quote waiting for signal and a recovered draft", async ({ page, allowConsole }, info) => {
    allowConsole.push(/ERR_FAILED/);
    await page.route("**/api/quotes", (route) => (route.request().method() === "POST" ? route.abort("failed") : route.continue()));
    await page.goto("/nueva");
    const note = page.getByLabel(/Nota escrita/);
    await note.fill("Pintar la sala de Roberto, 40 metros");
    await page.getByRole("button", { name: "Generar cotización" }).click();
    await expect(page.getByText("Pendiente de mandar")).toBeVisible();
    await note.fill("Resanar el muro de la entrada");
    await page.reload();
    await expect(page.getByText("Borrador recuperado.")).toBeVisible();
    await expect(page.getByText("Pendiente de mandar")).toBeVisible();
    check("new-quote-pending", info.project.name, await review(page), info);
    await page.goto("/");
    await expect(page.getByText("Tienes 1 cotización por mandar.")).toBeVisible();
    check("dashboard-pending", info.project.name, await review(page), info);

    await page.goto("/negocio");
    await page.getByRole("button", { name: "Cerrar sesión" }).click();
    await expect(page.getByRole("alertdialog")).toContainText("1 cotización por mandar y un borrador sin generar");
    check("sign-out-pending", info.project.name, await review(page), info);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: "Cerrar sesión", exact: true })).toBeFocused();
  });

  test("cotizacion: WhatsApp message expanded", async ({ page }, info) => {
    await page.goto(`/cotizacion/${ID.borrador}`);
    await page.getByText("Ver el mensaje de WhatsApp").click();
    check("quote-message", info.project.name, await review(page), info);
  });

  test("cotizacion: editor open", async ({ page }, info) => {
    await page.goto(`/cotizacion/${ID.borrador}`);
    await page.getByRole("button", { name: "Editar cotización" }).click();
    await expect(page.getByRole("heading", { name: "Editar cotización" })).toBeFocused();
    check("quote-editor", info.project.name, await review(page), info);
  });

  test("default 404", async ({ page, allowConsole }, info) => {
    allowConsole.push(/status of 404/);
    await page.goto("/cotizacion/no-existe");
    check("404", info.project.name, await review(page), info);
  });
});
