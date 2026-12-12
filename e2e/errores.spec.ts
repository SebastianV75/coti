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

  test("la página 404 está en español y ofrece volver al tablero", async ({ page, allowConsole }) => {
    allowConsole.push(RECURSO_404);
    await page.goto("/cotizacion/no-existe");
    await expect(page.getByText("This page could not be found.")).toHaveCount(0);
    const volver = page.getByRole("main").getByRole("link", { name: "Ir a mis cotizaciones" });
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

test.describe("CORS de la API", () => {
  test("solo el listado que lee el panel de Deska se abre a otros orígenes", async ({ request }) => {
    const listado = await request.get("/api/quotes", { headers: { Origin: "https://deska.dev" } });
    expect(listado.headers()["access-control-allow-origin"]).toBe("*");
    const { quotes } = (await listado.json()) as { quotes: Record<string, unknown>[] };
    expect(quotes.length).toBeGreaterThan(0);
    for (const q of quotes) {
      expect(q).not.toHaveProperty("transcripcion");
      expect(q).not.toHaveProperty("items");
      expect(q.cliente).not.toHaveProperty("direccion");
    }

    for (const ruta of ["/api/catalogo", "/api/negocio", "/api/quotes/e2e-enviada"]) {
      const res = await request.get(ruta, { headers: { Origin: "https://deska.dev" } });
      expect(res.ok(), ruta).toBe(true);
      expect(res.headers()["access-control-allow-origin"], ruta).toBeUndefined();
      // Las demás cabeceras de seguridad siguen ahí.
      expect(res.headers()["x-content-type-options"], ruta).toBe("nosniff");
    }
  });
});
