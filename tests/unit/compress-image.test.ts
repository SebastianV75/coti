import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  MAX_SIDE,
  compressImage,
  compressImages,
  fitWithin,
  jpegName,
} from "@/lib/client/compress-image";

describe("fitWithin", () => {
  it("reduces the longer side to 1568 keeping the proportion", () => {
    expect(fitWithin(4000, 3000)).toEqual({ width: 1568, height: 1176, scaled: true });
    expect(fitWithin(3000, 4000)).toEqual({ width: 1176, height: 1568, scaled: true });
  });

  it("does not enlarge or touch images that already fit", () => {
    expect(fitWithin(1200, 800)).toEqual({ width: 1200, height: 800, scaled: false });
    expect(fitWithin(MAX_SIDE, 10)).toEqual({ width: MAX_SIDE, height: 10, scaled: false });
  });

  it("respects a different cap and never goes below 1 px", () => {
    expect(fitWithin(2000, 1000, 1000)).toEqual({ width: 1000, height: 500, scaled: true });
    expect(fitWithin(100000, 10, 1000).height).toBe(1);
  });

  it("lets invalid dimensions through without dividing by zero", () => {
    expect(fitWithin(0, 0)).toEqual({ width: 0, height: 0, scaled: false });
    expect(fitWithin(NaN, 5).scaled).toBe(false);
  });
});

describe("jpegName", () => {
  it("changes the extension to .jpg", () => {
    expect(jpegName("IMG_0001.HEIC")).toBe("IMG_0001.jpg");
    expect(jpegName("foto.final.png")).toBe("foto.final.jpg");
    expect(jpegName("sin-extension")).toBe("sin-extension.jpg");
    expect(jpegName("")).toBe("foto.jpg");
  });
});

/* ---- compressImage with a simulated "browser" ---- */

type Dims = { width: number; height: number };
let dims: Dims;
let encodedBytes: number;
let drawn: { w: number; h: number } | null;
let closed: number;
let bitmapOptions: unknown[];

function fakeFile(size: number, type = "image/jpeg", name = "foto.jpg"): File {
  return new File([new Uint8Array(size)], name, { type, lastModified: 123 });
}

beforeEach(() => {
  dims = { width: 4000, height: 3000 };
  encodedBytes = 400_000;
  drawn = null;
  closed = 0;
  bitmapOptions = [];
  vi.stubGlobal("createImageBitmap", async (_f: Blob, opts?: unknown) => {
    bitmapOptions.push(opts);
    return { ...dims, close: () => void closed++ };
  });
  vi.stubGlobal(
    "OffscreenCanvas",
    class {
      constructor(
        public width: number,
        public height: number
      ) {}
      getContext() {
        return {
          fillRect() {},
          drawImage: (_s: unknown, _x: number, _y: number, w: number, h: number) => {
            drawn = { w, h };
          },
        };
      }
      async convertToBlob({ type }: { type: string }) {
        return new Blob([new Uint8Array(encodedBytes)], { type });
      }
    }
  );
});

afterEach(() => vi.unstubAllGlobals());

describe("compressImage", () => {
  it("reduces a large photo to a 1568 px JPEG and renames it", async () => {
    const out = await compressImage(fakeFile(8_000_000, "image/heic", "IMG_1.HEIC"));
    expect(out?.type).toBe("image/jpeg");
    expect(out?.name).toBe("IMG_1.jpg");
    expect(out?.size).toBe(400_000);
    expect(drawn).toEqual({ w: 1568, h: 1176 });
    expect(out?.lastModified).toBe(123);
  });

  it("asks for the EXIF orientation and releases the bitmap", async () => {
    await compressImage(fakeFile(5_000_000));
    expect(bitmapOptions[0]).toEqual({ imageOrientation: "from-image" });
    expect(closed).toBe(1);
  });

  it("retries without options if the browser does not understand imageOrientation", async () => {
    let calls = 0;
    vi.stubGlobal("createImageBitmap", async (_f: Blob, opts?: unknown) => {
      calls++;
      if (opts) throw new TypeError("valor de enumeración inválido");
      return { ...dims, close: () => void closed++ };
    });
    const out = await compressImage(fakeFile(5_000_000));
    expect(calls).toBe(2);
    expect(out?.size).toBe(400_000);
  });

  it("returns the original if it is already small and fits", async () => {
    dims = { width: 1000, height: 700 };
    const file = fakeFile(200_000);
    expect(await compressImage(file)).toBe(file);
  });

  it("returns the original if recompressing without reducing saves nothing", async () => {
    dims = { width: 1500, height: 1000 };
    encodedBytes = 900_000;
    const file = fakeFile(800_000);
    expect(await compressImage(file)).toBe(file);
  });

  it("always reduces if the resolution has to go down, even if the size is similar", async () => {
    encodedBytes = 900_000;
    const out = await compressImage(fakeFile(800_000));
    expect(out?.size).toBe(900_000);
    expect(drawn).toEqual({ w: 1568, h: 1176 });
  });

  it("does not touch files that are not images, nor GIFs", async () => {
    const pdf = fakeFile(10, "application/pdf", "a.pdf");
    const gif = fakeFile(9_000_000, "image/gif", "a.gif");
    expect(await compressImage(pdf)).toBe(pdf);
    expect(await compressImage(gif)).toBe(gif);
  });

  it("returns null if it cannot be decoded (renamed file, HEIC without support)", async () => {
    vi.stubGlobal("createImageBitmap", async () => {
      throw new DOMException("no se puede decodificar", "InvalidStateError");
    });
    vi.stubGlobal(
      "Image",
      class {
        set src(_v: string) {}
        decode() {
          return Promise.reject(new Error("does not decode"));
        }
      }
    );
    vi.stubGlobal("URL", { createObjectURL: () => "blob:x", revokeObjectURL: () => {} });
    expect(await compressImage(fakeFile(6_000_000, "image/heic", "a.heic"))).toBeNull();
    expect(await compressImage(fakeFile(20, "image/png", "falso.png"))).toBeNull();
    expect(await compressImage(fakeFile(20, "image/gif", "falso.gif"))).toBeNull();
  });

  it("returns the original if the browser does not produce JPEG", async () => {
    vi.stubGlobal(
      "OffscreenCanvas",
      class {
        getContext() {
          return { fillRect() {}, drawImage() {} };
        }
        async convertToBlob() {
          return new Blob([new Uint8Array(10)], { type: "image/png" });
        }
      }
    );
    const file = fakeFile(5_000_000);
    expect(await compressImage(file)).toBe(file);
  });
});

describe("compressImages", () => {
  it("keeps the order and limits the concurrency", async () => {
    let active = 0;
    let peak = 0;
    vi.stubGlobal("createImageBitmap", async () => {
      active++;
      peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, 5));
      active--;
      return { ...dims, close() {} };
    });
    const files = [1, 2, 3, 4, 5].map((n) => fakeFile(5_000_000, "image/jpeg", `f${n}.jpg`));
    const out = await compressImages(files, {}, 2);
    expect(out.map((f) => f?.name)).toEqual(["f1.jpg", "f2.jpg", "f3.jpg", "f4.jpg", "f5.jpg"]);
    expect(peak).toBeLessThanOrEqual(2);
  });

  it("accepts an empty list", async () => {
    expect(await compressImages([])).toEqual([]);
  });
});
