import { createQuote, expect, expectNoHorizontalOverflow, getQuote, juntos, listQuotes, mx0, mx2, test } from "./base";
import type { APIRequestContext } from "@playwright/test";

async function aceptada(request: APIRequestContext) {
  const q = await createQuote(request);
  const res = await request.patch(`/api/quotes/${q.id}`, { data: { status: "aceptada" } });
  expect(res.ok()).toBe(true);
  return q;
}

test.describe("Checkout del anticipo (/pagar/[id])", () => {
  test("muestra el monto del anticipo y valida el formulario", async ({ page, request }) => {
    const q = await aceptada(request);
    await page.goto(`/pagar/${q.id}`);

    await expect(page.getByText("Impermeabilizaciones Valenzuela").first()).toBeVisible();
    await expect(page.getByText("Anticipo del 50%", { exact: true })).toBeVisible();
    // El folio y el anticipo aparecen tanto en el resumen de la cotización como en el talón de pago.
    await expect(page.getByText(q.folio, { exact: true }).first()).toBeVisible();
    await expect(page.getByText(mx2(q.anticipo), { exact: true }).first()).toBeVisible();
    await expect(page.getByText(`de un total de ${mx2(q.total)}`)).toBeVisible();
    await expect(page.getByText("Pago de prueba para el demo. No se cobra dinero real.")).toBeVisible();

    const pagar = page.getByRole("button", { name: `Aceptar y apartar con ${mx2(q.anticipo)}` });
    await expect(pagar).toBeDisabled();

    // Formato automático de tarjeta y fecha; solo dígitos.
    await page.getByLabel("Número de tarjeta").fill("4242abcd42424242 4242");
    await expect(page.getByLabel("Número de tarjeta")).toHaveValue("4242 4242 4242 4242");
    await page.getByLabel("Vence (mes/año)").fill("1228");
    await expect(page.getByLabel("Vence (mes/año)")).toHaveValue("12/28");
    await page.getByLabel("Código de atrás").fill("12");
    await expect(pagar).toBeDisabled();
    await page.getByLabel("Código de atrás").fill("123");
    await expect(pagar).toBeEnabled();
    await expectNoHorizontalOverflow(page);
  });

  test("pago completo: anticipo pagado y el tablero lo refleja", async ({ page, request }) => {
    const q = await aceptada(request);

    const antes = (await listQuotes(request))
      .filter((x) => x.status === "anticipo_pagado")
      .reduce((s, x) => s + x.anticipo, 0);

    await page.goto(`/pagar/${q.id}`);
    await page.getByLabel("Nombre en la tarjeta").fill("Laura Mendoza");
    await page.getByLabel("Número de tarjeta").fill("4242424242424242");
    await page.getByLabel("Vence (mes/año)").fill("1228");
    await page.getByLabel("Código de atrás").fill("123");
    await page.getByRole("button", { name: `Aceptar y apartar con ${mx2(q.anticipo)}` }).click();

    await expect(page.getByText("Anticipo recibido")).toBeVisible();
    await expect(page.getByText("Pago de prueba · no se cobró dinero real")).toBeVisible();

    const guardada = await getQuote(request, q.id);
    expect(guardada.status).toBe("anticipo_pagado");
    expect(guardada.pagadoAt).toBeTruthy();

    // Al recargar, el checkout ya no pide la tarjeta.
    await page.reload();
    await expect(page.getByText("Anticipo recibido")).toBeVisible();
    await expect(page.getByLabel("Número de tarjeta")).toHaveCount(0);

    // Tablero: la métrica de cobrados sube por el anticipo y la fila queda como pagada.
    await page.goto("/");
    const cobrado = antes + q.anticipo;
    await expect(page.getByRole("region", { name: "Resumen" })).toContainText(juntos("Anticipos cobrados", mx0(cobrado)));
    await expect(page.getByRole("link", { name: new RegExp(`${q.cliente.nombre}.*Anticipo pagado`, "s") }).first()).toBeVisible();

    await page.goto(`/cotizacion/${q.id}`);
    await expect(page.getByRole("main").getByText("Anticipo pagado", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("Anticipo cobrado")).toBeVisible();
  });

  test("recorrido completo: de la cotización aceptada al cobro en otra pestaña", async ({ page, request }) => {
    const q = await aceptada(request);
    await page.goto(`/cotizacion/${q.id}`);

    const [pago] = await Promise.all([
      page.context().waitForEvent("page"),
      page.getByRole("link", { name: `Cobrar anticipo · ${mx2(q.anticipo)}` }).click(),
    ]);
    await expect(pago).toHaveURL(new RegExp(`/pagar/${q.id}$`));
    await pago.getByLabel("Número de tarjeta").fill("4242424242424242");
    await pago.getByLabel("Vence (mes/año)").fill("1228");
    await pago.getByLabel("Código de atrás").fill("123");
    await pago.getByRole("button", { name: /^Aceptar y apartar con / }).click();
    await expect(pago.getByText("Anticipo recibido")).toBeVisible();
    await pago.close();

    await page.reload();
    await expect(page.getByRole("main").getByText("Anticipo pagado", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("Anticipo recibido. El trabajo quedó apartado.")).toBeVisible();
  });

  test("si el cobro falla muestra el error y conserva lo escrito", async ({ page, request, allowConsole }) => {
    allowConsole.push(/status of 500/);
    const q = await aceptada(request);
    await page.route(`**/api/quotes/${q.id}`, (route) =>
      route.request().method() === "PATCH"
        ? route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "Esta cotización ya no acepta pagos." }) })
        : route.continue()
    );
    await page.goto(`/pagar/${q.id}`);
    await page.getByLabel("Número de tarjeta").fill("4242424242424242");
    await page.getByLabel("Vence (mes/año)").fill("1228");
    await page.getByLabel("Código de atrás").fill("123");
    await page.getByRole("button", { name: /^Aceptar y apartar con / }).click();

    const alerta = page.getByRole("alert").filter({ hasText: "No se pudo procesar el pago" });
    await expect(alerta).toBeVisible();
    // Se muestra el error real de la API, no un aviso genérico.
    await expect(alerta).toContainText("Esta cotización ya no acepta pagos.");
    await expect(page.getByLabel("Número de tarjeta")).toHaveValue("4242 4242 4242 4242");
    expect((await getQuote(request, q.id)).status).toBe("aceptada");
  });
});

