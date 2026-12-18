import AxeBuilder from "@axe-core/playwright";
import { PDFArray, PDFDocument, PDFRawStream, decodePDFRawStream, type PDFRef } from "pdf-lib";
import { createQuote, expect, expectNoHorizontalOverflow, getQuote, mx2, test } from "./base";

/** Texto dibujado en el PDF (pdf-lib escribe cada texto como <hex> Tj). */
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

test.describe("Editar cotización (/cotizacion/[id])", () => {
  test("cambia una cantidad, quita una partida y agrega un concepto: total y PDF al día", async ({ page, request }) => {
    const quote = await createQuote(request);
    expect(quote.status).toBe("borrador");
    expect(quote.items.map((i) => i.descripcion)).toEqual([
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
    const grietas = editor.getByLabel("Sellado de grietas y fisuras", { exact: true });
    await expect(grietas).toBeFocused();
    await grietas.fill("12");
    await expectNoHorizontalOverflow(page);
    await editor.getByRole("button", { name: "Guardar" }).click();

    // 80 × 210 + 12 × 180 = 18,960 + IVA 3,033.60 = 21,993.60; anticipo 10,996.80.
    const doc = page.getByRole("region", { name: "Documento de la cotización" });
    await expect(doc.getByText("Total", { exact: true }).locator("..")).toContainText(mx2(21993.6));
    await expect(doc.getByText("Subtotal").locator("..")).toContainText(mx2(18960));
    await expect(doc).toContainText(`Anticipo del 50% · ${mx2(10996.8)}`);
    await expect(doc).toContainText("Sellado de grietas y fisuras");
    await expect(doc).not.toContainText("Limpieza y preparación de superficie");
    await expect(page.getByRole("form", { name: "Editar cotización" })).toHaveCount(0);

    const saved = await getQuote(request, quote.id);
    expect(saved.items.map((i) => [i.descripcion, i.cantidad, i.total])).toEqual([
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

  test("el editor abierto es accesible y Cancelar no cambia nada", async ({ page, request }) => {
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

  test("corrige los datos del cliente y del trabajo, y el mensaje de WhatsApp queda al día", async ({ page, request }) => {
    const quote = await createQuote(request);
    await page.goto(`/cotizacion/${quote.id}#editar`);
    const editor = page.getByRole("form", { name: "Editar cotización" });
    await expect(page.getByRole("heading", { name: "Editar cotización" })).toBeFocused();
    // Mientras se edita no se puede mandar.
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
    for (const texto of ["Lorena Díaz", "Av. Juárez 10, Centro", "Sellado de la azotea", "El lunes", "Llevar escalera"]) {
      await expect(doc).toContainText(texto);
    }
    const href = (await page.getByRole("link", { name: "Enviar por WhatsApp" }).getAttribute("href"))!;
    expect(href).toContain("525598765432");
    const mensaje = new URL(href).searchParams.get("text")!;
    expect(mensaje).toContain("Hola Lorena");
    expect(mensaje).toContain("sellado de la azotea");

    const saved = await getQuote(request, quote.id);
    expect(saved.items).toEqual(quote.items);
    expect(saved.total).toBe(quote.total);
  });

  test("desde el ticket recién hecho, Editar cotización abre el editor", async ({ page }) => {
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

  test("en celular Guardar queda a la mano mientras se llena el formulario", async ({ page, request }, info) => {
    test.skip(info.project.name !== "celular", "La barra fija es solo del celular");
    const quote = await createQuote(request);
    await page.goto(`/cotizacion/${quote.id}#editar`);
    const editor = page.getByRole("form", { name: "Editar cotización" });
    // Arriba del formulario, Guardar ya se ve sin bajar hasta el final.
    await expect(page.getByRole("heading", { name: "Editar cotización" })).toBeFocused();
    await expect(editor.getByRole("button", { name: "Guardar" })).toBeInViewport();
    await editor.getByLabel("Dirección").scrollIntoViewIfNeeded();
    await expect(editor.getByRole("button", { name: "Guardar" })).toBeInViewport();
  });

  test("una cotización aceptada no se edita", async ({ page }) => {
    await page.goto("/cotizacion/e2e-aceptada#editar");
    await expect(page.getByRole("region", { name: "Documento de la cotización" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Editar cotización" })).toHaveCount(0);
    await expect(page.getByRole("form", { name: "Editar cotización" })).toHaveCount(0);
  });
});
