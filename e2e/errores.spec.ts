import { expect, test } from "./base";

// Chromium registra todo 404 como "Failed to load resource" en la consola: aquí es lo esperado.
const RECURSO_404 = /status of 404/;

test.describe("Rutas inexistentes", () => {
  for (const ruta of ["/cotizacion/no-existe", "/pagar/no-existe", "/ruta-que-no-existe"]) {
    test(`${ruta} responde 404 con una página`, async ({ page, allowConsole }) => {
      allowConsole.push(RECURSO_404);
      const res = await page.goto(ruta);
      expect(res?.status()).toBe(404);
      await expect(page.getByRole("heading", { level: 1, name: "No encontramos esta página" })).toBeVisible();
    });
  }

  test("la página 404 está en español y ofrece volver al inicio", async ({ page, allowConsole }) => {
    allowConsole.push(RECURSO_404);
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

    const patchInvalido = await request.patch("/api/quotes/e2e-borrador", { data: { status: "inventado" } });
    expect(patchInvalido.status()).toBe(400);
    expect((await patchInvalido.json()).error).toEqual(expect.any(String));

    const patchSinId = await request.patch("/api/quotes/no-existe", { data: { status: "enviada" } });
    expect(patchSinId.status()).toBe(404);

    const postVacio = await request.post("/api/quotes", { multipart: { note: "" } });
    expect(postVacio.status()).toBe(400);
    expect((await postVacio.json()).error).toMatch(/al menos una foto/);
  });
});

test("ninguna ruta de la API se abre a otros orígenes", async ({ request }) => {
  for (const ruta of ["/api/quotes", "/api/catalogo", "/api/quotes/e2e-enviada"]) {
    const res = await request.get(ruta, { headers: { Origin: "https://otro-sitio.example" } });
    expect(res.ok(), ruta).toBe(true);
    expect(res.headers()["access-control-allow-origin"], ruta).toBeUndefined();
    expect(res.headers()["x-content-type-options"], ruta).toBe("nosniff");
  }
  const escritura = await request.patch("/api/quotes/e2e-enviada", {
    headers: { Origin: "https://otro-sitio.example" },
    data: { status: "perdida" },
  });
  expect(escritura.status()).toBe(403);
});
