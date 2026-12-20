import { createQuote, expect, expectStatus, expectNoHorizontalOverflow, getQuote, together, listQuotes, mx2, test } from "./base";
import { age, renameBusiness } from "./datos";
import type { APIRequestContext } from "@playwright/test";

// `page` es el dueño con su sesión; `cliente`, quien abre el link que le llegó por WhatsApp.

async function sent(request: APIRequestContext) {
  const q = await createQuote(request);
  const res = await request.patch(`/api/quotes/${q.id}`, { data: { status: "sent" } });
  expect(res.ok()).toBe(true);
  return q;
}

test.describe("Link del cliente (/pagar/[id])", () => {
  test("muestra conceptos, totales y vigencia, sin costos, y deja preguntar por WhatsApp", async ({ client, request }) => {
    // Las cotizaciones del agente copian el costo del catálogo en cada partida: no debe llegar al cliente.
    const q = await sent(request);
    await client.goto(`/pagar/${q.id}`);

    const summary = client.getByRole("region", { name: /^Su cotización de / });
    await expect(summary.getByRole("heading", { level: 1, name: /^Su cotización de / })).toBeVisible();
    await expect(summary).toContainText("Impermeabilizaciones Valenzuela");
    await expect(summary).toContainText(q.folio);
    const concepts = summary.getByRole("list", { name: "Conceptos" }).getByRole("listitem");
    await expect(concepts).toHaveCount(q.items.length);
    for (const it of q.items) await expect(concepts.filter({ hasText: it.description })).toContainText(mx2(it.total));
    await expect(summary).toContainText(together("Subtotal", mx2(q.subtotal)));
    await expect(summary).toContainText(together("IVA 16%", mx2(q.iva)));
    await expect(summary).toContainText(together("Total", mx2(q.total)));
    await expect(summary).toContainText(/Válida hasta el \d+ de \w+/);

    await expect(client.getByRole("heading", { name: "Anticipo del 50% para apartar la fecha" })).toBeVisible();
    await expect(client.getByText(mx2(q.deposit), { exact: true })).toBeVisible();
    // La cuenta para depositar sale hasta que acepta.
    await expect(client.getByText("CLABE")).toHaveCount(0);

    // "Tengo una duda" abre WhatsApp al negocio con el folio.
    const duda = summary.getByRole("link", { name: "Tengo una duda" });
    await expect(duda).toHaveAttribute("href", /^https:\/\/wa\.me\/523336152048\?text=/);
    expect(decodeURIComponent((await duda.getAttribute("href"))!)).toContain(q.folio);

    // Ni el texto ni el payload de React traen costos o ganancia.
    await expect(client.getByText(/costo|ganancia/i)).toHaveCount(0);
    expect(await client.content()).not.toContain("unitCost");
    await expectNoHorizontalOverflow(client);
  });

  test("el aviso del modo demo lo ve el dueño, no el cliente", async ({ page, client, request }) => {
    // La nota no trae medidas: el demo usa un área de ejemplo y lo avisa en faltantes.
    const q = await sent(request);
    expect(q.missing).toContainEqual(expect.stringMatching(/de ejemplo del demo/));

    await page.goto(`/cotizacion/${q.id}`);
    await expect(page.getByRole("region", { name: "Documento de la cotización" })).toContainText("de ejemplo del demo");

    await client.goto(`/pagar/${q.id}`);
    await expect(client.getByRole("heading", { level: 1, name: /^Su cotización de / })).toBeVisible();
    await expect(client.getByText(/de ejemplo del demo/)).toHaveCount(0);
    await expect(client.getByText("Las medidas se confirman en la visita.")).toBeVisible();
  });

  test("el cliente acepta, ve a dónde depositar y el dueño marca el anticipo", async ({ page, client, request }) => {
    const q = await sent(request);
    const collectedBefore = (await listQuotes(request))
      .filter((x) => x.status === "deposit_paid")
      .reduce((s, x) => s + x.deposit, 0);
    await page.goto(`/cotizacion/${q.id}`);
    await expect(page.getByRole("button", { name: "Me dijo que sí" })).toBeVisible();

    await client.goto(`/pagar/${q.id}`);
    await client.getByRole("button", { name: "Acepto la cotización" }).click();
    const ready = client.getByRole("status").filter({ hasText: "Usted aceptó la cotización" });
    await expect(ready).toBeFocused();

    // La CLABE se lee en grupos y se copia con los 18 dígitos juntos.
    await expect(client.getByText("032 180 00011835971 9")).toBeVisible();
    await expect(client.getByText("BBVA")).toBeVisible();
    // Sin titular capturado, la cuenta está a nombre del negocio.
    await expect(client.getByText("A nombre de").locator("..")).toContainText("Impermeabilizaciones Valenzuela");
    await client.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await client.getByRole("button", { name: "Copiar CLABE" }).click();
    await expect(client.getByText("CLABE copiada")).toBeVisible();
    expect(await client.evaluate(() => navigator.clipboard.readText())).toBe("032180000118359719");

    const receipt = client.getByRole("link", { name: "Mandar mi comprobante" });
    const url = new URL((await receipt.getAttribute("href"))!);
    expect(url.pathname).toBe("/523336152048");
    expect(url.searchParams.get("text")).toContain(`ya deposité el anticipo de ${mx2(q.deposit)} de la cotización ${q.folio}`);
    await expectNoHorizontalOverflow(client);

    // Al recargar sigue aceptada, sin pedirlo otra vez.
    await client.reload();
    await expect(client.getByText("Usted aceptó la cotización")).toBeVisible();
    await expect(client.getByRole("button", { name: "Acepto la cotización" })).toHaveCount(0);

    // La pantalla del dueño, que seguía abierta, se entera al volver a ella.
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expect(page.getByRole("main").getByText("Aceptada", { exact: true })).toBeVisible();
    await expect(page.getByText(/Tu cliente la aceptó desde su link el \d+ de \w+/)).toBeVisible();

    // Solo el dueño dice si llegó el depósito, y se confirma porque no se deshace.
    await page.getByRole("button", { name: "Ya recibí el anticipo" }).click();
    const notice = page.getByRole("alertdialog");
    await expect(notice).toContainText(`¿Ya recibiste ${mx2(q.deposit)}?`);
    await notice.getByRole("button", { name: "Sí, ya lo recibí" }).click();
    await expect(page.getByText("Anticipo cobrado")).toBeVisible();
    await expect(page.getByText("Anticipo recibido. El trabajo quedó apartado.")).toBeVisible();
    await expectNoHorizontalOverflow(page);

    await expectStatus(request, q.id, "deposit_paid");
    const savedOne = await getQuote(request, q.id);
    expect(savedOne).toMatchObject({ status: "deposit_paid", acceptedByClient: true });
    expect(savedOne.paidAt).toBeTruthy();

    await client.reload();
    await expect(client.getByRole("status").filter({ hasText: "Anticipo recibido" })).toBeVisible();
    await expect(client.getByText("CLABE")).toHaveCount(0);

    await page.goto("/");
    await expect(page.getByRole("region", { name: "Resumen" })).toContainText(
      together("Anticipos cobrados", mx2(collectedBefore + q.deposit))
    );
  });

  test("un nombre de negocio largo sin espacios no ensancha la página ni tapa Acepto", async ({ client, request }) => {
    const q = await sent(request);
    const before = await renameBusiness(`Ñandú🛠️${"X".repeat(70)}`);
    try {
      await client.goto(`/pagar/${q.id}`);
      await expectNoHorizontalOverflow(client);
      await client.getByRole("button", { name: "Acepto la cotización" }).click();
      await expect(client.getByRole("status").filter({ hasText: "Usted aceptó la cotización" })).toBeVisible();
      await expectNoHorizontalOverflow(client);
    } finally {
      await renameBusiness(before);
    }
  });

  test("si no se pudo guardar, dice por qué y deja intentar otra vez", async ({ client, request, allowConsole }) => {
    allowConsole.push(/status of 503/);
    const q = await sent(request);
    await client.route(`**/api/pagar/${q.id}/aceptar`, (route) =>
      route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "Coti no está disponible en este momento." }) })
    );
    await client.goto(`/pagar/${q.id}`);
    await client.getByRole("button", { name: "Acepto la cotización" }).click();
    const alert = client.getByRole("alert").filter({ hasText: "No se guardó su respuesta" });
    await expect(alert).toContainText("Coti no está disponible en este momento.");
    await expect(client.getByRole("button", { name: "Acepto la cotización" })).toBeEnabled();
    expect((await getQuote(request, q.id)).status).toBe("sent");
  });

  test("una cotización perdida o vencida ya no se puede aceptar", async ({ client, request, allowConsole }) => {
    allowConsole.push(/status of 400/);
    const overdue = await sent(request);
    await age(overdue.id, 40);
    for (const id of ["e2e-perdida", overdue.id]) {
      await client.goto(`/pagar/${id}`);
      await expect(client.getByRole("status").filter({ hasText: "Esta cotización ya no está vigente" })).toBeVisible();
      await expect(client.getByRole("button", { name: "Acepto la cotización" })).toHaveCount(0);
      await expect(client.getByRole("link", { name: "Escribirle por WhatsApp" })).toBeVisible();
      // La regla está en el servidor, no solo en la pantalla.
      expect((await client.request.post(`/api/pagar/${id}/aceptar`)).status(), id).toBe(400);
    }
    expect((await getQuote(request, overdue.id)).status).toBe("sent");
    await expectNoHorizontalOverflow(client);
  });

  test("el negocio ve la vencida, la renueva y el cliente ya puede aceptarla", async ({ page, client, request }) => {
    const q = await sent(request);
    await age(q.id, 40);

    await page.goto("/");
    await expect(page.getByTestId("cotizaciones").locator(`[data-id="${q.id}"]`)).toContainText("Vencida");

    await page.goto(`/cotizacion/${q.id}`);
    await expect(page.getByText("Ya venció y tu cliente no la puede aceptar.", { exact: false })).toBeVisible();
    await expect(page.getByText("Mandar seguimiento")).toHaveCount(0);
    await page.getByRole("button", { name: "Renovar vigencia" }).click();
    await expect(page.getByText("Mandar seguimiento")).toBeVisible();
    await expect(page.getByText("Vencida")).toHaveCount(0);

    await client.goto(`/pagar/${q.id}`);
    await expect(client.getByRole("button", { name: "Acepto la cotización" })).toBeVisible();
  });

  test("ya pagada, dice que se recibió y no pide nada", async ({ client }) => {
    await client.goto("/pagar/e2e-pagada");
    await expect(client.getByRole("heading", { level: 1, name: /^Su cotización de impermeabilización/ })).toBeVisible();
    await expect(client.getByRole("status").filter({ hasText: "Anticipo recibido" })).toBeVisible();
    await expect(client.getByText("Saldo al terminar el trabajo").first()).toBeVisible();
    await expect(client.getByRole("button", { name: "Acepto la cotización" })).toHaveCount(0);
  });

  test("baja el PDF sin cuenta y la vista previa del link habla de su cotización", async ({ client, request }) => {
    const q = await getQuote(request, "e2e-aceptada");
    await client.goto(`/pagar/${q.id}`);
    await expect(client.getByRole("link", { name: "Descargar PDF" })).toHaveAttribute("href", `/api/quotes/${q.id}/pdf`);
    const pdf = await client.request.get(`/api/quotes/${q.id}/pdf`);
    expect(pdf.headers()["content-type"]).toContain("application/pdf");

    const expected = `Total ${mx2(q.total)} con IVA. Ábrala para ver los conceptos y aceptarla.`;
    await expect(client.locator('meta[name="description"]')).toHaveAttribute("content", expected);
    await expect(client.locator('meta[property="og:description"]')).toHaveAttribute("content", expected);
    await expect(client.locator('meta[name="robots"]').first()).toHaveAttribute("content", /noindex/);
  });
});
