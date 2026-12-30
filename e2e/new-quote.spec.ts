import path from "node:path";
import type { Page } from "@playwright/test";
import { expect, expectInSight, expectNoHorizontalOverflow, getQuote, listQuotes, mx2, test } from "./base";
import { hydrated } from "./hydrated";
import { AUTOCOMPLETE_OFF, ignoreAutocompleteOff } from "./restored-field";

const PHOTO = path.join(__dirname, "fixtures", "rooftop.jpg");

// Fixed result of demo mode (lib/ai.ts demoRead): 4 concepts from the catalog.
const DEMO = { subtotal: 22720, iva: 3635.2, total: 26355.2, deposit: 13177.6 };

const STEPS = [
  // With a written note and no audio, the agent says it read the note.
  /Modo demo: (usé una nota de ejemplo|leí la nota escrita, no el audio)|No había audio: leí la nota escrita/,
  /Leí \d+ fotos? del trabajo|Sin fotos: usé lo que me contaste/,
  "Consulté tus precios",
  "Calculé la cotización",
  "Armé el PDF",
  "Redacté el mensaje para el cliente",
];

async function waitForQuote(page: Page) {
  const console = page.getByRole("complementary");
  for (const step of STEPS) {
    await expect(console.getByText(step)).toBeVisible();
  }
  await expect(console.getByText("Listo", { exact: true })).toBeVisible();
  await expect(console.getByText("Demo", { exact: true })).toBeVisible();
  return console;
}

