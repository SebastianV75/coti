import { PDFArray, PDFDocument, PDFRawStream, decodePDFRawStream, type PDFRef } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { buildQuotePdf } from "@/lib/pdf";
import { makeQuote } from "./helpers";

/** Texto dibujado en la primera página: se abre el PDF y se decodifica su flujo de contenido. */
async function pageText(bytes: Uint8Array): Promise<string> {
  const doc = await PDFDocument.load(bytes);
  const contents = doc.getPage(0).node.Contents();
  const refs = contents instanceof PDFArray ? contents.asArray() : [contents];
  const raw = refs
    .map((ref) => {
      const stream = doc.context.lookup(ref as PDFRef);
      return stream instanceof PDFRawStream
        ? Buffer.from(decodePDFRawStream(stream).decode()).toString("latin1")
        : "";
    })
    .join("\n");
  // pdf-lib escribe cada texto como <hex> Tj: se decodifica a latin1 para poder buscar.
  return raw.replace(/<([0-9A-Fa-f]+)>\s*Tj/g, (_, hex: string) => `(${Buffer.from(hex, "hex").toString("latin1")}) Tj`);
}

describe("buildQuotePdf", () => {
  it("genera un PDF válido que se puede volver a abrir", async () => {
    const bytes = await buildQuotePdf(makeQuote());
    expect(Buffer.from(bytes.slice(0, 5)).toString()).toBe("%PDF-");
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(1);
    const { width, height } = doc.getPage(0).getSize();
    expect(Math.round(width)).toBe(595);
    expect(Math.round(height)).toBe(842);
  });

  it("incluye el folio, el cliente y los montos", async () => {
    const bytes = await buildQuotePdf(makeQuote({ folio: "COT-2026-0777" }));
    const text = await pageText(bytes);
    expect(text).toContain("(COT-2026-0777)");
    expect(text).toContain("(Cliente Prueba)");
    expect(text).toContain("$4,408.00)");
    expect(text).toContain("$2,204.00)");
  });

  it("no se cae con emojis, saltos de línea ni caracteres fuera de WinAnsi", async () => {
    const q = makeQuote({
      cliente: { nombre: "Ana 😀 Ríos\nLópez", telefono: "", direccion: "" },
      trabajo: { oficio: "pintura", descripcion: "Pintura ✓ de “casa” → completa", areaM2: null, notas: "Línea 1\nLínea 2\tfin 🚀", cuando: "" },
    });
    const bytes = await buildQuotePdf(q);
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(1);
  });

  it("funciona sin conceptos ni notas", async () => {
    const bytes = await buildQuotePdf(makeQuote({ items: [], subtotal: 0, iva: 0, total: 0, anticipo: 0 }));
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1);
  });
});
