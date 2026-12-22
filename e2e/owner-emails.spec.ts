import type { APIRequestContext } from "@playwright/test";
import { createQuote, expect, expectNoHorizontalOverflow, expectStatus, test } from "./base";
import { MAIL_URL, ownerEmail } from "./env";

// The emails to the owner about what their client does, up to the mail server of the suite.

type Mail = { subject: string; raw: string };

/**
 * Emails about this quote that reached the owner. By its id, which goes in the button's link: every test starts the
 * folios again, so the same folio is in the emails of other tests. Long lines arrive cut with "=".
 */
async function noticesOf(id: string): Promise<Mail[]> {
  const all = (await (await fetch(`${MAIL_URL}/all?to=${encodeURIComponent(ownerEmail())}`)).json()) as Mail[];
  return all.filter((m) => m.raw.replace(/=\r\n/g, "").includes(`/cotizacion/${id}`));
}

async function sent(request: APIRequestContext) {
  const q = await createQuote(request);
  expect((await request.patch(`/api/quotes/${q.id}`, { data: { status: "sent" } })).ok()).toBe(true);
  return q;
}

test("accepting and sending the receipt email the owner once each", { tag: "@mobile" }, async ({ client, request }) => {
  const q = await sent(request);
  await client.goto(`/pagar/${q.id}`);
  await client.getByRole("button", { name: "Acepto la cotización" }).click();
  await expect(client.getByText("Usted aceptó la cotización")).toBeVisible();
  await expect.poll(async () => (await noticesOf(q.id)).length).toBe(1);

  const receipt = client.getByRole("link", { name: "Mandar mi comprobante" });
  for (let i = 0; i < 2; i++) {
    const [whatsapp, told] = await Promise.all([
      client.waitForEvent("popup"),
      client.waitForResponse((r) => r.url().endsWith(`/api/pagar/${q.id}/comprobante`)),
      receipt.click(),
    ]);
    expect(whatsapp.url()).toContain("https://wa.me/");
    expect(told.status()).toBe(204);
    await whatsapp.close();
  }
  await expect.poll(async () => (await noticesOf(q.id)).length).toBe(2);
  // Time for a repeated one to arrive.
  await client.waitForTimeout(1_500);
  expect(await noticesOf(q.id)).toHaveLength(2);
  await expectStatus(request, q.id, "accepted");
});

test("WhatsApp opens even if the notice fails", async ({ client, request, allowConsole }) => {
  allowConsole.push(/Failed to load resource/);
  const q = await sent(request);
  await client.goto(`/pagar/${q.id}`);
  await client.getByRole("button", { name: "Acepto la cotización" }).click();
  await client.route("**/comprobante", (route) => route.abort());
  const [whatsapp] = await Promise.all([
    client.waitForEvent("popup"),
    client.getByRole("link", { name: "Mandar mi comprobante" }).click(),
  ]);
  expect(whatsapp.url()).toContain("https://wa.me/");
});

test("the owner turns the emails off and on in Mi negocio", { tag: "@mobile" }, async ({ page }) => {
  await page.goto("/negocio");
  await page.getByRole("button", { name: "Desactivar correos" }).click();
  await expect(page.getByRole("button", { name: "Activar correos", exact: true })).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Activar correos", exact: true }).click();
  await expect(page.getByText("Avisos por correo activados", { exact: true })).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

test("what the owner taps in Vista del cliente is not told as the client's, also after reloading", async ({ client, request }) => {
  const q = await sent(request);
  await client.goto(`/pagar/${q.id}?vista=negocio`);
  await expect(client).toHaveURL(new RegExp(`/pagar/${q.id}$`));
  await client.getByRole("button", { name: "Acepto la cotización" }).click();
  await expect(client.getByText("Usted aceptó la cotización")).toBeVisible();
  await client.reload();
  let reported = 0;
  client.on("request", (r) => void (r.url().endsWith("/comprobante") && reported++));
  await Promise.all([client.waitForEvent("popup"), client.getByRole("link", { name: "Mandar mi comprobante" }).click()]);
  expect(reported).toBe(0);
  expect(await noticesOf(q.id)).toHaveLength(0);
});
