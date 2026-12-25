import { PORT, createQuote, expect, expectStatus, expectNoHorizontalOverflow, getQuote, linesOfFirstWord, together, listQuotes, mx2, test } from "./base";
import { ID } from "./seed";
import { age, changeFromElsewhere, expireFollowUp, renameBusiness, setViews } from "./data";
import { hydrated } from "./hydrated";
import type { APIRequestContext } from "@playwright/test";

// `page` is the owner with their session; `client` is whoever opens the link they received through WhatsApp.

async function sent(request: APIRequestContext) {
  const q = await createQuote(request);
  const res = await request.patch(`/api/quotes/${q.id}`, { data: { status: "sent" } });
  expect(res.ok()).toBe(true);
  return q;
}

test.describe("Client link (/pagar/[id])", () => {
  test("on the phone, the client passes the link on with the system sheet", { tag: "@mobile" }, async ({ page, request }, info) => {
    test.skip(info.project.name !== "mobile", "the system sheet is only offered on touch screens");
    await page.addInitScript(() => {
      navigator.share = async (data) => {
        (window as unknown as { shared?: ShareData }).shared = data;
      };
    });
    const q = await sent(request);
    await page.goto(`/pagar/${q.id}`);
    await page.getByRole("button", { name: "Compartir cotización" }).click();
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { shared?: ShareData }).shared?.url))
      .toBe(`http://localhost:${PORT}/pagar/${q.id}`);
  });

  test("shows concepts, totals and validity, without costs, and lets the client ask through WhatsApp", { tag: "@smoke" }, async ({ client, request }) => {
    // Agent quotes copy the catalog cost into each line item: it must not reach the client.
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
    // The account to deposit to appears only after they accept.
    await expect(client.getByText("CLABE")).toHaveCount(0);

    // "Tengo una duda" opens WhatsApp to the business with the folio.
    const question = summary.getByRole("link", { name: "Tengo una duda" });
    await expect(question).toHaveAttribute("href", /^https:\/\/wa\.me\/523336152048\?text=/);
    expect(decodeURIComponent((await question.getAttribute("href"))!)).toContain(q.folio);

    // Neither the text nor the React payload carries costs or profit.
    await expect(client.getByText(/costo|ganancia/i)).toHaveCount(0);
    expect(await client.content()).not.toContain("unitCost");
    await expectNoHorizontalOverflow(client);
  });

  test("the demo-mode notice is seen by the owner, not by the client", async ({ page, client, request }) => {
    // The note has no measurements: the demo uses an example area and flags it in missing items.
    const q = await sent(request);
    expect(q.missing).toContainEqual(expect.stringMatching(/de ejemplo del demo/));

    await page.goto(`/cotizacion/${q.id}`);
    await expect(page.getByRole("region", { name: "Documento de la cotización" })).toContainText("de ejemplo del demo");

    await client.goto(`/pagar/${q.id}`);
    await expect(client.getByRole("heading", { level: 1, name: /^Su cotización de / })).toBeVisible();
    await expect(client.getByText(/de ejemplo del demo/)).toHaveCount(0);
    await expect(client.getByText("Las medidas se confirman en la visita.")).toBeVisible();
  });

  test("the paper is the contractor's, and the way to accept is always at hand", { tag: "@mobile" }, async ({ client, request, isMobile }) => {
    const q = await sent(request);
    // Low enough for the button to start off screen on desktop too.
    if (!isMobile) await client.setViewportSize({ width: 1280, height: 600 });
    await client.goto(`/pagar/${q.id}`);
    const paper = client.getByRole("region", { name: /^Su cotización de / });
    const name = paper.getByText("Impermeabilizaciones Valenzuela", { exact: true });
    await expect(name).toBeInViewport();
    // A long word of the name fits on one line at any width instead of being cut in two.
    const { width, height } = client.viewportSize()!;
    for (const w of [320, 360, 390, width]) {
      await client.setViewportSize({ width: w, height });
      expect(await linesOfFirstWord(name), `name at ${w}px`).toBe(1);
    }
    // The number is held together with no-break spaces, which a regular expression does not match with a plain one.
    await expect(paper.getByText(/Tel\.\s\d/)).toBeVisible();
    // What the business commits to is read before accepting.
    await paper.getByRole("button", { name: "Garantía y forma de pago" }).click();
    await expect(paper.getByText(/meses en mano de obra/)).toBeVisible();

    const accept = client.getByRole("button", { name: "Acepto la cotización" });
    const shortcut = client.getByRole("button", { name: "Revisar y aceptar" });
    await expect(shortcut).toBeVisible();
    await shortcut.click();
    await expect(accept).toBeInViewport();
    await expect(accept).toBeFocused();
    await expect(shortcut).toBeHidden();
    // It leads to the button; it does not accept on its own.
    await expect(accept).toBeEnabled();
    expect((await getQuote(request, q.id)).status).toBe("sent");
  });

  test("the client accepts, sees where to deposit and the owner marks the deposit", { tag: "@smoke" }, async ({ page, client, request }) => {
    const q = await sent(request);
    const collectedBefore = (await listQuotes(request))
      .filter((x) => ["deposit_paid", "finished", "closed"].includes(x.status))
      .reduce((s, x) => s + (x.status === "closed" ? x.total : x.deposit), 0);
    await page.goto(`/cotizacion/${q.id}`);
    await expect(page.getByRole("button", { name: "Me dijo que sí" })).toBeVisible();

    await client.goto(`/pagar/${q.id}`);
    await client.getByRole("button", { name: "Acepto la cotización" }).click();
    const ready = client.getByRole("status").filter({ hasText: "Usted aceptó la cotización" });
    await expect(ready).toBeFocused();
    // What to pay goes before the breakdown, and is in sight without scrolling.
    await expect(client.getByText(mx2(q.deposit), { exact: true })).toBeInViewport();
    await expect(client.getByRole("button", { name: "Copiar CLABE" })).toBeInViewport();
    const top = async (l: ReturnType<typeof client.getByText>) => (await l.boundingBox())!.y;
    expect(await top(client.getByRole("button", { name: "Copiar CLABE" }))).toBeLessThan(
      await top(client.getByRole("region", { name: /^Su cotización de / }))
    );

    // The CLABE is read in groups and copied with all 18 digits together.
    await expect(client.getByText("032 180 00011835971 9")).toBeVisible();
    await expect(client.getByText("BBVA")).toBeVisible();
    // With no account holder entered, the account is in the business's name.
    await expect(client.getByText(/a nombre de/i)).toHaveText("BBVA, a nombre de Impermeabilizaciones Valenzuela");
    await client.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await client.getByRole("button", { name: "Copiar CLABE" }).click();
    await expect(client.getByText("CLABE copiada")).toBeVisible();
    expect(await client.evaluate(() => navigator.clipboard.readText())).toBe("032180000118359719");
    await client.getByRole("button", { name: "Copiar concepto" }).click();
    await expect(client.getByText("Concepto copiado")).toBeVisible();
    expect(await client.evaluate(() => navigator.clipboard.readText())).toBe(q.folio);

    const receipt = client.getByRole("link", { name: "Mandar mi comprobante" });
    const url = new URL((await receipt.getAttribute("href"))!);
    expect(url.pathname).toBe("/523336152048");
    expect(url.searchParams.get("text")).toContain(`ya deposité el anticipo de ${mx2(q.deposit)} de la cotización ${q.folio}`);
    await expectNoHorizontalOverflow(client);

    // On reload it stays accepted, without asking again.
    await client.reload();
    await expect(client.getByText("Usted aceptó la cotización")).toBeVisible();
    await expect(client.getByRole("button", { name: "Acepto la cotización" })).toHaveCount(0);

    // The owner's screen, which was still open, finds out when returning to it.
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expect(page.getByRole("main").getByText("Aceptada", { exact: true })).toBeVisible();
    await expect(page.getByText(/Tu cliente la aceptó desde su link el \d+ de \w+/)).toBeVisible();

    // Only the owner says whether the deposit arrived, and it is confirmed first because it is money.
    await page.getByRole("button", { name: "Ya recibí el anticipo" }).click();
    const notice = page.getByRole("alertdialog");
    await expect(notice).toContainText(`¿Ya recibiste ${mx2(q.deposit)}?`);
    await notice.getByRole("button", { name: "Sí, ya lo recibí" }).click();
    await expect(page.getByText("Anticipo cobrado")).toBeVisible();
    await expect(page.getByText("Anticipo recibido. Ponle fecha al trabajo.")).toBeVisible();
    await expectNoHorizontalOverflow(page);

    await expectStatus(request, q.id, "deposit_paid");
    const saved = await getQuote(request, q.id);
    expect(saved).toMatchObject({ status: "deposit_paid", acceptedByClient: true });
    expect(saved.paidAt).toBeTruthy();

    await client.reload();
    await expect(client.getByRole("status").filter({ hasText: "Anticipo recibido" })).toBeVisible();
    await expect(client.getByText("CLABE")).toHaveCount(0);

    await page.goto("/");
    await expect(page.getByRole("region", { name: "Resumen" })).toContainText(
      together("Cobrado", mx2(collectedBefore + q.deposit))
    );
  });

  test("a long business name without spaces does not widen the page or cover Acepto", async ({ client, request }) => {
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

  test("if it could not be saved, it says why and lets them try again", async ({ client, request, allowConsole }) => {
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

  test("if the business changed it meanwhile, the client is taken to the new version", async ({ client, request, allowConsole }) => {
    allowConsole.push(/status of 409/);
    const q = await sent(request);
    await client.goto(`/pagar/${q.id}`);
    expect((await request.patch(`/api/quotes/${q.id}`, { data: { deposit: { type: "percent", value: 30 } } })).ok()).toBe(true);
    await client.getByRole("button", { name: "Acepto la cotización" }).click();
    await client.getByRole("button", { name: "Ver la versión nueva" }).click();
    await expect(client.getByRole("heading", { name: "Anticipo del 30% para apartar la fecha" })).toBeVisible();
    // The new version has just loaded: the button is in sight before it answers.
    const accept = client.getByRole("button", { name: "Acepto la cotización" });
    await hydrated(accept);
    await accept.click();
    await expect(client.getByRole("status").filter({ hasText: "Usted aceptó la cotización" })).toBeVisible();
  });

  test("a draft shows everything but the accept button, until it is sent", { tag: "@mobile" }, async ({ client, request }) => {
    const q = await createQuote(request);
    const accept = client.getByRole("button", { name: /^(Acepto la cotización|Revisar y aceptar)$/ });
    await client.goto(`/pagar/${q.id}`);
    await expect(client.getByText("todavía está preparando esta cotización. Ábrala otra vez cuando le avise.")).toBeVisible();
    await expect(client.getByRole("heading", { name: "Anticipo del 50% para apartar la fecha" })).toBeVisible();
    await expect(client.getByRole("link", { name: "Descargar PDF" })).toBeVisible();
    await expect(client.getByRole("link", { name: "Tengo una duda" })).toBeVisible();
    await expect(accept).toHaveCount(0);
    await expectNoHorizontalOverflow(client);

    expect((await request.patch(`/api/quotes/${q.id}`, { data: { status: "sent" } })).ok()).toBe(true);
    await client.reload();
    await expect(accept.first()).toBeVisible();
  });

  test("a lost or expired quote can no longer be accepted", async ({ client, request, allowConsole }) => {
    allowConsole.push(/status of 400/);
    const overdue = await sent(request);
    await age(overdue.id, 40);
    for (const id of [ID.perdida, overdue.id]) {
      await client.goto(`/pagar/${id}`);
      await expect(client.getByRole("status").filter({ hasText: "Esta cotización ya no está vigente" })).toBeVisible();
      await expect(client.getByRole("button", { name: "Acepto la cotización" })).toHaveCount(0);
      await expect(client.getByRole("link", { name: "Escribirle por WhatsApp" })).toBeVisible();
      // The rule is on the server, not just on the screen.
      expect((await client.request.post(`/api/pagar/${id}/aceptar`)).status(), id).toBe(400);
    }
    expect((await getQuote(request, overdue.id)).status).toBe("sent");
    await expectNoHorizontalOverflow(client);
  });

  test("the business sees the expired one, renews it and the client can now accept it", async ({ page, client, request }) => {
    const q = await sent(request);
    await age(q.id, 40);

    await page.goto("/");
    await expect(page.getByTestId("quotes").locator(`[data-id="${q.id}"]`)).toContainText("Vencida");

    await page.goto(`/cotizacion/${q.id}`);
    await expect(page.getByText("Ya venció y tu cliente no la puede aceptar.", { exact: false })).toBeVisible();
    await expect(page.getByText("Mandar seguimiento")).toHaveCount(0);
    await page.getByRole("button", { name: "Renovar vigencia" }).click();
    await expect(page.getByText("Mandar seguimiento")).toBeVisible();
    await expect(page.getByText("Vencida")).toHaveCount(0);

    await client.goto(`/pagar/${q.id}`);
    await expect(client.getByRole("button", { name: "Acepto la cotización" })).toBeVisible();
  });

  test("on the narrowest phones the action bar keeps the words of its buttons", { tag: "@mobile" }, async ({ page, request }) => {
    const q = await sent(request);
    await age(q.id, 40);
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto(`/cotizacion/${q.id}`);
    // The visible text, not only the name: the icon is what gives way.
    const renew = page.getByRole("button", { name: "Renovar vigencia" });
    await expect(renew.getByText("Renovar vigencia")).toBeVisible();
    await expect(renew.locator("svg").first()).toBeHidden();
    await expect(page.getByRole("button", { name: "Me dijo que sí" })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await renew.click();
    await expect(page.getByRole("link", { name: /Mandar seguimiento/ }).getByText("Mandar seguimiento")).toBeVisible();
    await expectNoHorizontalOverflow(page);
  });

  test("already paid, it says it was received and asks for nothing", async ({ client }) => {
    await client.goto(`/pagar/${ID.pagada}`);
    await expect(client.getByRole("heading", { level: 1, name: /^Su cotización de impermeabilización/ })).toBeVisible();
    await expect(client.getByRole("status").filter({ hasText: "Anticipo recibido" })).toBeVisible();
    await expect(client.getByText("Saldo al terminar el trabajo").first()).toBeVisible();
    await expect(client.getByRole("button", { name: "Acepto la cotización" })).toHaveCount(0);
  });

  test("opening the link changes what the owner sees; the owner's own visits do not", { tag: "@smoke" }, async ({ page, client, request }) => {
    const q = await sent(request);
    const row = page.getByTestId("quotes").locator(`[data-id="${q.id}"]`);
    await page.goto("/");
    await expect(row).toContainText("No la ha abierto");

    // The owner looks at it: with their session it does not count.
    const own = page.waitForResponse((r) => r.url().endsWith("/visita"));
    await page.goto(`/pagar/${q.id}`);
    expect((await own).status()).toBe(204);
    expect((await getQuote(request, q.id)).views).toEqual({ count: 0 });

    // "Vista del cliente" is not reported even without a session (the app installed on an iPhone), and leaves a clean link.
    let reported = 0;
    client.on("request", (r) => void (r.url().endsWith("/visita") && reported++));
    await client.goto(`/pagar/${q.id}?vista=negocio`);
    await expect(client).toHaveURL(`http://localhost:${PORT}/pagar/${q.id}`);
    await client.waitForTimeout(2500);
    expect(reported).toBe(0);

    // The client opens it, and reloads.
    for (const open of [() => client.goto(`/pagar/${q.id}`), () => client.reload()]) {
      const visit = client.waitForResponse((r) => r.url().endsWith("/visita"));
      await open();
      expect((await visit).status()).toBe(204);
    }
    expect((await getQuote(request, q.id)).views).toMatchObject({ count: 1 });

    await page.goto("/");
    await expect(row).toContainText(/La abrió hoy \d{2}:\d{2}/);
    await page.goto(`/cotizacion/${q.id}`);
    await expect(page.getByText(/^La abrió hoy \d{2}:\d{2}$/)).toBeVisible();
    await expectNoHorizontalOverflow(page);
  });

  test("without signal the visit waits and is counted when it returns", async ({ client, request, allowConsole }) => {
    allowConsole.push(/ERR_INTERNET_DISCONNECTED/);
    const q = await sent(request);
    await client.goto(`/pagar/${q.id}`);
    await client.context().setOffline(true);
    await client.waitForTimeout(2500);
    expect((await getQuote(request, q.id)).views).toEqual({ count: 0 });
    await client.context().setOffline(false);
    await expect.poll(async () => (await getQuote(request, q.id)).views?.count).toBe(1);
  });

  test("follow-up says to call whoever keeps opening it and to resend it to whoever has not", { tag: "@mobile" }, async ({ page, request }) => {
    const [hot, cold] = [await sent(request), await sent(request)];
    // Only what waits for an answer: the seed's accepted quote would go first.
    await changeFromElsewhere(ID.aceptada, "lost");
    await expireFollowUp(cold.id);
    await expireFollowUp(hot.id);
    await setViews(hot.id, 3, 1);
    await setViews(cold.id, 0);

    await page.goto("/");
    const section = page.getByTestId("today");
    const first = section.getByRole("listitem").first();
    await expect(first).toContainText("La abrió 3 veces y no acepta: llámale.");
    await expect(first.getByRole("link", { name: /^Llamarle a / })).toHaveAttribute("href", /^tel:\+52\d{10}$/);
    await expect(first.getByRole("link", { name: new RegExp(`^Ver cotización ${hot.folio}`) })).toBeVisible();

    const second = section.getByRole("listitem").filter({ hasText: cold.folio });
    await second.getByRole("button", { expanded: false }).click();
    await expect(second).toContainText("No la ha abierto: reenvíale el link.");
    const resend = second.getByRole("link", { name: /^Reenviar link a / });
    await expect(resend).toHaveAttribute("href", new RegExp(`localhost%3A${PORT}`));
    expect(new URL((await resend.getAttribute("href"))!).searchParams.get("text")).toContain("por si no le llegó");
    await expectNoHorizontalOverflow(page);

    await page.goto(`/cotizacion/${hot.id}`);
    await expect(page.getByRole("link", { name: "Llamarle" })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await page.goto(`/cotizacion/${cold.id}`);
    await expect(page.getByRole("link", { name: "Reenviar link por WhatsApp" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Reenviar por WhatsApp" })).toHaveCount(0);
  });

  test("downloads the PDF without an account and the link preview talks about its quote", async ({ client, request }) => {
    const q = await getQuote(request, ID.aceptada);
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
