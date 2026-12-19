import path from "node:path";
import type { Page } from "@playwright/test";
import { expect, expectNoHorizontalOverflow, getQuote, mx2, test } from "./base";

const FOTO = path.join(__dirname, "fixtures", "azotea.jpg");

// Resultado fijo del modo demo (lib/ai.ts demoRead): 4 conceptos del catálogo.
const DEMO = { subtotal: 22720, iva: 3635.2, total: 26355.2, anticipo: 13177.6 };

const PASOS = [
  // Con nota escrita y sin audio, el agente dice que leyó la nota.
  /Escuché la nota de voz|No había audio: leí la nota escrita/,
  /Leí \d+ fotos? del trabajo/,
  "Consulté tus precios",
  "Calculé la cotización",
  "Armé el PDF",
  "Redacté el mensaje para el cliente",
];

async function esperarCotizacion(page: Page) {
  const consola = page.getByRole("complementary");
  for (const paso of PASOS) {
    await expect(consola.getByText(paso)).toBeVisible();
  }
  await expect(consola.getByText("Listo", { exact: true })).toBeVisible();
  await expect(consola.getByText("Demo", { exact: true })).toBeVisible();
  return consola;
}

test.describe("Nueva cotización (/nueva)", () => {
  test("con una foto: el agente muestra sus pasos y llega a la cotización", async ({ page }) => {
    await page.goto("/nueva");
    const generar = page.getByRole("button", { name: "Generar cotización" });
    await expect(generar).toBeDisabled();
    await expect(page.getByText("Agrega una foto, una nota de voz o una nota escrita.")).toBeVisible();

    await page.getByLabel("Tomar o subir foto").setInputFiles(FOTO);
    await expect(page.getByRole("img", { name: "Foto 1" })).toBeVisible();
    await expect(page.getByText("1/6", { exact: true })).toBeVisible();
    await expect(generar).toBeEnabled();

    await generar.click();
    await expect(page.getByRole("button", { name: "Armando tu cotización…" })).toBeDisabled();

    const consola = await esperarCotizacion(page);
    await expect(consola.getByText("Total con IVA")).toBeVisible();
    // Con centavos, igual que en la cotización y el PDF: $13,177.60, no $13,178.
    await expect(consola.getByText(mx2(DEMO.total), { exact: true })).toBeVisible();
    await expect(consola).toContainText(`Anticipo para arrancar: ${mx2(DEMO.anticipo)}`);
    await expect(consola).toContainText(`Subtotal ${mx2(DEMO.subtotal)} + IVA = ${mx2(DEMO.total)}`);

    await expect(consola.getByText("Cotización lista")).toBeVisible();
    const folio = ((await consola.getByText(/^COT-\d{4}-\d{4}$/).textContent()) ?? "").trim();

    await consola.getByRole("link", { name: /Ver la cotización completa/ }).click();
    await expect(page).toHaveURL(/\/cotizacion\/[0-9a-f-]{36}$/);
    await expect(page.getByRole("heading", { level: 1, name: /Laura Mendoza/ })).toBeVisible();
    await expect(page.getByText(folio).first()).toBeVisible();
    await expect(page.getByRole("main").getByText("Borrador", { exact: true })).toBeVisible();

    // La cotización quedó guardada con una foto y los importes del demo.
    const id = page.url().split("/").pop()!;
    const q = await getQuote(page.request, id);
    expect(q.fotos).toBe(1);
    expect(q.folio).toBe(folio);
    expect(q.total).toBe(DEMO.total);
    expect(q.steps).toHaveLength(PASOS.length);
  });

  test("con nota de voz grabada (micrófono simulado) y foto", async ({ page }) => {
    await page.goto("/nueva");
    await page.getByLabel("Tomar o subir foto").setInputFiles(FOTO);

    await page.getByRole("button", { name: "Grabar nota de voz" }).click();
    await expect(page.getByText(/Grabando 0:0[1-9]/)).toBeVisible();
    await page.getByRole("button", { name: "Terminar grabación" }).click();
    await expect(page.getByText(/Nota grabada/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Borrar y grabar otra vez" })).toBeVisible();

    const peticion = page.waitForRequest((r) => r.method() === "POST" && new URL(r.url()).pathname === "/api/quotes");
    await page.getByRole("button", { name: "Generar cotización" }).click();
    const cuerpo = (await peticion).postDataBuffer()!.toString("latin1");
    expect(cuerpo).toContain('name="audio"');
    expect(cuerpo).toContain('name="photos"');

    await esperarCotizacion(page);
    await page.getByRole("link", { name: /Ver la cotización completa/ }).click();
    await expect(page).toHaveURL(/\/cotizacion\//);
  });

  test("solo con nota escrita (sin foto ni audio)", async ({ page }) => {
    await page.goto("/nueva");
    const generar = page.getByRole("button", { name: "Generar cotización" });
    const nota = page.getByLabel(/Nota escrita/);

    await nota.fill("ok");
    await expect(generar).toBeDisabled();

    await nota.fill("Pintar la sala de Roberto, 40 metros");
    await expect(generar).toBeEnabled();
    await generar.click();
    await esperarCotizacion(page);
    await page.getByRole("link", { name: /Ver la cotización completa/ }).click();
    await expect(page).toHaveURL(/\/cotizacion\//);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  });

  test("Usar el ejemplo: carga foto, nota de voz y nota, corre el agente y llega a la cotización", async ({ page }, info) => {
    await page.goto("/nueva");
    await expect(page.getByRole("heading", { name: /¿Primera vez\?/ })).toBeVisible();
    const generar = page.getByRole("button", { name: "Generar cotización" });
    await expect(generar).toBeDisabled();

    await page.getByRole("button", { name: "Usar el ejemplo" }).click();
    // Se ve lo que se cargó antes de que corra nada.
    await expect(page.getByRole("heading", { name: "Ejemplo cargado" })).toBeVisible();
    await expect(page.getByRole("img", { name: "Foto 1" })).toBeVisible();
    await expect(page.getByText("1/6", { exact: true })).toBeVisible();
    await expect(page.getByText(/Nota de ejemplo/)).toBeVisible();
    await expect(page.locator("audio")).toHaveCount(1);
    await expect(page.getByLabel(/Nota escrita/)).toHaveValue(/Ricardo Ortega.*8 por 12/);
    await expect(generar).toBeEnabled();
    // La consola explica lo que va a hacer en escritorio; en celular aparece hasta generar.
    const plan = page.getByText("Cuando le des generar", { exact: false });
    if (info.project.name === "celular") await expect(plan).toBeHidden();
    else await expect(plan).toBeVisible();

    // Es el flujo de siempre: el mismo POST con foto, audio y nota.
    const peticion = page.waitForRequest((r) => r.method() === "POST" && new URL(r.url()).pathname === "/api/quotes");
    await generar.click();
    const cuerpo = (await peticion).postDataBuffer()!.toString("latin1");
    expect(cuerpo).toContain('name="photos"');
    expect(cuerpo).toContain('name="audio"');
    expect(cuerpo).toContain('name="note"');

    const consola = await esperarCotizacion(page);
    await expect(consola.getByText("Cotización lista")).toBeVisible();
    await consola.getByRole("link", { name: /Ver la cotización completa/ }).click();
    await expect(page).toHaveURL(/\/cotizacion\/[0-9a-f-]{36}$/);
    await expect(page.getByRole("heading", { level: 1, name: /Ricardo Ortega/ })).toBeVisible();

    const q = await getQuote(page.request, page.url().split("/").pop()!);
    expect(q.fotos).toBe(1);
    expect(q.cliente.nombre).toBe("Ricardo Ortega");
    expect(q.trabajo.oficio).toBe("impermeabilizacion");
    expect(q.items.find((i) => i.descripcion === "Limpieza y preparación de superficie")?.cantidad).toBe(96);
    expect(q.steps).toHaveLength(PASOS.length);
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
    const mensaje = "Vas muy rápido: ya armaste varias cotizaciones seguidas. Espera unos minutos y vuelve a intentarlo.";
    await page.route("**/api/quotes", (route) =>
      route.request().method() === "POST"
        ? route.fulfill({ status: 429, contentType: "application/json", headers: { "Retry-After": "300" }, body: JSON.stringify({ error: mensaje }) })
        : route.continue()
    );
    await page.goto("/nueva");
    await page.getByRole("button", { name: "Usar el ejemplo" }).click();
    await page.getByRole("button", { name: "Generar cotización" }).click();

    const alerta = page.getByRole("alert").filter({ hasText: mensaje });
    await expect(alerta).toBeVisible();
    // Sin "revisa tu conexión": el aviso ya dice qué hacer.
    await expect(alerta).not.toContainText("conexión");
    await expect(page.getByText("Se detuvo")).toBeVisible();
    await expect(page.getByText(/Espera unos minutos y toca/)).toBeVisible();
    // Lo cargado sigue ahí y se puede reintentar.
    await expect(page.getByRole("img", { name: "Foto 1" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Generar cotización" })).toBeEnabled();
    await expectNoHorizontalOverflow(page);
  });

  test("quitar una foto antes de generar", async ({ page }) => {
    await page.goto("/nueva");
    await page.getByLabel("Tomar o subir foto").setInputFiles([FOTO, FOTO]);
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

    let fallar = true;
    await page.route("**/api/quotes", async (route) => {
      if (route.request().method() === "POST" && fallar) {
        fallar = false;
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
    await esperarCotizacion(page);
  });

  test("en celular no hay desbordamiento horizontal ni antes ni después de generar", async ({ page }) => {
    await page.goto("/nueva");
    await expectNoHorizontalOverflow(page);
    await page.getByLabel("Tomar o subir foto").setInputFiles(FOTO);
    await page.getByRole("button", { name: "Generar cotización" }).click();
    await esperarCotizacion(page);
    await expectNoHorizontalOverflow(page);
  });
});

test.describe("Nueva cotización: mandarla desde el ticket", () => {
  async function idDelTicket(page: Page) {
    const href = await page.getByRole("link", { name: /Ver la cotización completa/ }).getAttribute("href");
    return href!.split("/").pop()!;
  }

  test("con teléfono: Enviar por WhatsApp abre wa.me y la marca como enviada", async ({ page, externalHits }) => {
    await page.goto("/nueva");
    await page.getByLabel(/Nota escrita/).fill("Pintar la sala para Mario Pérez, su cel 33 1234 5678, 40 metros");
    await page.getByRole("button", { name: "Generar cotización" }).click();
    await esperarCotizacion(page);
    const id = await idDelTicket(page);

    const enviar = page.getByRole("link", { name: "Enviar por WhatsApp" });
    await expect(enviar).toHaveAttribute("href", /localhost%3A\d+%2Fpagar%2F/);
    const popup = page.waitForEvent("popup");
    await enviar.click();
    await popup;
    expect(externalHits.some((u) => u.startsWith("https://wa.me/523312345678?text="))).toBe(true);

    await expect(page.getByRole("status").filter({ hasText: "Quedó como enviada" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Reenviar por WhatsApp" })).toBeVisible();
    await expect.poll(async () => (await getQuote(page.request, id)).status).toBe("enviada");
  });

  test("sin teléfono: lo pide ahí mismo, lo guarda y deja mandarla", async ({ page }) => {
    await page.goto("/nueva");
    await page.getByLabel(/Nota escrita/).fill("Pintar la sala de la casa, unos 30 metros");
    await page.getByRole("button", { name: "Generar cotización" }).click();
    await esperarCotizacion(page);
    const id = await idDelTicket(page);

    const form = page.getByRole("form", { name: "Teléfono para mandarla" });
    const enviarSinTel = form.getByRole("button", { name: "Enviar por WhatsApp" });
    await expect(enviarSinTel).toBeDisabled();
    await expect(enviarSinTel).toHaveAccessibleDescription("La nota no traía el teléfono del cliente.");

    const campo = form.getByLabel("¿A qué número se la mando?");
    await campo.fill("33 12");
    await form.getByRole("button", { name: "Guardar", exact: true }).click();
    await expect(campo).toHaveAttribute("aria-invalid", "true");
    await expect(form).toContainText("10 dígitos");

    await campo.fill("33 4455 6677");
    await form.getByRole("button", { name: "Guardar", exact: true }).click();
    const enviar = page.getByRole("link", { name: "Enviar por WhatsApp" });
    await expect(enviar).toBeFocused();
    await expect(enviar).toHaveAttribute("href", /^https:\/\/wa\.me\/523344556677\?text=/);
    expect((await getQuote(page.request, id)).cliente.telefono).toBe("523344556677");
    // Guardar el teléfono no la manda: sigue en borrador hasta que se toque Enviar.
    expect((await getQuote(page.request, id)).status).toBe("borrador");
  });
});

test.describe("Nueva cotización: avisos y límites", () => {
  test("antes de generar, los pasos van en infinitivo", async ({ page }, info) => {
    await page.goto("/nueva");
    const consola = page.getByRole("complementary");
    // En celular la consola aparece hasta generar: no empuja el botón hacia abajo.
    if (info.project.name === "celular") {
      await expect(consola).toBeHidden();
      return;
    }
    await expect(consola.getByText("Escuchar la nota de voz")).toBeVisible();
    await expect(consola.getByText("Armar el PDF")).toBeVisible();
    await expect(consola.getByText("Escuchando la nota de voz")).toHaveCount(0);
  });

  test("con la cotización lista, generar otra vez espera a que cambie algo", async ({ page }) => {
    await page.goto("/nueva");
    const nota = page.getByLabel(/Nota escrita/);
    await nota.fill("Pintar la sala de Roberto, 40 metros");
    const generar = page.getByRole("button", { name: "Generar cotización" });
    await generar.click();
    await esperarCotizacion(page);
    // Otro toque crearía un duplicado.
    await expect(generar).toBeDisabled();
    await expect(page.getByText("Ya está lista. Cambia las fotos o las notas para armar otra.")).toBeVisible();

    await nota.fill("Pintar la sala de Roberto, 45 metros");
    await expect(generar).toBeEnabled();
  });

  test("una imagen falsa se descarta y las fotos de más se cuentan", async ({ page }) => {
    await page.goto("/nueva");
    const zona = page.getByLabel("Tomar o subir foto");
    const avisos = page.getByRole("status");

    await zona.setInputFiles({ name: "falso.png", mimeType: "image/png", buffer: Buffer.from("no soy una foto") });
    await expect(avisos.filter({ hasText: "“falso.png” no es una foto" })).toBeVisible();
    await expect(page.getByText("0/6", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Generar cotización" })).toBeDisabled();

    await zona.setInputFiles(Array<string>(8).fill(FOTO));
    await expect(page.getByText("6/6", { exact: true })).toBeVisible();
    await expect(avisos.filter({ hasText: "Solo caben 6 fotos; 2 no se añadieron." })).toBeVisible();
  });

  test("un archivo que no es foto se avisa en vez de ignorarse", async ({ page }) => {
    await page.goto("/nueva");
    await page.getByLabel("Tomar o subir foto").setInputFiles({ name: "presupuesto.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4") });
    await expect(page.getByRole("status").filter({ hasText: "“presupuesto.pdf” no es una foto" })).toBeVisible();
    await expect(page.getByText("0/6", { exact: true })).toBeVisible();

    // Al agregar una foto válida, el aviso se va.
    await page.getByLabel("Tomar o subir foto").setInputFiles(FOTO);
    await expect(page.getByText(/no es una foto/)).toHaveCount(0);
  });

  test("la nota escrita tiene el mismo límite que el servidor y avisa cerca del tope", async ({ page }) => {
    await page.goto("/nueva");
    const nota = page.getByLabel(/Nota escrita/);
    await expect(nota).toHaveAttribute("maxlength", "2000");
    await nota.fill("a".repeat(1700));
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
    const alerta = page.getByRole("alert").filter({ hasText: "Coti no respondió bien" });
    await expect(alerta).toBeVisible();
    await expect(alerta).not.toContainText("internet");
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
    const campo = page.getByLabel("Tomar o subir foto");
    await expect(campo).toHaveAttribute("accept", "image/*");
    await expect(campo).not.toHaveAttribute("capture", /.*/);
  });
});
