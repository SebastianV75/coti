import { PDFArray, PDFDocument, PDFRawStream, decodePDFRawStream, type PDFRef } from "pdf-lib";

export type PageContent = { text: string; positions: { x: number; y: number }[] };

/** Content of each page: the drawn text and the (x, y) position of each fragment. */
export async function pagesContent(bytes: Uint8Array): Promise<PageContent[]> {
  const doc = await PDFDocument.load(bytes);
  return doc.getPages().map((page) => {
    const contents = page.node.Contents();
    const refs = contents instanceof PDFArray ? contents.asArray() : [contents];
    const raw = refs
      .map((ref) => {
        const stream = doc.context.lookup(ref as PDFRef);
        return stream instanceof PDFRawStream
          ? Buffer.from(decodePDFRawStream(stream).decode()).toString("latin1")
          : "";
      })
      .join("\n");
    const positions = [...raw.matchAll(/1 0 0 1 (-?[\d.]+) (-?[\d.]+) Tm/g)].map((m) => ({ x: Number(m[1]), y: Number(m[2]) }));
    // pdf-lib writes each text as <hex> Tj: it is decoded to latin1 so it can be searched.
    const text = [...raw.matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g)]
      .map((m) => Buffer.from(m[1], "hex").toString("latin1"))
      .join("\n");
    return { text, positions };
  });
}
