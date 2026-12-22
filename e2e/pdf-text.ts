import { PDFArray, PDFDocument, PDFRawStream, decodePDFRawStream, type PDFRef } from "pdf-lib";

/** Text drawn in the PDF (pdf-lib writes each text as <hex> Tj). */
export async function pdfText(bytes: Uint8Array): Promise<string> {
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
