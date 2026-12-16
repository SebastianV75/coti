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

test.describe("Editar partidas (/cotizacion/[id])", () => {
  test("cambia una cantidad, quita una partida y agrega un concepto: total y PDF al día", async ({ page, request }) => {
    const quote = await createQuote(request);
    expect(quote.status).toBe("borrador");
    expect(quote.items.map((i) => i.descripcion)).toEqual([
      "Limpieza y preparación de superficie",
      "Impermeabilizante acrílico 5 años (3 capas)",
    ]);

    await page.goto(`/cotizacion/${quote.id}`);
    await page.getByRole("button", { name: "Editar partidas" }).click();
    const editor = page.getByRole("form", { name: "Editar partidas" });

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
    await expect(page.getByRole("form", { name: "Editar partidas" })).toHaveCount(0);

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
    await page.getByRole("button", { name: "Editar partidas" }).click();
    const editor = page.getByRole("form", { name: "Editar partidas" });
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
});
