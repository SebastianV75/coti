import AxeBuilder from "@axe-core/playwright";
import { PDFArray, PDFDocument, PDFRawStream, decodePDFRawStream, type PDFRef } from "pdf-lib";
import { createQuote, expect, expectInSight, expectNoHorizontalOverflow, getQuote, mx2, test } from "./base";
import { ID } from "./seed";

/** Text drawn in the PDF (pdf-lib writes each text as <hex> Tj). */
async function pdfText(bytes: Uint8Array): Promise<string> {
  const doc = await PDFDocument.load(bytes);
  return doc
    .getPages()
    .map((page) => {
      const contents = page.node.Contents();
      const refs = contents instanceof PDFArray ? contents.asArray() : [contents];
      const raw = refs
        .map((ref) => {
          const stream = doc.context.lookup(ref as PDFRef);
          return stream instanceof PDFRawStream ? Buffer.from(decodePDFRawStream(stream).decode()).toString("latin1") : "";
        })
        .join("\n");
      return [...raw.matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g)].map((m) => Buffer.from(m[1], "hex").toString("latin1")).join("\n");
    })
    .join("\n");
}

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
    await editor.getByRole("button", { name: "Cancelar" }).click();
    await expect(editor).toHaveCount(0);
    expect((await getQuote(request, quote.id)).total).toBe(quote.total);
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
    await page.getByLabel(/Nota escrita/).fill("Impermeabilizar la azotea de Laura, 78 metros");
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
