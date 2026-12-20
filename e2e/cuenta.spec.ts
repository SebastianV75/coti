import { expect, expectNoHorizontalOverflow, getQuote, test } from "./base";
import { codeFor } from "./codigo";
import type { Page } from "@playwright/test";

// Recorrido de alguien que no conoce Coti: sin sesión y con un correo que nadie ha usado.

let n = 0;
const newEmail = (project: string) => `nuevo-${project}-${Date.now()}-${++n}@ejemplo.mx`;

async function signIn(page: Page, email: string) {
  await page.getByLabel("Correo").fill(email);
  await page.getByRole("button", { name: "Mandarme el código" }).click();
  await expect(page.getByRole("heading", { name: "Revisa tu correo" })).toBeVisible();
  // Con los 6 números entra solo, sin tocar el botón.
  await page.getByLabel("Código").pressSequentially(await codeFor(email));
}

test.describe("Cuenta nueva", () => {
  test("de la portada a la primera cotización enviada, y volver a entrar", async ({ client: page, externalHits }, info) => {
    test.setTimeout(90_000);
    const email = newEmail(info.project.name);

    await page.goto("/");
    await page.getByRole("link", { name: "Crear mi cuenta" }).first().click();
    await expect(page).toHaveURL(/\/entrar$/);
    await signIn(page, email);

    // Paso 1: los datos del negocio. Sin lo obligatorio no avanza.
    await expect(page).toHaveURL(/\/bienvenida$/);
    await expect(page.getByRole("heading", { name: "¿Quién cotiza?" })).toBeVisible();
    await page.getByRole("button", { name: "Continuar" }).click();
    await expect(page.getByLabel("Nombre del negocio")).toHaveAttribute("aria-invalid", "true");
    await page.getByLabel("Nombre del negocio").fill("Azoteas del Valle");
    await page.getByLabel("WhatsApp del negocio").fill("33 1111 2222");
    await page.getByLabel("Ciudad").fill("Guadalajara");
    await expectNoHorizontalOverflow(page);
    await page.getByRole("button", { name: "Continuar" }).click();

    // Paso 2: si cierra y vuelve, sigue donde se quedó.
    await expect(page.getByRole("heading", { name: "¿Con qué condiciones trabajas?" })).toBeVisible();
    await page.goto("/");
    await expect(page).toHaveURL(/\/bienvenida$/);
    await expect(page.getByRole("heading", { name: "¿Con qué condiciones trabajas?" })).toBeVisible();
    await page.getByRole("button", { name: "Continuar" }).click();

    // Paso 3: una lista de precios para empezar, que se corrige ahí mismo.
    await page.getByRole("button", { name: "Impermeabilización", exact: true }).click();
    await page.getByRole("textbox", { name: /Limpieza y preparación de superficie/ }).fill("48");
    await expectNoHorizontalOverflow(page);
    await page.getByRole("button", { name: /^Guardar \d+ precios y entrar$/ }).click();

    // El tablero vacío guía al siguiente paso.
    await expect(page.getByRole("heading", { name: "Manda tu primera cotización" })).toBeVisible();
    await expect(page.getByText("1 de 3 pasos listos")).toBeVisible();
    await page.getByRole("link", { name: "Hacer una cotización" }).click();

    await page.getByRole("button", { name: "Usar el ejemplo" }).click();
    await expect(page.getByRole("heading", { name: "Ejemplo cargado" })).toBeVisible();
    await page.getByRole("button", { name: "Generar cotización" }).click();
    await page.getByRole("link", { name: /Ver la cotización completa/ }).click();
    await expect(page).toHaveURL(/\/cotizacion\/[0-9a-f-]{36}$/);

    // Sale con el precio que se acaba de escribir y el primer folio del negocio.
    const id = page.url().split("/").pop()!;
    const q = await getQuote(page.request, id);
    expect(q.folio).toMatch(/^COT-\d{4}-0001$/);
    expect(q.items.find((i) => i.description === "Limpieza y preparación de superficie")?.unitPrice).toBe(48);
    expect(q.total).toBeGreaterThan(0);

    const popup = page.waitForEvent("popup");
    await page.getByRole("link", { name: "Enviar por WhatsApp" }).click();
    await popup;
    await expect.poll(() => externalHits.some((u) => u.startsWith("https://wa.me/523312345678?text="))).toBe(true);
    await expect(page.getByRole("link", { name: "Mandar seguimiento" })).toBeVisible();

    // Con los tres pasos listos, la guía se quita.
    await page.goto("/");
    await expect(page.getByTestId("cotizaciones")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Manda tu primera cotización" })).toHaveCount(0);

    // Salir cierra la sesión; al volver a entrar, todo sigue ahí.
    await page.goto("/negocio");
    await page.getByRole("button", { name: "Cerrar sesión" }).click();
    await expect(page.getByRole("link", { name: "Crear mi cuenta" }).first()).toBeVisible();
    await page.goto("/precios");
    await expect(page).toHaveURL(/\/entrar/);
    await signIn(page, email);
    await expect(page.getByTestId("cotizaciones").getByRole("link", { name: new RegExp(q.client.name) })).toBeVisible();
  });

  test("un código equivocado se avisa y el campo queda listo para otro intento", async ({ client: page, allowConsole }, info) => {
    allowConsole.push(/status of 400/);
    const email = newEmail(info.project.name);
    await page.goto("/entrar");
    await page.getByLabel("Correo").fill("no-es-un-correo");
    await page.getByRole("button", { name: "Mandarme el código" }).click();
    await expect(page.getByLabel("Correo")).toHaveAttribute("aria-invalid", "true");

    await page.getByLabel("Correo").fill(email);
    await page.getByRole("button", { name: "Mandarme el código" }).click();
    const code = await codeFor(email);
    const field = page.getByLabel("Código");
    await field.pressSequentially(code === "111111" ? "222222" : "111111");
    await expect(page.getByRole("alert").filter({ hasText: "no es correcto" })).toBeVisible();
    await expect(field).toHaveValue("");
    await expect(field).toBeFocused();
    await field.pressSequentially(code);
    await expect(page).toHaveURL(/\/bienvenida$/);
  });
});

test.describe("Cada negocio ve solo lo suyo", () => {
  test("otra cuenta no abre ni cambia una cotización ajena", async ({ client: page, request, allowConsole }, info) => {
    allowConsole.push(/status of 404/);
    await page.goto("/entrar");
    await signIn(page, newEmail(info.project.name));
    await expect(page).toHaveURL(/\/bienvenida$/);
    const business = { name: "Otro negocio", phone: "33 1111 2222", city: "Tepic", validityDays: 15, depositPct: 50, paymentTerms: "50%", warranty: "Sin garantía", contactName: "", industry: "", rfc: "", email: "", bank: "", clabe: "", accountHolder: "" };
    expect((await page.request.put("/api/negocio", { data: business })).ok()).toBe(true);
    expect((await page.request.post("/api/bienvenida", { data: { concepts: [] } })).ok()).toBe(true);

    expect((await page.goto("/cotizacion/e2e-enviada"))?.status()).toBe(404);
    expect((await page.request.get("/api/quotes/e2e-enviada")).status()).toBe(404);
    expect((await page.request.patch("/api/quotes/e2e-enviada", { data: { status: "lost" } })).status()).toBe(404);
    expect(((await (await page.request.get("/api/quotes")).json()) as { quotes: unknown[] }).quotes).toEqual([]);
    expect((await getQuote(request, "e2e-enviada")).status).toBe("sent");
  });

  test("sin sesión, las páginas mandan a entrar y la API responde 401", async ({ client: page }) => {
    for (const route of ["/nueva", "/precios", "/negocio", "/cotizacion/e2e-enviada"]) {
      await page.goto(route);
      await expect(page, route).toHaveURL(/\/entrar/);
    }
    for (const route of ["/api/quotes", "/api/quotes/e2e-enviada", "/api/catalogo"]) {
      const res = await page.request.get(route);
      expect(res.status(), route).toBe(401);
      expect(res.headers()["access-control-allow-origin"], route).toBeUndefined();
    }
    expect((await page.request.put("/api/negocio", { data: {} })).status()).toBe(401);
    expect((await page.request.post("/api/quotes", { multipart: { note: "Pintar una sala" } })).status()).toBe(401);
  });
});
