import { expect, test } from "./base";

// Chromium registra todo 404 como "Failed to load resource" en la consola: aquí es lo esperado.
const RESOURCE_404 = /status of 404/;

test.describe("Rutas inexistentes", () => {
  for (const route of ["/cotizacion/no-existe", "/pagar/no-existe", "/ruta-que-no-existe"]) {
    test(`${route} responde 404 con una página`, async ({ page, allowConsole }) => {
      allowConsole.push(RESOURCE_404);
      const res = await page.goto(route);
      expect(res?.status()).toBe(404);
      await expect(page.getByRole("heading", { level: 1, name: "No encontramos esta página" })).toBeVisible();
    });
  }

  test("la página 404 está en español y ofrece volver al inicio", async ({ page, allowConsole }) => {
    allowConsole.push(RESOURCE_404);
    await page.goto("/cotizacion/no-existe");
    await expect(page.getByText("This page could not be found.")).toHaveCount(0);
    const volver = page.getByRole("main").getByRole("link", { name: "Ir al inicio" });
    await expect(volver).toBeVisible();
    await volver.click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("heading", { level: 2, name: "Cotizaciones" })).toBeVisible();
  });

  test("la API devuelve errores claros", async ({ request }) => {
    const get = await request.get("/api/quotes/no-existe");
    expect(get.status()).toBe(404);
    expect((await get.json()).error).toMatch(/no encontramos/i);

    const pdf = await request.get("/api/quotes/no-existe/pdf");
    expect(pdf.status()).toBe(404);

    const invalidPatch = await request.patch("/api/quotes/e2e-borrador", { data: { status: "inventado" } });
    expect(invalidPatch.status()).toBe(400);
    expect((await invalidPatch.json()).error).toEqual(expect.any(String));

    const patchWithoutId = await request.patch("/api/quotes/no-existe", { data: { status: "sent" } });
    expect(patchWithoutId.status()).toBe(404);

    const postEmpty = await request.post("/api/quotes", { multipart: { note: "" } });
    expect(postEmpty.status()).toBe(400);
    expect((await postEmpty.json()).error).toMatch(/al menos una foto/);
  });
});

test("ninguna ruta de la API se abre a otros orígenes", async ({ request }) => {
  for (const route of ["/api/quotes", "/api/catalogo", "/api/quotes/e2e-enviada"]) {
    const res = await request.get(route, { headers: { Origin: "https://otro-sitio.example" } });
    expect(res.ok(), route).toBe(true);
    expect(res.headers()["access-control-allow-origin"], route).toBeUndefined();
    expect(res.headers()["x-content-type-options"], route).toBe("nosniff");
  }
  const writing = await request.patch("/api/quotes/e2e-enviada", {
    headers: { Origin: "https://otro-sitio.example" },
    data: { status: "lost" },
  });
  expect(writing.status()).toBe(403);
});

test.describe("Sin señal", () => {
  test("avisa en la barra y se quita al volver la conexión", async ({ page, context, allowConsole }) => {
    // La precarga de las otras secciones que iba en camino falla al cortar la red: es lo esperado.
    allowConsole.push(/Failed to fetch RSC payload/);
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    const notice = page.getByText(/Sin señal\./);
    await expect(notice).toHaveCount(0);
    await context.setOffline(true);
    await expect(notice).toBeVisible();
    await expect(page.getByRole("status").filter({ hasText: "Sin señal." })).toContainText("guárdalo cuando vuelva");
    await context.setOffline(false);
    await expect(notice).toHaveCount(0);
  });
});