test.describe("Checkout: el cliente ve la cotización antes de pagar", () => {
  test("muestra conceptos, totales y vigencia, sin costos, y deja preguntar por WhatsApp", async ({ page, request }) => {
    // Las cotizaciones del agente copian el costo del catálogo en cada partida: no debe llegar al cliente.
    const q = await aceptada(request);
    await page.goto(`/pagar/${q.id}`);

    const resumen = page.getByRole("region", { name: /^Tu cotización de / });
    await expect(resumen.getByRole("heading", { level: 1, name: /^Tu cotización de / })).toBeVisible();
    const conceptos = resumen.getByRole("list", { name: "Conceptos" }).getByRole("listitem");
    await expect(conceptos).toHaveCount(q.items.length);
    for (const it of q.items) await expect(conceptos.filter({ hasText: it.descripcion })).toContainText(mx2(it.total));
    await expect(resumen).toContainText(juntos("Subtotal", mx2(q.subtotal)));
    await expect(resumen).toContainText(juntos("IVA 16%", mx2(q.iva)));
    await expect(resumen).toContainText(juntos("Total", mx2(q.total)));
    await expect(resumen).toContainText(/Válida hasta el \d+ de \w+/);

    // El pago queda abajo, con el monto del anticipo en el botón.
    await expect(page.getByRole("button", { name: `Aceptar y apartar con ${mx2(q.anticipo)}` })).toBeVisible();

    // "Tengo una duda" abre WhatsApp al negocio con el folio.
    const duda = resumen.getByRole("link", { name: "Tengo una duda" });
    await expect(duda).toHaveAttribute("href", /^https:\/\/wa\.me\/523336152048\?text=/);
    expect(decodeURIComponent((await duda.getAttribute("href"))!)).toContain(q.folio);

    // Ni el texto ni el payload de React traen costos o ganancia.
    await expect(page.getByText(/costo|ganancia/i)).toHaveCount(0);
    expect(await page.content()).not.toContain("costoUnitario");
    await expectNoHorizontalOverflow(page);
  });

  test("la cotización de ejemplo y la pagada no muestran el formulario como si se pudiera cobrar", async ({ page }) => {
    await page.goto("/pagar/e2e-pagada");
    await expect(page.getByRole("heading", { level: 1, name: /^Tu cotización de impermeabilización/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /^Aceptar y apartar con / })).toHaveCount(0);
  });
});

