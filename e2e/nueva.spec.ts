import path from "node:path";
import type { Page } from "@playwright/test";
import { expect, expectNoHorizontalOverflow, getQuote, mx2, test } from "./base";

const PHOTO = path.join(__dirname, "fixtures", "azotea.jpg");

// Resultado fijo del modo demo (lib/ai.ts demoRead): 4 conceptos del catálogo.
const DEMO = { subtotal: 22720, iva: 3635.2, total: 26355.2, deposit: 13177.6 };

const STEPS = [
  // Con nota escrita y sin audio, el agente dice que leyó la nota.
  /Escuché la nota de voz|No había audio: leí la nota escrita/,
  /Leí \d+ fotos? del trabajo/,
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
  test("con una foto: el agente muestra sus pasos y llega a la cotización", async ({ page }) => {
    await page.goto("/nueva");
    const generate = page.getByRole("button", { name: "Generar cotización" });
    await expect(generate).toBeDisabled();
    await expect(page.getByText("Agrega una foto, una nota de voz o una nota escrita.")).toBeVisible();

    await page.getByLabel("Tomar o subir foto").setInputFiles(PHOTO);
    await expect(page.getByRole("img", { name: "Foto 1" })).toBeVisible();
    await expect(page.getByText("1/6", { exact: true })).toBeVisible();
    await expect(generate).toBeEnabled();

    await generate.click();
    await expect(page.getByRole("button", { name: "Armando tu cotización…" })).toBeDisabled();

    const console = await waitForQuote(page);
    await expect(console.getByText("Total con IVA")).toBeVisible();
    // Con centavos, igual que en la cotización y el PDF: $13,177.60, no $13,178.
    await expect(console.getByText(mx2(DEMO.total), { exact: true })).toBeVisible();
    await expect(console).toContainText(`Anticipo para arrancar: ${mx2(DEMO.deposit)}`);
    await expect(console).toContainText(`Subtotal ${mx2(DEMO.subtotal)} + IVA = ${mx2(DEMO.total)}`);

    await expect(console.getByText("Cotización lista")).toBeVisible();
    const folio = ((await console.getByText(/^COT-\d{4}-\d{4}$/).textContent()) ?? "").trim();

    await console.getByRole("link", { name: /Ver la cotización completa/ }).click();
    await expect(page).toHaveURL(/\/cotizacion\/[0-9a-f-]{36}$/);
    await expect(page.getByRole("heading", { level: 1, name: /Laura Mendoza/ })).toBeVisible();
    await expect(page.getByText(folio).first()).toBeVisible();
    await expect(page.getByRole("main").getByText("Borrador", { exact: true })).toBeVisible();

    // La cotización quedó guardada con una foto y los importes del demo.
    const id = page.url().split("/").pop()!;
    const q = await getQuote(page.request, id);
    expect(q.photos).toBe(1);
    expect(q.folio).toBe(folio);
    expect(q.total).toBe(DEMO.total);
    expect(q.steps).toHaveLength(STEPS.length);
  });

  test("con nota de voz grabada (micrófono simulado) y foto", async ({ page }) => {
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

  test("solo con nota escrita (sin foto ni audio)", async ({ page }) => {
    await page.goto("/nueva");
    const generate = page.getByRole("button", { name: "Generar cotización" });
    const note = page.getByLabel(/Nota escrita/);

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

  test("Usar el ejemplo: carga foto, nota de voz y nota, corre el agente y llega a la cotización", async ({ page }, info) => {
    await page.goto("/nueva");
    await expect(page.getByRole("heading", { name: /¿Primera vez\?/ })).toBeVisible();
    const generate = page.getByRole("button", { name: "Generar cotización" });
    await expect(generate).toBeDisabled();

    await page.getByRole("button", { name: "Usar el ejemplo" }).click();
    // Se ve lo que se cargó antes de que corra nada.
    await expect(page.getByRole("heading", { name: "Ejemplo cargado" })).toBeVisible();
    await expect(page.getByRole("img", { name: "Foto 1" })).toBeVisible();
    await expect(page.getByText("1/6", { exact: true })).toBeVisible();
    await expect(page.getByText(/Nota de ejemplo/)).toBeVisible();
    await expect(page.locator("audio")).toHaveCount(1);
    await expect(page.getByLabel(/Nota escrita/)).toHaveValue(/Ricardo Ortega.*8 por 12/);
    await expect(generate).toBeEnabled();
    // La consola explica lo que va a hacer en escritorio; en celular aparece hasta generar.
    const plan = page.getByText("Cuando le des generar", { exact: false });
    if (info.project.name === "celular") await expect(plan).toBeHidden();
    else await expect(plan).toBeVisible();

    // Es el flujo de siempre: el mismo POST con foto, audio y nota.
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

  test("quitar el ejemplo deja el formulario vacío", async ({ page }) => {
    await page.goto("/nueva");
    await page.getByRole("button", { name: "Usar el ejemplo" }).click();
    await expect(page.getByRole("heading", { name: "Ejemplo cargado" })).toBeVisible();

    await page.getByRole("button", { name: "Quitar ejemplo" }).click();
    await expect(page.getByRole("heading", { name: /¿Primera vez\?/ })).toBeVisible();
    await expect(page.getByRole("img", { name: "Foto 1" })).toHaveCount(0);
    await expect(page.getByText("0/6", { exact: true })).toBeVisible();
    await expect(page.locator("audio")).toHaveCount(0);
    await expect(page.getByLabel(/Nota escrita/)).toHaveValue("");
    await expect(page.getByRole("button", { name: "Generar cotización" })).toBeDisabled();
  });

  test("con el ejemplo, si el límite de uso responde 429 se muestra el mensaje de la API", async ({ page, allowConsole }) => {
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
    // Sin "revisa tu conexión": el aviso ya dice qué hacer.
    await expect(alert).not.toContainText("conexión");
    await expect(page.getByText("Se detuvo")).toBeVisible();
    await expect(page.getByText(/Espera unos minutos y toca/)).toBeVisible();
    // Lo cargado sigue ahí y se puede reintentar.
    await expect(page.getByRole("img", { name: "Foto 1" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Generar cotización" })).toBeEnabled();
    await expectNoHorizontalOverflow(page);
  });

  test("quitar una foto antes de generar", async ({ page }) => {
    await page.goto("/nueva");
    await page.getByLabel("Tomar o subir foto").setInputFiles([PHOTO, PHOTO]);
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
    await expect(page.getByText("Se detuvo")).toBeVisible();
    await expect(page.getByRole("button", { name: "Generar cotización" })).toBeEnabled();
    // Lo capturado sigue ahí.
    await expect(page.getByLabel(/Nota escrita/)).toHaveValue("Reparar fuga en el baño principal");

    await page.getByRole("button", { name: "Generar cotización" }).click();
    await waitForQuote(page);
  });

  test("en celular no hay desbordamiento horizontal ni antes ni después de generar", async ({ page }) => {
    await page.goto("/nueva");
    await expectNoHorizontalOverflow(page);
    await page.getByLabel("Tomar o subir foto").setInputFiles(PHOTO);
    await page.getByRole("button", { name: "Generar cotización" }).click();
    await waitForQuote(page);
    await expectNoHorizontalOverflow(page);
  });
});

test.describe("Nueva cotización: mandarla desde el ticket", () => {
  async function ticketId(page: Page) {
    const href = await page.getByRole("link", { name: /Ver la cotización completa/ }).getAttribute("href");
    return href!.split("/").pop()!;
  }

  test("con teléfono: Enviar por WhatsApp abre wa.me y la marca como enviada", async ({ page, externalHits }) => {
    await page.goto("/nueva");
    await page.getByLabel(/Nota escrita/).fill("Pintar la sala para Mario Pérez, su cel 33 1234 5678, 40 metros");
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

  test("sin teléfono: lo pide ahí mismo, lo guarda y deja mandarla", async ({ page }) => {
    await page.goto("/nueva");
    await page.getByLabel(/Nota escrita/).fill("Pintar la sala de la casa, unos 30 metros");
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
    // Guardar el teléfono no la manda: sigue en borrador hasta que se toque Enviar.
    expect((await getQuote(page.request, id)).status).toBe("draft");
  });
});

test.describe("Nueva cotización: avisos y límites", () => {
  test("antes de generar, los pasos van en infinitivo", async ({ page }, info) => {
    await page.goto("/nueva");
    const console = page.getByRole("complementary");
    // En celular la consola aparece hasta generar: no empuja el botón hacia abajo.
    if (info.project.name === "celular") {
      await expect(console).toBeHidden();
      return;
    }
    await expect(console.getByText("Escuchar la nota de voz")).toBeVisible();
    await expect(console.getByText("Armar el PDF")).toBeVisible();
    await expect(console.getByText("Escuchando la nota de voz")).toHaveCount(0);
  });

  test("con la cotización lista, generar otra vez espera a que cambie algo", async ({ page }) => {
    await page.goto("/nueva");
    const note = page.getByLabel(/Nota escrita/);
    await note.fill("Pintar la sala de Roberto, 40 metros");
    const generate = page.getByRole("button", { name: "Generar cotización" });
    await generate.click();
    await waitForQuote(page);
    // Otro toque crearía un duplicado.
    await expect(generate).toBeDisabled();
    await expect(page.getByText("Ya está lista. Cambia las fotos o las notas para armar otra.")).toBeVisible();

    await note.fill("Pintar la sala de Roberto, 45 metros");
    await expect(generate).toBeEnabled();
  });

  test("una imagen falsa se descarta y las fotos de más se cuentan", async ({ page }) => {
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

  test("un archivo que no es foto se avisa en vez de ignorarse", async ({ page }) => {
    await page.goto("/nueva");
    await page.getByLabel("Tomar o subir foto").setInputFiles({ name: "presupuesto.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4") });
    await expect(page.getByRole("status").filter({ hasText: "“presupuesto.pdf” no es una foto" })).toBeVisible();
    await expect(page.getByText("0/6", { exact: true })).toBeVisible();

    // Al agregar una foto válida, el aviso se va.
    await page.getByLabel("Tomar o subir foto").setInputFiles(PHOTO);
    await expect(page.getByText(/no es una foto/)).toHaveCount(0);
  });

  test("la nota escrita tiene el mismo límite que el servidor y avisa cerca del tope", async ({ page }) => {
    await page.goto("/nueva");
    const note = page.getByLabel(/Nota escrita/);
    await expect(note).toHaveAttribute("maxlength", "2000");
    await note.fill("a".repeat(1700));
    await expect(page.getByText("1,700 de 2,000 caracteres")).toBeVisible();
  });

  test("si el servidor responde algo que no es de Coti (502 con HTML), no culpa al internet", async ({ page, allowConsole }) => {
    allowConsole.push(/status of 502/);
    await page.route("**/api/quotes", (route) =>
      route.request().method() === "POST"
        ? route.fulfill({ status: 502, contentType: "text/html", body: "<html><body>Bad Gateway</body></html>" })
        : route.continue()
    );
    await page.goto("/nueva");
    await page.getByLabel(/Nota escrita/).fill("Reparar fuga en el baño principal");
    await page.getByRole("button", { name: "Generar cotización" }).click();
    const alert = page.getByRole("alert").filter({ hasText: "Coti no respondió bien" });
    await expect(alert).toBeVisible();
    await expect(alert).not.toContainText("internet");
    await expect(page.getByRole("button", { name: "Generar cotización" })).toBeEnabled();
  });

  test("sin conexión sí lo dice", async ({ page, allowConsole }) => {
    allowConsole.push(/Failed to fetch|ERR_FAILED|net::/);
    await page.route("**/api/quotes", (route) => (route.request().method() === "POST" ? route.abort("failed") : route.continue()));
    await page.goto("/nueva");
    await page.getByLabel(/Nota escrita/).fill("Reparar fuga en el baño principal");
    await page.getByRole("button", { name: "Generar cotización" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "No hubo conexión con Coti" })).toBeVisible();
  });

  test("la foto se puede elegir de la galería: el campo no fuerza la cámara", async ({ page }) => {
    await page.goto("/nueva");
    const field = page.getByLabel("Tomar o subir foto");
    await expect(field).toHaveAttribute("accept", "image/*");
    await expect(field).not.toHaveAttribute("capture", /.*/);
  });
});
