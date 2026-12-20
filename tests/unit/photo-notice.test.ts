import { describe, expect, it } from "vitest";
import { photoNotice } from "@/components/new-quote/photo-notice";

describe("avisoFotos", () => {
  it("no avisa si entraron todas", () => {
    expect(photoNotice([], 0)).toBeNull();
  });

  it("dice cuántas no cupieron", () => {
    expect(photoNotice([], 1)).toBe("Solo caben 6 fotos; 1 no se añadió.");
    expect(photoNotice([], 2)).toBe("Solo caben 6 fotos; 2 no se añadieron.");
  });

  it("nombra el archivo que no es foto y cuenta si son varios", () => {
    expect(photoNotice(["falso.png"], 0)).toBe("“falso.png” no es una foto y no se agregó. Sube imágenes JPG o PNG.");
    expect(photoNotice(["a.pdf", "b.png"], 0)).toMatch(/^2 archivos no son fotos/);
  });

  it("junta los dos avisos", () => {
    expect(photoNotice(["a.pdf"], 2)).toMatch(/no es una foto.*Solo caben 6 fotos; 2 no/);
  });
});
