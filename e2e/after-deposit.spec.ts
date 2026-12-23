import AxeBuilder from "@axe-core/playwright";
import type { APIRequestContext, Page } from "@playwright/test";
import { createQuote, expect, expectNoHorizontalOverflow, expectStatus, getQuote, mx2, openMoreActions, settled, test, together } from "./base";
import { dayText } from "../lib/format";
import { dayFromNow } from "../lib/job-progress";
import { pdfText } from "./pdf-text";

async function noSeriousViolations(page: Page, scope: string) {
  await settled(page);
  const { violations } = await new AxeBuilder({ page }).include(scope).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
}

/** A quote moved through the API up to `statuses`, one step at a time. */
async function moved(request: APIRequestContext, ...statuses: string[]) {
  const quote = await createQuote(request);
  for (const status of statuses) expect((await request.patch(`/api/quotes/${quote.id}`, { data: { status } })).ok(), status).toBe(true);
  return quote;
}

/** The client opens the link again from WhatsApp. A reload would keep the scroll they had when accepting. */
async function reopen(client: Page, id: string) {
  await client.goto("about:blank");
  await client.goto(`/pagar/${id}`);
}

const message = async (page: Page, name: string) => new URL((await page.getByRole("link", { name }).getAttribute("href"))!).searchParams.get("text")!;

async function confirm(page: Page, button: string, action: string) {
  await page.getByRole("button", { name: button }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: action }).click();
}

