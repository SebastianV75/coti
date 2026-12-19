import { createQuote, expect, expectEstado, expectNoHorizontalOverflow, getQuote, juntos, listQuotes, mx2, test } from "./base";
import { envejecer, renombrarNegocio } from "./datos";
import type { APIRequestContext } from "@playwright/test";

// `page` es el dueño con su sesión; `cliente`, quien abre el link que le llegó por WhatsApp.

async function enviada(request: APIRequestContext) {
  const q = await createQuote(request);
  const res = await request.patch(`/api/quotes/${q.id}`, { data: { status: "enviada" } });
  expect(res.ok()).toBe(true);
  return q;
}

test.describe("Link del cliente (/pagar/[id])", () => {
  test("muestra conceptos, totales y vigencia, sin costos, y deja preguntar por WhatsApp", async ({ cliente, request }) => {
    // Las cotizaciones del agente copian el costo del catálogo en cada partida: no debe llegar al cliente.
    const q = await enviada(request);
    await cliente.goto(`/pagar/${q.id}`);

    const resumen = cliente.getByRole("region", { name: /^Su cotización de / });
    await expect(resumen.getByRole("heading", { level: 1, name: /^Su cotización de / })).toBeVisible();
    await expect(resumen).toContainText("Impermeabilizaciones Valenzuela");
    await expect(resumen).toContainText(q.folio);
    const conceptos = resumen.getByRole("list", { name: "Conceptos" }).getByRole("listitem");
    await expect(conceptos).toHaveCount(q.items.length);
    for (const it of q.items) await expect(conceptos.filter({ hasText: it.descripcion })).toContainText(mx2(it.total));
    await expect(resumen).toContainText(juntos("Subtotal", mx2(q.subtotal)));
    await expect(resumen).toContainText(juntos("IVA 16%", mx2(q.iva)));
    await expect(resumen).toContainText(juntos("Total", mx2(q.total)));
    await expect(resumen).toContainText(/Válida hasta el \d+ de \w+/);

    await expect(cliente.getByRole("heading", { name: "Anticipo del 50% para apartar la fecha" })).toBeVisible();
    await expect(cliente.getByText(mx2(q.anticipo), { exact: true })).toBeVisible();
    // La cuenta para depositar sale hasta que acepta.
    await expect(cliente.getByText("CLABE")).toHaveCount(0);

    // "Tengo una duda" abre WhatsApp al negocio con el folio.
    const duda = resumen.getByRole("link", { name: "Tengo una duda" });
    await expect(duda).toHaveAttribute("href", /^https:\/\/wa\.me\/523336152048\?text=/);
    expect(decodeURIComponent((await duda.getAttribute("href"))!)).toContain(q.folio);

    // Ni el texto ni el payload de React traen costos o ganancia.
    await expect(cliente.getByText(/costo|ganancia/i)).toHaveCount(0);
    expect(await cliente.content()).not.toContain("costoUnitario");
    await expectNoHorizontalOverflow(cliente);
  });

  test("el aviso del modo demo lo ve el dueño, no el cliente", async ({ page, cliente, request }) => {
    // La nota no trae medidas: el demo usa un área de ejemplo y lo avisa en faltantes.
    const q = await enviada(request);
    expect(q.faltantes).toContainEqual(expect.stringMatching(/de ejemplo del demo/));

    await page.goto(`/cotizacion/${q.id}`);
    await expect(page.getByRole("region", { name: "Documento de la cotización" })).toContainText("de ejemplo del demo");

    await cliente.goto(`/pagar/${q.id}`);
    await expect(cliente.getByRole("heading", { level: 1, name: /^Su cotización de / })).toBeVisible();
    await expect(cliente.getByText(/de ejemplo del demo/)).toHaveCount(0);
    await expect(cliente.getByText("Las medidas se confirman en la visita.")).toBeVisible();
  });

  test("el cliente acepta, ve a dónde depositar y el dueño marca el anticipo", async ({ page, cliente, request }) => {
    const q = await enviada(request);
    const cobradoAntes = (await listQuotes(request))
      .filter((x) => x.status === "anticipo_pagado")
      .reduce((s, x) => s + x.anticipo, 0);
    await page.goto(`/cotizacion/${q.id}`);
    await expect(page.getByRole("button", { name: "Me dijo que sí" })).toBeVisible();

    await cliente.goto(`/pagar/${q.id}`);
    await cliente.getByRole("button", { name: "Acepto la cotización" }).click();
    const listo = cliente.getByRole("status").filter({ hasText: "Usted aceptó la cotización" });
    await expect(listo).toBeFocused();

    // La CLABE se lee en grupos y se copia con los 18 dígitos juntos.
    await expect(cliente.getByText("032 180 00011835971 9")).toBeVisible();
    await expect(cliente.getByText("BBVA")).toBeVisible();
    // Sin titular capturado, la cuenta está a nombre del negocio.
    await expect(cliente.getByText("A nombre de").locator("..")).toContainText("Impermeabilizaciones Valenzuela");
    await cliente.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await cliente.getByRole("button", { name: "Copiar CLABE" }).click();
    await expect(cliente.getByText("CLABE copiada")).toBeVisible();
    expect(await cliente.evaluate(() => navigator.clipboard.readText())).toBe("032180000118359719");

    const comprobante = cliente.getByRole("link", { name: "Mandar mi comprobante" });
    const url = new URL((await comprobante.getAttribute("href"))!);
    expect(url.pathname).toBe("/523336152048");
    expect(url.searchParams.get("text")).toContain(`ya deposité el anticipo de ${mx2(q.anticipo)} de la cotización ${q.folio}`);
    await expectNoHorizontalOverflow(cliente);

    // Al recargar sigue aceptada, sin pedirlo otra vez.
    await cliente.reload();
    await expect(cliente.getByText("Usted aceptó la cotización")).toBeVisible();
    await expect(cliente.getByRole("button", { name: "Acepto la cotización" })).toHaveCount(0);

    // La pantalla del dueño, que seguía abierta, se entera al volver a ella.
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expect(page.getByRole("main").getByText("Aceptada", { exact: true })).toBeVisible();
    await expect(page.getByText(/Tu cliente la aceptó desde su link el \d+ de \w+/)).toBeVisible();

    // Solo el dueño dice si llegó el depósito, y se confirma porque no se deshace.
    await page.getByRole("button", { name: "Ya recibí el anticipo" }).click();
    const aviso = page.getByRole("alertdialog");
    await expect(aviso).toContainText(`¿Ya recibiste ${mx2(q.anticipo)}?`);
    await aviso.getByRole("button", { name: "Sí, ya lo recibí" }).click();
    await expect(page.getByText("Anticipo cobrado")).toBeVisible();
    await expect(page.getByText("Anticipo recibido. El trabajo quedó apartado.")).toBeVisible();
    await expectNoHorizontalOverflow(page);

    await expectEstado(request, q.id, "anticipo_pagado");
    const guardada = await getQuote(request, q.id);
    expect(guardada).toMatchObject({ status: "anticipo_pagado", aceptadaPorCliente: true });
    expect(guardada.pagadoAt).toBeTruthy();

    await cliente.reload();
    await expect(cliente.getByRole("status").filter({ hasText: "Anticipo recibido" })).toBeVisible();
    await expect(cliente.getByText("CLABE")).toHaveCount(0);

    await page.goto("/");
    await expect(page.getByRole("region", { name: "Resumen" })).toContainText(
      juntos("Anticipos cobrados", mx2(cobradoAntes + q.anticipo))
    );
  });

  test("un nombre de negocio largo sin espacios no ensancha la página ni tapa Acepto", async ({ cliente, request }) => {
    const q = await enviada(request);
    const antes = await renombrarNegocio(`Ñandú🛠️${"X".repeat(70)}`);
    try {
      await cliente.goto(`/pagar/${q.id}`);
      await expectNoHorizontalOverflow(cliente);
      await cliente.getByRole("button", { name: "Acepto la cotización" }).click();
      await expect(cliente.getByRole("status").filter({ hasText: "Usted aceptó la cotización" })).toBeVisible();
      await expectNoHorizontalOverflow(cliente);
    } finally {
      await renombrarNegocio(antes);
    }
  });

  test("si no se pudo guardar, dice por qué y deja intentar otra vez", async ({ cliente, request, allowConsole }) => {
    allowConsole.push(/status of 503/);
    const q = await enviada(request);
    await cliente.route(`**/api/pagar/${q.id}/aceptar`, (route) =>
      route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "Coti no está disponible en este momento." }) })
    );
    await cliente.goto(`/pagar/${q.id}`);
    await cliente.getByRole("button", { name: "Acepto la cotización" }).click();
    const alerta = cliente.getByRole("alert").filter({ hasText: "No se guardó su respuesta" });
    await expect(alerta).toContainText("Coti no está disponible en este momento.");
    await expect(cliente.getByRole("button", { name: "Acepto la cotización" })).toBeEnabled();
    expect((await getQuote(request, q.id)).status).toBe("enviada");
  });

  test("una cotización perdida o vencida ya no se puede aceptar", async ({ cliente, request, allowConsole }) => {
    allowConsole.push(/status of 400/);
    const vencida = await enviada(request);
    await envejecer(vencida.id, 40);
    for (const id of ["e2e-perdida", vencida.id]) {
      await cliente.goto(`/pagar/${id}`);
      await expect(cliente.getByRole("status").filter({ hasText: "Esta cotización ya no está vigente" })).toBeVisible();
      await expect(cliente.getByRole("button", { name: "Acepto la cotización" })).toHaveCount(0);
      await expect(cliente.getByRole("link", { name: "Escribirle por WhatsApp" })).toBeVisible();
      // La regla está en el servidor, no solo en la pantalla.
      expect((await cliente.request.post(`/api/pagar/${id}/aceptar`)).status(), id).toBe(400);
    }
    expect((await getQuote(request, vencida.id)).status).toBe("enviada");
    await expectNoHorizontalOverflow(cliente);
  });

  test("el negocio ve la vencida, la renueva y el cliente ya puede aceptarla", async ({ page, cliente, request }) => {
    const q = await enviada(request);
    await envejecer(q.id, 40);

    await page.goto("/");
    await expect(page.getByTestId("cotizaciones").locator(`[data-id="${q.id}"]`)).toContainText("Vencida");

    await page.goto(`/cotizacion/${q.id}`);
    await expect(page.getByText("Ya venció y tu cliente no la puede aceptar.", { exact: false })).toBeVisible();
    await expect(page.getByText("Mandar seguimiento")).toHaveCount(0);
    await page.getByRole("button", { name: "Renovar vigencia" }).click();
    await expect(page.getByText("Mandar seguimiento")).toBeVisible();
    await expect(page.getByText("Vencida")).toHaveCount(0);

    await cliente.goto(`/pagar/${q.id}`);
    await expect(cliente.getByRole("button", { name: "Acepto la cotización" })).toBeVisible();
  });

  test("ya pagada, dice que se recibió y no pide nada", async ({ cliente }) => {
    await cliente.goto("/pagar/e2e-pagada");
    await expect(cliente.getByRole("heading", { level: 1, name: /^Su cotización de impermeabilización/ })).toBeVisible();
    await expect(cliente.getByRole("status").filter({ hasText: "Anticipo recibido" })).toBeVisible();
    await expect(cliente.getByText("Saldo al terminar el trabajo").first()).toBeVisible();
    await expect(cliente.getByRole("button", { name: "Acepto la cotización" })).toHaveCount(0);
  });

  test("baja el PDF sin cuenta y la vista previa del link habla de su cotización", async ({ cliente, request }) => {
    const q = await getQuote(request, "e2e-aceptada");
    await cliente.goto(`/pagar/${q.id}`);
    await expect(cliente.getByRole("link", { name: "Descargar PDF" })).toHaveAttribute("href", `/api/quotes/${q.id}/pdf`);
    const pdf = await cliente.request.get(`/api/quotes/${q.id}/pdf`);
    expect(pdf.headers()["content-type"]).toContain("application/pdf");

    const esperado = `Total ${mx2(q.total)} con IVA. Ábrala para ver los conceptos y aceptarla.`;
    await expect(cliente.locator('meta[name="description"]')).toHaveAttribute("content", esperado);
    await expect(cliente.locator('meta[property="og:description"]')).toHaveAttribute("content", esperado);
    await expect(cliente.locator('meta[name="robots"]').first()).toHaveAttribute("content", /noindex/);
  });
});