test.describe("Nueva cotización (/nueva)", () => {
  test("with a photo: the agent shows its steps and reaches the quote", { tag: "@smoke" }, async ({ page }) => {
    await page.goto("/nueva");
    const generate = page.getByRole("button", { name: "Generar cotización" });
    await expect(generate).toBeDisabled();
    await expect(page.getByText("Con tu voz, un texto o una foto basta.")).toBeVisible();

    await page.getByLabel("Tomar o subir foto").setInputFiles(PHOTO);
    await expect(page.getByRole("img", { name: "Foto 1" })).toBeVisible();
    await expect(page.getByText("1/6", { exact: true })).toBeVisible();
    await expect(generate).toBeEnabled();

    // What the console said along the way: the server's progress may last less than a check.
    await page.evaluate(() => {
      const aside = document.querySelector("aside[aria-label='Avance de tu cotización']")!;
      const said: string[] = ((window as unknown as { said: string[] }).said = []);
      new MutationObserver(() => said.push(aside.textContent ?? "")).observe(aside, { subtree: true, childList: true, characterData: true });
    });
    await generate.click();
    // The ticket starts coming out of the printer with what was captured, without an amount yet.
    const building = page.getByRole("complementary").filter({ hasText: /Mandando y esperando turno|Armando tu cotización/ });
    await expect(building.getByText("Buscar en tus precios")).toBeVisible();
    await expect(building.getByText("al final", { exact: true })).toBeVisible();

    const console = await waitForQuote(page);
    const said = await page.evaluate(() => (window as unknown as { said: string[] }).said.join("\n"));
    expect(said, "the server's progress reached the screen").toContain("Armando tu cotización");
    await expect(console.getByText("Total con IVA")).toBeVisible();
    // With cents, same as in the quote and the PDF: $13,177.60, not $13,178.
    await expect(console.getByText(mx2(DEMO.total), { exact: true })).toBeVisible();
    await expect(console).toContainText(`Anticipo para arrancar: ${mx2(DEMO.deposit)}`);
    await expect(console).toContainText(`Subtotal ${mx2(DEMO.subtotal)} + IVA = ${mx2(DEMO.total)}`);

    await expect(console.getByText("Cotización lista")).toBeVisible();
    const folio = ((await console.getByText(/^COT-\d{4}-\d{4}$/).textContent()) ?? "").trim();

    await console.getByRole("link", { name: /Ver la cotización completa/ }).click();
    await expect(page).toHaveURL(/\/cotizacion\/[0-9a-f-]{36}$/);
    await expect(page.getByRole("heading", { level: 1, name: /Laura Mendoza/ })).toBeVisible();
    await expect(page.getByRole("region", { name: "Documento de la cotización" }).getByText(folio)).toBeVisible();
    await expect(page.getByRole("main").getByText("Borrador", { exact: true })).toBeVisible();

    // The quote was saved with a photo and the demo amounts.
    const id = page.url().split("/").pop()!;
    const q = await getQuote(page.request, id);
    expect(q.photos).toBe(1);
    expect(q.folio).toBe(folio);
    expect(q.total).toBe(DEMO.total);
    expect(q.steps).toHaveLength(STEPS.length);
  });

  test("with a recorded voice note (simulated microphone) and photo", async ({ page }) => {
    await page.goto("/nueva");
    await page.getByLabel("Tomar o subir foto").setInputFiles(PHOTO);

    await page.getByRole("button", { name: "Grabar nota de voz" }).click();
    await expect(page.getByText(/Grabando 0:0[1-9]/)).toBeVisible();
    await page.getByRole("button", { name: "Terminar grabación" }).click();
    await expect(page.getByText(/Nota grabada/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Borrar y grabar otra vez" })).toBeVisible();

    const httpRequest = page.waitForRequest((r) => r.method() === "POST" && new URL(r.url()).pathname === "/api/quotes");
    await page.getByRole("button", { name: "Generar cotización" }).click();
    const body = (await httpRequest).postDataBuffer()!.toString("latin1");
    expect(body).toContain('name="audio"');
    expect(body).toContain('name="photos"');

    await waitForQuote(page);
    await page.getByRole("link", { name: /Ver la cotización completa/ }).click();
    await expect(page).toHaveURL(/\/cotizacion\//);
  });

  test("with only a written note (no photo or audio)", { tag: "@smoke" }, async ({ page }) => {
    await page.goto("/nueva");
    const generate = page.getByRole("button", { name: "Generar cotización" });
    const note = page.getByLabel("O escríbelo");

    await note.fill("ok");
    await expect(generate).toBeDisabled();

    await note.fill("Pintar la sala de Roberto, 40 metros");
    await expect(generate).toBeEnabled();
    await generate.click();
    await waitForQuote(page);
    await page.getByRole("link", { name: /Ver la cotización completa/ }).click();
    await expect(page).toHaveURL(/\/cotizacion\//);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  });

  test("Usar el ejemplo: loads photo, voice note and note, runs the agent and reaches the quote", { tag: "@mobile" }, async ({ page }, info) => {
    await page.goto("/nueva");
    await expect(page.getByRole("heading", { name: /¿Primera vez\?/ })).toBeVisible();
    const generate = page.getByRole("button", { name: "Generar cotización" });
    await expect(generate).toBeDisabled();

    await page.getByRole("button", { name: "Usar el ejemplo" }).click();
    // What was loaded is seen before anything runs.
    await expect(page.getByRole("heading", { name: "Ejemplo cargado" })).toBeVisible();
    await expect(page.getByRole("img", { name: "Foto 1" })).toBeVisible();
    await expect(page.getByText("1/6", { exact: true })).toBeVisible();
    await expect(page.getByText(/Nota de ejemplo/)).toBeVisible();
    await expect(page.locator("audio")).toHaveCount(1);
    await expect(page.getByLabel("O escríbelo")).toHaveValue(/Ricardo Ortega.*8 por 12/);
    await expect(generate).toBeEnabled();
    // The console explains what it is going to do on desktop; on a phone it appears only on generating.
    const plan = page.getByText("Cuando le des generar", { exact: false });
    if (info.project.name === "mobile") await expect(plan).toBeHidden();
    else await expect(plan).toBeVisible();

    // It is the usual flow: the same POST with photo, audio and note.
    const httpRequest = page.waitForRequest((r) => r.method() === "POST" && new URL(r.url()).pathname === "/api/quotes");
    await generate.click();
    const body = (await httpRequest).postDataBuffer()!.toString("latin1");
    expect(body).toContain('name="photos"');
    expect(body).toContain('name="audio"');
    expect(body).toContain('name="note"');

    const console = await waitForQuote(page);
    await expect(console.getByText("Cotización lista")).toBeVisible();
    await console.getByRole("link", { name: /Ver la cotización completa/ }).click();
    await expect(page).toHaveURL(/\/cotizacion\/[0-9a-f-]{36}$/);
    await expect(page.getByRole("heading", { level: 1, name: /Ricardo Ortega/ })).toBeVisible();

    const q = await getQuote(page.request, page.url().split("/").pop()!);
    expect(q.photos).toBe(1);
    expect(q.client.name).toBe("Ricardo Ortega");
    expect(q.job.trade).toBe("impermeabilizacion");
    expect(q.items.find((i) => i.description === "Limpieza y preparación de superficie")?.quantity).toBe(96);
    expect(q.steps).toHaveLength(STEPS.length);
  });

  test("removing the example leaves the form empty", async ({ page }) => {
    await page.goto("/nueva");
    await page.getByRole("button", { name: "Usar el ejemplo" }).click();
    await expect(page.getByRole("heading", { name: "Ejemplo cargado" })).toBeVisible();

    await page.getByRole("button", { name: "Quitar ejemplo" }).click();
    await expect(page.getByRole("heading", { name: /¿Primera vez\?/ })).toBeVisible();
    await expect(page.getByRole("img", { name: "Foto 1" })).toHaveCount(0);
    await expect(page.getByText("0/6", { exact: true })).toBeVisible();
    await expect(page.locator("audio")).toHaveCount(0);
    await expect(page.getByLabel("O escríbelo")).toHaveValue("");
    await expect(page.getByRole("button", { name: "Generar cotización" })).toBeDisabled();
  });

  test("with the example, if the usage limit responds 429 the API message is shown and it stays to be sent", async ({ page, allowConsole }) => {
    allowConsole.push(/status of 429/);
    const message = "Vas muy rápido: ya armaste varias cotizaciones seguidas. Espera unos minutos y vuelve a intentarlo.";
    await page.route("**/api/quotes", (route) =>
      route.request().method() === "POST"
        ? route.fulfill({ status: 429, contentType: "application/json", headers: { "Retry-After": "300" }, body: JSON.stringify({ error: message }) })
        : route.continue()
    );
    await page.goto("/nueva");
    await page.getByRole("button", { name: "Usar el ejemplo" }).click();
    await page.getByRole("button", { name: "Generar cotización" }).click();

    const alert = page.getByRole("alert").filter({ hasText: message });
    await expect(alert).toBeVisible();
    // Without "revisa tu conexión": the notice already says what to do.
    await expect(alert).not.toContainText("conexión");
    // It passes on its own: the photos and the note wait there and the form is free for another job.
    await expect(alert).toContainText("Pendiente de mandar");
    await expect(alert).toContainText("Se vuelve a mandar sola");
    await expect(page.getByLabel("O escríbelo")).toHaveValue("");
    await expectNoHorizontalOverflow(page);
    await page.unroute("**/api/quotes");
    await alert.getByRole("button", { name: "Reintentar ahora" }).click();
    await expect(page.getByText("Tu cotización está lista")).toBeVisible();
    await expect(alert).toHaveCount(0);
  });

  test("remove a photo before generating", async ({ page }) => {
    await page.goto("/nueva");
    await page.getByLabel("Tomar o subir foto").setInputFiles([PHOTO, PHOTO]);
    await expect(page.getByText("2/6", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Quitar foto 1" }).click();
    await expect(page.getByText("1/6", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Quitar foto 1" }).click();
    await expect(page.getByText("0/6", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Generar cotización" })).toBeDisabled();
  });

  test("if the server fails it shows the error and allows retrying", { tag: "@mobile" }, async ({ page, allowConsole, isMobile }) => {
    // The browser logs the simulated 500 response as a resource error: it is expected here.
    allowConsole.push(/status of 500/);
    // A short phone: it is where the notice ended up below the button.
    if (isMobile) await page.setViewportSize({ width: 360, height: 640 });
    await page.goto("/nueva");
    await page.getByLabel("O escríbelo").fill("Reparar fuga en el baño principal");

    let fail = true;
    await page.route("**/api/quotes", async (route) => {
      if (route.request().method() === "POST" && fail) {
        fail = false;
        await route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "Error inesperado" }) });
      } else {
        await route.continue();
      }
    });

    await page.getByRole("button", { name: "Generar cotización" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Error inesperado" })).toBeVisible();
    // Where the button is: on a phone there is no console to look at.
    await expectInSight(page.getByRole("alert").filter({ hasText: "Error inesperado" }));
    await expect(page.getByRole("button", { name: "Generar cotización" })).toBeEnabled();
    if (isMobile) await expect(page.getByRole("button", { name: "Generar cotización" })).toBeFocused();
    // What was entered is still there.
    await expect(page.getByLabel("O escríbelo")).toHaveValue("Reparar fuga en el baño principal");

    await page.getByRole("button", { name: "Generar cotización" }).click();
    await waitForQuote(page);
  });

  test("on a phone the ticket takes the place of the form, and another job can be started from it", { tag: "@mobile" }, async ({ page, isMobile }) => {
    test.skip(!isMobile, "On desktop both are side by side");
    await page.goto("/nueva");
    const note = page.getByLabel("O escríbelo");
    await note.fill("Pintar la fachada de Lupita, 60 metros");
    await page.getByRole("button", { name: "Generar cotización" }).click();
    await expect(note).toBeHidden();
    const console = await waitForQuote(page);
    await expect(console.getByText("Cotización lista")).toBeInViewport();
    await expect(note).toBeHidden();
    await console.getByRole("button", { name: "Hacer otra cotización" }).click();
    await expect(note).toBeVisible();
    await expect(note).toHaveValue("");
    await expect(page.getByRole("group", { name: "Datos del trabajo" })).toBeFocused();
  });

  test("on a phone there is no horizontal overflow before or after generating", { tag: "@mobile" }, async ({ page }) => {
    await page.goto("/nueva");
    await expectNoHorizontalOverflow(page);
    await page.getByLabel("Tomar o subir foto").setInputFiles(PHOTO);
    await page.getByRole("button", { name: "Generar cotización" }).click();
    await waitForQuote(page);
    await expectNoHorizontalOverflow(page);
  });
});

test.describe("Nueva cotización: send it from the ticket", () => {
  async function ticketId(page: Page) {
    const href = await page.getByRole("link", { name: /Ver la cotización completa/ }).getAttribute("href");
    return href!.split("/").pop()!;
  }

  test("with a phone: Enviar por WhatsApp opens wa.me and marks it as sent", { tag: "@smoke" }, async ({ page, externalHits }) => {
    await page.goto("/nueva");
    await page.getByLabel("O escríbelo").fill("Pintar la sala para Mario Pérez, su cel 33 1234 5678, 40 metros");
    await page.getByRole("button", { name: "Generar cotización" }).click();
    await waitForQuote(page);
    const id = await ticketId(page);

    const send = page.getByRole("link", { name: "Enviar por WhatsApp" });
    await expect(send).toHaveAttribute("href", /localhost%3A\d+%2Fpagar%2F/);
    const popup = page.waitForEvent("popup");
    await send.click();
    await popup;
    expect(externalHits.some((u) => u.startsWith("https://wa.me/523312345678?text="))).toBe(true);

    await expect(page.getByRole("status").filter({ hasText: "Quedó como enviada" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Reenviar por WhatsApp" })).toBeVisible();
    await expect.poll(async () => (await getQuote(page.request, id)).status).toBe("sent");
  });

  test("without a phone: it asks for it right there, saves it and lets it be sent", async ({ page }) => {
    await page.goto("/nueva");
    await page.getByLabel("O escríbelo").fill("Pintar la sala de la casa, unos 30 metros");
    await page.getByRole("button", { name: "Generar cotización" }).click();
    await waitForQuote(page);
    const id = await ticketId(page);

    const form = page.getByRole("form", { name: "Teléfono para mandarla" });
    const sendWithoutPhone = form.getByRole("button", { name: "Enviar por WhatsApp" });
    await expect(sendWithoutPhone).toBeDisabled();
    await expect(sendWithoutPhone).toHaveAccessibleDescription("La nota no traía el teléfono del cliente.");

    const field = form.getByLabel("¿A qué número se la mando?");
    await field.fill("33 12");
    await form.getByRole("button", { name: "Guardar", exact: true }).click();
    await expect(field).toHaveAttribute("aria-invalid", "true");
    await expect(form).toContainText("10 dígitos");

    await field.fill("33 4455 6677");
    await form.getByRole("button", { name: "Guardar", exact: true }).click();
    const send = page.getByRole("link", { name: "Enviar por WhatsApp" });
    await expect(send).toBeFocused();
    await expect(send).toHaveAttribute("href", /^https:\/\/wa\.me\/523344556677\?text=/);
    expect((await getQuote(page.request, id)).client.phone).toBe("523344556677");
    // Saving the phone does not send it: it stays a draft until Enviar is tapped.
    expect((await getQuote(page.request, id)).status).toBe("draft");
  });
});

test.describe("Nueva cotización: notices and limits", () => {
  test("before generating, the steps are in the infinitive", { tag: "@mobile" }, async ({ page }, info) => {
    await page.goto("/nueva");
    const console = page.getByRole("complementary");
    // On a phone the console appears only on generating: it does not push the button down.
    if (info.project.name === "mobile") {
      await expect(console).toBeHidden();
      return;
    }
    await expect(console.getByText("Escuchar la nota de voz")).toBeVisible();
    await expect(console.getByText("Armar el PDF")).toBeVisible();
    await expect(console.getByText("Escuchando la nota de voz")).toHaveCount(0);
  });

  test("with the quote ready, generating again waits for something to change", async ({ page }) => {
    await page.goto("/nueva");
    const note = page.getByLabel("O escríbelo");
    await note.fill("Pintar la sala de Roberto, 40 metros");
    const generate = page.getByRole("button", { name: "Generar cotización" });
    await generate.click();
    await waitForQuote(page);
    // Another tap would create a duplicate.
    await expect(generate).toBeDisabled();
    await expect(page.getByText("Ya está lista. Cambia las fotos o las notas para armar otra.")).toBeVisible();

    await note.fill("Pintar la sala de Roberto, 45 metros");
    await expect(generate).toBeEnabled();
  });

  test("a fake image is discarded and the extra photos are counted", async ({ page }) => {
    await page.goto("/nueva");
    const zone = page.getByLabel("Tomar o subir foto");
    const notifications = page.getByRole("status");

    await zone.setInputFiles({ name: "falso.png", mimeType: "image/png", buffer: Buffer.from("no soy una foto") });
    await expect(notifications.filter({ hasText: "“falso.png” no es una foto" })).toBeVisible();
    await expect(page.getByText("0/6", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Generar cotización" })).toBeDisabled();

    await zone.setInputFiles(Array<string>(8).fill(PHOTO));
    await expect(page.getByText("6/6", { exact: true })).toBeVisible();
    await expect(notifications.filter({ hasText: "Solo caben 6 fotos; 2 no se añadieron." })).toBeVisible();
  });

  test("a file that is not a photo is flagged instead of ignored", async ({ page }) => {
    await page.goto("/nueva");
    await page.getByLabel("Tomar o subir foto").setInputFiles({ name: "presupuesto.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4") });
    await expect(page.getByRole("status").filter({ hasText: "“presupuesto.pdf” no es una foto" })).toBeVisible();
    await expect(page.getByText("0/6", { exact: true })).toBeVisible();

    // When a valid photo is added, the notice goes away.
    await page.getByLabel("Tomar o subir foto").setInputFiles(PHOTO);
    await expect(page.getByText(/no es una foto/)).toHaveCount(0);
  });

  test("the written note has the same limit as the server and warns near the cap", async ({ page }) => {
    await page.goto("/nueva");
    const note = page.getByLabel("O escríbelo");
    await expect(note).toHaveAttribute("maxlength", "2000");
    await note.fill("a".repeat(1700));
    await expect(page.getByText("1,700 de 2,000 caracteres")).toBeVisible();
  });

  test("if the server responds with something that is not from Coti (502 with HTML), it does not blame the internet", async ({ page, allowConsole }) => {
    allowConsole.push(/status of 502/);
    await page.route("**/api/quotes", (route) =>
      route.request().method() === "POST"
        ? route.fulfill({ status: 502, contentType: "text/html", body: "<html><body>Bad Gateway</body></html>" })
        : route.continue()
    );
    await page.clock.install();
    await page.goto("/nueva");
    await page.getByLabel("O escríbelo").fill("Reparar fuga en el baño principal");
    await page.getByRole("button", { name: "Generar cotización" }).click();
    const alert = page.getByRole("alert").filter({ hasText: "Coti no respondió bien" });
    await expect(alert).toBeVisible();
    await expect(alert).not.toContainText("internet");
    // A Wi-Fi sign-in page answers the same way: it waits and is sent again, also after closing Coti.
    await expect(alert).toContainText("Reparar fuga en el baño principal");
    await page.unroute("**/api/quotes");
    let sent = 0;
    page.on("request", (r) => void (r.method() === "POST" && r.url().endsWith("/api/quotes") && sent++));
    await page.reload();
    await expect(alert).toContainText("Se vuelve a mandar sola");
    await page.waitForLoadState("networkidle");
    // Opening Coti again does not bring it forward: it goes out when its two minutes are up.
    expect(sent).toBe(0);
    await page.clock.fastForward("02:00");
    await expect(page.getByText("Tu cotización está lista")).toBeVisible();
    expect(sent).toBe(1);
  });

  test("without a connection it does say so", async ({ page, allowConsole }) => {
    allowConsole.push(/Failed to fetch|ERR_FAILED|net::/);
    await page.route("**/api/quotes", (route) => (route.request().method() === "POST" ? route.abort("failed") : route.continue()));
    await page.goto("/nueva");
    await page.getByLabel("O escríbelo").fill("Reparar fuga en el baño principal");
    await page.getByRole("button", { name: "Generar cotización" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "No hubo conexión con Coti" })).toBeVisible();
  });

  test("the photo can be chosen from the gallery: the field does not force the camera", async ({ page }) => {
    await page.goto("/nueva");
    const field = page.getByLabel("Tomar o subir foto");
    await expect(field).toHaveAttribute("accept", "image/*");
    await expect(field).not.toHaveAttribute("capture", /.*/);
  });
});

/** What the browser keeps of a job that was left halfway. */
const savedKeys = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<string[]>((resolve, reject) => {
        const opening = indexedDB.open("coti");
        opening.onerror = () => reject(opening.error);
        opening.onsuccess = () => {
          const request = opening.result.transaction("captures").objectStore("captures").getAllKeys();
          request.onsuccess = () => {
            opening.result.close();
            resolve(request.result.map(String).filter((key) => key !== "erased"));
          };
          request.onerror = () => reject(request.error);
        };
      })
  );

test.describe("Nueva cotización: nothing is lost", () => {
  const generate = (page: Page) => page.getByRole("button", { name: "Generar cotización" });
  // Hidden too: while a dialog closes, the page behind it is hidden from getByRole and "none left" would pass too early.
  const pending = (page: Page) => page.getByRole("region", { name: "Cotizaciones por mandar", includeHidden: true });
  /** Each test uses its own note: the demo copies it to the transcript and that is how its quotes are counted. */
  const countWith = async (page: Page, note: string) => {
    const quotes = await listQuotes(page.request);
    const details = await Promise.all(quotes.slice(0, 5).map((q) => getQuote(page.request, q.id)));
    return details.filter((q) => q.transcript.includes(note)).length;
  };

  test("reloading keeps the photo, the voice note and the written note; starting over deletes them", async ({ page }) => {
    await page.goto("/nueva");
    await page.getByLabel("Tomar o subir foto").setInputFiles(PHOTO);
    await expect(page.getByRole("img", { name: "Foto 1" })).toBeVisible();
    await page.getByRole("button", { name: "Grabar nota de voz" }).click();
    await expect(page.getByText(/Grabando 0:0[1-9]/)).toBeVisible();
    await page.getByRole("button", { name: "Terminar grabación" }).click();
    await expect(page.getByText(/Nota grabada/)).toBeVisible();
    await page.getByLabel("O escríbelo").fill("Reparar fuga en el baño principal");

    await page.reload();
    await expect(page.getByText("Borrador recuperado.")).toBeInViewport();
    await expect(page.getByRole("img", { name: "Foto 1" })).toBeVisible();
    // The photo is really painted: its preview URL is new.
    await expect.poll(() => page.getByRole("img", { name: "Foto 1" }).evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
    await expect(page.getByText(/Nota grabada · [1-9]\d* s/)).toBeVisible();
    await expect(page.getByLabel("O escríbelo")).toHaveValue("Reparar fuga en el baño principal");
    await expect(generate(page)).toBeEnabled();
    await expectNoHorizontalOverflow(page);

    await page.getByRole("button", { name: "Empezar de cero" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Empezar de cero" }).click();
    await expect(page.getByText("0/6", { exact: true })).toBeVisible();
    await expect(page.getByLabel("O escríbelo")).toHaveValue("");
    // The form empties before the browser has finished deleting what it kept.
    await expect.poll(() => savedKeys(page)).toEqual([]);
    await page.reload();
    await expect(page.getByText("0/6", { exact: true })).toBeVisible();
    await page.waitForLoadState("networkidle");
    await expect(page.getByText("Borrador recuperado.")).toHaveCount(0);
  });

  test("the voice note cannot be heard: the person tries again or goes on without it, and there is one quote", { tag: "@mobile" }, async ({ page, isMobile, allowConsole }) => {
    if (isMobile) await page.setViewportSize({ width: 360, height: 640 });
    allowConsole.push(/Failed to load resource/);
    const sent: { key: string; voice: boolean }[] = [];
    let heard = false;
    // The server of the tests is in demo mode and does not transcribe: only its failure is simulated.
    await page.route("**/api/quotes", (route) => {
      const request = route.request();
      if (request.method() !== "POST") return route.continue();
      const voice = request.postDataBuffer()!.includes('name="audio"');
      sent.push({ key: request.headers()["idempotency-key"], voice });
      if (heard || !voice) return route.continue();
      const error = "No pude escuchar tu nota de voz en este momento. Tu grabación sigue aquí.";
      return route.fulfill({
        contentType: "application/x-ndjson",
        body: `${JSON.stringify({ progress: { doing: "listen" } })}\n${JSON.stringify({ error, voice: true, status: 500 })}\n`,
      });
    });
    const record = async () => {
      await page.getByRole("button", { name: "Grabar nota de voz" }).click();
      await expect(page.getByText(/Grabando 0:0[1-9]/)).toBeVisible();
      await page.getByRole("button", { name: "Terminar grabación" }).click();
      await expect(page.getByText(/Nota grabada/)).toBeVisible();
    };
    const failed = page.getByRole("alert").filter({ hasText: "No pude escuchar tu nota de voz" });
    const done = page.getByRole("complementary").getByText("Listo", { exact: true });
    const skip = page.getByRole("button", { name: "Seguir sin la nota de voz" });

    // Only the voice: there is nothing to go on with.
    await page.goto("/nueva");
    await record();
    await generate(page).click();
    await expect(failed).toBeVisible();
    await expectInSight(failed);
    await expect(skip).toHaveCount(0);
    await page.reload();
    await expect(page.getByText("Borrador recuperado.")).toBeVisible();
    heard = true;
    await generate(page).click();
    await expect(done).toBeVisible();
    expect(sent.map((s) => s.voice)).toEqual([true, true]);
    expect(new Set(sent.map((s) => s.key)).size).toBe(1);

    // With something written, going on without it is one tap.
    heard = false;
    await page.getByRole("button", { name: "Hacer otra cotización" }).click();
    const note = "Resanar la cochera de Martha, 12 metros";
    await record();
    await page.getByLabel("O escríbelo").fill(note);
    await generate(page).click();
    await expect(failed).toBeVisible();
    await expectInSight(skip);
    // On its own line, under the reason.
    const [notice, button] = await Promise.all([failed.locator("[data-slot=alert-description]").boundingBox(), skip.boundingBox()]);
    expect(button!.x).toBeCloseTo(notice!.x, 0);
    await expectNoHorizontalOverflow(page);
    await skip.click();
    await expect(done).toBeVisible();
    expect(sent.slice(2).map((s) => s.voice)).toEqual([true, false]);
    expect(sent[2].key).toBe(sent[3].key);
    expect(await countWith(page, note)).toBe(1);
    // The recording leaves with its quote: it is not taken for the next one.
    await page.getByRole("button", { name: "Hacer otra cotización" }).click();
    await expect(page.getByText(/Nota grabada/)).toHaveCount(0);
    await expect(failed).toHaveCount(0);
  });

  test("going on without the voice note is remembered if it fails again, until what was captured changes", { tag: "@mobile" }, async ({ page, allowConsole }) => {
    allowConsole.push(/Failed to load resource/);
    const sent: { key: string; voice: boolean }[] = [];
    let works = false;
    await page.route("**/api/quotes", (route) => {
      const request = route.request();
      if (request.method() !== "POST") return route.continue();
      const voice = request.postDataBuffer()!.includes('name="audio"');
      sent.push({ key: request.headers()["idempotency-key"], voice });
      if (works) return route.continue();
      // With the voice, it cannot be heard. Without it, what fails is the AI.
      const answer = voice ? { error: "No pude escuchar tu nota de voz.", voice: true } : { error: "La IA no respondió." };
      return route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify(answer) });
    });
    const skip = page.getByRole("button", { name: "Seguir sin la nota de voz" });
    const said = page.getByText("Se arma sin esta nota de voz. Para usar tu voz, graba otra.");
    const aiFailed = page.getByRole("alert").filter({ hasText: "La IA no respondió." });

    await page.goto("/nueva");
    await page.getByRole("button", { name: "Grabar nota de voz" }).click();
    await expect(page.getByText(/Grabando 0:0[1-9]/)).toBeVisible();
    await page.getByRole("button", { name: "Terminar grabación" }).click();
    await expect(page.getByText(/Nota grabada/)).toBeVisible();
    const note = page.getByLabel("O escríbelo");
    await note.fill("Resanar la cochera de Martha, 12 metros");
    await generate(page).click();
    await expect(said).toHaveCount(0);
    await skip.click();
    await expect(aiFailed).toBeVisible();
    await expect(said).toBeVisible();
    await generate(page).click();
    await expect.poll(() => sent.length).toBe(3);
    await expect(aiFailed).toBeVisible();

    await page.reload();
    await expect(page.getByText("Borrador recuperado.")).toBeVisible();
    await expect(said).toBeVisible();
    await generate(page).click();
    await expect.poll(() => sent.length).toBe(4);
    await expect(aiFailed).toBeVisible();
    expect(sent.map((s) => s.voice)).toEqual([true, false, false, false]);
    expect(new Set(sent.map((s) => s.key)).size).toBe(1);

    // Something else captured is another decision: the voice counts again.
    await note.fill("Resanar la cochera de Martha, 14 metros");
    await expect(said).toHaveCount(0);
    works = true;
    await generate(page).click();
    await expect(page.getByRole("complementary").getByText("Listo", { exact: true })).toBeVisible();
    expect(sent[4].voice).toBe(true);
    expect(sent[4].key).not.toBe(sent[0].key);
  });

  test("the recovered draft is sent whole, and once generated it does not come back", async ({ page }) => {
    await page.goto("/nueva");
    await page.getByLabel("Tomar o subir foto").setInputFiles(PHOTO);
    await expect(page.getByRole("img", { name: "Foto 1" })).toBeVisible();
    await page.reload();
    await expect(page.getByText("Borrador recuperado.")).toBeVisible();
    await generate(page).click();
    await waitForQuote(page);
    const id = (await page.getByRole("link", { name: /Ver la cotización completa/ }).getAttribute("href"))!.split("/").pop()!;
    expect((await getQuote(page.request, id)).photos).toBe(1);
    await page.reload();
    await expect(page.getByText("0/6", { exact: true })).toBeVisible();
    await page.waitForLoadState("networkidle");
    await expect(page.getByText("Borrador recuperado.")).toHaveCount(0);
    await expect(pending(page)).toHaveCount(0);
  });

  /** Bad signal: opens the page, writes in it before its scripts arrive and then lets them through. */
  const writeBeforeReady = async (page: Page, open: () => Promise<unknown>, text: string) => {
    let arrive = () => {};
    const signal = new Promise<void>((resolve) => (arrive = resolve));
    await page.route("**/_next/static/**/*.js", async (route) => {
      await signal;
      await route.continue();
    });
    await open();
    await page.getByLabel("O escríbelo").pressSequentially(text);
    arrive();
    await hydrated(page.getByLabel("O escríbelo"));
  };

  test("what is written before the page is ready is kept, saved and sent", { tag: "@mobile" }, async ({ page }) => {
    const note = "Pintar la barda de Ofelia, 18 metros";
    const field = page.getByLabel("O escríbelo");
    await writeBeforeReady(page, () => page.goto("/nueva", { waitUntil: "commit" }), note);
    await expect(generate(page)).toBeEnabled();
    await page.getByLabel("Tomar o subir foto").setInputFiles(PHOTO);
    await expect(page.getByRole("img", { name: "Foto 1" })).toBeVisible();
    await expect(field).toHaveValue(note);

    await page.reload();
    await expect(page.getByText("Borrador recuperado.")).toBeVisible();
    await expect(page.getByRole("img", { name: "Foto 1" })).toBeVisible();
    await expect(field).toHaveValue(note);
    await generate(page).click();
    await waitForQuote(page);
    expect(await countWith(page, note)).toBe(1);

    // What is already a quote is not taken for a new job.
    await page.reload();
    await hydrated(field);
    await page.waitForLoadState("networkidle");
    await expect(field).toHaveValue("");
    await expect(generate(page)).toBeDisabled();
  });

  test("what is written before the page is ready goes under the note of the draft: neither is lost", { tag: "@mobile" }, async ({ page }) => {
    const field = page.getByLabel("O escríbelo");
    await page.goto("/nueva");
    await field.fill("Impermeabilizar la azotea de Ramiro");
    await expect.poll(() => savedKeys(page)).toContainEqual(expect.stringMatching(/\/note$/));

    await writeBeforeReady(page, () => page.goto("/nueva", { waitUntil: "commit" }), "Son 62 metros");
    const both = "Impermeabilizar la azotea de Ramiro\nSon 62 metros";
    await expect(page.getByText("Borrador recuperado.")).toBeInViewport();
    await expect(field).toHaveValue(both);
    await page.reload();
    await expect(page.getByText("Borrador recuperado.")).toBeVisible();
    await expect(field).toHaveValue(both);
  });

  test("the draft waits for the word a predictive keyboard is writing, and does not repeat it", { tag: "@mobile" }, async ({ page }) => {
    const field = page.getByLabel("O escríbelo");
    await page.goto("/nueva");
    await field.fill("Azotea de Ramiro");
    await expect.poll(() => savedKeys(page)).toContainEqual(expect.stringMatching(/\/note$/));

    const cdp = await page.context().newCDPSession(page);
    const compose = (text: string) => cdp.send("Input.imeSetComposition", { text, selectionStart: text.length, selectionEnd: text.length });
    let arrive = () => {};
    const signal = new Promise<void>((resolve) => (arrive = resolve));
    await page.route("**/_next/static/**/*.js", async (route) => {
      await signal;
      await route.continue();
    });
    await page.goto("/nueva", { waitUntil: "commit" });
    await field.focus();
    await compose("impe");
    arrive();
    await expect(page.getByText("Borrador recuperado.")).toBeVisible();
    await compose("imperme");
    await expect(field).toHaveValue("imperme");
    await cdp.send("Input.insertText", { text: "impermeabilizar" });
    await expect(field).toHaveValue("Azotea de Ramiro\nimpermeabilizar");
    await page.keyboard.type(" 62 metros");
    await expect(field).toHaveValue("Azotea de Ramiro\nimpermeabilizar 62 metros");

    // Leaving in the middle of a word does not lose the draft either.
    await page.goto("/nueva", { waitUntil: "commit" });
    await field.focus();
    await compose("bar");
    await expect(page.getByText("Borrador recuperado.")).toBeVisible();
    await page.waitForTimeout(300);
    await page.reload();
    await expect(field).toHaveValue(/^Azotea de Ramiro\nimpermeabilizar 62 metros\nbar/);
  });

  test("the keyboard can suggest words, and going back the browser does not show the old note even before the page is ready", { tag: "@mobile" }, async ({ page }) => {
    const field = page.getByLabel("O escríbelo");
    await page.goto("/nueva");
    await field.fill("Reja de Celia, cel 33 9999 0000");
    await expect(field).toHaveAttribute("autocomplete", "on");
    await page.goto("/precios");
    let arrive = () => {};
    const signal = new Promise<void>((resolve) => (arrive = resolve));
    await page.route("**/_next/static/**/*.js", async (route) => {
      await signal;
      await route.continue();
    });
    await page.goBack({ waitUntil: "commit" });
    await expect(field).toHaveAttribute("autocomplete", "off");
    // The browser puts old text back when it finishes reading the page.
    await page.waitForFunction(() => document.querySelector("#written-note") && document.body.innerText.includes("Generar cotización"));
    await page.waitForTimeout(500);
    await expect(field).toHaveValue("");
    arrive();
    await expect(page.getByText("Borrador recuperado.")).toBeVisible();
    await expect(field).toHaveValue("Reja de Celia, cel 33 9999 0000");
  });

  for (const off of AUTOCOMPLETE_OFF) {
    test.describe(`going back to the page, with autocomplete="off" ${off}`, { tag: "@mobile" }, () => {
      test.beforeEach(async ({ page }) => {
        if (off === "ignored") await ignoreAutocompleteOff(page);
      });

      test("what is already a quote is not taken for a new job", async ({ page }) => {
        const note = "Pintar el patio de Nora, 18 metros";
        const field = page.getByLabel("O escríbelo");
        await page.goto("/nueva");
        await field.fill(note);
        await generate(page).click();
        await waitForQuote(page);
        await page.goto("/precios");
        await page.goBack();
        await hydrated(field);
        await page.waitForLoadState("networkidle");
        await expect(field).toHaveValue("");
        await expect(generate(page)).toBeDisabled();
        expect(await savedKeys(page)).toEqual([]);
        expect(await countWith(page, note)).toBe(1);
      });

      test("the draft comes back as it was left, without an older version of it", async ({ page }) => {
        const field = page.getByLabel("O escríbelo");
        await page.goto("/nueva");
        await field.fill("Sala de Roberto, 40 metros");
        await expect.poll(() => savedKeys(page)).toContainEqual(expect.stringMatching(/\/note$/));
        await page.goto("/precios");
        await page.goto("/nueva");
        await expect(page.getByText("Borrador recuperado.")).toBeVisible();
        await field.fill("Sala de Roberto, 55 metros");
        await page.waitForTimeout(300);
        await page.goBack();
        await page.goBack();
        await expect(page.getByText("Borrador recuperado.")).toBeVisible();
        await expect(field).toHaveValue("Sala de Roberto, 55 metros");
      });

      test("only what is written on this visit counts, even before the page is ready", async ({ page }) => {
        const field = page.getByLabel("O escríbelo");
        await page.goto("/nueva");
        await field.fill("Pintar la cochera de Tomasa");
        await generate(page).click();
        await waitForQuote(page);
        await page.goto("/precios");
        await writeBeforeReady(page, () => page.goBack({ waitUntil: "commit" }), "Barda de Ofelia");
        await expect(generate(page)).toBeEnabled();
        await expect(field).toHaveValue("Barda de Ofelia");
        await field.press("End");
        await field.pressSequentially(", 18 metros");
        await expect(field).toHaveValue("Barda de Ofelia, 18 metros");
      });
    });
  }

  test.describe("leaving before the phone finishes saving the draft", { tag: "@mobile" }, () => {
    /** From here on the phone does not answer this page's writes. Leaving cancels them, so nothing of them is saved. */
    const neverFinishSaving = (page: Page) =>
      page.evaluate(() => {
        const begin = IDBDatabase.prototype.transaction;
        const unanswered = () => ({});
        const waiting = { objectStore: () => ({ get: unanswered, getAll: unanswered, getAllKeys: unanswered }) } as unknown as IDBTransaction;
        IDBDatabase.prototype.transaction = function (...args: Parameters<typeof begin>) {
          return args[1] === "readwrite" ? waiting : begin.apply(this, args);
        };
      });
    const field = (page: Page) => page.getByLabel("O escríbelo");
    const photos = (page: Page) => page.getByRole("img", { name: /^Foto \d$/ });
    const saved = async (page: Page, name: string) => expect.poll(() => savedKeys(page)).toContainEqual(expect.stringMatching(new RegExp(`/${name}$`)));
    const open = async (page: Page) => {
      await page.goto("/nueva");
      await hydrated(field(page));
      await page.waitForTimeout(500); // the draft, if any, is already on screen
    };
    /** Twice: what was left halfway has to be in the phone from the first visit. */
    const comeBack = async (page: Page, check: () => Promise<void>) => {
      for (let visit = 0; visit < 2; visit++) {
        await open(page);
        await check();
      }
    };

    test("a deleted note does not come back", async ({ page }) => {
      await open(page);
      await field(page).fill("Pintar la barda de Ofelia");
      await saved(page, "note");
      await neverFinishSaving(page);
      await field(page).fill("");
      await comeBack(page, async () => {
        await expect(field(page)).toHaveValue("");
        await expect(page.getByText("Borrador recuperado.")).toHaveCount(0);
        expect(await savedKeys(page)).toEqual([]);
      });
    });

    test("the last thing written is there, with the photos of the draft", async ({ page }) => {
      await open(page);
      await page.getByLabel("Tomar o subir foto").setInputFiles(PHOTO);
      await field(page).fill("Pintar la barda");
      await saved(page, "note");
      await saved(page, "photos");
      await neverFinishSaving(page);
      await field(page).press("End");
      await field(page).pressSequentially(" de Ofelia");
      await comeBack(page, async () => {
        await expect(field(page)).toHaveValue("Pintar la barda de Ofelia");
        await expect(photos(page)).toHaveCount(1);
      });
    });

    test("a removed photo does not come back, and the other one stays", async ({ page }) => {
      await open(page);
      await page.getByLabel("Tomar o subir foto").setInputFiles([PHOTO, path.join(__dirname, "..", "public", "ejemplo", "azotea.jpg")]);
      await expect(photos(page)).toHaveCount(2);
      await saved(page, "photos");
      await page.waitForTimeout(300);
      await neverFinishSaving(page);
      await page.getByRole("button", { name: "Quitar foto 1" }).click();
      await comeBack(page, () => expect(photos(page)).toHaveCount(1));
      await neverFinishSaving(page);
      await page.getByRole("button", { name: "Quitar foto 1" }).click();
      await comeBack(page, async () => {
        await expect(photos(page)).toHaveCount(0);
        expect(await savedKeys(page)).toEqual([]);
      });
    });

    test("a deleted voice note does not come back", async ({ page }) => {
      await open(page);
      await page.getByRole("button", { name: "Grabar nota de voz" }).click();
      await expect(page.getByText(/Grabando 0:0[1-9]/)).toBeVisible();
      await page.getByRole("button", { name: "Terminar grabación" }).click();
      await expect(page.getByText(/Nota grabada/)).toBeVisible();
      await saved(page, "audio");
      await page.waitForTimeout(700);
      // The phone asks for the microphone again and nobody answers.
      await page.evaluate(() => (navigator.mediaDevices.getUserMedia = () => new Promise(() => {})));
      await neverFinishSaving(page);
      await page.getByRole("button", { name: "Borrar y grabar otra vez" }).click();
      await expect(page.getByText(/Nota grabada/)).toHaveCount(0);
      await comeBack(page, async () => {
        await expect(page.getByText(/Nota grabada/)).toHaveCount(0);
        expect(await savedKeys(page)).toEqual([]);
      });
    });

    test("signing out right after deleting the note does not ask about it", async ({ page }) => {
      await open(page);
      await field(page).fill("Pintar la barda de Ofelia");
      await saved(page, "note");
      await neverFinishSaving(page);
      await field(page).fill("");
      await page.route("**/api/acceso/salir", (route) => route.fulfill({ json: { ok: true } })); // the session is shared by other tests
      await page.goto("/negocio");
      await hydrated(page.getByRole("button", { name: "Cerrar sesión", exact: true }));
      await expect.poll(() => savedKeys(page)).toEqual([]);
      const signedOut = page.waitForRequest("**/api/acceso/salir");
      await page.getByRole("button", { name: "Cerrar sesión", exact: true }).click();
      await signedOut;
    });
  });

  test("what is being recorded when the phone is pocketed is not lost either", async ({ page }) => {
    await page.goto("/nueva");
    await page.getByRole("button", { name: "Grabar nota de voz" }).click();
    await expect(page.getByText(/Grabando 0:0[2-9]/)).toBeVisible();
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", { value: true });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await page.waitForTimeout(500);
    await page.reload();
    await expect(page.getByText("Borrador recuperado.")).toBeVisible();
    await expect(page.getByText(/Nota grabada/)).toBeVisible();
  });

  test("if the app dies while recording, what was said up to then is not lost", async ({ page, context }) => {
    // Without the notice of going to the background: a crash or a dead battery gives none.
    await page.addInitScript(() => (MediaRecorder.prototype.requestData = () => {}));
    await page.goto("/nueva");
    await page.getByRole("button", { name: "Grabar nota de voz" }).click();
    await expect(page.getByText(/Grabando 0:0[4-9]/)).toBeVisible();
    await page.close();

    const again = await context.newPage();
    await again.goto("/nueva");
    await expect(again.getByText("Borrador recuperado.")).toBeVisible();
    await expect(again.getByText(/Nota grabada · [3-9] s/)).toBeVisible();
    // It is audio that plays, with its length, not a loose piece.
    const player = again.locator("audio");
    await expect.poll(() => player.evaluate((a: HTMLAudioElement) => a.duration)).toBeGreaterThan(2);
    await expect.poll(() => player.evaluate((a: HTMLAudioElement) => a.duration)).toBeLessThan(12);
    await expect.poll(() => player.evaluate((a: HTMLAudioElement) => a.currentTime)).toBe(0);
    await expect(generate(again)).toBeEnabled();
  });

  test("without permission for the microphone, the reason shows under it and leaves once it records", { tag: "@mobile" }, async ({ page, isMobile }) => {
    if (isMobile) await page.setViewportSize({ width: 360, height: 640 });
    await page.addInitScript(() => {
      const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      let denied = false;
      navigator.mediaDevices.getUserMedia = async (wanted) => {
        if (denied) return real(wanted);
        denied = true;
        throw new DOMException("Permission denied", "NotAllowedError");
      };
    });
    await page.goto("/nueva");
    await page.getByRole("button", { name: "Grabar nota de voz" }).click();
    const reason = page.getByRole("alert").filter({ hasText: "No se pudo usar el micrófono" });
    await expect(reason).toHaveText("No se pudo usar el micrófono. Dale permiso al navegador o escribe la nota aquí abajo.");
    await expectInSight(reason);
    // Later than a double tap by accident.
    await page.waitForTimeout(700);
    await page.getByRole("button", { name: "Grabar nota de voz" }).click();
    await expect(page.getByText(/Grabando 0:0[1-9]/)).toBeVisible();
    await expect(reason).toHaveCount(0);
  });

  test("leaving while the photos are being reduced does not lose them", async ({ page }) => {
    // Each photo waits, before it is opened, until the test lets it through.
    await page.addInitScript(() => {
      const real = window.createImageBitmap.bind(window);
      const wait = new Promise<void>((resolve) => Object.assign(window, { letPhotosThrough: resolve }));
      window.createImageBitmap = (async (...args: Parameters<typeof real>) => {
        await wait;
        return real(...args);
      }) as typeof window.createImageBitmap;
    });
    const letThrough = () => page.evaluate(() => (window as unknown as { letPhotosThrough: () => void }).letPhotosThrough());
    const savedPhotos = () =>
      page.evaluate(
        () =>
          new Promise<number>((resolve) => {
            const request = indexedDB.open("coti", 1);
            request.onsuccess = () => {
              const all = request.result.transaction("captures").objectStore("captures").getAllKeys();
              all.onsuccess = () => {
                request.result.close();
                resolve(all.result.filter((k) => String(k).endsWith("/photos")).length);
              };
            };
          })
      );
    const go = async (link: string, title: string) => {
      await page.getByRole("link", { name: link }).first().click();
      await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    };
    const photo = page.getByRole("img", { name: "Foto 1" });
    const addAndLeave = async () => {
      await page.goto("/nueva");
      await page.getByLabel("Tomar o subir foto").setInputFiles(PHOTO);
      await expect(page.getByText("Preparando las fotos…")).toBeVisible();
      await go("Mis precios", "Mis precios");
    };

    // They finish with another screen open.
    await addAndLeave();
    expect(await savedPhotos()).toBe(0);
    await letThrough();
    await expect.poll(savedPhotos).toBe(1);
    await page.getByRole("link", { name: "Nueva cotización" }).first().click();
    await expect(photo).toBeVisible();
    await page.getByRole("button", { name: /^Quitar/ }).first().click();
    await expect(photo).toHaveCount(0);
    await expect.poll(savedPhotos).toBe(0);

    // Or when the person is already back: they show up, and what is written afterwards does not lose them.
    await addAndLeave();
    await page.getByRole("link", { name: "Nueva cotización" }).first().click();
    await page.getByLabel("O escríbelo").fill("Impermeabilizar la azotea");
    // The quote waits for them: without this it would go out without its photo.
    await expect(generate(page)).toBeDisabled();
    await letThrough();
    await expect(photo).toBeVisible();
    await expect(generate(page)).toBeEnabled();
    await page.getByLabel("O escríbelo").fill("Impermeabilizar la azotea de Rosa");
    await expect.poll(savedPhotos).toBe(1);

    // Whoever starts over does not find it later in the next job.
    await page.reload();
    await expect(page.getByText("Borrador recuperado.")).toBeVisible();
    await page.getByLabel("Agregar otra foto").setInputFiles(PHOTO);
    await expect(page.getByText("Preparando las fotos…")).toBeVisible();
    await page.getByRole("button", { name: "Empezar de cero" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Empezar de cero" }).click();
    await letThrough();
    await expect(page.getByText("Preparando las fotos…")).toHaveCount(0);
    await expect(photo).toHaveCount(0);
  });

  test("a recording without any sound data is not taken for a voice note", async ({ page }) => {
    await page.addInitScript(() => {
      navigator.mediaDevices.getUserMedia = async () => new AudioContext().createMediaStreamDestination().stream;
    });
    await page.goto("/nueva");
    await page.getByRole("button", { name: "Grabar nota de voz" }).click();
    await expect(page.getByText("Grabando 0:01")).toBeVisible();
    await page.getByRole("button", { name: "Terminar grabación" }).click();
    await expect(page.getByText(/No se grabó ningún sonido/)).toBeVisible();
    await expect(page.getByText(/Nota grabada/)).toHaveCount(0);
    await expect(generate(page)).toBeDisabled();
  });

  test("with no space for the outbox, reloading offline work brings the draft back and it is not duplicated", async ({ page, allowConsole }) => {
    allowConsole.push(/ERR_FAILED/);
    const note = "Resanar la fachada de Mariana, 18 metros";
    await page.addInitScript(() => {
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (value: unknown, key?: IDBValidKey) {
        if (String(key).startsWith("outbox/")) throw new DOMException("No space", "QuotaExceededError");
        return put.call(this, value, key);
      };
    });
    // The server builds it, but the answer never reaches the phone.
    let lost = 0;
    await page.route("**/api/quotes", async (route) => {
      if (route.request().method() !== "POST" || lost > 0) return route.continue();
      lost++;
      await route.fetch();
      await route.abort("failed");
    });
    await page.goto("/nueva");
    await page.getByLabel("Tomar o subir foto").setInputFiles(PHOTO);
    await expect(page.getByRole("img", { name: "Foto 1" })).toBeVisible();
    await page.getByLabel("O escríbelo").fill(note);
    await generate(page).click();
    await expect(pending(page)).toContainText("no cierres Coti");

    await page.reload();
    await expect(page.getByText("Borrador recuperado.")).toBeVisible();
    await expect(page.getByRole("img", { name: "Foto 1" })).toBeVisible();
    await expect(page.getByLabel("O escríbelo")).toHaveValue(note);
    await generate(page).click();
    await expect(page.getByRole("link", { name: /Ver la cotización completa/ })).toBeVisible();
    expect(await countWith(page, note)).toBe(1);
  });

  test("the same draft open in two tabs gives a single quote", async ({ page, context }) => {
    const note = "Cambiar la chapa de Rogelio, 1 pieza";
    await page.goto("/nueva");
    await page.getByLabel("O escríbelo").fill(note);
    const other = await context.newPage();
    await other.goto("/nueva");
    await expect(other.getByLabel("O escríbelo")).toHaveValue(note);
    for (const tab of [page, other]) {
      await generate(tab).click();
      await expect(tab.getByRole("link", { name: /Ver la cotización completa/ })).toBeVisible();
    }
    expect(await countWith(page, note)).toBe(1);
  });

  test("two jobs in two tabs are both there, and sending one leaves the other", { tag: "@mobile" }, async ({ page, context }) => {
    const [rosa, irma] = ["Barda de Rosa, 12 metros", "Piso de Irma"];
    const note = (tab: Page) => tab.getByLabel("O escríbelo");
    const others = (tab: Page) => tab.getByRole("region", { name: "Otros borradores", includeHidden: true });
    const other = await context.newPage();
    for (const tab of [page, other]) {
      await tab.goto("/nueva");
      await hydrated(tab.getByLabel("O escríbelo"));
    }
    await note(page).fill(rosa);
    await expect.poll(() => savedKeys(page)).toHaveLength(2);
    await note(other).fill(irma);
    await expect.poll(() => savedKeys(page)).toHaveLength(4);
    await Promise.all([page.close(), other.close()]);

    const back = await context.newPage();
    await back.goto("/nueva");
    await expect(note(back)).toHaveValue(irma);
    await expect(others(back)).toContainText(rosa);
    await expectNoHorizontalOverflow(back);

    await generate(back).click();
    await expect(back.getByRole("link", { name: /Ver la cotización completa/ })).toBeVisible();
    await back.goto("/nueva");
    await expect(note(back)).toHaveValue(rosa);
    await expect(others(back)).toHaveCount(0);
    expect(await countWith(back, irma)).toBe(1);
    expect(await countWith(back, rosa)).toBe(0);
  });

  test("if it is left waiting while the next voice note is being recorded, the two jobs do not mix", async ({ page, allowConsole }) => {
    allowConsole.push(/Failed to load resource|ERR_FAILED/);
    let cut: () => void = () => {};
    const wait = new Promise<void>((resolve) => (cut = resolve));
    await page.route("**/api/quotes", async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      await wait;
      await route.abort("failed");
    });
    await page.goto("/nueva");
    await page.getByLabel("Tomar o subir foto").setInputFiles(PHOTO);
    await page.getByLabel("O escríbelo").fill("Poner azulejo en el baño de Irma");
    await generate(page).click();
    await expect(page.getByRole("button", { name: "Armando tu cotización…" })).toBeVisible();
    await page.getByRole("button", { name: "Grabar nota de voz" }).click();
    await expect(page.getByText(/Grabando 0:0[1-9]/)).toBeVisible();
    cut();
    await expect(pending(page)).toContainText("Poner azulejo en el baño de Irma");
    // The first one is in the outbox; the form only has the recording, which goes on.
    await expect(page.getByLabel("O escríbelo")).toHaveValue("");
    await expect(page.getByRole("img", { name: "Foto 1" })).toHaveCount(0);
    await page.getByRole("button", { name: "Terminar grabación" }).click();
    await expect(page.getByText(/Nota grabada/)).toBeVisible();
    await expect(generate(page)).toBeEnabled();
  });

  test("leaving while one is prepared and the next is being recorded does not mix the two", async ({ page }) => {
    let answer: () => void = () => {};
    const wait = new Promise<void>((resolve) => (answer = resolve));
    await page.route("**/api/quotes", async (route) => {
      if (route.request().method() === "POST") await wait;
      await route.continue();
    });
    await page.goto("/nueva");
    await page.getByLabel("Tomar o subir foto").setInputFiles(PHOTO);
    await page.getByLabel("O escríbelo").fill("Poner azulejo en el baño de Irma");
    await generate(page).click();
    await expect(page.getByRole("button", { name: "Armando tu cotización…" })).toBeVisible();
    await page.getByRole("button", { name: "Grabar nota de voz" }).click();
    await expect(page.getByText(/Grabando 0:0[1-9]/)).toBeVisible();
    await page.getByRole("button", { name: "Terminar grabación" }).click();
    await expect(page.getByText(/Nota grabada/)).toBeVisible();
    await page.getByRole("link", { name: "Mis precios" }).first().click();
    await expect(page).toHaveURL(/precios/);
    answer();
    await page.goto("/nueva");
    await expect(page.getByText(/Nota grabada/)).toBeVisible();
    await expect(page.getByLabel("O escríbelo")).toHaveValue("");
    await expect(page.getByRole("img", { name: "Foto 1" })).toHaveCount(0);
  });

  test.describe("while the phone asks for the microphone", () => {
    type Mic = { allow: () => void; tracks: MediaStreamTrack[] };
    test.beforeEach(async ({ page }) => {
      await page.addInitScript(() => {
        const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
        const mic = { allow: () => {}, tracks: [] as MediaStreamTrack[] };
        Object.assign(window, { mic });
        navigator.mediaDevices.getUserMedia = async (wanted) => {
          await new Promise<void>((allow) => (mic.allow = allow));
          const stream = await real(wanted);
          mic.tracks.push(...stream.getTracks());
          return stream;
        };
      });
      await page.goto("/nueva");
      await page.getByLabel("O escríbelo").fill("Poner azulejo en el baño de Irma");
      await expect(generate(page)).toBeEnabled();
      await page.getByRole("button", { name: "Grabar nota de voz" }).click();
      await expect(generate(page)).toBeDisabled();
    });
    const allow = (page: Page) => page.evaluate(() => (window as unknown as { mic: Mic }).mic.allow());
    const tracks = (page: Page) => page.evaluate(() => (window as unknown as { mic: Mic }).mic.tracks.map((t) => t.readyState));

    test("it is sent after recording", async ({ page }) => {
      await allow(page);
      await expect(page.getByText(/Grabando 0:0[1-9]/)).toBeVisible();
      await page.getByRole("button", { name: "Terminar grabación" }).click();
      await expect(generate(page)).toBeEnabled();
    });

    test("another tap cancels it and a late permission does not record", async ({ page }) => {
      const cancel = page.getByRole("button", { name: "Cancelar la grabación" });
      // Right after the first tap it is a double tap by accident: it does not cancel.
      await cancel.click();
      await expect(page.getByText("Esperando el micrófono…").first()).toBeVisible();
      await page.waitForTimeout(700);
      await cancel.click();
      await expect(generate(page)).toBeEnabled();
      await allow(page);
      await expect.poll(() => tracks(page)).toEqual(["ended"]);
      await expect(page.getByText(/Grabando/)).toHaveCount(0);
    });

    test("a voice note that comes back from the outbox is neither erased nor recorded over", async ({ page, allowConsole }) => {
      allowConsole.push(/status of 422/);
      await allow(page);
      await expect(page.getByText(/Grabando 0:0[1-9]/)).toBeVisible();
      await page.getByRole("button", { name: "Terminar grabación" }).click();
      let answer: () => void = () => {};
      const wait = new Promise<void>((resolve) => (answer = resolve));
      await page.route("**/api/quotes", async (route) => {
        if (route.request().method() !== "POST") return route.continue();
        await wait;
        await route.fulfill({ status: 422, json: { error: "No se pudo leer la foto." } });
      });
      await generate(page).click();
      await page.getByRole("link", { name: "Mis precios" }).first().click();
      await expect(page).toHaveURL(/precios/);
      answer();
      await page.getByRole("link", { name: "Nueva cotización" }).first().click();
      await expect(pending(page)).toContainText("No se pudo armar");
      await page.getByRole("button", { name: "Grabar nota de voz" }).click();
      await page.getByRole("button", { name: "Volver a editar" }).click();
      await expect(page.getByText(/Nota grabada/)).toBeVisible();
      await allow(page);
      await expect.poll(() => tracks(page)).toEqual(["ended", "ended"]);
      await expect(page.getByText(/Nota grabada/)).toBeVisible();
    });

    test("leaving turns the microphone off even if it is allowed later", async ({ page }) => {
      await page.getByRole("link", { name: "Mis precios" }).first().click();
      await expect(page).toHaveURL(/precios/);
      await allow(page);
      await expect.poll(() => tracks(page)).toEqual(["ended"]);
    });
  });

  test("leaving right when the server rejects it does not lose what was captured", async ({ page, allowConsole }) => {
    allowConsole.push(/status of 422/);
    let answer: () => void = () => {};
    const wait = new Promise<void>((resolve) => (answer = resolve));
    await page.route("**/api/quotes", async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      await wait;
      await route.fulfill({ status: 422, json: { error: "No se pudo leer la foto." } });
    });
    await page.goto("/nueva");
    await page.getByLabel("O escríbelo").fill("Poner azulejo en el baño de Irma");
    await generate(page).click();
    await expect(page.getByRole("button", { name: "Armando tu cotización…" })).toBeVisible();
    // A slow phone: what is written to its database waits until it is let go.
    await page.evaluate(
      () =>
        new Promise<void>((held) => {
          const request = indexedDB.open("coti");
          request.onsuccess = () => {
            const store = request.result.transaction("captures", "readwrite").objectStore("captures");
            const hold = () => {
              if ("letGo" in window) return request.result.close();
              store.get("x").onsuccess = hold;
            };
            hold();
            held();
          };
        })
    );
    const rejected = page.waitForResponse((r) => r.status() === 422);
    answer();
    await rejected;
    await page.waitForTimeout(300);
    await page.getByRole("link", { name: "Mis precios" }).first().click();
    await expect(page).toHaveURL(/precios/);
    await page.evaluate(() => Object.assign(window, { letGo: true }));
    await page.getByRole("link", { name: "Nueva cotización" }).first().click();
    await expect(page.getByLabel("O escríbelo")).toHaveValue("Poner azulejo en el baño de Irma");
  });

  test("when it is ready, the form only keeps what was captured meanwhile", async ({ page }) => {
    let answer: () => void = () => {};
    const wait = new Promise<void>((resolve) => (answer = resolve));
    await page.route("**/api/quotes", async (route) => {
      if (route.request().method() === "POST") await wait;
      await route.continue();
    });
    await page.goto("/nueva");
    await page.getByLabel("Tomar o subir foto").setInputFiles(PHOTO);
    await page.getByLabel("O escríbelo").fill("Poner azulejo en el baño de Irma");
    await generate(page).click();
    await expect(page.getByRole("button", { name: "Armando tu cotización…" })).toBeVisible();
    await page.getByLabel("O escríbelo").fill("Podar el jardín de Óscar");
    answer();
    await expect(page.getByRole("button", { name: "Hacer otra cotización" })).toBeVisible();
    await expect(page.getByRole("img", { name: "Foto 1" })).toHaveCount(0);
    await expect(page.getByLabel("O escríbelo")).toHaveValue("Podar el jardín de Óscar");
  });

  test("starting another one keeps the next job if it is already written", async ({ page }) => {
    await page.goto("/nueva");
    const note = page.getByLabel("O escríbelo");
    await note.fill("Poner azulejo en el baño de Irma");
    await generate(page).click();
    const another = page.getByRole("button", { name: "Hacer otra cotización" });
    await expect(another).toBeVisible();
    await note.fill("Podar el jardín de Óscar");
    await another.click();
    await expect(another).toBeHidden();
    await expect(note).toHaveValue("Podar el jardín de Óscar");
    await page.reload();
    await expect(note).toHaveValue("Podar el jardín de Óscar");
  });

  test("if it fails when the next job is already being written, neither of the two is lost", async ({ page, allowConsole }) => {
    allowConsole.push(/status of 500/);
    let answer: () => void = () => {};
    const wait = new Promise<void>((resolve) => (answer = resolve));
    let sent = 0;
    await page.route("**/api/quotes", async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      sent++;
      await wait;
      await route.fulfill({ status: 500, json: { error: "Algo salió mal de nuestro lado." } });
    });
    await page.goto("/nueva");
    await page.getByLabel("O escríbelo").fill("Poner azulejo en el baño de Irma");
    await generate(page).click();
    await expect(page.getByRole("button", { name: "Armando tu cotización…" })).toBeVisible();
    await page.getByLabel("O escríbelo").fill("Podar el jardín de Óscar");
    answer();
    await expect(pending(page)).toContainText("No se pudo armar");
    await expect(pending(page)).toContainText("Poner azulejo en el baño de Irma");
    await expect(page.getByLabel("O escríbelo")).toHaveValue("Podar el jardín de Óscar");

    // Opening the app again does not resend it: the server already answered, and each attempt may spend an AI use.
    await page.reload();
    await expect(pending(page)).toContainText("No se pudo armar");
    await expect(pending(page)).toContainText("Algo salió mal de nuestro lado.");
    await page.waitForLoadState("networkidle");
    expect(sent).toBe(1);
  });

  test("without signal it stays waiting, frees the form and goes out on its own when it returns", async ({ page, context, allowConsole }) => {
    allowConsole.push(/ERR_INTERNET_DISCONNECTED|Failed to fetch RSC payload/);
    const note = "Pintar la barda de Lucía, 31 metros";
    await page.goto("/nueva");
    await page.waitForLoadState("networkidle");
    await context.setOffline(true);
    await expect(page.getByRole("status").filter({ hasText: "Sin señal." })).toContainText("se manda sola");
    await page.getByLabel("Tomar o subir foto").setInputFiles(PHOTO);
    await page.getByLabel("O escríbelo").fill(note);
    await generate(page).click();

    await expect(pending(page)).toContainText("Pendiente de mandar");
    await expect(pending(page)).toContainText(`1 foto · “${note}”`);
    await expect(pending(page)).toBeFocused();
    await expect(page.getByLabel("O escríbelo")).toHaveValue("");
    await expect(page.getByRole("img", { name: "Foto 1" })).toHaveCount(0);
    await expectNoHorizontalOverflow(page);
    // Retrying without signal changes nothing.
    await page.getByRole("button", { name: "Reintentar ahora" }).click();
    await expect(pending(page)).toContainText("Pendiente de mandar");

    await context.setOffline(false);
    await expect(page.getByText("Tu cotización está lista")).toBeVisible();
    await expect(pending(page)).toHaveCount(0);
    expect(await countWith(page, note)).toBe(1);
    await page.getByRole("button", { name: "Ver", exact: true }).click();
    await expect(page).toHaveURL(/\/cotizacion\/[0-9a-f-]{36}$/);
  });

  test("if the server received it but the response was lost, the resend does not duplicate it", async ({ page, allowConsole }) => {
    allowConsole.push(/ERR_FAILED/);
    const note = "Cambiar el tinaco de Ernesto, 2 piezas";
    let lost = 0;
    await page.route("**/api/quotes", async (route) => {
      if (route.request().method() !== "POST" || lost > 0) return route.continue();
      lost++;
      await route.fetch();
      await route.abort("failed");
    });
    await page.goto("/nueva");
    await page.getByLabel("O escríbelo").fill(note);
    await generate(page).click();
    await expect(pending(page)).toContainText("Pendiente de mandar");
    expect(await countWith(page, note)).toBe(1);

    // It survives closing the page, and from any screen it goes out on its own.
    await page.goto("/");
    await expect(page.getByText("Tu cotización está lista")).toBeVisible();
    expect(lost).toBe(1);
    expect(await countWith(page, note)).toBe(1);
  });

  test("on the other screens it says that there are quotes left to send", async ({ page, allowConsole }) => {
    allowConsole.push(/ERR_FAILED/);
    await page.route("**/api/quotes", (route) => (route.request().method() === "POST" ? route.abort("failed") : route.continue()));
    await page.goto("/nueva");
    await page.getByLabel("O escríbelo").fill("Poner el piso de la cocina, 14 metros");
    await generate(page).click();
    await expect(pending(page)).toBeVisible();

    await page.goto("/precios");
    const strip = page.getByRole("status").filter({ hasText: "Tienes 1 cotización por mandar." });
    await expect(strip).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await strip.getByRole("link", { name: "Revisar" }).click();
    await expect(page).toHaveURL(/\/nueva$/);
    await pending(page).getByRole("button", { name: "Descartar" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Descartar" }).click();
    await expect(pending(page)).toHaveCount(0);
    await page.reload();
    await page.waitForLoadState("networkidle");
    await expect(pending(page)).toHaveCount(0);
  });

  test("a saved quote the phone did not read appears on coming back, and signing out never says there is nothing", async ({ page, allowConsole }) => {
    allowConsole.push(/ERR_FAILED/);
    await page.addInitScript(() => {
      const real = IDBObjectStore.prototype.getAllKeys;
      IDBObjectStore.prototype.getAllKeys = function (query, count) {
        if (localStorage.getItem("test:unreadable") && String((query as IDBKeyRange).lower).startsWith("outbox"))
          throw new DOMException("Not now", "UnknownError");
        return real.call(this, query, count);
      };
    });
    const readable = (yes: boolean) =>
      page.evaluate((yes) => (yes ? localStorage.removeItem("test:unreadable") : localStorage.setItem("test:unreadable", "1")), yes);
    await page.route("**/api/quotes", (route) => (route.request().method() === "POST" ? route.abort("failed") : route.continue()));
    await page.goto("/nueva");
    await page.getByLabel("O escríbelo").fill("Cambiar la chapa del portón de Jacinta");
    await generate(page).click();
    await expect(pending(page)).toBeVisible();

    await readable(false);
    await page.goto("/negocio");
    const signOut = page.getByRole("button", { name: "Cerrar sesión", exact: true });
    const dialog = page.getByRole("alertdialog");
    await hydrated(signOut);
    await signOut.click();
    await expect(dialog).toContainText("Puede haber trabajo sin terminar");
    await expect(dialog).toContainText("no dejó leer lo que tienes guardado");
    await dialog.getByRole("button", { name: "Cancelar" }).click();

    await readable(true);
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expect(page.getByRole("status").filter({ hasText: "1 cotización" })).toBeVisible();
    await signOut.click();
    await expect(dialog).toContainText("hay 1 cotización por mandar.");
    await dialog.getByRole("button", { name: "Cancelar" }).click();
  });

  test("a draft the phone could not read survives sending another job and comes back when it can", { tag: "@mobile" }, async ({ page }) => {
    await page.addInitScript(() => {
      const real = IDBObjectStore.prototype.getAllKeys;
      IDBObjectStore.prototype.getAllKeys = function (query, count) {
        if (localStorage.getItem("test:unreadable-draft") && String((query as IDBKeyRange | undefined)?.lower ?? "").startsWith("draft"))
          throw new DOMException("Not now", "UnknownError");
        return real.call(this, query, count);
      };
    });
    const readable = (yes: boolean) =>
      page.evaluate((yes) => (yes ? localStorage.removeItem("test:unreadable-draft") : localStorage.setItem("test:unreadable-draft", "1")), yes);

    const firstNote = "Impermeabilizar azotea de Laura, 80 metros";
    await page.goto("/nueva");
    await page.getByLabel("Tomar o subir foto").setInputFiles(PHOTO);
    await expect(page.getByRole("img", { name: "Foto 1" })).toBeVisible();
    await page.getByLabel("O escríbelo").fill(firstNote);
    await expect.poll(() => savedKeys(page)).toContainEqual(expect.stringMatching(/\/note$/));
    await expect.poll(() => savedKeys(page)).toContainEqual(expect.stringMatching(/\/photos$/));

    // Next visit fails to read draft storage once.
    await readable(false);
    await page.reload();
    const notice = page.getByRole("alert").filter({ hasText: "no dejó revisar si tenías un borrador guardado" });
    await expect(notice).toBeVisible();
    await expect(notice.getByRole("button", { name: "Volver a revisar" })).toBeVisible();
    await expectNoHorizontalOverflow(page);

    // Storage works again; capturing and sending another job must not overwrite or delete the unread draft.
    await readable(true);
    await page.getByLabel("O escríbelo").fill("Pintar la barda de Óscar, 30 metros");
    await expect(notice).toContainText("no borra el anterior");
    await expect(notice).toContainText("no se guarda si cierras Coti");
    await generate(page).click();
    await expect(page.getByRole("complementary").getByText("Listo", { exact: true })).toBeVisible();

    // Starting another quote frees the form and recovers the first draft whole.
    await page.getByRole("button", { name: "Hacer otra cotización" }).click();
    await expect(page.getByText("Borrador recuperado.")).toBeVisible();
    await expect(page.getByRole("img", { name: "Foto 1" })).toBeVisible();
    await expect(page.getByLabel("O escríbelo")).toHaveValue(firstNote);

    // If a read fails and the person comes back to the app once it can read, it recovers on its own.
    await readable(false);
    await page.reload();
    await expect(notice).toBeVisible();
    await readable(true);
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expect(page.getByText("Borrador recuperado.")).toBeVisible();
    await expect(page.getByRole("img", { name: "Foto 1" })).toBeVisible();
    await expect(page.getByLabel("O escríbelo")).toHaveValue(firstNote);
  });

  test("a recovered draft keeps its voice note after another job with voice is queued", { tag: "@mobile" }, async ({ page, context, allowConsole }) => {
    allowConsole.push(/ERR_INTERNET_DISCONNECTED|Failed to fetch RSC payload/);
    await page.addInitScript(() => {
      const real = IDBObjectStore.prototype.getAllKeys;
      IDBObjectStore.prototype.getAllKeys = function (query, count) {
        if (localStorage.getItem("test:unreadable-draft") && String((query as IDBKeyRange | undefined)?.lower ?? "").startsWith("draft"))
          throw new DOMException("Not now", "UnknownError");
        return real.call(this, query, count);
      };
    });
    const readable = (yes: boolean) =>
      page.evaluate((yes) => (yes ? localStorage.removeItem("test:unreadable-draft") : localStorage.setItem("test:unreadable-draft", "1")), yes);
    const record = async () => {
      await page.getByRole("button", { name: "Grabar nota de voz" }).click();
      await expect(page.getByText(/Grabando 0:0[1-9]/)).toBeVisible();
      await page.getByRole("button", { name: "Terminar grabación" }).click();
      await expect(page.getByText(/Nota grabada/)).toBeVisible();
    };

    // Draft A has voice and text.
    const noteA = "Impermeabilizar azotea de Laura";
    await page.goto("/nueva");
    await record();
    await page.getByLabel("O escríbelo").fill(noteA);
    await expect.poll(() => savedKeys(page)).toContainEqual(expect.stringMatching(/\/audio$/));
    await expect.poll(() => savedKeys(page)).toContainEqual(expect.stringMatching(/\/note$/));

    // Next visit fails to read draft A once.
    await readable(false);
    await page.reload();
    await expect(page.getByRole("alert").filter({ hasText: "no dejó revisar si tenías un borrador guardado" })).toBeVisible();

    // Storage works again; capture job B with voice and queue it offline.
    await readable(true);
    await page.waitForLoadState("networkidle");
    await context.setOffline(true);
    await record();
    await page.getByLabel("O escríbelo").fill("Pintar la barda de Óscar");
    await generate(page).click();

    // B is queued, the form clears, and draft A recovers WITH its voice note intact.
    await expect(pending(page)).toContainText("Pendiente de mandar");
    await expect(page.getByText("Borrador recuperado.")).toBeVisible();
    await expect(page.getByLabel("O escríbelo")).toHaveValue(noteA);
    await expect(page.getByText(/Nota grabada/)).toBeVisible();
    await expect.poll(() => savedKeys(page)).toContainEqual(expect.stringMatching(/\/audio$/));

    await context.setOffline(false);
  });

  test("an unread draft does not mix into a new job captured while another is being sent", async ({ page, allowConsole }) => {
    allowConsole.push(/status of 500/);
    await page.addInitScript(() => {
      const real = IDBObjectStore.prototype.getAllKeys;
      IDBObjectStore.prototype.getAllKeys = function (query, count) {
        if (localStorage.getItem("test:unreadable-draft") && String((query as IDBKeyRange | undefined)?.lower ?? "").startsWith("draft"))
          throw new DOMException("Not now", "UnknownError");
        return real.call(this, query, count);
      };
    });
    const readable = (yes: boolean) =>
      page.evaluate((yes) => (yes ? localStorage.removeItem("test:unreadable-draft") : localStorage.setItem("test:unreadable-draft", "1")), yes);
    const record = async () => {
      await page.getByRole("button", { name: "Grabar nota de voz" }).click();
      await expect(page.getByText(/Grabando 0:0[1-9]/)).toBeVisible();
      await page.getByRole("button", { name: "Terminar grabación" }).click();
      await expect(page.getByText(/Nota grabada/)).toBeVisible();
    };

    // Draft A has photo, voice and note.
    const noteA = "Impermeabilizar azotea de Laura";
    await page.goto("/nueva");
    await page.getByLabel("Tomar o subir foto").setInputFiles(PHOTO);
    await expect(page.getByRole("img", { name: "Foto 1" })).toBeVisible();
    await record();
    await page.getByLabel("O escríbelo").fill(noteA);
    await expect.poll(() => savedKeys(page)).toContainEqual(expect.stringMatching(/\/audio$/));
    await expect.poll(() => savedKeys(page)).toContainEqual(expect.stringMatching(/\/photos$/));

    // Next visit fails to read draft A once.
    await readable(false);
    await page.reload();
    await expect(page.getByRole("alert").filter({ hasText: "no dejó revisar si tenías un borrador guardado" })).toBeVisible();

    // Storage works again; send job B and hold the server response.
    await readable(true);
    let failB = () => {};
    let holdB = true;
    const waitB = new Promise<void>((r) => (failB = r));
    await page.route("**/api/quotes", async (route) => {
      if (route.request().method() !== "POST" || !holdB) return route.continue();
      holdB = false;
      await waitB;
      await route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "Error temporal" }) });
    });

    await page.getByLabel("O escríbelo").fill("Pintar la barda de Óscar");
    await generate(page).click();
    await expect(page.getByRole("button", { name: "Armando tu cotización…" })).toBeVisible();

    // While B is in flight, the user captures job C (note + voice).
    const noteC = "Poner piso en la cocina de Rosa";
    await page.getByLabel("O escríbelo").fill(noteC);
    await record();

    // B fails and goes to pending; draft A must NOT mix into job C.
    failB();
    await expect(pending(page)).toContainText("Pintar la barda de Óscar");
    await expect(page.getByLabel("O escríbelo")).toHaveValue(noteC);
    await expect(page.getByText("0/6", { exact: true })).toBeVisible();
    await expect(page.getByText(/Nota grabada/)).toBeVisible();
    await expect(page.getByText("Borrador recuperado.")).toHaveCount(0);

    // Once job C is generated and cleared, draft A recovers whole.
    await generate(page).click();
    await expect(page.getByRole("complementary").getByText("Listo", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Hacer otra cotización" }).click();
    await expect(page.getByText("Borrador recuperado.")).toBeVisible();
    await expect(page.getByLabel("O escríbelo")).toHaveValue(noteA);
    await expect(page.getByRole("img", { name: "Foto 1" })).toBeVisible();
    await expect(page.getByText(/Nota grabada/)).toBeVisible();
  });

  test("typing and leaving /nueva before the first read finishes still saves the note on return", { tag: "@mobile" }, async ({ page }) => {
    await page.addInitScript(() => {
      const real = IDBObjectStore.prototype.getAllKeys;
      IDBObjectStore.prototype.getAllKeys = function (query, count) {
        const req = real.call(this, query, count);
        if (sessionStorage.getItem("test:hold-draft") && String((query as IDBKeyRange | undefined)?.lower ?? "").startsWith("draft")) {
          const keepAlive = () => {
            if (!sessionStorage.getItem("test:hold-draft")) return;
            try {
              this.get("__hold__").onsuccess = keepAlive;
            } catch {
              // transaction ended
            }
          };
          keepAlive();
        }
        return req;
      };
    });

    const note = "Cambiar contactos de la recámara de Elena";
    await page.goto("/");
    await page.evaluate(() => sessionStorage.setItem("test:hold-draft", "1"));
    await page.goto("/nueva");
    await page.getByLabel("O escríbelo").fill(note);
    // Leave /nueva before the first draft read finishes.
    await page.getByRole("link", { name: /cotizaciones/i }).first().click();
    await expect(page).toHaveURL(/\/$/);
    // Let the first read finish while away from /nueva.
    await page.evaluate(() => sessionStorage.removeItem("test:hold-draft"));
    await page.waitForTimeout(300);

    // Return to /nueva: the note must be saved on disk and survive a reload.
    await page.getByRole("link", { name: /nueva/i }).first().click();
    await expect(page).toHaveURL(/\/nueva$/);
    await expect(page.getByLabel("O escríbelo")).toHaveValue(note);
    await expect.poll(() => savedKeys(page)).toContainEqual(expect.stringMatching(/\/note$/));
    await page.reload();
    await expect(page.getByLabel("O escríbelo")).toHaveValue(note);
  });

  test.describe("when a voice note is recorded before the first draft read finishes", { tag: "@mobile" }, () => {
    const OTHER_PHOTO = path.join(__dirname, "..", "public", "ejemplo", "azotea.jpg");

    const installHold = (page: Page) =>
      page.addInitScript(() => {
        const realUrl = URL.createObjectURL;
        const blobs = new Map<string, Blob>();
        URL.createObjectURL = (obj: Blob | MediaSource) => {
          const url = realUrl(obj);
          if (obj instanceof Blob) blobs.set(url, obj);
          return url;
        };
        Object.assign(window, { __blobs: blobs });

        const desc = Object.getOwnPropertyDescriptor(MediaRecorder.prototype, "onstop");
        if (desc?.set) {
          Object.defineProperty(MediaRecorder.prototype, "onstop", {
            configurable: true,
            get() {
              return desc.get?.call(this);
            },
            set(fn) {
              if (!sessionStorage.getItem("test:hold-onstop") || typeof fn !== "function") return desc.set!.call(this, fn);
              Object.assign(window, { __onstopHeld: false, __releaseOnstop: undefined });
              return desc.set!.call(this, function (this: MediaRecorder, ev: Event) {
                Object.assign(window, {
                  __onstopHeld: true,
                  __releaseOnstop: () => fn.call(this, ev),
                });
              });
            },
          });
        }

        const real = IDBObjectStore.prototype.getAllKeys;
        IDBObjectStore.prototype.getAllKeys = function (query, count) {
          const req = real.call(this, query, count);
          if (sessionStorage.getItem("test:hold-draft") && String((query as IDBKeyRange | undefined)?.lower ?? "").startsWith("draft")) {
            Object.assign(window, { __draftReadHeld: true, __draftReadDone: false });
            this.transaction.addEventListener("complete", () => Object.assign(window, { __draftReadDone: true }));
            const keepAlive = () => {
              if (!sessionStorage.getItem("test:hold-draft")) return;
              try {
                this.get("__hold__").onsuccess = keepAlive;
              } catch {
                // transaction ended
              }
            };
            keepAlive();
          }
          return req;
        };
      });

    const audioContent = (page: Page) =>
      page.locator("audio").evaluate(async (el: HTMLAudioElement) => {
        const blob = (window as unknown as { __blobs: Map<string, Blob> }).__blobs.get(el.src);
        if (!blob) throw new Error(`missing blob for ${el.src}`);
        const buf = await blob.arrayBuffer();
        const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", buf));
        const hex = Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("");
        return `${buf.byteLength}:${hex}`;
      });

    const saveDraftA = async (page: Page, noteA: string) => {
      await page.goto("/nueva");
      await page.getByLabel("Tomar o subir foto").setInputFiles(PHOTO);
      await expect(page.getByRole("img", { name: "Foto 1" })).toBeVisible();
      await page.getByRole("button", { name: "Grabar nota de voz" }).click();
      await expect(page.getByText(/Grabando 0:0[3-9]/)).toBeVisible();
      await page.getByRole("button", { name: "Terminar grabación" }).click();
      await expect(page.getByText(/Nota grabada · [3-9]\d* s/)).toBeVisible();
      await page.getByLabel("O escríbelo").fill(noteA);
      await expect.poll(() => savedKeys(page)).toContainEqual(expect.stringMatching(/\/audio$/));
      await expect.poll(() => savedKeys(page)).toContainEqual(expect.stringMatching(/\/note$/));
      await expect.poll(() => savedKeys(page)).toContainEqual(expect.stringMatching(/\/photos$/));
      return audioContent(page);
    };

    const reloadHeld = async (page: Page) => {
      await page.evaluate(() => sessionStorage.setItem("test:hold-draft", "1"));
      await page.reload();
      await expect.poll(() => page.evaluate(() => Boolean((window as unknown as { __draftReadHeld?: boolean }).__draftReadHeld))).toBe(true);
    };

    const releaseHeld = async (page: Page) => {
      await page.evaluate(() => sessionStorage.removeItem("test:hold-draft"));
      await expect.poll(() => page.evaluate(() => Boolean((window as unknown as { __draftReadDone?: boolean }).__draftReadDone))).toBe(true);
    };

    test("does not replace a voice note already recorded, and restores the saved draft once the form is free", async ({ page }) => {
      await installHold(page);
      const noteA = "Impermeabilizar azotea de Laura, 80 metros";
      const noteB = "Pintar la barda de Óscar, 30 metros";
      const audioA = await saveDraftA(page, noteA);

      await reloadHeld(page);
      await page.getByLabel("O escríbelo").fill(noteB);
      await page.getByLabel("Tomar o subir foto").setInputFiles(PHOTO);
      await expect(page.getByText("1/6", { exact: true })).toBeVisible();
      await page.getByRole("button", { name: "Grabar nota de voz" }).click();
      await expect(page.getByText(/Grabando 0:0[1-2]/)).toBeVisible();
      await page.getByRole("button", { name: "Terminar grabación" }).click();
      await expect(page.getByText(/Nota grabada · [1-2] s/)).toBeVisible();
      const audioB = await audioContent(page);
      expect(audioB).not.toBe(audioA);

      await releaseHeld(page);
      await page.waitForTimeout(300);

      // The new recording, text and photo stay intact; the old draft is not mixed in.
      await expect(page.getByRole("alert").filter({ hasText: "Tienes otro borrador guardado en este teléfono." })).toBeVisible();
      expect(await audioContent(page)).toBe(audioB);
      await expect(page.getByLabel("O escríbelo")).toHaveValue(noteB);
      await expect(page.getByText("1/6", { exact: true })).toBeVisible();
      await expect(page.getByText("Borrador recuperado.")).toHaveCount(0);
      await expectNoHorizontalOverflow(page);

      // Sending job B and freeing the form brings back draft A whole.
      await generate(page).click();
      await expect(page.getByRole("complementary").getByText("Listo", { exact: true })).toBeVisible();
      await page.getByRole("button", { name: "Hacer otra cotización" }).click();
      await expect(page.getByText("Borrador recuperado.")).toBeVisible();
      await expect(page.getByLabel("O escríbelo")).toHaveValue(noteA);
      await expect(page.getByText("1/6", { exact: true })).toBeVisible();
      await expect(page.getByText(/Nota grabada · [3-9]\d* s/)).toBeVisible();
      expect(await audioContent(page)).toBe(audioA);
    });

    test("does not cut or replace a voice note still being recorded, and restores the saved draft once the form is free", async ({ page }) => {
      await installHold(page);
      const noteA = "Impermeabilizar azotea de Laura, 80 metros";
      const noteB = "Cambiar bomba de agua de Héctor";
      const audioA = await saveDraftA(page, noteA);

      await reloadHeld(page);
      await page.getByLabel("O escríbelo").fill(noteB);
      await page.getByLabel("Tomar o subir foto").setInputFiles(PHOTO);
      await expect(page.getByText("1/6", { exact: true })).toBeVisible();
      await page.getByRole("button", { name: "Grabar nota de voz" }).click();
      await expect(page.getByText(/Grabando 0:0[1-2]/)).toBeVisible();

      // Let the first draft read finish while recording is still under way.
      await releaseHeld(page);
      await expect(page.getByRole("alert").filter({ hasText: "Tienes otro borrador guardado en este teléfono." })).toBeVisible();
      await expect(page.getByRole("button", { name: "Terminar grabación" })).toBeVisible();
      await expect(page.getByText(/Grabando 0:0[1-9]/)).toBeVisible();
      await expect(page.getByText("Borrador recuperado.")).toHaveCount(0);
      await expect(page.getByLabel("O escríbelo")).toHaveValue(noteB);
      await expect(page.getByText("1/6", { exact: true })).toBeVisible();

      await page.getByRole("button", { name: "Terminar grabación" }).click();
      await expect(page.getByText(/Nota grabada/)).toBeVisible();
      const audioB = await audioContent(page);
      expect(audioB).not.toBe(audioA);
      await expect(page.getByLabel("O escríbelo")).toHaveValue(noteB);
      await expect(page.getByText("1/6", { exact: true })).toBeVisible();

      // Sending job B and freeing the form brings back draft A whole.
      await generate(page).click();
      await expect(page.getByRole("complementary").getByText("Listo", { exact: true })).toBeVisible();
      await page.getByRole("button", { name: "Hacer otra cotización" }).click();
      await expect(page.getByText("Borrador recuperado.")).toBeVisible();
      await expect(page.getByLabel("O escríbelo")).toHaveValue(noteA);
      await expect(page.getByText("1/6", { exact: true })).toBeVisible();
      await expect(page.getByText(/Nota grabada · [3-9]\d* s/)).toBeVisible();
      expect(await audioContent(page)).toBe(audioA);
    });

    test("with only voice recorded and delayed onstop, keeps the new voice note and restores the saved draft once free", async ({ page }) => {
      await installHold(page);
      const noteA = "Impermeabilizar azotea de Laura, 80 metros";
      const audioA = await saveDraftA(page, noteA);

      await page.evaluate(() => sessionStorage.setItem("test:hold-onstop", "1"));
      await reloadHeld(page);
      await page.getByRole("button", { name: "Grabar nota de voz" }).click();
      await expect(page.getByText(/Grabando 0:0[1-2]/)).toBeVisible();

      await releaseHeld(page);
      await expect(page.getByRole("alert").filter({ hasText: "Tienes otro borrador guardado en este teléfono." })).toBeVisible();

      // Hold onstop behind an explicit gate until both clicks complete.
      const stop = page.getByRole("button", { name: "Terminar grabación" });
      await stop.click();
      await expect.poll(() => page.evaluate(() => Boolean((window as unknown as { __onstopHeld?: boolean }).__onstopHeld))).toBe(true);
      await expect(page.getByText("Borrador recuperado.")).toHaveCount(0);
      await stop.click();
      await expect(page.getByText("Borrador recuperado.")).toHaveCount(0);
      await page.evaluate(() => {
        sessionStorage.removeItem("test:hold-onstop");
        (window as unknown as { __releaseOnstop?: () => void }).__releaseOnstop?.();
      });

      await expect(page.getByText(/Nota grabada/)).toBeVisible();
      const audioB = await audioContent(page);
      expect(audioB).not.toBe(audioA);
      await expect(page.getByText("Borrador recuperado.")).toHaveCount(0);
      await expect(page.getByLabel("O escríbelo")).toHaveValue("");
      await expect(page.getByText("0/6", { exact: true })).toBeVisible();

      // Sending job B and freeing the form brings back draft A whole.
      await generate(page).click();
      await expect(page.getByRole("complementary").getByText("Listo", { exact: true })).toBeVisible();
      await page.getByRole("button", { name: "Hacer otra cotización" }).click();
      await expect(page.getByText("Borrador recuperado.")).toBeVisible();
      await expect(page.getByLabel("O escríbelo")).toHaveValue(noteA);
      await expect(page.getByText("1/6", { exact: true })).toBeVisible();
      await expect(page.getByText(/Nota grabada · [3-9]\d* s/)).toBeVisible();
      expect(await audioContent(page)).toBe(audioA);
    });

    test("when the saved draft has no voice note, keeps a finished recording and joins text and photos across a reload", async ({ page }) => {
      await installHold(page);
      const noteA = "Impermeabilizar azotea de Laura, 80 metros";
      const noteB = "Agregar bajada pluvial";

      await page.goto("/nueva");
      await page.getByLabel("Tomar o subir foto").setInputFiles(PHOTO);
      await expect(page.getByRole("img", { name: "Foto 1" })).toBeVisible();
      await page.getByLabel("O escríbelo").fill(noteA);
      await expect.poll(() => savedKeys(page)).toContainEqual(expect.stringMatching(/\/note$/));
      await expect.poll(() => savedKeys(page)).toContainEqual(expect.stringMatching(/\/photos$/));

      await reloadHeld(page);
      await page.getByLabel("O escríbelo").fill(noteB);
      await page.getByLabel("Tomar o subir foto").setInputFiles(OTHER_PHOTO);
      await expect(page.getByText("1/6", { exact: true })).toBeVisible();
      await page.getByRole("button", { name: "Grabar nota de voz" }).click();
      await expect(page.getByText(/Grabando 0:0[1-2]/)).toBeVisible();
      await page.getByRole("button", { name: "Terminar grabación" }).click();
      await expect(page.getByText(/Nota grabada/)).toBeVisible();
      const audioB = await audioContent(page);

      await releaseHeld(page);
      await expect(page.getByText("Borrador recuperado.")).toBeVisible();
      await expect(page.getByLabel("O escríbelo")).toHaveValue(`${noteA}\n${noteB}`);
      await expect(page.getByText("2/6", { exact: true })).toBeVisible();
      expect(await audioContent(page)).toBe(audioB);

      await expect.poll(() => savedKeys(page)).toContainEqual(expect.stringMatching(/\/audio$/));
      await page.reload();
      await expect(page.getByText("Borrador recuperado.")).toBeVisible();
      await expect(page.getByLabel("O escríbelo")).toHaveValue(`${noteA}\n${noteB}`);
      await expect(page.getByText("2/6", { exact: true })).toBeVisible();
      expect(await audioContent(page)).toBe(audioB);
    });

    test("when the saved draft has no voice note, keeps a recording under way and saves everything across a reload", async ({ page }) => {
      await installHold(page);
      const noteA = "Impermeabilizar azotea de Laura, 80 metros";
      const noteB = "Agregar bajada pluvial";

      await page.goto("/nueva");
      await page.getByLabel("Tomar o subir foto").setInputFiles(PHOTO);
      await expect(page.getByRole("img", { name: "Foto 1" })).toBeVisible();
      await page.getByLabel("O escríbelo").fill(noteA);
      await expect.poll(() => savedKeys(page)).toContainEqual(expect.stringMatching(/\/note$/));
      await expect.poll(() => savedKeys(page)).toContainEqual(expect.stringMatching(/\/photos$/));

      await reloadHeld(page);
      await page.getByLabel("O escríbelo").fill(noteB);
      await page.getByLabel("Tomar o subir foto").setInputFiles(OTHER_PHOTO);
      await expect(page.getByText("1/6", { exact: true })).toBeVisible();
      await page.getByRole("button", { name: "Grabar nota de voz" }).click();
      await expect(page.getByText(/Grabando 0:0[1-2]/)).toBeVisible();

      await releaseHeld(page);
      await expect(page.getByText("Borrador recuperado.")).toBeVisible();
      await expect(page.getByRole("button", { name: "Terminar grabación" })).toBeVisible();
      await expect(page.getByText(/Grabando 0:0[1-9]/)).toBeVisible();
      await expect(page.getByLabel("O escríbelo")).toHaveValue(`${noteA}\n${noteB}`);
      await expect(page.getByText("2/6", { exact: true })).toBeVisible();

      await page.getByRole("button", { name: "Terminar grabación" }).click();
      await expect(page.getByText(/Nota grabada/)).toBeVisible();
      const audioB = await audioContent(page);

      await expect.poll(() => savedKeys(page)).toContainEqual(expect.stringMatching(/\/audio$/));
      await page.reload();
      await expect(page.getByText("Borrador recuperado.")).toBeVisible();
      await expect(page.getByLabel("O escríbelo")).toHaveValue(`${noteA}\n${noteB}`);
      await expect(page.getByText("2/6", { exact: true })).toBeVisible();
      expect(await audioContent(page)).toBe(audioB);
    });
  });

  test("with two tabs, signing out warns when the other tab already deleted the draft", { tag: "@mobile" }, async ({ page, context }) => {
    const text = "Cambiar tubería de la cocina de Rosa";
    await page.goto("/nueva");
    await page.getByLabel("O escríbelo").fill(text);
    await expect.poll(() => savedKeys(page)).toContainEqual(expect.stringMatching(/\/note$/));

    const other = await context.newPage();
    await other.goto("/nueva");
    await expect(other.getByText("Borrador recuperado.")).toBeVisible();
    await other.getByRole("button", { name: "Empezar de cero" }).click();
    await other.getByRole("alertdialog").getByRole("button", { name: "Empezar de cero" }).click();
    await expect.poll(() => savedKeys(other)).toEqual([]);
    await other.close();

    // Client-side navigation keeps tab B's capture in memory.
    await page.getByRole("link", { name: /cotizaciones/i }).first().click();
    await expect(page).toHaveURL(/\/$/);
    await page.getByRole("link", { name: /negocio/i }).first().click();
    await expect(page).toHaveURL(/\/negocio$/);
    const signOut = page.getByRole("button", { name: "Cerrar sesión", exact: true });
    await signOut.click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toContainText("hay un borrador sin generar");
    await expect(dialog).toContainText("se pierde al cerrar sesión");
    await dialog.getByRole("button", { name: "Cancelar" }).click();

    // Going back to /nueva writes the draft back to the phone, so signing out no longer says it will be lost.
    await page.getByRole("link", { name: /nueva/i }).first().click();
    await expect(page).toHaveURL(/\/nueva$/);
    await expect(page.getByLabel("O escríbelo")).toHaveValue(text);
    await expect.poll(() => savedKeys(page)).toContainEqual(expect.stringMatching(/\/note$/));

    await page.getByRole("link", { name: /cotizaciones/i }).first().click();
    await expect(page).toHaveURL(/\/$/);
    await page.getByRole("link", { name: /negocio/i }).first().click();
    await expect(page).toHaveURL(/\/negocio$/);
    await signOut.click();
    await expect(dialog).toContainText("hay un borrador sin generar");
    await expect(dialog).not.toContainText("se pierde al cerrar sesión");
    await dialog.getByRole("button", { name: "Cancelar" }).click();
  });

  test("if the phone does not let anything be saved, it says so and still generates", async ({ page }) => {
    await page.addInitScript(() => {
      IDBObjectStore.prototype.put = () => {
        throw new DOMException("No space", "QuotaExceededError");
      };
    });
    await page.goto("/nueva");
    await page.getByLabel("O escríbelo").fill("Reparar fuga en el baño principal");
    await expect(page.getByText(/no dejó guardar el borrador/)).toBeVisible();
    await generate(page).click();
    await waitForQuote(page);
  });

  test("signing out warns about a draft that the phone did not let be saved", async ({ page }) => {
    await page.addInitScript(() => {
      IDBObjectStore.prototype.put = () => {
        throw new DOMException("No space", "QuotaExceededError");
      };
    });
    await page.goto("/nueva");
    await page.getByLabel("O escríbelo").fill("Reparar fuga en el baño principal");
    await expect(page.getByText(/no dejó guardar el borrador/)).toBeVisible();
    // Without reloading: it is only in memory.
    await page.getByRole("navigation", { name: "Principal" }).getByRole("link", { name: "Mi negocio" }).click();
    await page.getByRole("button", { name: "Cerrar sesión", exact: true }).click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toContainText("hay un borrador sin generar");
    await expect(dialog).toContainText("se pierde al cerrar sesión");
    await dialog.getByRole("button", { name: "Cancelar" }).click();
  });

  for (const how of ["told about it", "not told about it", "not told and with the phone full"]) {
    test(`what is deleted when signing out does not come back with another tab recording, ${how}`, async ({ page, context, allowConsole }) => {
      allowConsole.push(/ERR_FAILED/);
      // Without the notice, the recording tab only finds out when it tries to save.
      if (how !== "told about it") await context.addInitScript(() => Reflect.deleteProperty(window, "BroadcastChannel"));
      if (how.endsWith("full")) {
        await context.addInitScript(() => {
          const put = IDBObjectStore.prototype.put;
          let refused = false;
          IDBObjectStore.prototype.put = function (value, key) {
            if (key !== "erased" || refused) return put.call(this, value, key);
            refused = true;
            throw new DOMException("No space", "QuotaExceededError");
          };
        });
      }
      const other = await context.newPage();
      await other.goto("/nueva");
      await other.getByRole("button", { name: "Grabar nota de voz" }).click();
      await expect(other.getByText(/Grabando 0:0[4-9]/)).toBeVisible();

      await page.goto("/nueva");
      await page.getByLabel("O escríbelo").fill("Borrador en un teléfono prestado");
      await page.getByRole("navigation", { name: "Principal" }).getByRole("link", { name: "Mi negocio" }).click();
      // The session cannot be closed: the account stays open, but what was deleted is gone.
      await page.route("**/api/acceso/salir", (route) => route.abort("failed"));
      await page.getByRole("button", { name: "Cerrar sesión", exact: true }).click();
      const reloaded = other.waitForEvent("load");
      await page.getByRole("alertdialog").getByRole("button", { name: "Borrar y cerrar sesión" }).click();
      await expect(page.getByText("No se pudo cerrar la sesión")).toBeVisible();
      await reloaded;

      await page.getByRole("link", { name: "Nueva cotización" }).first().click();
      await expect(page.getByLabel("O escríbelo")).toHaveValue("");
      // Longer than what a recording takes to be saved again.
      await page.waitForTimeout(3500);
      for (const tab of [page, other]) {
        await tab.goto("/nueva");
        await tab.waitForLoadState("networkidle");
        await expect(tab.getByLabel("O escríbelo")).toHaveValue("");
        await expect(tab.getByText("Borrador recuperado.")).toHaveCount(0);
        await expect(tab.getByText(/Nota grabada/)).toHaveCount(0);
      }
    });
  }

  test("on a phone, the camera opens with a single tap and the example does not replace a job of one's own", async ({ page }, info) => {
    await page.goto("/nueva");
    const camera = page.getByLabel("Tomar foto");
    if (info.project.name === "mobile") {
      await expect(page.getByText("Tomar foto")).toBeInViewport();
      await expect(page.getByRole("button", { name: "Grabar nota de voz" })).toBeInViewport();
      await expect(page.getByLabel("O escríbelo")).toBeInViewport();
      await expect(camera).toHaveAttribute("capture", "environment");
      await camera.setInputFiles(PHOTO);
    } else {
      await expect(page.getByText("Tomar foto")).toBeHidden();
      await page.getByLabel("Tomar o subir foto").setInputFiles(PHOTO);
    }
    await expect(page.getByText("1/6", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Usar el ejemplo" })).toBeDisabled();
  });
});
