import { waPhone } from "../lib/whatsapp";
import { ID, SEED } from "./seed";
import { PORT, createQuote, dismissToasts, expect, expectStatus, expectNoHorizontalOverflow, getQuote, linesOfFirstWord, mx2, openMoreActions, test, together } from "./base";

const sent = SEED.find((q) => q.id === ID.enviada)!;
const draft = SEED.find((q) => q.id === ID.borrador)!;

test.describe("Quote (/cotizacion/[id])", () => {
  test("shows folio, line items, subtotal, IVA, total and deposit", { tag: "@smoke" }, async ({ page }) => {
    await page.goto(`/cotizacion/${sent.id}`);

    await expect(page.getByRole("heading", { level: 1, name: /Roberto Salas/ })).toBeVisible();
    await expect(page.getByRole("main").getByText("Enviada", { exact: true }).first()).toBeVisible();

    const doc = page.getByRole("region", { name: "Documento de la cotización" });
    // The paper starts with the contractor's name, like the one the client receives, and not with Coti's logo.
    const name = doc.getByText("Impermeabilizaciones Valenzuela", { exact: true });
    await expect(name).toBeVisible();
    const size = page.viewportSize()!;
    for (const width of [320, 360, 390, 640, size.width]) {
      await page.setViewportSize({ ...size, width });
      expect(await linesOfFirstWord(name), `name at ${width}px`).toBe(1);
    }
    await expect(doc.getByRole("img", { name: "Coti" })).toHaveCount(0);
    await expect(doc).toContainText(sent.folio);
    await expect(doc).toContainText(sent.client.address);
    for (const it of sent.items) {
      await expect(doc).toContainText(it.description);
      await expect(doc).toContainText(mx2(it.total));
    }
    await expect(doc.getByText("Subtotal").locator("..")).toContainText(mx2(sent.subtotal));
    await expect(doc.getByText("IVA 16%").locator("..")).toContainText(mx2(sent.iva));
    await expect(doc.getByText("Total", { exact: true }).locator("..")).toContainText(mx2(sent.total));
    await expect(doc).toContainText(`Anticipo del 50% · ${mx2(sent.deposit)}`);

    // Actions panel: total and deposit in view.
    const total = page.getByText("Total con IVA").locator("..");
    await expect(total).toContainText(mx2(sent.total));
    await expect(total).toContainText(mx2(sent.deposit));

    // The seed arithmetic is the same the page must show.
    expect(sent.subtotal + sent.iva).toBeCloseTo(sent.total, 2);
    expect(sent.total / 2).toBeCloseTo(sent.deposit, 2);
    await expectNoHorizontalOverflow(page);
  });

  test("each line item shows where its quantity came from, without clutter", async ({ page }) => {
    await page.goto(`/cotizacion/${sent.id}`);
    const doc = page.getByRole("region", { name: "Documento de la cotización" });
    const painting = doc.getByRole("listitem").filter({ hasText: "Pintura vinílica interior" });
    await expect(painting).toContainText("14 × 15 = 210 m² · de la foto");
    const patching = doc.getByRole("listitem").filter({ hasText: "Resane y plastecido" });
    await expect(patching).toContainText("estimado, confirmar en la visita");

    // Line items without a calculation carry no extra line.
    await page.goto(`/cotizacion/${draft.id}`);
    const wall = page.getByRole("region", { name: "Documento de la cotización" }).getByRole("listitem").filter({ hasText: "Muro de block" });
    await expect(wall).not.toContainText("de la nota");
    await expect(wall).not.toContainText("estimado");
    await expectNoHorizontalOverflow(page);
  });

  test("the PDF downloads: 200, application/pdf and starts with %PDF", { tag: "@smoke" }, async ({ page, request }) => {
    await page.goto(`/cotizacion/${sent.id}`);
    await openMoreActions(page);
    const viewPdf = page.getByRole("link", { name: "Ver PDF" });
    await expect(viewPdf).toHaveAttribute("href", `/api/quotes/${sent.id}/pdf`);
    await expect(viewPdf).toHaveAttribute("target", "_blank");

    const res = await request.get(`/api/quotes/${sent.id}/pdf`);
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toContain("application/pdf");
    expect(res.headers()["content-disposition"]).toContain(`${sent.folio}.pdf`);
    const body = await res.body();
    expect(body.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(body.length).toBeGreaterThan(1500);
    expect(body.subarray(-8).toString("latin1")).toContain("%%EOF");
  });

  test("WhatsApp link: a saved phone with 521 comes out as 52 + 10 digits, and the message has folio, link and amounts", async ({ page }) => {
    await page.goto(`/cotizacion/${sent.id}`);
    const wa = page.getByRole("link", { name: "Reenviar por WhatsApp" });
    // The origin is filled in on mount: we wait for the link to carry the test host.
    await expect(wa).toHaveAttribute("href", new RegExp(`localhost%3A${PORT}`));

    const url = new URL((await wa.getAttribute("href"))!);
    expect(url.origin + url.pathname).toBe(`https://wa.me/${waPhone(sent.client.phone)}`);
    const text = url.searchParams.get("text")!;
    expect(text).toContain(sent.message);
    expect(text).toContain(`Aquí está la cotización ${sent.folio}: http://localhost:${PORT}/pagar/${sent.id}`);
    expect(text).toContain(`Total ${mx2(sent.total)} · Anticipo ${mx2(sent.deposit)}`);
    await expect(wa).toHaveAttribute("target", "_blank");
  });

  test("the WhatsApp message can be reviewed before sending", async ({ page }) => {
    await page.goto(`/cotizacion/${draft.id}`);
    const wa = page.getByRole("link", { name: "Enviar por WhatsApp" });
    await expect(wa).toHaveAttribute("href", new RegExp(`localhost%3A${PORT}`));
    expect(new URL((await wa.getAttribute("href"))!).searchParams.get("text")).toContain(draft.folio);

    await page.getByText("Ver el mensaje de WhatsApp").click();
    await expect(page.getByText(`Total ${mx2(draft.total)} · Anticipo ${mx2(draft.deposit)}`)).toBeVisible();
  });

  test("statuses: draft → sent (WhatsApp) → accepted → deposit collected", { tag: "@smoke" }, async ({ page, request, externalHits }) => {
    const q = await createQuote(request);
    await page.goto(`/cotizacion/${q.id}`);
    const main = page.getByRole("main");
    await expect(main.getByText("Borrador", { exact: true })).toBeVisible();
    await expect(page.getByText("Mándasela al cliente por WhatsApp.")).toBeVisible();

    // Enviar por WhatsApp opens wa.me in another tab (answered locally here) and marks the quote as sent.
    const popup = page.waitForEvent("popup");
    await page.getByRole("link", { name: "Enviar por WhatsApp" }).click();
    await popup;
    expect(externalHits.some((u) => u.startsWith(`https://wa.me/${waPhone(q.client.phone)}?text=`))).toBe(true);

    await expect(main.getByText("Enviada", { exact: true })).toBeVisible();
    await openMoreActions(page);
    await expect(page.getByRole("link", { name: "Reenviar por WhatsApp" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expectStatus(request, q.id, "sent");

    await page.getByRole("button", { name: "Me dijo que sí" }).click();
    await expect(main.getByText("Aceptada", { exact: true })).toBeVisible();
    await expect(page.getByText("Pídele el anticipo y márcalo cuando llegue.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Pedir el anticipo por WhatsApp" })).toBeVisible();
    // The owner marked it, not the client.
    await expect(page.getByText(/Tu cliente la aceptó desde su link/)).toHaveCount(0);
    await expectStatus(request, q.id, "accepted");

    // The status persists on reload.
    await page.reload();
    await expect(main.getByText("Aceptada", { exact: true })).toBeVisible();

    // The deposit is confirmed: "Todavía no" leaves it unchanged.
    const received = page.getByRole("button", { name: "Ya recibí el anticipo" });
    await received.click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Todavía no" }).click();
    await expect(received).toBeFocused();
    expect((await getQuote(request, q.id)).status).toBe("accepted");
    await received.click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Sí, ya lo recibí" }).click();
    await expect(page.getByText("Anticipo cobrado")).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await expectStatus(request, q.id, "deposit_paid");
  });

  test("a yes marked by mistake is corrected, edited and accepted for real", { tag: "@mobile" }, async ({ page, client, context, request, allowConsole }) => {
    allowConsole.push(/ERR_INTERNET_DISCONNECTED/);
    const q = await createQuote(request);
    expect((await request.patch(`/api/quotes/${q.id}`, { data: { status: "sent" } })).ok()).toBe(true);
    await page.goto(`/cotizacion/${q.id}`);
    await page.getByRole("button", { name: "Me dijo que sí" }).click();
    await expect(page.getByRole("button", { name: "Editar cotización" })).toHaveCount(0);
    await expectStatus(request, q.id, "accepted");

    const correct = page.getByRole("button", { name: "Todavía no me dice que sí" });
    const notice = page.getByRole("alertdialog");
    await openMoreActions(page);
    await expectNoHorizontalOverflow(page);
    await correct.click();
    await context.setOffline(true);
    await notice.getByRole("button", { name: "Sí, corregir" }).click();
    await expect(page.getByText(/Sin conexión/).first()).toBeVisible();
    await expect(page.getByText("Pídele el anticipo y márcalo cuando llegue.")).toBeVisible();
    await context.setOffline(false);
    await openMoreActions(page);
    await correct.click();
    await notice.getByRole("button", { name: "Sí, corregir" }).click();
    await expect(page.getByRole("button", { name: "Me dijo que sí" })).toBeVisible();
    await expectStatus(request, q.id, "sent");

    await page.getByRole("button", { name: "Editar cotización" }).click();
    const editor = page.getByRole("form", { name: "Editar cotización" });
    await editor.getByLabel(/^Precio por m² de Impermeabilizante/).fill("180");
    await editor.getByRole("button", { name: "Guardar", exact: true }).click();
    await expect(editor).toHaveCount(0);
    // On phones the save toast rises over the parked cursor (pausing its timer) and covers "Historial": swipe it away.
    await dismissToasts(page);
    await page.getByRole("button", { name: "Historial" }).click();
    await expect(page.getByText("Corregiste: todavía no te decía que sí", { exact: true })).toBeVisible();

    // Now it is the client who says yes: that one is not the owner's to undo.
    await client.goto(`/pagar/${q.id}`);
    await client.getByRole("button", { name: "Acepto la cotización" }).click();
    await expectStatus(request, q.id, "accepted");
    await page.reload();
    await expect(page.getByText(/Tu cliente la aceptó desde su link/).first()).toBeVisible();
    await openMoreActions(page);
    await expect(page.getByRole("button", { name: "Marcar perdida" })).toBeVisible();
    await expect(correct).toHaveCount(0);
  });

  test("sent by WhatsApp but not saved: it says so and is marked without opening WhatsApp again", async ({ page, request, allowConsole }) => {
    allowConsole.push(/Failed to load resource/);
    const q = await createQuote(request);
    await page.goto(`/cotizacion/${q.id}`);
    await page.route(`**/api/quotes/${q.id}`, (route) => route.abort());
    const popup = page.waitForEvent("popup");
    await page.getByRole("link", { name: "Enviar por WhatsApp" }).click();
    await popup;
    await expect(page.getByText(/tu cliente no la puede aceptar/)).toBeVisible();
    await expect(page.getByRole("main").getByText("Borrador", { exact: true })).toBeVisible();

    await page.unroute(`**/api/quotes/${q.id}`);
    await page.getByRole("button", { name: "Marcar como enviada" }).click();
    await expectStatus(request, q.id, "sent");
    await expect(page.getByRole("main").getByText("Enviada", { exact: true })).toBeVisible();
  });

  test("before hydration there is no WhatsApp link to tap: it would carry the wrong address", async ({ request }) => {
    const html = await (await request.get(`/cotizacion/${draft.id}`)).text();
    expect(html).toContain("Enviar por WhatsApp");
    expect(html).not.toContain("https://wa.me/");
  });

  test("a draft can be deleted, with confirmation", async ({ page, request, allowConsole }) => {
    allowConsole.push(/status of 404/);
    const q = await createQuote(request);
    await page.goto(`/cotizacion/${q.id}`);
    await page.getByRole("button", { name: "Borrar", exact: true }).click();
    const notice = page.getByRole("alertdialog", { name: "¿Borrar esta cotización?" });
    await expect(notice).toContainText(q.folio);
    await notice.getByRole("button", { name: "No, conservarla" }).click();
    expect((await getQuote(request, q.id)).status).toBe("draft");

    await page.getByRole("button", { name: "Borrar", exact: true }).click();
    await notice.getByRole("button", { name: "Sí, borrar" }).click();
    // The notice shows as soon as the server deletes and lasts 4 s; reaching home can take longer, so look at it first.
    await expect(page.getByText(`Borraste la cotización ${q.folio}.`)).toBeVisible();
    await expect(page).toHaveURL(/\/$/);
    expect((await request.get(`/api/quotes/${q.id}`)).status()).toBe(404);
  });

  test("marking as lost asks for confirmation", async ({ page, request }) => {
    const q = await createQuote(request);
    expect((await request.patch(`/api/quotes/${q.id}`, { data: { status: "sent" } })).ok()).toBe(true);
    await page.goto(`/cotizacion/${q.id}`);
    const main = page.getByRole("main");

    // If the notice is cancelled, nothing changes.
    await page.getByRole("button", { name: "Marcar perdida" }).click();
    const notice = page.getByRole("alertdialog", { name: "¿Marcar como perdida?" });
    await expect(notice).toContainText(q.client.name);
    await notice.getByRole("button", { name: "No, dejarla así" }).click();
    await expect(notice).toHaveCount(0);
    await expect(main.getByText("Enviada", { exact: true })).toBeVisible();
    expect((await getQuote(request, q.id)).status).toBe("sent");

    // Escape also cancels and returns focus to the button that opened the notice.
    const openButton = page.getByRole("button", { name: "Marcar perdida" });
    await openButton.click();
    await expect(notice).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(notice).toHaveCount(0);
    await expect(openButton).toBeFocused();
    expect((await getQuote(request, q.id)).status).toBe("sent");

    await openButton.click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Sí, marcar perdida" }).click();
    await expect(main.getByText("Perdida", { exact: true })).toBeVisible();
    await expect(page.getByText("Esta cotización no siguió adelante.")).toBeVisible();
    await expect(page.getByRole("link", { name: /WhatsApp/ })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Marcar perdida" })).toHaveCount(0);
    await expectStatus(request, q.id, "lost");

    // It can be undone: since it had already been sent, it goes back to sent.
    await page.getByRole("button", { name: "Reabrir cotización" }).click();
    await expect(main.getByText("Enviada", { exact: true })).toBeVisible();
    await expect(openButton).toBeVisible();
    await expectStatus(request, q.id, "sent");
  });

  test("reopening a lost quote that was never sent returns it to draft", async ({ page, request }) => {
    const q = await createQuote(request);
    expect((await request.patch(`/api/quotes/${q.id}`, { data: { status: "lost" } })).ok()).toBe(true);
    await page.goto(`/cotizacion/${q.id}`);
    await page.getByRole("button", { name: "Reabrir cotización" }).click();
    await expect(page.getByRole("main").getByText("Borrador", { exact: true })).toBeVisible();
    await expectStatus(request, q.id, "draft");
  });

  test("if the API rejects the status change it shows its message", async ({ page, request, allowConsole }) => {
    allowConsole.push(/status of 429/);
    const q = await createQuote(request);
    expect((await request.patch(`/api/quotes/${q.id}`, { data: { status: "sent" } })).ok()).toBe(true);
    await page.route(`**/api/quotes/${q.id}`, (route) =>
      route.request().method() === "PATCH"
        ? route.fulfill({
            status: 429,
            contentType: "application/json",
            body: JSON.stringify({ error: "Demasiadas solicitudes. Espera un momento." }),
          })
        : route.continue()
    );
    await page.goto(`/cotizacion/${q.id}`);
    await page.getByRole("button", { name: "Marcar perdida" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Sí, marcar perdida" }).click();
    await expect(page.getByText("No se pudo guardar el cambio")).toBeVisible();
    await expect(page.getByText("Demasiadas solicitudes. Espera un momento.")).toBeVisible();
    expect((await getQuote(request, q.id)).status).toBe("sent");
  });

  test("the paid quote offers neither sending nor collecting", async ({ page }) => {
    await page.goto(`/cotizacion/${ID.pagada}`);
    await expect(page.getByRole("main").getByText("Anticipo confirmado", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("Anticipo cobrado")).toBeVisible();
    await expect(page.getByRole("link", { name: /WhatsApp/ })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Ya recibí el anticipo" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Ver PDF" })).toBeVisible();
    // There is nothing left to collect: nor the client link.
    await expect(page.getByRole("button", { name: "Copiar link del cliente" })).toHaveCount(0);
  });

  test("the lost quote does not offer copying the client link either", async ({ page }) => {
    await page.goto(`/cotizacion/${ID.perdida}`);
    await expect(page.getByText("Esta cotización no siguió adelante.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Copiar link del cliente" })).toHaveCount(0);
  });

  test("formatted phone, balance and date with the same names as the PDF", async ({ page }) => {
    await page.goto(`/cotizacion/${sent.id}`);
    const doc = page.getByRole("region", { name: "Documento de la cotización" });
    await expect(doc).toContainText("Tel. 33 1677 2210");
    await expect(doc).toContainText(`Saldo al terminar el trabajo · ${mx2(sent.total - sent.deposit)}`);
    await expect(doc).not.toContainText("contra entrega");
  });

  test("copy the client link", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto(`/cotizacion/${draft.id}`);
    await expect(page.getByRole("link", { name: "Enviar por WhatsApp" })).toHaveAttribute("href", new RegExp(`localhost%3A${PORT}`));
    await page.getByRole("button", { name: "Copiar link del cliente" }).click();
    await expect(page.getByText("Link copiado", { exact: true }).first()).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`http://localhost:${PORT}/pagar/${draft.id}`);
  });

  test("on the phone, the system sheet shares the message; closing it changes nothing", { tag: "@mobile" }, async ({ page, request }, info) => {
    test.skip(info.project.name !== "mobile", "the system sheet is only offered on touch screens");
    // Chromium on Linux has no navigator.share: a stand-in that the person first closes and then uses.
    await page.addInitScript(() => {
      const w = window as unknown as { shareCalls: ShareData[]; closeSheet: boolean };
      w.shareCalls = [];
      w.closeSheet = true;
      navigator.share = async (data) => {
        w.shareCalls.push(data ?? {});
        if (w.closeSheet) throw new DOMException("Share canceled", "AbortError");
      };
    });
    const q = await createQuote(request);
    await page.goto(`/cotizacion/${q.id}`);
    await openMoreActions(page);
    await expect(page.getByRole("button", { name: "Copiar link del cliente" })).toHaveCount(0);
    const share = page.getByRole("button", { name: "Mandar por otra app" });

    await share.click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { shareCalls: unknown[] }).shareCalls.length)).toBe(1);
    await expect(page.locator("[data-sonner-toast]")).toHaveCount(0);
    await expect(page.getByText("Mándasela al cliente por WhatsApp.")).toBeVisible();
    expect((await getQuote(request, q.id)).status).toBe("draft");

    await page.evaluate(() => ((window as unknown as { closeSheet: boolean }).closeSheet = false));
    await share.click();
    await expect(page.getByText("Espera su respuesta o mándale un recordatorio.")).toBeVisible();
    await expectStatus(request, q.id, "sent");
    const data = await page.evaluate(() => (window as unknown as { shareCalls: ShareData[] }).shareCalls[1]);
    expect(data.text).toContain(`http://localhost:${PORT}/pagar/${q.id}`);
  });

  test("on a phone the ticket comes first, and the next step and the rest stay within reach", { tag: "@mobile" }, async ({ page, request, isMobile }) => {
    test.skip(!isMobile, "on desktop the actions go in a card next to the ticket");
    await page.goto(`/cotizacion/${sent.id}`);
    const bar = page.locator("[data-slot=action-bar]");
    const more = page.getByRole("button", { name: "Más acciones" });
    const size = page.viewportSize()!;
    for (const width of [320, 390, size.width]) {
      await page.setViewportSize({ width, height: 780 });
      await expect(page.getByText("Conceptos", { exact: true })).toBeInViewport();
      for (const button of [bar.getByRole("link", { name: "Mandar seguimiento" }), bar.getByRole("button", { name: "Me dijo que sí" }), more]) {
        await expect(button).toBeInViewport({ ratio: 1 });
        expect(await button.evaluate((b) => b.scrollWidth <= b.clientWidth && b.scrollHeight <= b.clientHeight), `whole label at ${width}px`).toBe(true);
      }
      await expectNoHorizontalOverflow(page);
    }

    // Each task of the sheet gives focus back to where it was opened from.
    await more.click();
    const deposit = page.getByRole("button", { name: "Cambiar anticipo" });
    await deposit.click();
    await expect(page.getByRole("dialog", { name: "Cambiar anticipo" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(deposit).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(more).toBeFocused();

    // What changes the quote closes the sheet: the result is on the page.
    const q = await createQuote(request);
    await page.goto(`/cotizacion/${q.id}`);
    await more.click();
    await deposit.click();
    await page.getByLabel("% del total").fill("30");
    await page.getByRole("button", { name: "Guardar" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(more).toBeFocused();
    await expect(page.getByRole("region", { name: "Documento de la cotización" })).toContainText("30%");
    // The bar does not cover the end of the page.
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const end = await page.getByRole("main").evaluate((m) => m.getBoundingClientRect().bottom);
    expect(end).toBeLessThanOrEqual((await bar.evaluate((b) => b.getBoundingClientRect().top)) + 1);
  });

  test("Más acciones stays open when a new total arrives, and editing refreshes before closing", { tag: "@mobile" }, async ({ page, request, isMobile }) => {
    test.skip(!isMobile, "“Más acciones” only exists on phones");
    const q = await createQuote(request);
    await page.goto(`/cotizacion/${q.id}`);

    // A refresh bringing a new total must not close "Más acciones" while the person is using it.
    await openMoreActions(page);
    const more = page.getByRole("dialog", { name: "Más acciones" });
    await expect(more.getByRole("button", { name: "Ajustar total" })).toBeVisible();
    expect((await request.patch(`/api/quotes/${q.id}`, { data: { discount: { type: "total", value: 18000 } } })).ok()).toBe(true);
    const refreshed = page.waitForResponse(
      (r) => r.url().includes(`/cotizacion/${q.id}`) && (Boolean(r.request().headers()["rsc"]) || r.url().includes("_rsc="))
    );
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await refreshed;
    // The new total committed inside the sheet without closing it.
    await expect(more.getByRole("button", { name: "Cambiar descuento" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(more).toHaveCount(0);

    // Saving from the editor waits for the refreshed quote, so opening "Más acciones" → "Ajustar total" right away uses the new total and version.
    await page.getByRole("button", { name: "Editar cotización" }).click();
    const editor = page.getByRole("form", { name: "Editar cotización" });
    await editor.getByLabel(/^Precio por m² de Impermeabilizante/).fill("180");

    let releaseRsc = () => {};
    const holdRsc = new Promise<void>((r) => (releaseRsc = r));
    let rscRequested = () => {};
    const gotRsc = new Promise<void>((r) => (rscRequested = r));
    await page.route(`**/cotizacion/${q.id}*`, async (route) => {
      const req = route.request();
      if (!req.headers()["rsc"] && !req.url().includes("_rsc=")) return route.continue();
      rscRequested();
      await holdRsc;
      await route.continue();
    });

    await editor.getByRole("button", { name: "Guardar", exact: true }).click();
    await gotRsc;
    await expect(editor).toBeVisible();
    releaseRsc();
    await expect(editor).toHaveCount(0);
    await page.unroute(`**/cotizacion/${q.id}*`);

    await openMoreActions(page);
    await page.getByRole("button", { name: "Ajustar total" }).click();
    const adjust = page.getByRole("dialog", { name: "Ajustar total" });
    await adjust.getByLabel("Lo que paga tu cliente, con IVA").fill("15000");
    await adjust.getByRole("button", { name: "Guardar" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Documento de la cotización" })).toContainText(together("Total", mx2(15000)));
    expect((await getQuote(request, q.id)).total).toBe(15000);
  });

  test("go back to the dashboard from the quote", async ({ page }) => {
    await page.goto(`/cotizacion/${sent.id}`);
    await page.getByRole("link", { name: /Todas las cotizaciones/ }).click();
    await expect(page).toHaveURL(/\/$/);
  });

  test("Coti asks for the missing name and phone and the WhatsApp comes out with a number", async ({ page, request }) => {
    // Note without name or phone: the agent leaves it in "faltantes".
    const q = await createQuote(request, "Pintar la sala de la casa, unos 30 metros");
    expect(q.client.name).toBe("");
    expect(q.client.phone).toBe("");

    await page.goto(`/cotizacion/${q.id}`);
    const doc = page.getByRole("region", { name: "Documento de la cotización" });
    // Name and phone are asked for by the card above: they are not repeated in "Por confirmar en la visita".
    expect(q.missing).toContainEqual(expect.stringMatching(/Falta el nombre del cliente/));
    await expect(doc).not.toContainText("Falta el nombre del cliente.");
    await expect(doc).not.toContainText("Falta el teléfono del cliente");
    // Without an address, the page says the same as the PDF.
    await expect(doc).toContainText("Dirección por confirmar");

    const card = page.getByRole("form", { name: /Coti necesita 2 datos para mandarla/ });
    await expect(card).toBeVisible();
    // Without a phone there is nobody to send it to: the button waits and says why.
    await expect(page.getByRole("link", { name: /WhatsApp/ })).toHaveCount(0);
    const noPhoneNumber = page.getByRole("button", { name: "Enviar por WhatsApp" });
    await expect(noPhoneNumber).toBeDisabled();
    await expect(noPhoneNumber).toHaveAccessibleDescription("Escribe el teléfono arriba para mandarla.");
    expect((await getQuote(request, q.id)).status).toBe("draft");
    const wa = page.getByRole("link", { name: "Enviar por WhatsApp" });

    // An incomplete phone is corrected before saving.
    await card.getByLabel("Nombre del cliente").fill("Marcela Torres");
    await card.getByLabel("Teléfono del cliente").fill("33 1234");
    await card.getByRole("button", { name: "Guardar datos" }).click();
    await expect(card.getByRole("alert")).toContainText("10 dígitos");
    await expect(card.getByLabel("Teléfono del cliente")).toHaveAttribute("aria-invalid", "true");
    expect((await getQuote(request, q.id)).client.phone).toBe("");
    await expectNoHorizontalOverflow(page);

    await card.getByLabel("Teléfono del cliente").fill("33 4455 6677");
    await card.getByRole("button", { name: "Guardar datos" }).click();

    await expect(page.getByText("Datos guardados")).toBeVisible();
    await expect(card).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 1, name: /Marcela Torres/ })).toBeVisible();
    await expect(doc).not.toContainText("Falta el nombre del cliente.");
    await expect(doc).not.toContainText("Falta el teléfono del cliente");

    // The WhatsApp link already carries the number with country code 52.
    await expect(wa).toHaveAttribute("href", /wa\.me\/523344556677/);
    expect(new URL((await wa.getAttribute("href"))!).pathname).toBe("/523344556677");

    const saved = await getQuote(request, q.id);
    expect(saved.client).toMatchObject({ name: "Marcela Torres", phone: "523344556677" });
    expect(saved.missing ?? []).not.toContainEqual(expect.stringMatching(/nombre del cliente|teléfono del cliente/));

    // With nothing left to ask, the card does not show up again.
    await page.reload();
    await expect(page.getByRole("form", { name: /Coti necesita/ })).toHaveCount(0);
  });

  test("if only the phone is missing, Coti asks only for that", async ({ page, request }) => {
    const q = await createQuote(request, "Pintar la sala para Marcela, unos 30 metros");
    expect(q.client.name).toBe("Marcela");
    await page.goto(`/cotizacion/${q.id}`);
    const card = page.getByRole("form", { name: /Coti necesita 1 dato para mandarla/ });
    await expect(card).toBeVisible();
    await expect(card.getByLabel("Nombre del cliente")).toHaveCount(0);
    await card.getByLabel("Teléfono del cliente").fill("3399887766");
    await card.getByRole("button", { name: "Guardar datos" }).click();
    await expect(card).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Enviar por WhatsApp" })).toHaveAttribute("href", /wa\.me\/523399887766/);
  });

  test("Coti asks for the missing quantity and the line item enters the quote", { tag: "@mobile" }, async ({ page, request }, info) => {
    // The note says "contactos" without how many: the agent leaves the quantity as missing and no line items.
    const q = await createQuote(request, "Cambiar contactos en la cocina para Mario Pérez, su cel 33 1234 5678");
    expect(q.items).toHaveLength(0);
    expect(q.missing).toContainEqual(expect.stringMatching(/^Falta la cantidad de "Salida nueva de contacto"/));

    await page.goto(`/cotizacion/${q.id}`);
    const card = page.getByRole("form", { name: /Coti necesita 1 dato para mandarla/ });
    const doc = page.getByRole("region", { name: "Documento de la cotización" });
    // The question is not repeated in "Por confirmar en la visita".
    await expect(doc).not.toContainText("Falta la cantidad de");
    if (info.project.name === "mobile") {
      // On a phone, what Coti asks goes before the document.
      const [above, below] = [await card.boundingBox(), await doc.boundingBox()];
      expect(above!.y).toBeLessThan(below!.y);
    }

    const quantity = card.getByLabel("¿Cuántos puntos de salida nueva de contacto?");
    await quantity.fill("0");
    await card.getByRole("button", { name: "Guardar datos" }).click();
    await expect(quantity).toHaveAttribute("aria-invalid", "true");
    expect((await getQuote(request, q.id)).items).toHaveLength(0);

    await quantity.fill("6");
    await card.getByRole("button", { name: "Guardar datos" }).click();
    await expect(page.getByText("Datos guardados")).toBeVisible();
    await expect(card).toHaveCount(0);
    const lineItem = doc.getByRole("listitem").filter({ hasText: "Salida nueva de contacto" });
    await expect(lineItem).toBeVisible();

    const saved = await getQuote(request, q.id);
    expect(saved.items).toHaveLength(1);
    expect(saved.items[0]).toMatchObject({ description: "Salida nueva de contacto", quantity: 6, unit: "punto" });
    expect(saved.total).toBeGreaterThan(0);
    expect(saved.missing ?? []).not.toContainEqual(expect.stringMatching(/Falta la cantidad|No encontré conceptos/));
  });

  test("if a quantity is not known yet, it is left empty and the rest is saved", async ({ page, request }) => {
    const q = await createQuote(request, "Cambiar contactos en la cocina, sin más datos");
    await page.goto(`/cotizacion/${q.id}`);
    const card = page.getByRole("form", { name: /Coti necesita \d+ datos? para mandarla/ });
    await expect(card.getByLabel("¿Cuántos puntos de salida nueva de contacto?")).toBeVisible();
    await card.getByLabel("Nombre del cliente").fill("Marcela Torres");
    await card.getByRole("button", { name: "Guardar datos" }).click();
    await expect(page.getByText("Datos guardados")).toBeVisible();
    // The quantity is still pending: the card asks for it again and no line item was made up.
    await expect(page.getByRole("form", { name: /Coti necesita/ }).getByLabel("¿Cuántos puntos de salida nueva de contacto?")).toBeVisible();
    const saved = await getQuote(request, q.id);
    expect(saved.client.name).toBe("Marcela Torres");
    expect(saved.items).toHaveLength(0);
  });

  test("sent: the main button sends the follow-up, not the quote again", async ({ page }) => {
    await page.goto(`/cotizacion/${sent.id}`);
    await expect(page.getByText("Espera su respuesta o mándale un recordatorio.")).toBeVisible();
    const followUp = page.getByRole("link", { name: "Mandar seguimiento" });
    await expect(followUp).toHaveAttribute("href", new RegExp(`localhost%3A${PORT}`));
    const url = new URL((await followUp.getAttribute("href"))!);
    expect(url.pathname).toBe(`/${waPhone(sent.client.phone)}`);
    const text = url.searchParams.get("text")!;
    expect(text).toContain(`Le escribo para saber si pudo revisar la cotización ${sent.folio}`);
    expect(text).toContain(`http://localhost:${PORT}/pagar/${sent.id}`);
    // Resend and mark accepted stay within reach.
    await expect(page.getByRole("link", { name: "Reenviar por WhatsApp" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Me dijo que sí" })).toBeVisible();
    // The message shown expanded is the same one that is sent.
    await page.getByText("Ver el mensaje de WhatsApp").click();
    await expect(page.getByText(/Le escribo para saber si pudo revisar/)).toBeVisible();
  });

  test("accepted: the main button asks for the deposit with the client link", async ({ page }) => {
    const accepted = SEED.find((q) => q.id === ID.aceptada)!;
    await page.goto(`/cotizacion/${accepted.id}`);
    const link = page.getByRole("link", { name: "Pedir el anticipo por WhatsApp" });
    await expect(link).toHaveAttribute("href", new RegExp(`localhost%3A${PORT}`));
    const text = new URL((await link.getAttribute("href"))!).searchParams.get("text")!;
    expect(text).toContain(`Gracias por aceptar la cotización ${accepted.folio}`);
    expect(text).toContain(`anticipo de ${mx2(accepted.deposit)}`);
    expect(text).toContain(`http://localhost:${PORT}/pagar/${accepted.id}`);
    await expect(page.getByRole("link", { name: "Vista del cliente" })).toHaveAttribute("href", `/pagar/${accepted.id}?vista=negocio`);
  });

  test("without concepts it cannot be sent: they are added first", async ({ page, request }) => {
    const q = await createQuote(request, "Cambiar contactos en la cocina para Mario Pérez, su cel 33 1234 5678");
    expect(q.items).toHaveLength(0);
    await page.goto(`/cotizacion/${q.id}`);
    await expect(page.getByText("Agrega los conceptos del trabajo para poder mandarla.")).toBeVisible();
    for (const name of [/WhatsApp/, "Ver PDF", "Vista del cliente"]) {
      await expect(page.getByRole("link", { name: name })).toHaveCount(0);
    }
    expect((await request.patch(`/api/quotes/${q.id}`, { data: { status: "sent" } })).status()).toBe(400);

    // The editor is already open: one is added and it can be sent.
    const editor = page.getByRole("form", { name: "Agrega los conceptos" });
    await editor.getByLabel("Agregar concepto").selectOption("ele-contacto");
    await editor.getByRole("button", { name: "Agregar", exact: true }).click();
    await editor.getByLabel("Salida nueva de contacto", { exact: true }).fill("3");
    await editor.getByRole("button", { name: "Guardar" }).click();
    await expect(page.getByRole("link", { name: "Enviar por WhatsApp" })).toBeVisible();
  });

  test("a quote with complete details does not show the card", async ({ page }) => {
    await page.goto(`/cotizacion/${draft.id}`);
    await expect(page.getByRole("link", { name: "Enviar por WhatsApp" })).toBeVisible();
    await expect(page.getByRole("form", { name: /Coti necesita/ })).toHaveCount(0);
  });

  test("change the deposit: percentage and fixed amount, and the client sees the new one", async ({ page, client, request }) => {
    const q = await createQuote(request);
    await page.goto(`/cotizacion/${q.id}`);
    // A sheet that traps focus: the keyboard opens on the amount, Escape closes it and focus returns.
    await page.getByRole("button", { name: "Cambiar anticipo" }).click();
    const sheet = page.getByRole("dialog", { name: "Cambiar anticipo" });
    await expect(sheet.getByLabel("% del total")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Cambiar anticipo" })).toBeFocused();

    await page.getByRole("button", { name: "Cambiar anticipo" }).click();
    const form = page.getByRole("form", { name: "Cambiar anticipo" });
    await form.getByLabel("% del total").fill("130");
    await form.getByRole("button", { name: "Guardar" }).click();
    await expect(form).toContainText("no puede pasar del 100%");

    await form.getByLabel("% del total").fill("30");
    await form.getByRole("button", { name: "Guardar" }).click();
    const doc = page.getByRole("region", { name: "Documento de la cotización" });
    const thirty = Math.round(q.total * 30) / 100;
    await expect(doc).toContainText(`Anticipo del 30% · ${mx2(thirty)}`);
    await expect(page.getByRole("button", { name: "Cambiar anticipo" })).toBeFocused();

    await page.getByRole("button", { name: "Cambiar anticipo" }).click();
    await form.getByLabel("Anticipo").selectOption("amount");
    await form.getByLabel("Pesos").fill("1,500");
    await expectNoHorizontalOverflow(page);
    await form.getByRole("button", { name: "Guardar" }).click();
    await expect(doc).toContainText(`Anticipo · ${mx2(1500)}`);

    await client.goto(`/pagar/${q.id}`);
    await expect(client.getByRole("heading", { name: "Anticipo para apartar la fecha" })).toBeVisible();
    await expect(client.getByText(mx2(1500), { exact: true })).toBeVisible();
  });
});
