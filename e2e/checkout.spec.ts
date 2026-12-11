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
    await expect(page.getByText(q.folio, { exact: true })).toBeVisible();
    await expect(page.getByText(mx2(q.anticipo), { exact: true })).toBeVisible();
    await expect(page.getByText(`de un total de ${mx2(q.total)}`)).toBeVisible();
    await expect(page.getByText("Pago de prueba para el demo. No se cobra dinero real.")).toBeVisible();

    const pagar = page.getByRole("button", { name: `Pagar ${mx2(q.anticipo)}` });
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
    await page.getByRole("button", { name: `Pagar ${mx2(q.anticipo)}` }).click();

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
    await pago.getByRole("button", { name: /^Pagar / }).click();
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
    await page.getByRole("button", { name: /^Pagar / }).click();

    const alerta = page.getByRole("alert").filter({ hasText: "No se pudo procesar el pago" });
    await expect(alerta).toBeVisible();
    // Se muestra el error real de la API, no un aviso genérico.
    await expect(alerta).toContainText("Esta cotización ya no acepta pagos.");
    await expect(page.getByLabel("Número de tarjeta")).toHaveValue("4242 4242 4242 4242");
    expect((await getQuote(request, q.id)).status).toBe("aceptada");
  });
});
