import { describe, expect, it } from "vitest";
import { photoNotice } from "@/components/new-quote/photo-notice";

describe("avisoFotos", () => {
  it("does not warn if all of them got in", () => {
    expect(photoNotice([], 0)).toBeNull();
  });

  it("says how many did not fit", () => {
    expect(photoNotice([], 1)).toBe("Solo caben 6 fotos; 1 no se añadió.");
    expect(photoNotice([], 2)).toBe("Solo caben 6 fotos; 2 no se añadieron.");
  });

  it("names the file that is not a photo and counts if there are several", () => {
    expect(photoNotice(["falso.png"], 0)).toBe("“falso.png” no es una foto y no se agregó. Sube imágenes JPG o PNG.");
    expect(photoNotice(["a.pdf", "b.png"], 0)).toMatch(/^2 archivos no son fotos/);
  });

  it("joins the two notices", () => {
    expect(photoNotice(["a.pdf"], 2)).toMatch(/no es una foto.*Solo caben 6 fotos; 2 no/);
  });
});
