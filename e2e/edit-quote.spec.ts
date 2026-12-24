import AxeBuilder from "@axe-core/playwright";
import { createQuote, expect, expectInSight, expectNoHorizontalOverflow, getQuote, mx2, test } from "./base";
import { pdfText } from "./pdf-text";
import { ID } from "./seed";

test.describe("Edit quote (/cotizacion/[id])", () => {
  test("changes a quantity, removes a line item and adds a concept: total and PDF up to date", { tag: "@smoke" }, async ({ page, request }) => {
    const quote = await createQuote(request);
    expect(quote.status).toBe("draft");
    expect(quote.items.map((i) => i.description)).toEqual([
      "Limpieza y preparación de superficie",
      "Impermeabilizante acrílico 5 años (3 capas)",
    ]);

    await page.goto(`/cotizacion/${quote.id}`);
    await page.getByRole("button", { name: "Editar cotización" }).click();
    const editor = page.getByRole("form", { name: "Editar cotización" });

    await editor.getByLabel("Impermeabilizante acrílico 5 años (3 capas)", { exact: true }).fill("80");
    await editor.getByRole("button", { name: "Quitar Limpieza y preparación de superficie" }).click();
    await expect(editor.getByLabel("Limpieza y preparación de superficie", { exact: true })).toHaveCount(0);

    await editor.getByLabel("Agregar concepto").selectOption("imp-grietas");
    await editor.getByRole("button", { name: "Agregar", exact: true }).click();
    const cracks = editor.getByLabel("Sellado de grietas y fisuras", { exact: true });
    await expect(cracks).toBeFocused();
    await cracks.fill("12");
    // The new row is whole in view: focusing it while it opens does not scroll it out of its box.
    await expect(editor.getByRole("button", { name: "Quitar Sellado de grietas y fisuras" })).toBeInViewport();
    // The amounts follow what is typed, before saving.
    await expect(editor.getByRole("listitem").filter({ hasText: "Sellado de grietas y fisuras" })).toContainText(mx2(2160));
    await expect(editor.getByText("Total con IVA").locator("..")).toContainText(mx2(21993.6));
    await expectNoHorizontalOverflow(page);
    await editor.getByRole("button", { name: "Guardar" }).click();

    // 80 × 210 + 12 × 180 = 18,960 + IVA 3,033.60 = 21,993.60; deposit 10,996.80.
    const doc = page.getByRole("region", { name: "Documento de la cotización" });
    await expect(doc.getByText("Total", { exact: true }).locator("..")).toContainText(mx2(21993.6));
    await expect(doc.getByText("Subtotal").locator("..")).toContainText(mx2(18960));
    await expect(doc).toContainText(`Anticipo del 50% · ${mx2(10996.8)}`);
    await expect(doc).toContainText("Sellado de grietas y fisuras");
    await expect(doc).not.toContainText("Limpieza y preparación de superficie");
    await expect(page.getByRole("form", { name: "Editar cotización" })).toHaveCount(0);

    const saved = await getQuote(request, quote.id);
    expect(saved.items.map((i) => [i.description, i.quantity, i.total])).toEqual([
      ["Impermeabilizante acrílico 5 años (3 capas)", 80, 16800],
      ["Sellado de grietas y fisuras", 12, 2160],
    ]);

    const res = await request.get(`/api/quotes/${quote.id}/pdf`);
    expect(res.status()).toBe(200);
    const text = await pdfText(await res.body());
    expect(text).toContain("Sellado de grietas y fisuras");
    expect(text).toContain("$21,993.60");
    expect(text).not.toContain("Limpieza y preparaci");
  });

  test("the open editor is accessible and Cancelar changes nothing", async ({ page, request }) => {
    const quote = await createQuote(request);
    await page.goto(`/cotizacion/${quote.id}`);
    await page.getByRole("button", { name: "Editar cotización" }).click();
    const editor = page.getByRole("form", { name: "Editar cotización" });
    await expect(editor).toBeVisible();
    const { violations } = await new AxeBuilder({ page })
      .include("form")
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id)).toEqual([]);
    await editor.getByRole("button", { name: "Quitar Limpieza y preparación de superficie" }).click();
    // With changes it asks first; without them it closes right away.
    await editor.getByRole("button", { name: "Cancelar" }).click();
    const question = page.getByRole("alertdialog", { name: "¿Descartar tus cambios?" });
    await question.getByRole("button", { name: "Seguir editando" }).click();
    await expect(editor.getByLabel("Limpieza y preparación de superficie", { exact: true })).toHaveCount(0);
    await editor.getByRole("button", { name: "Cancelar" }).click();
    await question.getByRole("button", { name: "Descartar cambios" }).click();
    await expect(editor).toHaveCount(0);
    expect((await getQuote(request, quote.id)).total).toBe(quote.total);
    await page.getByRole("button", { name: "Editar cotización" }).click();
    await expect(editor.getByLabel("Limpieza y preparación de superficie", { exact: true })).toBeVisible();
    await editor.getByRole("button", { name: "Cancelar" }).click();
    await expect(editor).toHaveCount(0);
    // What was discarded does not come back.
    await page.reload();
    await page.waitForLoadState("networkidle");
    await expect(editor).toHaveCount(0);
  });

  test("what was left halfway is there on coming back, and once saved it does not return", { tag: "@mobile" }, async ({ page: first, context, request }) => {
    const waterproofing = "Impermeabilizante acrílico 5 años (3 capas)";
    const quote = await createQuote(request);
    let page = first;
    const editor = () => page.getByRole("form", { name: "Editar cotización" });
    await page.goto("/");
    await page.goto(`/cotizacion/${quote.id}`);
    await page.getByRole("button", { name: "Editar cotización" }).click();
    await editor().getByLabel(waterproofing, { exact: true }).fill("80");
    await editor().getByLabel("Nombre del cliente").fill("Lorena Díaz");

    await page.goBack();
    await expect(page.getByTestId("quotes")).toBeVisible();
    await page.goForward();
    await expect(editor().getByText("Cambios recuperados.")).toBeVisible();
    await expect(editor().getByLabel(waterproofing, { exact: true })).toHaveValue("80");
    await expect(editor().getByLabel("Nombre del cliente")).toHaveValue("Lorena Díaz");
    await editor().getByLabel("Dirección").fill("Calle Roble 12");

    // The phone closes the page: another one, in the same browser.
    await page.close();
    page = await context.newPage();
    await page.goto(`/cotizacion/${quote.id}`);
    await expect(editor().getByLabel("Dirección")).toHaveValue("Calle Roble 12");
    await expect(editor().getByLabel(waterproofing, { exact: true })).toHaveValue("80");
    await expectNoHorizontalOverflow(page);
    await editor().getByRole("button", { name: "Guardar" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Lorena Díaz" })).toBeVisible();
    expect((await getQuote(request, quote.id)).items[1].quantity).toBe(80);

    await page.reload();
    await page.waitForLoadState("networkidle");
    await expect(editor()).toHaveCount(0);
  });

  test("without signal, coming back to what was left halfway does not take the page away", { tag: "@mobile" }, async ({ page, context, request, allowConsole }) => {
    allowConsole.push(/ERR_INTERNET_DISCONNECTED|Failed to fetch RSC payload/);
    const quote = await createQuote(request);
    await page.goto("/");
    await page.getByTestId("quotes").locator(`a[href="/cotizacion/${quote.id}"]`).first().click();
    await page.getByRole("button", { name: "Editar cotización" }).click();
    const editor = page.getByRole("form", { name: "Editar cotización" });
    await editor.getByLabel("Nombre del cliente").fill("Lorena Díaz");
    await page.goBack();
    await expect(page.getByTestId("quotes")).toBeVisible();
    await page.waitForLoadState("networkidle");

    await context.setOffline(true);
    const asked = page.waitForEvent("requestfailed");
    await page.goForward();
    await expect(editor.getByLabel("Nombre del cliente")).toHaveValue("Lorena Díaz");
    await asked;
    await page.waitForTimeout(1500); // A page taken away by the browser error would show by now.
    await expect(editor.getByLabel("Nombre del cliente")).toHaveValue("Lorena Díaz");
    await context.setOffline(false);
  });

  test("what was left halfway does not replace what changed meanwhile", { tag: "@mobile" }, async ({ page, request }) => {
    const quote = await createQuote(request);
    await page.goto(`/cotizacion/${quote.id}`);
    await page.getByRole("button", { name: "Editar cotización" }).click();
    const editor = page.getByRole("form", { name: "Editar cotización" });
    await editor.getByLabel("Nombre del cliente").fill("Lorena Díaz");
    // On another device.
    expect((await request.patch(`/api/quotes/${quote.id}`, { data: { details: { client: { name: "Laura Ríos" } } } })).ok()).toBe(true);

    await page.reload();
    await expect(editor.getByLabel("Nombre del cliente")).toHaveValue("Lorena Díaz");
    const warning = editor.getByRole("alert");
    await expect(warning).toContainText("La cotización cambió después de que escribiste esto.");
    // On a phone it is in the bar stuck to the bottom; on a computer, next to Guardar at the end of the form.
    if (page.viewportSize()!.width < 640) await expectInSight(warning);
    await expect(editor.getByRole("button", { name: "Guardar" })).toBeDisabled();
    await editor.getByRole("button", { name: "Cancelar" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Descartar cambios" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Laura Ríos" })).toBeVisible();
    await page.getByRole("button", { name: "Editar cotización" }).click();
    await expect(editor.getByLabel("Nombre del cliente")).toHaveValue("Laura Ríos");
    expect((await getQuote(request, quote.id)).client.name).toBe("Laura Ríos");
  });

  test("on a phone that does not keep anything the editor works the same", async ({ page, request }) => {
    await page.addInitScript(() => {
      IDBFactory.prototype.open = () => {
        throw new DOMException("Private mode", "InvalidStateError");
      };
    });
    const quote = await createQuote(request);
    await page.goto(`/cotizacion/${quote.id}`);
    await page.getByRole("button", { name: "Editar cotización" }).click();
    const editor = page.getByRole("form", { name: "Editar cotización" });
    await editor.getByLabel("Nombre del cliente").fill("Lorena Díaz");
    await editor.getByRole("button", { name: "Guardar" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Lorena Díaz" })).toBeVisible();
  });

  test("fixes the client and job details, and the WhatsApp message is up to date", async ({ page, request }) => {
    const quote = await createQuote(request);
    await page.goto(`/cotizacion/${quote.id}#editar`);
    const editor = page.getByRole("form", { name: "Editar cotización" });
    await expect(page.getByRole("heading", { name: "Editar cotización" })).toBeFocused();
    // While editing it cannot be sent.
    await expect(page.getByRole("link", { name: /WhatsApp/ })).toHaveCount(0);

    await editor.getByLabel("Teléfono del cliente").fill("123");
    await editor.getByRole("button", { name: "Guardar" }).click();
    await expect(editor.getByText(/Escribe el teléfono a 10 dígitos/)).toBeVisible();
    await expect(editor.getByLabel("Teléfono del cliente")).toBeFocused();

    await editor.getByLabel("Nombre del cliente").fill("Lorena Díaz");
    await editor.getByLabel("Teléfono del cliente").fill("55 9876 5432");
    await editor.getByLabel("Dirección").fill("Av. Juárez 10, Centro");
    await editor.getByLabel("Qué trabajo es").fill("Sellado de la azotea");
    await editor.getByLabel("Cuándo empieza").fill("El lunes");
    await editor.getByLabel("Notas").fill("Llevar escalera");
    await expectNoHorizontalOverflow(page);
    await editor.getByRole("button", { name: "Guardar" }).click();

    await expect(page.getByRole("heading", { level: 1, name: "Lorena Díaz" })).toBeVisible();
    await expect(editor).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Editar cotización" })).toBeFocused();
    expect(new URL(page.url()).hash).toBe("");
    const doc = page.getByRole("region", { name: "Documento de la cotización" });
    for (const text of ["Lorena Díaz", "Av. Juárez 10, Centro", "Sellado de la azotea", "El lunes", "Llevar escalera"]) {
      await expect(doc).toContainText(text);
    }
    const href = (await page.getByRole("link", { name: "Enviar por WhatsApp" }).getAttribute("href"))!;
    expect(href).toContain("525598765432");
    const message = new URL(href).searchParams.get("text")!;
    expect(message).toContain("Hola Lorena");
    expect(message).toContain("sellado de la azotea");

    const saved = await getQuote(request, quote.id);
    expect(saved.items).toEqual(quote.items);
    expect(saved.total).toBe(quote.total);
  });

  test("from the just-made ticket, Editar cotización opens the editor", async ({ page }) => {
    await page.goto("/nueva");
    await page.getByLabel("O escríbelo").fill("Impermeabilizar la azotea de Laura, 78 metros");
    await page.getByRole("button", { name: "Generar cotización" }).click();
    await page.getByRole("link", { name: "Editar cotización" }).click();
    const editor = page.getByRole("form", { name: "Editar cotización" });
    await expect(page.getByRole("heading", { name: "Editar cotización" })).toBeFocused();
    await editor.getByLabel("Nombre del cliente").fill("Lorena Díaz");
    await editor.getByRole("button", { name: "Guardar" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Lorena Díaz" })).toBeVisible();
    await expect(editor).toHaveCount(0);
  });

  test("on a phone Guardar stays within reach while the form is filled in", { tag: "@mobile" }, async ({ page, request, allowConsole }, info) => {
    test.skip(info.project.name !== "mobile", "The fixed bar is phone-only");
    const quote = await createQuote(request);
    await page.goto(`/cotizacion/${quote.id}#editar`);
    const editor = page.getByRole("form", { name: "Editar cotización" });
    // Above the form, Guardar is already visible without scrolling to the end.
    await expect(page.getByRole("heading", { name: "Editar cotización" })).toBeFocused();
    await expect(editor.getByRole("button", { name: "Guardar" })).toBeInViewport();
    await editor.getByLabel("Dirección").scrollIntoViewIfNeeded();
    await expect(editor.getByRole("button", { name: "Guardar" })).toBeInViewport();

    // If it is not saved, the reason stays next to the button and what was written is still there.
    allowConsole.push(/ERR_FAILED/);
    await page.setViewportSize({ width: 360, height: 640 });
    await editor.getByLabel("Dirección").fill("Calle Roble 12");
    await page.route(`**/api/quotes/${quote.id}`, (route) => (route.request().method() === "PATCH" ? route.abort("failed") : route.continue()));
    await editor.getByRole("button", { name: "Guardar" }).click();
    await expectInSight(editor.getByRole("alert"));
    await expect(editor.getByRole("button", { name: "Guardar" })).toBeEnabled();
    await expect(editor.getByLabel("Dirección")).toHaveValue("Calle Roble 12");
  });

  test("an accepted quote is not edited", async ({ page }) => {
    await page.goto(`/cotizacion/${ID.aceptada}#editar`);
    await expect(page.getByRole("region", { name: "Documento de la cotización" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Editar cotización" })).toHaveCount(0);
    await expect(page.getByRole("form", { name: "Editar cotización" })).toHaveCount(0);
  });
});
