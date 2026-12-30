import type { Page } from "@playwright/test";
import { codeFor } from "../code";
import { age } from "../data";
import { ID } from "../seed";
import { capture, createQuote, expect, expectNoHorizontalOverflow, expectStatus, getQuote, mx2, openMoreActions, test, together } from "./base";

// The main flows on a phone, as the contractor and as their client, leaving a capture of each step.
// The exact rules are tested in tests/unit and e2e/*.spec.ts: here only what tells that the step worked.

async function confirm(page: Page, button: string, action: string) {
  await page.getByRole("button", { name: button }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: action }).click();
}

/** Checks the width on small phones too, and captures. */
async function step(page: Page, name: string, options?: { fullPage?: boolean }) {
  await expectNoHorizontalOverflow(page);
  await capture(page, name, options);
}

test("1 contractor: from the landing page to the first sent quote", async ({ client: page, externalHits }) => {
  test.setTimeout(90_000);
  const email = `nuevo-${Date.now()}@ejemplo.mx`;
  await page.goto("/");
  await step(page, "1-01-landing");
  await page.getByRole("link", { name: "Crear mi cuenta" }).first().click();
  await page.getByLabel("Correo").fill(email);
  await step(page, "1-02-sign-in");
  await page.getByRole("button", { name: "Mandarme el código" }).click();
  await expect(page.getByRole("heading", { name: "Revisa tu correo" })).toBeVisible();
  await page.getByLabel("Código").pressSequentially(await codeFor(email));

  await expect(page.getByRole("heading", { name: "¿Quién cotiza?" })).toBeVisible();
  await page.getByLabel("Nombre del negocio").fill("Azoteas del Valle");
  await page.getByLabel("WhatsApp del negocio").fill("33 1111 2222");
  await page.getByLabel("Ciudad").fill("Guadalajara");
  await step(page, "1-03-business");
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page.getByRole("heading", { name: "Pon tus precios" })).toBeVisible();
  await page.getByRole("button", { name: "Impermeabilización", exact: true }).click();
  await step(page, "1-04-first-prices");
  await page.getByRole("button", { name: "Guardar y cotizar" }).click();
  await expect(page).toHaveURL(/\/nueva$/);

  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Manda tu primera cotización" })).toBeVisible();
  await step(page, "1-05-empty-dashboard");
  await page.getByRole("link", { name: "Hacer una cotización" }).click();
  await page.getByRole("button", { name: "Usar el ejemplo" }).click();
  await expect(page.getByRole("heading", { name: "Ejemplo cargado" })).toBeVisible();
  await step(page, "1-06-new-quote", { fullPage: true });
  await page.getByRole("button", { name: "Generar cotización" }).click();
  const full = page.getByRole("link", { name: /Ver la cotización completa/ });
  await expect(full).toBeVisible();
  await step(page, "1-07-ticket", { fullPage: true });
  await full.click();
  await expect(page.getByRole("heading", { level: 1, name: /Ricardo Ortega/ })).toBeVisible();
  await step(page, "1-08-quote", { fullPage: true });

  const popup = page.waitForEvent("popup");
  await page.getByRole("link", { name: "Enviar por WhatsApp" }).click();
  await popup;
  await expect.poll(() => externalHits.some((u) => u.startsWith("https://wa.me/"))).toBe(true);
  await expect(page.getByRole("link", { name: "Mandar seguimiento" })).toBeVisible();
  await step(page, "1-09-sent");
});

