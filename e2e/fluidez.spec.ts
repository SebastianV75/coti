import type { Page } from "@playwright/test";
import { expect, test } from "./base";
import { changeFromElsewhere, resetData } from "./datos";

test.describe("Respuesta inmediata", () => {
  test.beforeEach(resetData);

  test.describe("cuando el servidor falla", () => {
    test.use({ allowConsole: [/Failed to load resource/] });

    test("borrar un concepto: la fila se va al confirmar y vuelve a su lugar", async ({ page }) => {
      await page.goto("/precios");
      const names = page.getByTestId("concepto").getByRole("button", { name: /^Borrar / });
      const labels = () => names.evaluateAll((bs) => bs.map((b) => b.getAttribute("aria-label") ?? b.textContent));
      const before = await labels();
      let responder = () => {};
      const wait = new Promise<void>((r) => (responder = r));
      await page.route("**/api/catalogo/*", async (route) => {
        await wait;
        await route.fulfill({ status: 500, json: { error: "Falla de prueba" } });
      });
      await names.nth(1).click();
      await page.getByRole("button", { name: "Borrar concepto" }).click();
      await expect.poll(async () => (await labels()).length).toBe(before.length - 1);
      responder();
      await expect(page.getByText("Falla de prueba")).toBeVisible();
      await expect.poll(labels).toEqual(before);
    });

    test("marcar aceptada: el siguiente paso sale sin esperar y se regresa", async ({ page }) => {
      await page.goto("/cotizacion/e2e-enviada");
      let responder = () => {};
      const wait = new Promise<void>((r) => (responder = r));
      await page.route("**/api/quotes/e2e-enviada", async (route) => {
        await wait;
        await route.fulfill({ status: 500, json: { error: "Falla de prueba" } });
      });
      await page.getByRole("button", { name: "Me dijo que sí" }).click();
      await expect(page.getByRole("button", { name: "Ya recibí el anticipo" })).toBeVisible();
      responder();
      await expect(page.getByRole("button", { name: "Me dijo que sí" })).toBeVisible();
      await expect(page.getByText("Falla de prueba")).toBeVisible();
    });
  });

  test("con red lenta, tocar una sección la marca y muestra la línea de carga", async ({ page }) => {
    let dropFiles = () => {};
    const wait = new Promise<void>((r) => (dropFiles = r));
    await page.route(
      (url) => url.searchParams.has("_rsc"),
      async (route) => {
        await wait;
        await route.continue();
      }
    );
    await page.goto("/");
    await page.getByRole("navigation", { name: "Principal" }).getByRole("link", { name: "Mi negocio" }).click();
    await expect(page.locator("[data-pendiente]")).toHaveCount(1);
    await expect(page).toHaveURL("/");
    const line = () => page.evaluate(() => getComputedStyle(document.querySelector('[data-slot="topbar"]')!, "::after").opacity);
    await expect.poll(line).toBe("1");
    dropFiles();
    await expect(page).toHaveURL(/\/negocio$/);
    await expect(page.locator("[data-pendiente]")).toHaveCount(0);
    expect(await line()).toBe("0");
  });

  test("el cliente acepta mientras la app está en segundo plano: el tablero ya lo sabe", async ({ page }) => {
    await page.goto("/");
    const row = page.locator("li[data-status]").filter({ has: page.locator('a[href="/cotizacion/e2e-enviada"]') });
    await expect(row).toHaveAttribute("data-status", "sent");
    await page.getByRole("navigation", { name: "Principal" }).getByRole("link", { name: "Ayuda" }).click();
    await expect(page).toHaveURL(/\/ayuda$/);
    await changeFromElsewhere("e2e-enviada", "accepted");
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await page.getByRole("navigation", { name: "Principal" }).getByRole("link", { name: "Cotizaciones" }).click();
    await expect(row).toHaveAttribute("data-status", "accepted");
  });

  test("con movimiento reducido no se desliza nada", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await page.evaluate(() => {
      const w = window as unknown as { moved: number };
      w.moved = 0;
      const original = Element.prototype.animate;
      Element.prototype.animate = function (k, o) {
        if (k && ("translate" in k || "transform" in k)) w.moved++;
        return original.call(this, k, o);
      };
    });
    await page.getByRole("navigation", { name: "Principal" }).getByRole("link", { name: "Mis precios" }).click();
    await expect(page).toHaveURL(/\/precios$/);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { moved: number }).moved)).toBe(0);
  });

  test.describe("sin señal", () => {
    // Las peticiones que ya iban en camino al cortar la red.
    test.use({ allowConsole: [/ERR_INTERNET_DISCONNECTED|Failed to fetch RSC payload/] });

    test("volver a la app sin señal no cambia la página", async ({ page, context }) => {
      await page.goto("/");
      // Con la red cortada a media carga, la página nunca llega a escuchar el regreso a la app.
      await page.waitForLoadState("networkidle");
      await context.setOffline(true);
      const failure = page.waitForEvent("requestfailed", (r) => r.url().endsWith("/api/health"));
      await page.evaluate(() => {
        (window as unknown as { live: boolean }).live = true;
        document.dispatchEvent(new Event("visibilitychange"));
      });
      await failure;
      await page.waitForTimeout(500);
      expect(await page.evaluate(() => (window as unknown as { live?: boolean }).live)).toBe(true);
      await expect(page.locator("li[data-status]").first()).toBeVisible();
      await context.setOffline(false);
    });
  });
});

