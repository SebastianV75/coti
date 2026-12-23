import { expect, test } from "./base";
import { ID } from "./seed";

// Chromium logs every 404 as "Failed to load resource" in the console: here it is expected.
const RESOURCE_404 = /status of 404/;

test.describe("Nonexistent routes", () => {
  for (const route of ["/cotizacion/no-existe", "/pagar/no-existe", "/ruta-que-no-existe"]) {
    test(`${route} responds 404 with a page`, async ({ page, allowConsole }) => {
      allowConsole.push(RESOURCE_404);
      const res = await page.goto(route);
      expect(res?.status()).toBe(404);
      await expect(page.getByRole("heading", { level: 1, name: "No encontramos esta página" })).toBeVisible();
    });
  }

  test("the 404 page is in Spanish and offers going back to the start", async ({ page, allowConsole }) => {
    allowConsole.push(RESOURCE_404);
    await page.goto("/cotizacion/no-existe");
    await expect(page.getByText("This page could not be found.")).toHaveCount(0);
    const backLink = page.getByRole("main").getByRole("link", { name: "Ir al inicio" });
    await expect(backLink).toBeVisible();
    await backLink.click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("heading", { level: 2, name: "Cotizaciones" })).toBeVisible();
  });

  test("the API returns clear errors", { tag: "@smoke" }, async ({ request }) => {
    const get = await request.get("/api/quotes/no-existe");
    expect(get.status()).toBe(404);
    expect((await get.json()).error).toMatch(/no encontramos/i);

    const pdf = await request.get("/api/quotes/no-existe/pdf");
    expect(pdf.status()).toBe(404);

    const invalidPatch = await request.patch(`/api/quotes/${ID.borrador}`, { data: { status: "inventado" } });
    expect(invalidPatch.status()).toBe(400);
    expect((await invalidPatch.json()).error).toEqual(expect.any(String));

    const patchWithoutId = await request.patch("/api/quotes/no-existe", { data: { status: "sent" } });
    expect(patchWithoutId.status()).toBe(404);

    const postEmpty = await request.post("/api/quotes", { multipart: { note: "" } });
    expect(postEmpty.status()).toBe(400);
    expect((await postEmpty.json()).error).toMatch(/al menos una foto/);
  });
});

// Next loses bodies that arrive in pieces when the middleware runs on Node.js, unless it is patched (pnpm-workspace.yaml).
test("large photos arrive whole", { tag: "@smoke" }, async ({ request }) => {
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(9 * 1024 * 1024)]);
  const form = new FormData();
  form.append("note", "Impermeabilizar azotea de 40 m2");
  for (const name of ["a.jpg", "b.jpg"]) form.append("photos", new File([jpeg], name, { type: "image/jpeg" }));
  const res = await request.post("/api/quotes", { multipart: form });
  expect(res.status()).toBe(200);
  expect((await res.json()).quote.photos).toBe(2);
});

test("no API route is open to other origins", { tag: "@smoke" }, async ({ request }) => {
  for (const route of ["/api/quotes", "/api/catalogo", `/api/quotes/${ID.enviada}`]) {
    const res = await request.get(route, { headers: { Origin: "https://otro-sitio.example" } });
    expect(res.ok(), route).toBe(true);
    expect(res.headers()["access-control-allow-origin"], route).toBeUndefined();
    expect(res.headers()["x-content-type-options"], route).toBe("nosniff");
  }
  const writing = await request.patch(`/api/quotes/${ID.enviada}`, {
    headers: { Origin: "https://otro-sitio.example" },
    data: { status: "lost" },
  });
  expect(writing.status()).toBe(403);
});

test.describe("No signal", () => {
  test("notifies in the bar and goes away when the connection returns", async ({ page, context, allowConsole }) => {
    // The prefetch of the other sections that was on its way fails when the network is cut: it is expected.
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
