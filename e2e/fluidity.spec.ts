import type { Page } from "@playwright/test";
import { expect, test } from "./base";
import { ID } from "./seed";
import { changeFromElsewhere, resetData } from "./data";

test.describe("Immediate response", () => {
  test.beforeEach(resetData);

  test.describe("when the server fails", () => {
    test.use({ allowConsole: [/Failed to load resource/] });

    test("deleting a concept: the row goes away on confirm and comes back to its place", async ({ page }) => {
      await page.goto("/precios");
      const names = page.getByTestId("concept").getByRole("button", { name: /^Editar / });
      const labels = () => names.evaluateAll((bs) => bs.map((b) => b.textContent));
      const before = await labels();
      let respond = () => {};
      const wait = new Promise<void>((r) => (respond = r));
      await page.route("**/api/catalogo/*", async (route) => {
        await wait;
        await route.fulfill({ status: 500, json: { error: "Falla de prueba" } });
      });
      await names.nth(1).click();
      await page.getByRole("dialog").getByRole("button", { name: "Borrar concepto" }).click();
      await page.getByRole("alertdialog").getByRole("button", { name: "Borrar concepto" }).click();
      await expect.poll(async () => (await labels()).length).toBe(before.length - 1);
      respond();
      await expect(page.getByText("Falla de prueba")).toBeVisible();
      await expect.poll(labels).toEqual(before);
    });

    test("marking accepted: the next step shows up without waiting and is rolled back", async ({ page }) => {
      await page.goto(`/cotizacion/${ID.enviada}`);
      let respond = () => {};
      const wait = new Promise<void>((r) => (respond = r));
      await page.route(`**/api/quotes/${ID.enviada}`, async (route) => {
        await wait;
        await route.fulfill({ status: 500, json: { error: "Falla de prueba" } });
      });
      await page.getByRole("button", { name: "Me dijo que sí" }).click();
      await expect(page.getByRole("button", { name: "Ya recibí el anticipo" })).toBeVisible();
      respond();
      await expect(page.getByRole("button", { name: "Me dijo que sí" })).toBeVisible();
      await expect(page.getByText("Falla de prueba")).toBeVisible();
    });
  });

  test("on a slow network, tapping a section marks it and shows the loading line and the shape of the page", { tag: "@mobile" }, async ({ page }) => {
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
    await expect(page.locator("[data-pending]")).toHaveCount(1);
    await expect(page).toHaveURL("/");
    const line = () => page.evaluate(() => getComputedStyle(document.querySelector('[data-slot="topbar"]')!, "::after").opacity);
    await expect.poll(line).toBe("1");
    const shape = page.locator("[data-slot=screen-skeleton]");
    await expect(shape).toHaveCSS("opacity", "1");
    await expect(shape.getByText("Cargando…")).toBeAttached();
    // It covers the content, not the bars: another section can be tapped, and the page does not grow.
    const box = (await shape.boundingBox())!;
    const content = (await page.locator("main").boundingBox())!;
    expect(Math.round(box.x)).toBe(Math.round(content.x - (await page.locator("main").evaluate((m) => parseFloat(getComputedStyle(m).marginLeft)))));
    expect(Math.round(box.y + box.height)).toBe(page.viewportSize()!.height);
    await page.getByRole("navigation", { name: "Principal" }).getByRole("link", { name: "Ayuda" }).click({ trial: true });
    dropFiles();
    await expect(page).toHaveURL(/\/negocio$/);
    await expect(shape).toHaveCount(0);
    await expect(page.locator("[data-pending]")).toHaveCount(0);
    expect(await line()).toBe("0");
  });

  test("a double tap on WhatsApp opens a single chat and sends the quote once", { tag: "@mobile" }, async ({ page, context }) => {
    await page.goto(`/cotizacion/${ID.borrador}`);
    const popups: Page[] = [];
    context.on("page", (p) => popups.push(p));
    let patches = 0;
    page.on("request", (r) => (patches += r.method() === "PATCH" ? 1 : 0));
    // Same place, not the same link: after the first tap it is already the follow-up one.
    await page.getByRole("link", { name: "Enviar por WhatsApp" }).dblclick();
    await expect(page.getByRole("link", { name: "Mandar seguimiento" })).toBeVisible();
    await page.waitForTimeout(500);
    expect(popups).toHaveLength(1);
    expect(patches).toBe(1);
  });

  test("the PDF link shows that it is opening and a second tap does not open it again", async ({ page, context }) => {
    await page.goto(`/cotizacion/${ID.enviada}`);
    const popups: Page[] = [];
    context.on("page", (p) => popups.push(p));
    const pdf = page.getByRole("link", { name: "Ver PDF" });
    await pdf.dblclick();
    await expect(pdf).toHaveAttribute("aria-busy", "true");
    await expect(pdf).not.toHaveAttribute("aria-busy", "true");
    expect(popups).toHaveLength(1);
  });

  test("the deposit sheet can be closed while it saves, and the result is still told", async ({ page }) => {
    await page.goto(`/cotizacion/${ID.enviada}`);
    let respond = () => {};
    const wait = new Promise<void>((r) => (respond = r));
    await page.route(`**/api/quotes/${ID.enviada}`, async (route) => {
      await wait;
      await route.continue();
    });
    await page.getByRole("button", { name: "Cambiar anticipo" }).click();
    const sheet = page.getByRole("dialog");
    await sheet.getByRole("button", { name: "Guardar" }).click();
    await expect(sheet.getByRole("button", { name: "Guardando…" })).toBeDisabled();
    await sheet.getByRole("button", { name: "Cerrar", exact: true }).first().click();
    await expect(sheet).toHaveCount(0);
    respond();
    await expect(page.getByText(/^Anticipo de \$/)).toBeVisible();
  });

  test.describe("prefetching", () => {
    const pagesOf = (page: Page) => {
      const pages: string[] = [];
      page.on("request", (r) => {
        const url = new URL(r.url());
        // Next asks for the shape of each route (/_tree, ~200 bytes) before the page itself: it does not count.
        if (url.searchParams.has("_rsc") && !r.headers()["next-router-segment-prefetch"]) pages.push(url.pathname);
      });
      return pages;
    };

    test("each section is requested once, and with data saver none is", async ({ page }) => {
      const pages = pagesOf(page);
      await page.goto("/");
      await expect.poll(() => [...pages].sort()).toEqual(expect.arrayContaining(["/ayuda", "/negocio", "/nueva", "/precios"]));
      await page.waitForLoadState("networkidle");
      expect(new Set(pages).size).toBe(pages.length);

      // What was brought is the whole page: opening it does not ask the server for it again.
      pages.length = 0;
      await page.getByRole("link", { name: "Mis precios" }).first().click();
      await expect(page).toHaveURL(/\/precios$/);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      expect(pages).not.toContain("/precios");

      pages.length = 0;
      await page.addInitScript(() => Object.defineProperty(navigator, "connection", { value: { saveData: true } }));
      await page.goto("/");
      await page.waitForLoadState("networkidle");
      expect(pages).toEqual([]);
    });

    test("opened without signal, the sections are requested when it returns", async ({ page }) => {
      const pages = pagesOf(page);
      await page.addInitScript(() => {
        const w = window as unknown as { signal: boolean };
        w.signal = false;
        Object.defineProperty(navigator, "onLine", { get: () => w.signal });
      });
      await page.goto("/");
      await page.waitForLoadState("networkidle");
      expect(pages).toEqual([]);
      await page.evaluate(() => {
        (window as unknown as { signal: boolean }).signal = true;
        window.dispatchEvent(new Event("online"));
      });
      await expect.poll(() => [...pages].sort()).toEqual(["/ayuda", "/negocio", "/nueva", "/precios"]);
    });
  });

  test("the client accepts while the app is in the background: the dashboard already knows", async ({ page }) => {
    await page.goto("/");
    const row = page.locator("li[data-status]").filter({ has: page.locator(`a[href="/cotizacion/${ID.enviada}"]`) });
    await expect(row).toHaveAttribute("data-status", "sent");
    await page.getByRole("navigation", { name: "Principal" }).getByRole("link", { name: "Ayuda" }).click();
    await expect(page).toHaveURL(/\/ayuda$/);
    await changeFromElsewhere(ID.enviada, "accepted");
    // Returning checks the server first and then re-reads the page: tapping before that finishes would use the stale preloaded one.
    const health = page.waitForResponse("**/api/health");
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await health;
    await page.waitForLoadState("networkidle");
    await page.getByRole("navigation", { name: "Principal" }).getByRole("link", { name: "Cotizaciones" }).click();
    await expect(row).toHaveAttribute("data-status", "accepted");
  });

  test("with reduced motion nothing slides", async ({ page }) => {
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

  test.describe("no signal", () => {
    // The requests that were already on their way when the network was cut.
    test.use({ allowConsole: [/ERR_INTERNET_DISCONNECTED|Failed to fetch RSC payload/] });

    test("returning to the app without signal does not change the page", async ({ page, context }) => {
      await page.goto("/");
      // With the network cut mid-load, the page never gets to hear the return to the app.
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

test.describe("What was entered in Nueva cotización", () => {
  /** Leave /nueva: through the tabs on desktop and through "volver" on a phone, where /nueva has no section bar. */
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

  test("it is still there when going to another section and back; on generating, it is emptied", async ({ page }) => {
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

  test("leaving mid-recording turns off the microphone and keeps the voice note", async ({ page }) => {
    await page.addInitScript(() => {
      navigator.mediaDevices.getUserMedia = async () => {
        const audio = new AudioContext();
        const destination = audio.createMediaStreamDestination();
        const tone = audio.createOscillator();
        tone.connect(destination);
        tone.start();
        const { stream } = destination;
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