test.describe("After the deposit", () => {
  test("from a negotiated $15,000 to the balance received, with the same figures everywhere", { tag: "@smoke" }, async ({ page, client, request }) => {
    test.setTimeout(90_000);
    const quote = await createQuote(request);
    await page.goto(`/cotizacion/${quote.id}`);
    await page.getByRole("button", { name: "Editar cotización" }).click();
    const editor = page.getByRole("form", { name: "Editar cotización" });
    await editor.getByLabel(/^Precio por m² de Impermeabilizante/).fill("180");
    await editor.getByRole("button", { name: "Agregar concepto libre" }).click();
    await editor.getByLabel("Concepto libre", { exact: true }).fill("Retirar tinaco viejo");
    await editor.getByLabel("Precio por servicio de Retirar tinaco viejo").fill("800");
    await editor.getByRole("button", { name: "Guardar", exact: true }).click();
    await expect(editor).toHaveCount(0);
    await openMoreActions(page);
    await page.getByRole("button", { name: "Ajustar total" }).click();
    const total = page.getByRole("dialog", { name: "Ajustar total" });
    await total.getByLabel("Lo que paga tu cliente, con IVA").fill("15000");
    await total.getByRole("button", { name: "Guardar" }).click();
    await expect(total).toHaveCount(0);
    expect((await request.patch(`/api/quotes/${quote.id}`, { data: { status: "sent" } })).ok()).toBe(true);

    await client.goto(`/pagar/${quote.id}`);
    await expect(client.getByRole("region", { name: /^Su cotización de / })).toContainText(together("Total", mx2(15000)));
    await client.getByRole("button", { name: "Acepto la cotización" }).click();
    await expectStatus(request, quote.id, "accepted");

    await page.reload();
    await confirm(page, "Ya recibí el anticipo", "Sí, ya lo recibí");
    await expect(page.getByText("Anticipo recibido. Ponle fecha al trabajo.")).toBeVisible();

    // The start date, in two taps.
    const start = dayFromNow(7);
    await page.getByRole("button", { name: "Poner fecha de inicio" }).click();
    const sheet = page.getByRole("dialog", { name: "Fecha de inicio" });
    await sheet.getByRole("button", { name: "En una semana" }).click();
    await expect(sheet.getByText(`Empieza el ${dayText(start)}`)).toBeVisible();
    await noSeriousViolations(page, "[role=dialog]");
    await expectNoHorizontalOverflow(page);
    await sheet.getByRole("button", { name: "Guardar" }).click();
    await expect(sheet).toHaveCount(0);
    expect(await message(page, "Avisarle la fecha por WhatsApp")).toContain(`El trabajo empieza el ${dayText(start)}.`);
    await reopen(client, quote.id);
    // It is what the client comes back for: seen without scrolling.
    await expect(client.getByText("Su trabajo empieza el")).toBeInViewport();
    await expect(client.getByText(dayText(start)).first()).toBeVisible();
    await noSeriousViolations(client, "main");

    await openMoreActions(page);
    await confirm(page, "Ya terminé el trabajo", "Sí, ya terminé");
    await expect(page.getByText("Saldo por cobrar")).toBeVisible();
    await expect(page.getByText(`Cobra el saldo de ${mx2(7500)} y márcalo cuando llegue.`)).toBeVisible();
    expect(await message(page, "Cobrar el saldo por WhatsApp")).toContain("Falta el saldo de $7,500.00: el total es $15,000.00 y ya recibí $7,500.00 de anticipo.");
    await noSeriousViolations(page, "main");
    await expectNoHorizontalOverflow(page);
    await reopen(client, quote.id);
    await expect(client.getByText("Su trabajo quedó terminado")).toBeInViewport();
    await expect(client.getByRole("main")).toContainText(together("Saldo por pagar", mx2(7500)));
    await expect(client.getByText("032 180 00011835971 9")).toBeVisible();
    expect(await message(client, "Mandar mi comprobante")).toContain(`ya deposité el saldo de ${mx2(7500)}`);
    await noSeriousViolations(client, "main");
    await expectNoHorizontalOverflow(client);
    const owed = await pdfText(await (await request.get(`/api/quotes/${quote.id}/pdf`)).body());
    for (const text of ["$15,000.00", "$7,500.00", "Saldo por pagar", dayText(start)]) expect(owed).toContain(text);

    await confirm(page, "Ya recibí el saldo", "Sí, ya lo recibí");
    await expect(page.getByText("Saldo cobrado")).toBeVisible();
    await expect(page.getByText("Trabajo terminado y pagado.")).toBeVisible();
    await expectStatus(request, quote.id, "closed");
    await client.reload();
    await expect(client.getByText("Trabajo terminado y pagado")).toBeVisible();
    await expect(client.getByRole("main")).toContainText(together("Total pagado", mx2(15000)));
    await expect(client.getByText("CLABE")).toHaveCount(0);
    expect(await pdfText(await (await request.get(`/api/quotes/${quote.id}/pdf`)).body())).toContain("Pagada por completo");
    expect(await getQuote(request, quote.id)).toMatchObject({ total: 15000, deposit: 7500, startsOn: start });
  });

  test("each step marked by mistake is corrected and stays in the history", { tag: "@mobile" }, async ({ page, request }) => {
    const quote = await moved(request, "sent", "accepted", "deposit_paid", "finished", "closed");
    await page.goto(`/cotizacion/${quote.id}`);
    await openMoreActions(page);
    await confirm(page, "No he recibido el saldo", "Sí, corregir");
    await expect(page.getByText("Saldo por cobrar")).toBeVisible();
    await openMoreActions(page);
    await confirm(page, "Todavía no termino", "Sí, corregir");
    await expect(page.getByRole("button", { name: "Poner fecha de inicio" })).toBeVisible();
    await openMoreActions(page);
    await confirm(page, "No he recibido el anticipo", "Sí, corregir");
    await expect(page.getByText("Pídele el anticipo y márcalo cuando llegue.")).toBeVisible();
    await expectStatus(request, quote.id, "accepted");

    await page.reload();
    await page.getByRole("button", { name: "Historial" }).click();
    for (const line of ["Recibiste el saldo", "Corregiste: no habías recibido el saldo", "Corregiste: el trabajo no estaba terminado", "Corregiste: no habías recibido el anticipo"])
      await expect(page.getByText(line, { exact: true })).toBeVisible();
    await expectNoHorizontalOverflow(page);
  });

  test("without signal the chosen day stays, and the date can be removed", { tag: "@mobile" }, async ({ page, context, request, allowConsole }) => {
    allowConsole.push(/ERR_INTERNET_DISCONNECTED/);
    const quote = await moved(request, "sent", "accepted", "deposit_paid");
    await page.goto(`/cotizacion/${quote.id}`);
    await page.getByRole("button", { name: "Poner fecha de inicio" }).click();
    const sheet = page.getByRole("dialog", { name: "Fecha de inicio" });
    await sheet.getByRole("button", { name: "Guardar" }).click();
    await expect(sheet.getByText("Elige el día en que empieza el trabajo.")).toBeVisible();
    const today = dayFromNow(0);
    await sheet.getByLabel("Otro día").fill(today);
    await context.setOffline(true);
    await sheet.getByRole("button", { name: "Guardar" }).click();
    await expect(sheet.getByText(/Sin conexión/)).toBeVisible();
    await expect(sheet.getByLabel("Otro día")).toHaveValue(today);
    await context.setOffline(false);
    await sheet.getByRole("button", { name: "Guardar" }).click();
    await expect(sheet).toHaveCount(0);
    await expect(page.getByText(`Empezó el ${dayText(today)}. Al terminar, márcalo.`)).toBeVisible();

    await openMoreActions(page);
    await page.getByRole("button", { name: "Cambiar fecha de inicio" }).click();
    await sheet.getByRole("button", { name: "Quitar fecha" }).click();
    await expect(sheet).toHaveCount(0);
    // Nor does "Más acciones" stay open over the new next step.
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Poner fecha de inicio" })).toBeVisible();
    expect((await getQuote(request, quote.id)).startsOn).toBeUndefined();
  });

  test("the balance is marked as received from the dashboard", async ({ page, request }) => {
    const quote = await moved(request, "sent", "accepted", "deposit_paid", "finished");
    await page.goto("/");
    const row = page.getByTestId("quotes").locator("li, article, div").filter({ has: page.locator(`a[href="/cotizacion/${quote.id}"]`) }).last();
    await expect(row).toContainText("Falta el saldo");
    await page.getByRole("button", { name: `Ya recibí el saldo de ${quote.client.name}` }).first().click();
    const notice = page.getByRole("alertdialog");
    await expect(notice).toContainText(`¿Ya recibiste ${mx2(quote.total - quote.deposit)}?`);
    await notice.getByRole("button", { name: "Sí, ya lo recibí" }).click();
    await expect(page.getByText("Saldo confirmado")).toBeVisible();
    await expectStatus(request, quote.id, "closed");
  });
});
