import AxeBuilder from "@axe-core/playwright";
import type { Result } from "axe-core";
import type { Page, TestInfo } from "@playwright/test";
import { expect, test } from "./base";
import { A11Y_BASELINE } from "./a11y-baseline";
import { codeFor } from "./codigo";

const PAGES = [
  { name: "tablero", route: "/" },
  { name: "nueva", route: "/nueva" },
  { name: "precios", route: "/precios" },
  { name: "negocio", route: "/negocio" },
  { name: "ayuda", route: "/ayuda" },
  { name: "cotizacion", route: "/cotizacion/e2e-enviada" },
  { name: "sistema", route: "/sistema" },
];

/** Lo que se abre sin cuenta. */
const PUBLIC_PAGES = [
  { name: "portada", route: "/" },
  { name: "entrar", route: "/entrar" },
  { name: "privacidad", route: "/privacidad" },
  { name: "terminos", route: "/terminos" },
  { name: "pagar-enviada", route: "/pagar/e2e-enviada" },
  { name: "pagar-aceptada", route: "/pagar/e2e-aceptada" },
];

async function review(page: Page): Promise<Result[]> {
  // A media transición, el contraste medido no es el que se ve al final. Las que mueve el scroll
  // no terminan solas (y no tocan la opacidad): solo se esperan las de tiempo.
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
  // Las moderadas y menores no rompen la suite; quedan como anotación informativa.
  for (const v of violations.filter((x) => x.impact !== "serious" && x.impact !== "critical")) {
    test.info().annotations.push({
      type: "a11y-info",
      description: `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`,
    });
  }
  return violations.filter((v) => v.impact === "serious" || v.impact === "critical");
}

/**
 * Falla con cualquier violación seria o crítica que NO esté en el baseline documentado
 * (e2e/a11y-baseline.ts). Lo que sí está en el baseline se reporta como anotación del test
 * para que el agente de UI lo arregle; al arreglarse se quita del baseline.
 */
function check(name: string, project: string, found: Result[], info: TestInfo) {
  const newOnes: string[] = [];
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
      newOnes.push(`${v.id} (${v.impact}): ${v.help}\n    ${noBaseline.join("\n    ")}`);
    }
  }
  expect(newOnes, `Violaciones nuevas de accesibilidad en ${name} (${project})`).toEqual([]);
}

test.describe("Accesibilidad (axe, serias y críticas)", () => {
  for (const { name, route } of PAGES) {
    test(`${name} (${route})`, async ({ page }, info) => {
      await page.goto(route);
      await page.waitForLoadState("networkidle");
      check(name, info.project.name, await review(page), info);
    });
  }

  for (const { name, route } of PUBLIC_PAGES) {
    test(`sin sesión: ${name} (${route})`, async ({ client }, info) => {
      await client.goto(route);
      await client.waitForLoadState("networkidle");
      check(name, info.project.name, await review(client), info);
    });
  }

  test("bienvenida: los tres pasos", async ({ client }, info) => {
    const email = `a11y-${info.project.name}-${Date.now()}@ejemplo.mx`;
    expect((await client.request.post("/api/acceso/codigo", { data: { email } })).ok()).toBe(true);
    const code = await codeFor(email);
    expect((await client.request.post("/api/acceso/entrar", { data: { email, code } })).ok()).toBe(true);

    await client.goto("/bienvenida");
    await client.getByRole("button", { name: "Continuar" }).click();
    await expect(client.getByLabel("Nombre del negocio")).toHaveAttribute("aria-invalid", "true");
    check("bienvenida-1", info.project.name, await review(client), info);
    await client.getByLabel("Nombre del negocio").fill("Azoteas del Valle");
    await client.getByLabel("WhatsApp del negocio").fill("33 1111 2222");
    await client.getByLabel("Ciudad").fill("Guadalajara");
    await client.getByRole("button", { name: "Continuar" }).click();
    await expect(client.getByRole("heading", { level: 1, name: "¿Con qué condiciones trabajas?" })).toBeFocused();
    check("bienvenida-2", info.project.name, await review(client), info);
    await client.getByRole("button", { name: "Continuar" }).click();
    await client.getByRole("button", { name: "Pintura", exact: true }).click();
    check("bienvenida-3", info.project.name, await review(client), info);
  });

  test("nueva: consola del agente con la cotización lista", async ({ page }, info) => {
    await page.goto("/nueva");
    await page.getByLabel(/Nota escrita/).fill("Impermeabilizar la azotea de Laura, 78 metros");
    await page.getByRole("button", { name: "Generar cotización" }).click();
    await expect(page.getByRole("link", { name: /Ver la cotización completa/ })).toBeVisible();
    check("nueva-lista", info.project.name, await review(page), info);
  });

  test("nueva: con el ejemplo cargado y con la cotización lista", async ({ page }, info) => {
    await page.goto("/nueva");
    await page.getByRole("button", { name: "Usar el ejemplo" }).click();
    await expect(page.getByRole("heading", { name: "Ejemplo cargado" })).toBeVisible();
    check("nueva-ejemplo", info.project.name, await review(page), info);
    await page.getByRole("button", { name: "Generar cotización" }).click();
    await expect(page.getByRole("link", { name: /Ver la cotización completa/ })).toBeVisible();
    check("nueva-ejemplo-lista", info.project.name, await review(page), info);
  });

  test("cotizacion: mensaje de WhatsApp desplegado", async ({ page }, info) => {
    await page.goto("/cotizacion/e2e-borrador");
    await page.getByText("Ver el mensaje de WhatsApp").click();
    check("cotizacion-mensaje", info.project.name, await review(page), info);
  });

  test("cotizacion: editor abierto", async ({ page }, info) => {
    await page.goto("/cotizacion/e2e-borrador");
    await page.getByRole("button", { name: "Editar cotización" }).click();
    await expect(page.getByRole("heading", { name: "Editar cotización" })).toBeFocused();
    check("cotizacion-editor", info.project.name, await review(page), info);
  });

  test("404 por defecto", async ({ page, allowConsole }, info) => {
    allowConsole.push(/status of 404/);
    await page.goto("/cotizacion/no-existe");
    check("404", info.project.name, await review(page), info);
  });
});