test.describe("Checkout: casos que no se cobran", () => {
  test("una cotización de ejemplo explica que es de muestra y no deja pagar", async ({ page, request }) => {
    await page.goto("/pagar/seed-e2e-ejemplo");
    const aviso = page.getByRole("note").filter({ hasText: "Es un cobro de ejemplo" });
    await expect(aviso).toContainText("Crea una cotización nueva para probar el pago");
    await expect(aviso.getByRole("link", { name: "Nueva cotización" })).toHaveAttribute("href", "/nueva");

    await page.getByLabel("Número de tarjeta").fill("4242424242424242");
    await page.getByLabel("Vence (mes/año)").fill("1228");
    await page.getByLabel("Código de atrás").fill("123");
    // Con la tarjeta completa, el botón de pago sigue desactivado: no hay error que ver.
    await expect(page.getByRole("button", { name: /^Aceptar y apartar con / })).toBeDisabled();
    await expect(page.getByText("No se pudo procesar el pago")).toHaveCount(0);
    expect((await getQuote(request, "seed-e2e-ejemplo")).status).toBe("aceptada");
    await expectNoHorizontalOverflow(page);
  });

  test("una cotización perdida dice que ya no está vigente, sin formulario", async ({ page }) => {
    await page.goto("/pagar/e2e-perdida");
    await expect(page.getByText("Esta cotización ya no está vigente")).toBeVisible();
    await expect(page.getByLabel("Número de tarjeta")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^Aceptar y apartar con / })).toHaveCount(0);
    await expect(page.getByText(/No se puede pasar/)).toHaveCount(0);
  });

  test("ya pagada, dice que se recibió y ofrece ver el PDF", async ({ page }) => {
    await page.goto("/pagar/e2e-pagada");
    await expect(page.getByText("Anticipo recibido")).toBeVisible();
    await expect(page.getByText("Saldo al terminar el trabajo").first()).toBeVisible();
    await expect(page.getByLabel("Número de tarjeta")).toHaveCount(0);
  });

  test("enlaza el PDF completo y la vista previa del link habla del anticipo", async ({ page, request }) => {
    const q = await getQuote(request, "e2e-aceptada");
    await page.goto(`/pagar/${q.id}`);
    const pdf = page.getByRole("link", { name: "Descargar PDF" });
    await expect(pdf).toHaveAttribute("href", `/api/quotes/${q.id}/pdf`);
    const res = await request.get(`/api/quotes/${q.id}/pdf`);
    expect(res.headers()["content-type"]).toContain("application/pdf");

    const esperado = `Anticipo de ${mx2(q.anticipo)} para Impermeabilizaciones Valenzuela`;
    await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", esperado);
    await expect(page.locator('meta[property="og:description"]')).toHaveAttribute("content", esperado);
    await expect(page.locator('meta[name="description"]')).not.toHaveAttribute("content", /Manda una foto/);
  });
});
