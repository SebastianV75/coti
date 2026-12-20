import AxeBuilder from "@axe-core/playwright";
import type { Result } from "axe-core";
import type { Page, TestInfo } from "@playwright/test";
import { expect, test } from "./base";
import { A11Y_BASELINE } from "./a11y-baseline";
import { codigoPara } from "./codigo";

const PAGINAS = [
  { nombre: "tablero", ruta: "/" },
  { nombre: "nueva", ruta: "/nueva" },
  { nombre: "precios", ruta: "/precios" },
  { nombre: "negocio", ruta: "/negocio" },
  { nombre: "ayuda", ruta: "/ayuda" },
  { nombre: "cotizacion", ruta: "/cotizacion/e2e-enviada" },
  { nombre: "sistema", ruta: "/sistema" },
];

/** Lo que se abre sin cuenta. */
const PAGINAS_PUBLICAS = [
  { nombre: "portada", ruta: "/" },
  { nombre: "entrar", ruta: "/entrar" },
  { nombre: "privacidad", ruta: "/privacidad" },
  { nombre: "terminos", ruta: "/terminos" },
  { nombre: "pagar-enviada", ruta: "/pagar/e2e-enviada" },
  { nombre: "pagar-aceptada", ruta: "/pagar/e2e-aceptada" },
];

async function revisar(page: Page): Promise<Result[]> {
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
function comprobar(nombre: string, proyecto: string, violaciones: Result[], info: TestInfo) {
  const nuevas: string[] = [];
  for (const v of violaciones) {
    const objetivos = v.nodes.map((n) => n.target.join(" "));
    const conocidos = A11Y_BASELINE[`${nombre}:${v.id}`] ?? [];
    const sinBaseline = objetivos.filter((t) => !conocidos.includes(t));
    if (conocidos.length) {
      info.annotations.push({
        type: "a11y-baseline",
        description: `${v.id} (${v.impact}) en ${objetivos.length} elemento(s): ${objetivos.join(" | ")}`,
      });
    }
    if (sinBaseline.length || !conocidos.length) {
      nuevas.push(`${v.id} (${v.impact}): ${v.help}\n    ${sinBaseline.join("\n    ")}`);
    }
  }
  expect(nuevas, `Violaciones nuevas de accesibilidad en ${nombre} (${proyecto})`).toEqual([]);
}

test.describe("Accesibilidad (axe, serias y críticas)", () => {
  for (const { nombre, ruta } of PAGINAS) {
    test(`${nombre} (${ruta})`, async ({ page }, info) => {
      await page.goto(ruta);
      await page.waitForLoadState("networkidle");
      comprobar(nombre, info.project.name, await revisar(page), info);
    });
  }

  for (const { nombre, ruta } of PAGINAS_PUBLICAS) {
    test(`sin sesión: ${nombre} (${ruta})`, async ({ cliente }, info) => {
      await cliente.goto(ruta);
      await cliente.waitForLoadState("networkidle");
      comprobar(nombre, info.project.name, await revisar(cliente), info);
    });
  }

  test("tablero: barra lateral angosta", async ({ page }, info) => {
    test.skip(info.project.name !== "escritorio", "en celular no hay barra lateral");
    await page.goto("/");
    await page.getByRole("button", { name: "Contraer la barra" }).click();
    comprobar("tablero-angosta", info.project.name, await revisar(page), info);
  });

  test("bienvenida: los tres pasos", async ({ cliente }, info) => {
    const correo = `a11y-${info.project.name}-${Date.now()}@ejemplo.mx`;
    expect((await cliente.request.post("/api/acceso/codigo", { data: { correo } })).ok()).toBe(true);
    const codigo = await codigoPara(correo);
    expect((await cliente.request.post("/api/acceso/entrar", { data: { correo, codigo } })).ok()).toBe(true);

    await cliente.goto("/bienvenida");
    await cliente.getByRole("button", { name: "Continuar" }).click();
    await expect(cliente.getByLabel("Nombre del negocio")).toHaveAttribute("aria-invalid", "true");
    comprobar("bienvenida-1", info.project.name, await revisar(cliente), info);
    await cliente.getByLabel("Nombre del negocio").fill("Azoteas del Valle");
    await cliente.getByLabel("WhatsApp del negocio").fill("33 1111 2222");
    await cliente.getByLabel("Ciudad").fill("Guadalajara");
    await cliente.getByRole("button", { name: "Continuar" }).click();
    await expect(cliente.getByRole("heading", { level: 1, name: "¿Con qué condiciones trabajas?" })).toBeFocused();
    comprobar("bienvenida-2", info.project.name, await revisar(cliente), info);
    await cliente.getByRole("button", { name: "Continuar" }).click();
    await cliente.getByRole("button", { name: "Pintura", exact: true }).click();
    comprobar("bienvenida-3", info.project.name, await revisar(cliente), info);
  });

  test("nueva: consola del agente con la cotización lista", async ({ page }, info) => {
    await page.goto("/nueva");
    await page.getByLabel(/Nota escrita/).fill("Impermeabilizar la azotea de Laura, 78 metros");
    await page.getByRole("button", { name: "Generar cotización" }).click();
    await expect(page.getByRole("link", { name: /Ver la cotización completa/ })).toBeVisible();
    comprobar("nueva-lista", info.project.name, await revisar(page), info);
  });

  test("nueva: con el ejemplo cargado y con la cotización lista", async ({ page }, info) => {
    await page.goto("/nueva");
    await page.getByRole("button", { name: "Usar el ejemplo" }).click();
    await expect(page.getByRole("heading", { name: "Ejemplo cargado" })).toBeVisible();
    comprobar("nueva-ejemplo", info.project.name, await revisar(page), info);
    await page.getByRole("button", { name: "Generar cotización" }).click();
    await expect(page.getByRole("link", { name: /Ver la cotización completa/ })).toBeVisible();
    comprobar("nueva-ejemplo-lista", info.project.name, await revisar(page), info);
  });

  test("cotizacion: mensaje de WhatsApp desplegado", async ({ page }, info) => {
    await page.goto("/cotizacion/e2e-borrador");
    await page.getByText("Ver el mensaje de WhatsApp").click();
    comprobar("cotizacion-mensaje", info.project.name, await revisar(page), info);
  });

  test("cotizacion: editor abierto", async ({ page }, info) => {
    await page.goto("/cotizacion/e2e-borrador");
    await page.getByRole("button", { name: "Editar cotización" }).click();
    await expect(page.getByRole("heading", { name: "Editar cotización" })).toBeFocused();
    comprobar("cotizacion-editor", info.project.name, await revisar(page), info);
  });

  test("404 por defecto", async ({ page, allowConsole }, info) => {
    allowConsole.push(/status of 404/);
    await page.goto("/cotizacion/no-existe");
    comprobar("404", info.project.name, await revisar(page), info);
  });
});
