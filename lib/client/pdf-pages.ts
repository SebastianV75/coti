import { JPEG_QUALITY, MAX_SIDE } from "@/lib/client/compress-image";

/**
 * Turns the pages of a PDF into photos, on the person's own device. The server never opens the PDF: it receives
 * images, with the same validation, limits and AI spend as any photo.
 */

export const MAX_PDF_BYTES = 20 * 1024 * 1024;

export const isPdf = (file: File) => file.type === "application/pdf" || /\.pdf$/i.test(file.name);

/** Message that is ready to show. */
export class PdfError extends Error {}

async function loadPdfjs() {
  try {
    // ~500 kB that only whoever picks a PDF downloads. The legacy build also runs on older phones.
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url).toString();
    return pdfjs;
  } catch {
    throw new PdfError("No se pudo abrir el PDF. Revisa tu internet e inténtalo otra vez.");
  }
}

/** The first `max` pages as JPG, and how many pages the PDF has. Throws PdfError. */
export async function pdfPages(file: File, max: number, signal?: AbortSignal): Promise<{ photos: File[]; total: number }> {
  if (file.size > MAX_PDF_BYTES) throw new PdfError("El PDF pesa más de 20 MB. Manda una foto de las hojas con precios.");
  const pdfjs = await loadPdfjs();
  const task = pdfjs.getDocument({
    // eslint-disable-next-line no-restricted-syntax -- a phone without it cannot run pdf.js either: it is asked for a photo.
    data: new Uint8Array(await file.arrayBuffer()),
    // Scanners save pages as JPEG 2000, fax or JBIG2. Without these decoders the page comes out blank and with
    // no error. The JS version, because the CSP does not allow WebAssembly. next.config.ts copies them.
    wasmUrl: `${window.location.origin}/pdfjs/`,
    useWasm: false,
  });
  try {
    const doc = await task.promise;
    const photos: File[] = [];
    for (let n = 1; n <= Math.min(doc.numPages, max) && !signal?.aborted; n++) {
      const page = await doc.getPage(n);
      const size = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: MAX_SIDE / Math.max(size.width, size.height) });
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));
      await page.render({ canvas, viewport, background: "#fff" }).promise;
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY));
      // iOS keeps the memory of a canvas until it is emptied.
      canvas.width = canvas.height = 0;
      page.cleanup();
      if (!blob) throw new Error("the page could not be encoded");
      photos.push(new File([blob], `hoja-${n}.jpg`, { type: "image/jpeg" }));
    }
    return { photos, total: doc.numPages };
  } catch (err) {
    throw new PdfError(
      (err as Error)?.name === "PasswordException"
        ? "El PDF tiene contraseña. Manda una foto de las hojas con precios."
        : "No pude abrir el PDF. Manda una foto de las hojas con precios."
    );
  } finally {
    void task.destroy();
  }
}