test("2 both: negotiate, accept, deposit, start date and balance", async ({ page, client, request }) => {
  test.setTimeout(90_000);
  const { id } = await createQuote(request);
  await page.goto(`/cotizacion/${id}`);
  await page.getByRole("button", { name: "Editar cotización" }).click();
  const editor = page.getByRole("form", { name: "Editar cotización" });
  await editor.getByLabel(/^Precio por m² de Impermeabilizante/).fill("180");
  await step(page, "2-01-editor");
  await editor.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect(editor).toHaveCount(0);
  await openMoreActions(page);
  await page.getByRole("button", { name: "Ajustar total" }).click();
  const total = page.getByRole("dialog", { name: "Ajustar total" });
  await total.getByLabel("Lo que paga tu cliente, con IVA").fill("15000");
  await expect(total).toContainText(together("Tu cliente paga", mx2(15000)));
  await step(page, "2-02-adjust-total");
  await total.getByRole("button", { name: "Guardar" }).click();
  await expect(total).toHaveCount(0);
  expect((await request.patch(`/api/quotes/${id}`, { data: { status: "sent" } })).ok()).toBe(true);

  await client.goto(`/pagar/${id}`);
  await expect(client.getByRole("region", { name: /^Su cotización de / })).toContainText(together("Total", mx2(15000)));
  await expect(client.getByText(/costo|ganancia/i)).toHaveCount(0);
  await step(client, "2-03-client-link", { fullPage: true });
  await client.getByRole("button", { name: "Acepto la cotización" }).click();
  await expect(client.getByText("Usted aceptó la cotización")).toBeVisible();
  await expect(client.getByText("032 180 00011835971 9")).toBeVisible();
  await expectStatus(request, id, "accepted");
  await step(client, "2-04-client-accepted", { fullPage: true });

  await page.goto(`/cotizacion/${id}`);
  await expect(page.getByText(/Tu cliente la aceptó desde su link/)).toBeVisible();
  await step(page, "2-05-owner-accepted");
  await confirm(page, "Ya recibí el anticipo", "Sí, ya lo recibí");
  await page.getByRole("button", { name: "Poner fecha de inicio" }).click();
  const sheet = page.getByRole("dialog", { name: "Fecha de inicio" });
  await sheet.getByRole("button", { name: "En una semana" }).click();
  await step(page, "2-06-start-date");
  await sheet.getByRole("button", { name: "Guardar" }).click();
  await expect(sheet).toHaveCount(0);
  await client.goto(`/pagar/${id}`);
  await expect(client.getByText("Su trabajo empieza el")).toBeVisible();
  await step(client, "2-07-client-start-date");

  await openMoreActions(page);
  await page.getByRole("button", { name: "Cobrar un extra" }).click();
  const extra = page.getByRole("dialog", { name: "Cobrar un extra" });
  await extra.getByLabel("Qué es").fill("Muro del patio");
  await extra.getByLabel("Lo que paga tu cliente, con IVA").fill("1500");
  await expect(extra).toContainText(`El saldo pasaría de ${mx2(7500)} a ${mx2(9000)}`);
  await step(page, "2-07a-charge-extra");
  await extra.getByRole("button", { name: "Mandar por WhatsApp" }).click();
  await expect(extra).toHaveCount(0);
  await expect(page.getByRole("listitem", { name: "Extra 1" })).toContainText("esperando respuesta");
  await step(page, "2-07e-owner-extra-pending");
  await client.reload();
  await expect(client.getByRole("region", { name: "Muro del patio" })).toContainText(together("Saldo nuevo", mx2(9000)));
  await step(client, "2-07c-client-extra");
  await client.getByRole("button", { name: "Acepto este extra" }).click();
  await expect(client.getByText(/^Usted aceptó este extra/)).toBeVisible();
  await step(client, "2-07d-client-extra-accepted");
  await page.reload();
  await expect(page.getByRole("listitem", { name: "Extra 1" })).toContainText("Tu cliente lo aceptó en su link");
  await step(page, "2-07f-owner-extra-accepted");

  await openMoreActions(page);
  await step(page, "2-07b-more-actions");
  await confirm(page, "Ya terminé el trabajo", "Sí, ya terminé");
  await expect(page.getByText(`Cobra el saldo de ${mx2(9000)} y márcalo cuando llegue.`)).toBeVisible();
  await step(page, "2-08-owner-balance");
  await client.goto(`/pagar/${id}`);
  await expect(client.getByRole("main")).toContainText(together("Saldo por pagar", mx2(9000)));
  await step(client, "2-09-client-balance");
  await confirm(page, "Ya recibí el saldo", "Sí, ya lo recibí");
  await expect(page.getByText("Trabajo terminado y pagado.")).toBeVisible();
  await expectStatus(request, id, "closed");
  await step(page, "2-10-owner-paid");
  await client.goto(`/pagar/${id}`);
  await expect(client.getByText("Trabajo terminado y pagado")).toBeVisible();
  await step(client, "2-11-client-paid");
  expect(await getQuote(request, id)).toMatchObject({ total: 15000, deposit: 7500 });
  const pdf = await request.get(`/api/quotes/${id}/pdf`);
  expect((await pdf.body()).subarray(0, 5).toString()).toBe("%PDF-");
});

test("3 contractor: the sections with data", async ({ page }) => {
  for (const [route, title, name] of [
    ["/", "Tablero de cotizaciones", "3-01-dashboard"],
    ["/precios", "Mis precios", "3-02-prices"],
    ["/negocio", "Mi negocio", "3-03-business"],
    ["/ayuda", "Ayuda", "3-04-help"],
  ]) {
    await page.goto(route);
    // The dashboard's title is only for screen readers.
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeAttached();
    await step(page, name);
  }
});

test("4 both: no signal, a server failure, an expired link and a missing quote", async ({ page, client, context, allowConsole }) => {
  allowConsole.push(/ERR_INTERNET_DISCONNECTED|Failed to fetch RSC payload|Failed to load resource/);
  await page.goto("/nueva");
  await page.waitForLoadState("networkidle");
  const note = page.getByLabel("O escríbelo");
  await page.route("**/api/quotes", (route) => route.fulfill({ status: 500, json: { error: "Falla simulada." } }));
  await note.fill("Pintar la barda de Lucía, 31 metros");
  await page.getByRole("button", { name: "Generar cotización" }).click();
  await expect(page.getByText("Falla simulada.").first()).toBeVisible();
  await expect(note).toHaveValue(/Lucía/);
  await step(page, "4-01-server-failure");
  await page.unroute("**/api/quotes");

  await context.setOffline(true);
  await page.getByRole("button", { name: "Generar cotización" }).click();
  await expect(page.getByText("Pendiente de mandar").first()).toBeVisible();
  await step(page, "4-02-no-signal");
  await context.setOffline(false);
  await expect(page.getByText("Tu cotización está lista")).toBeVisible();

  await age(ID.enviada, 40);
  await client.goto(`/pagar/${ID.enviada}`);
  await expect(client.getByRole("button", { name: "Acepto la cotización" })).toHaveCount(0);
  await step(client, "4-03-client-expired");
  await client.goto("/pagar/no-existe");
  await step(client, "4-04-client-missing");
});
