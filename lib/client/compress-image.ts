/**
 * Compresses and downsizes photos in the browser before uploading them.
 *
 * A phone photo weighs 3-8 MB; over slow 4G that is what takes longest in the
 * whole flow. Claude downsizes on its own any image with a longer side over
 * 1568 px, so sending more resolution only spends data without adding detail.
 *
 * It only runs in the browser (it uses createImageBitmap and canvas). It never throws:
 * if the image cannot be decoded (renamed or damaged file, unsupported HEIC)
 * it returns null; if re-encoding fails, it returns the original file.
 */

/** Maximum longer side: the one Claude uses as a cap before resizing by itself. */
export const MAX_SIDE = 1568;
export const JPEG_QUALITY = 0.8;
/** A JPEG/WebP that is already small and within MAX_SIDE is not encoded again. */
export const SKIP_BELOW_BYTES = 350 * 1024;
/** How many photos are processed at once: decoding a 12 MP photo takes ~48 MB of RAM. */
export const CONCURRENCY = 2;

export type CompressOptions = {
  maxSide?: number;
  quality?: number;
};

/** Final size with the longer side limited to `maxSide`, without enlarging and not below 1 px. */
export function fitWithin(
  width: number,
  height: number,
  maxSide: number = MAX_SIDE
): { width: number; height: number; scaled: boolean } {
  const longest = Math.max(width, height);
  if (!(longest > maxSide) || !(width > 0) || !(height > 0)) return { width, height, scaled: false };
  const k = maxSide / longest;
  return {
    width: Math.max(1, Math.round(width * k)),
    height: Math.max(1, Math.round(height * k)),
    scaled: true,
  };
}

/** "IMG_0001.HEIC" → "IMG_0001.jpg". */
export function jpegName(name: string): string {
  const base = name.replace(/\.[^./\\]+$/, "") || "foto";
  return `${base}.jpg`;
}

type Decoded = { source: CanvasImageSource; width: number; height: number; release: () => void };

async function decode(file: File): Promise<Decoded> {
  try {
    // Current browsers apply the EXIF orientation; it is requested explicitly where it is understood.
    let bitmap: ImageBitmap;
    try {
      bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    } catch (err) {
      if (!(err instanceof TypeError)) throw err;
      bitmap = await createImageBitmap(file);
    }
    return { source: bitmap, width: bitmap.width, height: bitmap.height, release: () => bitmap.close() };
  } catch {
    // Last resort: <img>, which also respects the EXIF orientation.
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.decoding = "async";
      img.src = url;
      await img.decode();
      return {
        source: img,
        width: img.naturalWidth,
        height: img.naturalHeight,
        release: () => URL.revokeObjectURL(url),
      };
    } catch (err) {
      URL.revokeObjectURL(url);
      throw err;
    }
  }
}

async function encode(
  source: CanvasImageSource,
  width: number,
  height: number,
  quality: number
): Promise<Blob | null> {
  // OffscreenCanvas encodes off the main thread, where the interface keeps responding.
  if (typeof OffscreenCanvas !== "undefined") {
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.fillStyle = "#fff"; // a PNG with transparency must not end up black in JPEG
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(source, 0, 0, width, height);
      return canvas.convertToBlob({ type: "image/jpeg", quality });
    }
  }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(source, 0, 0, width, height);
  return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
}

/** Returns the photo downsized to JPEG, the original if there is no gain, or null if it is not a readable image. */
export async function compressImage(file: File, options: CompressOptions = {}): Promise<File | null> {
  const maxSide = options.maxSide ?? MAX_SIDE;
  const quality = options.quality ?? JPEG_QUALITY;
  // What does not claim to be an image is not touched.
  if (!file.type.startsWith("image/")) return file;

  let decoded: Decoded;
  try {
    decoded = await decode(file);
  } catch {
    return null;
  }
  try {
    // A GIF may be animated: it is checked that it opens, but it is not re-encoded.
    if (file.type === "image/gif") return file;
    const { width, height, scaled } = fitWithin(decoded.width, decoded.height, maxSide);
    const light = file.type === "image/jpeg" || file.type === "image/webp";
    if (!scaled && light && file.size <= SKIP_BELOW_BYTES) return file;

    const blob = await encode(decoded.source, width, height, quality);
    if (!blob || blob.type !== "image/jpeg") return file;
    // With no dimension reduction and no real savings: the original is kept.
    if (!scaled && blob.size >= file.size) return file;
    return new File([blob], jpegName(file.name), { type: "image/jpeg", lastModified: file.lastModified });
  } catch {
    return file;
  } finally {
    decoded.release();
  }
}

/** Compresses several photos keeping the order, with few at a time so as not to exhaust memory. */
export async function compressImages(
  files: File[],
  options: CompressOptions = {},
  concurrency: number = CONCURRENCY
): Promise<(File | null)[]> {
  const out = new Array<File | null>(files.length);
  let next = 0;
  const worker = async () => {
    while (next < files.length) {
      const i = next++;
      out[i] = await compressImage(files[i], options);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(concurrency, files.length)) }, worker));
  return out;
}
