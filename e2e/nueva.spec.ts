import path from "node:path";
import type { Page } from "@playwright/test";
import { expect, expectNoHorizontalOverflow, getQuote, mx0, test } from "./base";

const FOTO = path.join(__dirname, "fixtures", "azotea.jpg");

// Resultado fijo del modo demo (lib/ai.ts demoRead): 4 conceptos del catálogo.
const DEMO = { subtotal: 22720, iva: 3635.2, total: 26355.2, anticipo: 13177.6 };

const PASOS = [
  // Con nota escrita y sin audio, el agente dice que leyó la nota.
  /Escuché la nota de voz|No había audio: leí la nota escrita/,
  /Leí \d+ fotos? del trabajo/,
  "Consulté tus precios",
  "Calculé la cotización",
  "Armé el PDF",
  "Redacté el mensaje para el cliente",
];

async function esperarCotizacion(page: Page) {
  const consola = page.getByRole("complementary");
  for (const paso of PASOS) {
    await expect(consola.getByText(paso)).toBeVisible();
  }
  await expect(consola.getByText("Listo", { exact: true })).toBeVisible();
  await expect(consola.getByText("Demo", { exact: true })).toBeVisible();
  return consola;
}

test.describe("Nueva cotización (/nueva)", () => {
  test("con una foto: el agente muestra sus pasos y llega a la cotización", async ({ page }) => {
    await page.goto("/nueva");
    const generar = page.getByRole("button", { name: "Generar cotización" });
    await expect(generar).toBeDisabled();
    await expect(page.getByText("Agrega al menos una foto, una nota de voz o una nota escrita.")).toBeVisible();

    await page.getByLabel("Tomar o subir foto").setInputFiles(FOTO);
    await expect(page.getByRole("img", { name: "Foto 1" })).toBeVisible();
    await expect(page.getByText("1/6", { exact: true })).toBeVisible();
    await expect(generar).toBeEnabled();

    await generar.click();
    await expect(page.getByRole("button", { name: "Armando tu cotización…" })).toBeDisabled();

    const consola = await esperarCotizacion(page);
    await expect(consola.getByText("Total con IVA")).toBeVisible();
    await expect(consola.getByText(mx0(DEMO.total), { exact: true })).toBeVisible();
    await expect(consola).toContainText(`Anticipo para arrancar: ${mx0(DEMO.anticipo)}`);

    await expect(consola.getByText("Cotización lista")).toBeVisible();
    const folio = ((await consola.getByText(/^COT-\d{4}-\d{4}$/).textContent()) ?? "").trim();

    await consola.getByRole("link", { name: /Ver y enviar la cotización/ }).click();
    await expect(page).toHaveURL(/\/cotizacion\/[0-9a-f-]{36}$/);
    await expect(page.getByRole("heading", { level: 1, name: /Laura Mendoza/ })).toBeVisible();
    await expect(page.getByText(folio).first()).toBeVisible();
    await expect(page.getByRole("main").getByText("Borrador", { exact: true })).toBeVisible();

    // La cotización quedó guardada con una foto y los importes del demo.
    const id = page.url().split("/").pop()!;
    const q = await getQuote(page.request, id);
    expect(q.fotos).toBe(1);
    expect(q.folio).toBe(folio);
    expect(q.total).toBe(DEMO.total);
    expect(q.steps).toHaveLength(PASOS.length);
  });

  test("con nota de voz grabada (micrófono simulado) y foto", async ({ page }) => {
    await page.goto("/nueva");
    await page.getByLabel("Tomar o subir foto").setInputFiles(FOTO);

    await page.getByRole("button", { name: "Grabar nota de voz" }).click();
    await expect(page.getByText(/Grabando 0:0[1-9]/)).toBeVisible();
    await page.getByRole("button", { name: "Terminar grabación" }).click();
    await expect(page.getByText(/Nota grabada/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Borrar y grabar otra vez" })).toBeVisible();

    const peticion = page.waitForRequest((r) => r.method() === "POST" && new URL(r.url()).pathname === "/api/quotes");
    await page.getByRole("button", { name: "Generar cotización" }).click();
    const cuerpo = (await peticion).postDataBuffer()!.toString("latin1");
    expect(cuerpo).toContain('name="audio"');
    expect(cuerpo).toContain('name="photos"');

    await esperarCotizacion(page);
    await page.getByRole("link", { name: /Ver y enviar la cotización/ }).click();
    await expect(page).toHaveURL(/\/cotizacion\//);
  });

  test("solo con nota escrita (sin foto ni audio)", async ({ page }) => {
    await page.goto("/nueva");
    const generar = page.getByRole("button", { name: "Generar cotización" });
    const nota = page.getByLabel(/Nota escrita/);

    await nota.fill("ok");
    await expect(generar).toBeDisabled();

    await nota.fill("Pintar la sala de Roberto, 40 metros");
    await expect(generar).toBeEnabled();
    await generar.click();
    await esperarCotizacion(page);
    await page.getByRole("link", { name: /Ver y enviar la cotización/ }).click();
    await expect(page).toHaveURL(/\/cotizacion\//);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  });

  test("quitar una foto antes de generar", async ({ page }) => {
    await page.goto("/nueva");
    await page.getByLabel("Tomar o subir foto").setInputFiles([FOTO, FOTO]);
    await expect(page.getByText("2/6", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Quitar foto 1" }).click();
    await expect(page.getByText("1/6", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Quitar foto 1" }).click();
    await expect(page.getByText("0/6", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Generar cotización" })).toBeDisabled();
  });

  test("si el servidor falla muestra el error y permite reintentar", async ({ page, allowConsole }) => {
    // El navegador registra la respuesta 500 simulada como error de recurso: es lo esperado aquí.
    allowConsole.push(/status of 500/);
    await page.goto("/nueva");
    await page.getByLabel(/Nota escrita/).fill("Reparar fuga en el baño principal");

    let fallar = true;
    await page.route("**/api/quotes", async (route) => {
      if (route.request().method() === "POST" && fallar) {
        fallar = false;
        await route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "Error inesperado" }) });
      } else {
        await route.continue();
      }
    });

    await page.getByRole("button", { name: "Generar cotización" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Error inesperado" })).toBeVisible();
    await expect(page.getByText("Se detuvo")).toBeVisible();
    await expect(page.getByRole("button", { name: "Generar cotización" })).toBeEnabled();
    // Lo capturado sigue ahí.
    await expect(page.getByLabel(/Nota escrita/)).toHaveValue("Reparar fuga en el baño principal");

    await page.getByRole("button", { name: "Generar cotización" }).click();
    await esperarCotizacion(page);
  });

  test("en celular no hay desbordamiento horizontal ni antes ni después de generar", async ({ page }) => {
    await page.goto("/nueva");
    await expectNoHorizontalOverflow(page);
    await page.getByLabel("Tomar o subir foto").setInputFiles(FOTO);
    await page.getByRole("button", { name: "Generar cotización" }).click();
    await esperarCotizacion(page);
    await expectNoHorizontalOverflow(page);
  });
});
