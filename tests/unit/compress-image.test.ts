import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  MAX_SIDE,
  compressImage,
  compressImages,
  fitWithin,
  jpegName,
} from "@/lib/client/compress-image";

describe("fitWithin", () => {
  it("reduce el lado mayor a 1568 conservando la proporción", () => {
    expect(fitWithin(4000, 3000)).toEqual({ width: 1568, height: 1176, scaled: true });
    expect(fitWithin(3000, 4000)).toEqual({ width: 1176, height: 1568, scaled: true });
  });

  it("no agranda ni toca imágenes que ya caben", () => {
    expect(fitWithin(1200, 800)).toEqual({ width: 1200, height: 800, scaled: false });
    expect(fitWithin(MAX_SIDE, 10)).toEqual({ width: MAX_SIDE, height: 10, scaled: false });
  });

  it("respeta un tope distinto y nunca baja de 1 px", () => {
    expect(fitWithin(2000, 1000, 1000)).toEqual({ width: 1000, height: 500, scaled: true });
    expect(fitWithin(100000, 10, 1000).height).toBe(1);
  });

  it("deja pasar dimensiones inválidas sin dividir entre cero", () => {
    expect(fitWithin(0, 0)).toEqual({ width: 0, height: 0, scaled: false });
    expect(fitWithin(NaN, 5).scaled).toBe(false);
  });
});

describe("jpegName", () => {
  it("cambia la extensión a .jpg", () => {
    expect(jpegName("IMG_0001.HEIC")).toBe("IMG_0001.jpg");
    expect(jpegName("foto.final.png")).toBe("foto.final.jpg");
    expect(jpegName("sin-extension")).toBe("sin-extension.jpg");
    expect(jpegName("")).toBe("foto.jpg");
  });
});

/* ---- compressImage con un "navegador" simulado ---- */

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
  it("reduce una foto grande a JPEG de 1568 px y la renombra", async () => {
    const out = await compressImage(fakeFile(8_000_000, "image/heic", "IMG_1.HEIC"));
    expect(out?.type).toBe("image/jpeg");
    expect(out?.name).toBe("IMG_1.jpg");
    expect(out?.size).toBe(400_000);
    expect(drawn).toEqual({ w: 1568, h: 1176 });
    expect(out?.lastModified).toBe(123);
  });

  it("pide la orientación EXIF y libera el bitmap", async () => {
    await compressImage(fakeFile(5_000_000));
    expect(bitmapOptions[0]).toEqual({ imageOrientation: "from-image" });
    expect(closed).toBe(1);
  });

  it("reintenta sin opciones si el navegador no entiende imageOrientation", async () => {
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

  it("devuelve la original si ya es chica y cabe", async () => {
    dims = { width: 1000, height: 700 };
    const file = fakeFile(200_000);
    expect(await compressImage(file)).toBe(file);
  });

  it("devuelve la original si recomprimir sin reducir no ahorra nada", async () => {
    dims = { width: 1500, height: 1000 };
    encodedBytes = 900_000;
    const file = fakeFile(800_000);
    expect(await compressImage(file)).toBe(file);
  });

  it("siempre reduce si hay que bajar la resolución, aunque pese parecido", async () => {
    encodedBytes = 900_000;
    const out = await compressImage(fakeFile(800_000));
    expect(out?.size).toBe(900_000);
    expect(drawn).toEqual({ w: 1568, h: 1176 });
  });

  it("no toca archivos que no son imagen ni GIF", async () => {
    const pdf = fakeFile(10, "application/pdf", "a.pdf");
    const gif = fakeFile(9_000_000, "image/gif", "a.gif");
    expect(await compressImage(pdf)).toBe(pdf);
    expect(await compressImage(gif)).toBe(gif);
  });

  it("devuelve null si no se puede decodificar (archivo renombrado, HEIC sin soporte)", async () => {
    vi.stubGlobal("createImageBitmap", async () => {
      throw new DOMException("no se puede decodificar", "InvalidStateError");
    });
    vi.stubGlobal(
      "Image",
      class {
        set src(_v: string) {}
        decode() {
          return Promise.reject(new Error("no decodifica"));
        }
      }
    );
    vi.stubGlobal("URL", { createObjectURL: () => "blob:x", revokeObjectURL: () => {} });
    expect(await compressImage(fakeFile(6_000_000, "image/heic", "a.heic"))).toBeNull();
    expect(await compressImage(fakeFile(20, "image/png", "falso.png"))).toBeNull();
    expect(await compressImage(fakeFile(20, "image/gif", "falso.gif"))).toBeNull();
  });

  it("devuelve la original si el navegador no produce JPEG", async () => {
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
  it("conserva el orden y limita la concurrencia", async () => {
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

  it("acepta una lista vacía", async () => {
    expect(await compressImages([])).toEqual([]);
  });
});
