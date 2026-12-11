import { expect, test } from "./base";

// Chromium registra todo 404 como "Failed to load resource" en la consola: aquí es lo esperado.
const RECURSO_404 = /status of 404/;

test.describe("Rutas inexistentes", () => {
  for (const ruta of ["/cotizacion/no-existe", "/pagar/no-existe", "/ruta-que-no-existe"]) {
    test(`${ruta} responde 404 con una página`, async ({ page, allowConsole }) => {
      allowConsole.push(RECURSO_404);
      const res = await page.goto(ruta);
      expect(res?.status()).toBe(404);
      await expect(page.getByText(/404/).first()).toBeVisible();
      await expect(page.getByText(/could not be found|no se encontr|no existe/i).first()).toBeVisible();
    });
  }

  test.fixme("la página 404 está en español y ofrece volver al tablero", async ({ page, allowConsole }) => {
    // Bug de producto: no hay app/not-found.tsx, así que se ve la 404 por defecto de Next
    // en inglés ("This page could not be found.") y sin link de regreso.
    allowConsole.push(RECURSO_404);
    await page.goto("/cotizacion/no-existe");
    await expect(page.getByText("This page could not be found.")).toHaveCount(0);
    await expect(page.getByRole("link", { name: /inicio|cotizaciones|tablero/i })).toBeVisible();
  });

  test("la API devuelve errores claros", async ({ request }) => {
    const get = await request.get("/api/quotes/no-existe");
    expect(get.status()).toBe(404);
    expect(await get.json()).toEqual({ error: "No encontrada" });

    const pdf = await request.get("/api/quotes/no-existe/pdf");
    expect(pdf.status()).toBe(404);

    const patchInvalido = await request.patch("/api/quotes/e2e-borrador", { data: { status: "inventado" } });
    expect(patchInvalido.status()).toBe(400);
    expect(await patchInvalido.json()).toEqual({ error: "Estado inválido" });

    const patchSinId = await request.patch("/api/quotes/no-existe", { data: { status: "enviada" } });
    expect(patchSinId.status()).toBe(404);

    const postVacio = await request.post("/api/quotes", { multipart: { note: "" } });
    expect(postVacio.status()).toBe(400);
    expect((await postVacio.json()).error).toMatch(/al menos una foto/);
  });
});
