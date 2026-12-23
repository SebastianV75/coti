import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { createQuote, expect, expectNoHorizontalOverflow, expectStatus, getQuote, mx2, test, together, openMoreActions } from "./base";
import { pdfText } from "./pdf-text";

const WATERPROOFING = "Impermeabilizante acrílico 5 años (3 capas)";

async function noSeriousViolations(page: Page, scope: string) {
  const { violations } = await new AxeBuilder({ page }).include(scope).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id)).toEqual([]);
}

test.describe("Negotiating on site", () => {
  test("lower a price, add a free-form concept, leave it at $15,000 and the client accepts that figure", { tag: "@smoke" }, async ({ page, client, request }) => {
    const quote = await createQuote(request);
    await page.goto(`/cotizacion/${quote.id}`);
    await page.getByRole("button", { name: "Editar cotización" }).click();
    const editor = page.getByRole("form", { name: "Editar cotización" });
    await editor.getByLabel(`Precio por m² de ${WATERPROOFING}`).fill("180");
    await expect(editor.getByText("Antes $210.00 por m²")).toBeVisible();

    await editor.getByRole("button", { name: "Agregar concepto libre" }).click();
    await expect(editor.getByLabel("Concepto libre", { exact: true })).toBeFocused();
    // Without a name or a price it is not saved, and it says what is missing.
    await editor.getByRole("button", { name: "Guardar", exact: true }).click();
    await expect(editor.getByText("Escribe el nombre del concepto.")).toBeVisible();
    await expect(editor.getByText("Escribe un precio mayor que cero.")).toBeVisible();
    await editor.getByLabel("Concepto libre", { exact: true }).fill("Retirar tinaco viejo");
    await editor.getByLabel("Precio por servicio de Retirar tinaco viejo").fill("800");
    await noSeriousViolations(page, "form");
    await expectNoHorizontalOverflow(page);
    await editor.getByRole("button", { name: "Guardar", exact: true }).click();
    await expect(editor).toHaveCount(0);

    // 78 × 35 + 78 × 180 + 800 = 17,570; with IVA, 20,381.20.
    const doc = page.getByRole("region", { name: "Documento de la cotización" });
    await expect(doc).toContainText(together("Total", mx2(20381.2)));

    await openMoreActions(page);
    await page.getByRole("button", { name: "Ajustar total" }).click();
    const sheet = page.getByRole("dialog", { name: "Ajustar total" });
    await expect(sheet.getByLabel("Lo que paga tu cliente, con IVA")).toBeFocused();
    await sheet.getByLabel("Lo que paga tu cliente, con IVA").fill("25000");
    await sheet.getByRole("button", { name: "Guardar" }).click();
    await expect(sheet.getByText(/Para cobrar más, sube el precio/)).toBeVisible();
    // 5,000 is below what the job costs: only the owner is told.
    await sheet.getByLabel("Lo que paga tu cliente, con IVA").fill("5000");
    await expect(sheet.getByText(/por debajo de tu costo/)).toBeVisible();
    await sheet.getByLabel("Lo que paga tu cliente, con IVA").fill("15,000");
    await expect(sheet).toContainText(together("Tu cliente paga", mx2(15000)));
    await noSeriousViolations(page, "[role=dialog]");
    await expectNoHorizontalOverflow(page);
    await sheet.getByRole("button", { name: "Guardar" }).click();
    await expect(sheet).toHaveCount(0);

    // 15,000 / 1.16 = 12,931.03: the discount is 4,638.97 and the IVA 2,068.97.
    await expect(doc).toContainText(together("Descuento", `−${mx2(4638.97)}`));
    await expect(doc).toContainText(together("IVA 16%", mx2(2068.97)));
    await expect(doc).toContainText(together("Total", mx2(15000)));
    await expect(doc).toContainText(`Anticipo del 50% · ${mx2(7500)}`);

    const send = page.getByRole("link", { name: "Enviar por WhatsApp" });
    const message = new URL((await send.getAttribute("href"))!).searchParams.get("text")!;
    expect(message).toContain("Total con descuento $15,000.00 · Anticipo $7,500.00");
    const pdf = await pdfText(await (await request.get(`/api/quotes/${quote.id}/pdf`)).body());
    for (const figure of ["Descuento", "-$4,638.97", "$2,068.97", "$15,000.00", "$7,500.00", "Retirar tinaco viejo"]) expect(pdf).toContain(figure);

    expect((await request.patch(`/api/quotes/${quote.id}`, { data: { status: "sent" } })).ok()).toBe(true);
    await client.goto(`/pagar/${quote.id}`);
    const summary = client.getByRole("region", { name: /^Su cotización de / });
    await expect(summary).toContainText(together("Descuento", `−${mx2(4638.97)}`));
    await expect(summary).toContainText(together("Total", mx2(15000)));
    await expect(summary).toContainText(`${mx2(5381.2)} menos`);
    await expect(client.getByText(/costo|ganancia/i)).toHaveCount(0);
    await noSeriousViolations(client, "main");
    await expectNoHorizontalOverflow(client);
    await client.getByRole("button", { name: "Acepto la cotización" }).click();
    await expectStatus(request, quote.id, "accepted");
    expect(await getQuote(request, quote.id)).toMatchObject({ subtotal: 17570, discount: 4638.97, iva: 2068.97, total: 15000, deposit: 7500 });
    // Agreed: the price no longer moves.
    await page.goto(`/cotizacion/${quote.id}`);
    await expect(page.getByRole("button", { name: /Ajustar total|Cambiar descuento|Editar cotización/ })).toHaveCount(0);
  });

  test("a change after the client opened the link has to be seen before accepting it, and the discount comes off", async ({ page, client, request, allowConsole }) => {
    // The browser logs the refused acceptance.
    allowConsole.push(/409/);
    const quote = await createQuote(request);
    await request.patch(`/api/quotes/${quote.id}`, { data: { status: "sent" } });
    await client.goto(`/pagar/${quote.id}`);
    await page.goto(`/cotizacion/${quote.id}`);
    await page.getByRole("button", { name: "Ajustar total" }).click();
    const sheet = page.getByRole("dialog", { name: "Ajustar total" });
    await sheet.getByRole("button", { name: "Quitar %" }).click();
    await sheet.getByLabel("Porcentaje de descuento").fill("10");
    await sheet.getByRole("button", { name: "Guardar" }).click();
    await expect(page.getByText("El cliente tiene el total anterior: reenvíasela por WhatsApp.")).toBeVisible();

    await client.getByRole("button", { name: "Acepto la cotización" }).click();
    await client.getByRole("button", { name: "Ver la versión nueva" }).click();
    await expect(client.getByRole("region", { name: /^Su cotización de / })).toContainText("Descuento");
    await expectStatus(request, quote.id, "sent");

    await page.getByRole("button", { name: "Cambiar descuento" }).click();
    await sheet.getByRole("button", { name: "Quitar descuento" }).click();
    await expect(page.getByRole("button", { name: "Ajustar total" })).toBeFocused();
    expect((await getQuote(request, quote.id)).total).toBe(quote.total);
  });

  test("a discount that no longer fits after removing work is taken off in the same save", async ({ page, request }) => {
    const quote = await createQuote(request);
    expect((await request.patch(`/api/quotes/${quote.id}`, { data: { discount: { type: "amount", value: 10000 } } })).ok()).toBe(true);
    await page.goto(`/cotizacion/${quote.id}`);
    await page.getByRole("button", { name: "Editar cotización" }).click();
    const editor = page.getByRole("form", { name: "Editar cotización" });
    await editor.getByRole("button", { name: `Quitar ${WATERPROOFING}` }).click();
    await expect(editor.getByText("El descuento ya no cabe en este total")).toBeVisible();
    // Saving takes the owner to what has to be decided.
    await editor.getByRole("button", { name: "Guardar", exact: true }).click();
    await expect(editor.getByRole("button", { name: "Quitar descuento" })).toBeFocused();
    await expectNoHorizontalOverflow(page);
    await editor.getByRole("button", { name: "Quitar descuento" }).click();
    await editor.getByRole("button", { name: "Guardar", exact: true }).click();
    await expect(editor).toHaveCount(0);
    expect((await getQuote(request, quote.id)).discountRule).toBeUndefined();
  });

  test("without signal the figure stays written and it says so", async ({ page, context, request, allowConsole }) => {
    allowConsole.push(/ERR_INTERNET_DISCONNECTED/);
    const quote = await createQuote(request);
    await page.goto(`/cotizacion/${quote.id}`);
    await page.getByRole("button", { name: "Ajustar total" }).click();
    const sheet = page.getByRole("dialog", { name: "Ajustar total" });
    const field = sheet.getByLabel("Lo que paga tu cliente, con IVA");
    await field.fill("15000");
    await context.setOffline(true);
    await sheet.getByRole("button", { name: "Guardar" }).click();
    await expect(sheet.getByText(/Sin conexión/)).toBeVisible();
    await expect(field).toHaveValue("15000");
    await context.setOffline(false);
    await sheet.getByRole("button", { name: "Guardar" }).click();
    await expect(sheet).toHaveCount(0);
    expect((await getQuote(request, quote.id)).total).toBe(15000);
  });
});