test.describe("Lo capturado en Nueva cotización", () => {
  /** Salir de /nueva: por las pestañas en escritorio y por "volver" en celular, donde /nueva no tiene barra de secciones. */
  const signOut = (page: Page) =>
    page
      .getByRole("navigation", { name: "Principal" })
      .getByRole("link", { name: "Mis precios" })
      .or(page.getByRole("link", { name: "Todas las cotizaciones" }))
      .click();
  const goAndReturn = async (page: Page) => {
    await signOut(page);
    await expect(page).toHaveURL(/\/(precios)?$/);
    await page.getByRole("link", { name: "Nueva cotización" }).first().click();
    await expect(page).toHaveURL(/\/nueva$/);
  };

  test("sigue ahí al ir a otra sección y regresar; al generar se vacía", async ({ page }) => {
    await page.goto("/nueva");
    await page.getByLabel("Tomar o subir foto").setInputFiles("public/ejemplo/azotea-mini.jpg");
    await expect(page.getByRole("img", { name: "Foto 1" })).toBeVisible();
    await page.getByLabel(/Nota escrita/).fill("Reparar fuga en el baño principal");
    await goAndReturn(page);
    await expect(page.getByRole("img", { name: "Foto 1" })).toBeVisible();
    await expect(page.getByLabel(/Nota escrita/)).toHaveValue("Reparar fuga en el baño principal");

    await page.getByRole("button", { name: "Generar cotización" }).click();
    await expect(page.getByRole("link", { name: /Ver la cotización completa/ })).toBeVisible({ timeout: 20_000 });
    await goAndReturn(page);
    await expect(page.getByLabel(/Nota escrita/)).toHaveValue("");
    await expect(page.getByRole("img", { name: "Foto 1" })).toHaveCount(0);
  });

  test("salir a media grabación apaga el micrófono y conserva la nota de voz", async ({ page }) => {
    await page.addInitScript(() => {
      navigator.mediaDevices.getUserMedia = async () => {
        const { stream } = new AudioContext().createMediaStreamDestination();
        (window as unknown as { micro: MediaStream }).micro = stream;
        return stream;
      };
    });
    await page.goto("/nueva");
    await page.getByRole("button", { name: "Grabar nota de voz" }).click();
    await expect(page.getByText("Grabando 0:01")).toBeVisible();
    await signOut(page);
    await expect(page).toHaveURL(/\/(precios)?$/);
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { micro: MediaStream }).micro.getTracks().map((t) => t.readyState)))
      .toEqual(["ended"]);
    await page.getByRole("link", { name: "Nueva cotización" }).first().click();
    await expect(page.getByText(/Nota grabada/)).toBeVisible();
  });
});
