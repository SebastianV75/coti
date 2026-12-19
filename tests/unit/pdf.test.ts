import { PDFArray, PDFDocument, PDFRawStream, StandardFonts, decodePDFRawStream, type PDFRef } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { buildQuotePdf } from "@/lib/pdf";
import { NEGOCIO, makeQuote } from "./helpers";

type PageContent = { text: string; positions: { x: number; y: number }[] };

/** Contenido de cada página: el texto dibujado y la posición (x, y) de cada fragmento. */
async function pagesContent(bytes: Uint8Array): Promise<PageContent[]> {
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
    // pdf-lib escribe cada texto como <hex> Tj: se decodifica a latin1 para poder buscar.
    const text = [...raw.matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g)]
      .map((m) => Buffer.from(m[1], "hex").toString("latin1"))
      .join("\n");
    return { text, positions };
  });
}

const item = (descripcion: string, cantidad: number, precioUnitario: number) => ({
  descripcion,
  cantidad,
  unidad: "m²",
  precioUnitario,
  total: cantidad * precioUnitario,
});

describe("buildQuotePdf", () => {
  it("genera un PDF válido que se puede volver a abrir", async () => {
    const bytes = await buildQuotePdf(makeQuote(), { business: NEGOCIO });
    expect(Buffer.from(bytes.slice(0, 5)).toString()).toBe("%PDF-");
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(1);
    const { width, height } = doc.getPage(0).getSize();
    expect(Math.round(width)).toBe(595);
    expect(Math.round(height)).toBe(842);
  });

  it("incluye el folio, el cliente, los montos y el perfil del negocio", async () => {
    const [p1] = await pagesContent(await buildQuotePdf(makeQuote({ folio: "COT-2026-0777" }), { business: NEGOCIO }));
    expect(p1.text).toContain("COT-2026-0777");
    expect(p1.text).toContain("Cliente Prueba");
    expect(p1.text).toContain("$4,408.00");
    expect(p1.text).toContain("$2,204.00");
    expect(p1.text).toContain(NEGOCIO.nombre);
    expect(p1.text).toContain("Tel. " + NEGOCIO.telefono);
    expect(p1.text).toContain("Cuatro mil cuatrocientos ocho pesos 00/100 M.N.");
  });

  it("usa el perfil que se le pase y omite el RFC y el correo si no hay", async () => {
    const bytes = await buildQuotePdf(makeQuote(), {
      business: { ...NEGOCIO, nombre: "Pinturas Ríos", rfc: "RIOS800101AB1", correo: "hola@rios.mx", vigenciaDias: 30 },
    });
    const [p1] = await pagesContent(bytes);
    expect(p1.text).toContain("Pinturas R\xedos");
    expect(p1.text).toContain("RFC RIOS800101AB1");
    expect(p1.text).toContain("hola@rios.mx");
    expect(p1.text).toContain("30 d\xedas naturales");
    const [plain] = await pagesContent(await buildQuotePdf(makeQuote(), { business: NEGOCIO }));
    expect(plain.text).not.toContain("RFC");
  });

  it("usa las condiciones guardadas y el anticipo de la cotización, no los de hoy", async () => {
    const condiciones = { vigenciaDias: 7, condicionesPago: "Pago acordado.", garantia: "3 meses." };
    const [a] = await pagesContent(
      await buildQuotePdf(makeQuote({ condiciones, anticipo: 1322.4, anticipoRegla: { tipo: "porcentaje", valor: 30 } }), { business: NEGOCIO })
    );
    expect(a.text).toContain("7 d\xedas naturales");
    expect(a.text).toContain("Pago acordado.");
    expect(a.text).toContain("3 meses.");
    expect(a.text).not.toContain(NEGOCIO.garantia);
    expect(a.text).toContain("ARRANCAR \xb7 30%");
    const [b] = await pagesContent(
      await buildQuotePdf(makeQuote({ anticipo: 2000, anticipoRegla: { tipo: "monto", valor: 2000 } }), { business: NEGOCIO })
    );
    expect(b.text).toContain("$2,000.00");
    expect(b.text).not.toContain("ARRANCAR \xb7");
  });

  it("pone los metadatos del documento", async () => {
    const doc = await PDFDocument.load(await buildQuotePdf(makeQuote({ folio: "COT-2026-0555" }), { business: NEGOCIO }));
    expect(doc.getTitle()).toContain("COT-2026-0555");
    expect(doc.getAuthor()).toBe(NEGOCIO.nombre);
    expect(doc.getSubject()).toContain("Cliente Prueba");
    expect(doc.getCreator()).toBe("Coti");
  });

  it("arma el link para aceptar solo si se conoce la URL pública", async () => {
    const q = makeQuote({ id: "abc-123" });
    const [con] = await pagesContent(await buildQuotePdf(q, { business: NEGOCIO, baseUrl: "https://coti.example.com/" }));
    expect(con.text).toContain("https://coti.example.com/pagar/abc-123");
    const [sin] = await pagesContent(await buildQuotePdf(q, { business: NEGOCIO }));
    expect(sin.text).not.toContain("/pagar/");
    expect(sin.text).toContain("link para aceptarla por WhatsApp");
  });

  describe("paginación", () => {
    const items = Array.from({ length: 60 }, (_, i) =>
      item(i % 5 === 0 ? `Concepto ${i + 1} con una descripción larga que ocupa más de una línea dentro de la tabla de partidas` : `Concepto ${i + 1}`, i + 1, 10)
    );
    const q = makeQuote({ items, subtotal: 100000, iva: 16000, total: 116000, anticipo: 58000 });

    it("con 60 partidas usa varias páginas y ninguna partida se pierde", async () => {
      const bytes = await buildQuotePdf(q, { business: NEGOCIO });
      const pages = await pagesContent(bytes);
      expect(pages.length).toBeGreaterThan(1);
      const all = pages.map((p) => p.text).join("\n");
      for (const n of [1, 30, 60]) expect(all).toContain(`Concepto ${n}`);
      // Los totales aparecen una sola vez, en la última página.
      expect(pages[pages.length - 1].text).toContain("$116,000.00");
      expect(pages[0].text).not.toContain("$116,000.00");
    });

    it("no dibuja texto fuera de la hoja", async () => {
      const pages = await pagesContent(await buildQuotePdf(q, { business: NEGOCIO }));
      for (const p of pages) {
        expect(p.positions.length).toBeGreaterThan(0);
        for (const { x, y } of p.positions) {
          expect(x).toBeGreaterThanOrEqual(0);
          expect(x).toBeLessThanOrEqual(595.28);
          expect(y).toBeGreaterThanOrEqual(0);
          expect(y).toBeLessThanOrEqual(841.89);
        }
      }
    });

    it("repite el encabezado de la tabla y numera «Página X de Y» en todas las páginas", async () => {
      const pages = await pagesContent(await buildQuotePdf(q, { business: NEGOCIO }));
      pages.forEach((p, i) => {
        expect(p.text).toContain(`P\xe1gina ${i + 1} de ${pages.length}`);
      });
      // Las páginas que llevan partidas repiten los títulos de las columnas.
      const withRows = pages.filter((p) => /Concepto \d+/.test(p.text.replace(/CONCEPTO/g, "")));
      expect(withRows.length).toBeGreaterThan(1);
      for (const p of withRows) expect(p.text).toContain("PRECIO UNIT.");
    });
  });

  describe("total con letra en el documento", () => {
    it.each([
      [0, "Cero pesos 00/100 M.N."],
      [18560.5, "Dieciocho mil quinientos sesenta pesos 50/100 M.N."],
      [1000000, "Un mill\xf3n de pesos 00/100 M.N."],
    ])("%s", async (total, letra) => {
      const [p1] = await pagesContent(await buildQuotePdf(makeQuote({ total }), { business: NEGOCIO }));
      expect(p1.text).toContain(letra);
    });
  });

  describe("por confirmar en la visita", () => {
    it("aparece con los faltantes", async () => {
      const [p1] = await pagesContent(
        await buildQuotePdf(makeQuote({ faltantes: ["Confirmar la medida real de la azotea", "Revisar humedad en el muro"] }), { business: NEGOCIO })
      );
      expect(p1.text).toContain("POR CONFIRMAR EN LA VISITA");
      expect(p1.text).toContain("Confirmar la medida real de la azotea");
      expect(p1.text).toContain("Revisar humedad en el muro");
    });

    it("no repite el nombre ni el teléfono del cliente: esos los pide la app", async () => {
      const faltantes = ["Falta el nombre del cliente.", "Falta el teléfono del cliente para mandarle la cotización.", "Revisar humedad en el muro"];
      const [p1] = await pagesContent(await buildQuotePdf(makeQuote({ faltantes }), { business: NEGOCIO }));
      expect(p1.text).toContain("Revisar humedad en el muro");
      expect(p1.text).not.toContain("Falta el nombre");
      expect(p1.text).not.toContain("Falta el tel");
      const [solo] = await pagesContent(await buildQuotePdf(makeQuote({ faltantes: faltantes.slice(0, 2) }), { business: NEGOCIO }));
      expect(solo.text).not.toContain("POR CONFIRMAR");
    });

    it("cambia el aviso del modo demo por uno de medidas: el demo es para el dueño", async () => {
      const demo = "La nota no trae medidas: usé 78 m² de ejemplo del demo. Mide en la visita.";
      const [p1] = await pagesContent(await buildQuotePdf(makeQuote({ faltantes: [demo, "Revisar humedad en el muro"] }), { business: NEGOCIO }));
      expect(p1.text).toContain("Revisar humedad en el muro");
      expect(p1.text).not.toContain("del demo");
      // Solo el aviso del demo: la sección sigue, porque el área de ejemplo entra en el precio.
      const [solo] = await pagesContent(await buildQuotePdf(makeQuote({ faltantes: [demo] }), { business: NEGOCIO }));
      expect(solo.text).toContain("POR CONFIRMAR");
      expect(solo.text).toContain("Las medidas se confirman en la visita.");
    });

    it("no aparece si no hay faltantes", async () => {
      for (const faltantes of [undefined, [], ["   "]]) {
        const [p1] = await pagesContent(await buildQuotePdf(makeQuote({ faltantes }), { business: NEGOCIO }));
        expect(p1.text).not.toContain("POR CONFIRMAR");
      }
    });

    it("una lista larga se reparte entre páginas sin perder elementos", async () => {
      const faltantes = Array.from({ length: 40 }, (_, i) => `Punto ${i + 1} por confirmar con el cliente durante la visita al domicilio`);
      const pages = await pagesContent(await buildQuotePdf(makeQuote({ faltantes }), { business: NEGOCIO }));
      const all = pages.map((p) => p.text).join("\n");
      expect(pages.length).toBeGreaterThan(1);
      expect(all).toContain("Punto 1 por");
      expect(all).toContain("Punto 40 por");
    });
  });

  describe("cotización con el anticipo pagado", () => {
    const q = makeQuote({ id: "pagada-1", status: "anticipo_pagado", pagadoAt: new Date().toISOString() });

    it("dice «Anticipo pagado» y ya no ofrece el link de pago", async () => {
      const [p1] = await pagesContent(await buildQuotePdf(q, { business: NEGOCIO, baseUrl: "https://coti.example.com" }));
      expect(p1.text).toContain("Anticipo pagado");
      expect(p1.text).not.toContain("Acepte la cotización aquí");
      expect(p1.text).not.toContain("/pagar/");
      expect(p1.text).not.toContain("link para aceptarla por WhatsApp");
    });

    it("sin pagar, sigue el link para aceptar", async () => {
      const [p1] = await pagesContent(await buildQuotePdf({ ...q, status: "aceptada" }, { business: NEGOCIO, baseUrl: "https://coti.example.com" }));
      expect(p1.text).toContain("Acepte la cotización aquí");
      expect(p1.text).toContain("https://coti.example.com/pagar/pagada-1");
      expect(p1.text).not.toContain("Anticipo pagado");
    });
  });

  it("nombra el saldo, la fecha y la dirección vacías igual que la app", async () => {
    const q = makeQuote({
      cliente: { nombre: "Laura", telefono: "5213318425590", direccion: "" },
      trabajo: { oficio: "pintura", descripcion: "Pintura", areaM2: null, notas: "", cuando: "" },
    });
    const [p1] = await pagesContent(await buildQuotePdf(q, { business: NEGOCIO }));
    expect(p1.text).toContain("Saldo al terminar el trabajo");
    expect(p1.text).not.toContain("contra entrega");
    expect(p1.text).toContain("Inicio: por definir");
    expect(p1.text).toContain("Direcci\xf3n por confirmar");
    expect(p1.text).toContain("Tel. 33 1842 5590");
  });

  it("un nombre de cliente largo se parte en renglones que no invaden la columna «Trabajo»", async () => {
    const nombre = "Constructora e Inmobiliaria del Occidente de Jalisco Hermanos Ramírez y Asociados";
    const q = makeQuote({ cliente: { nombre, telefono: "3312345678", direccion: "Calle 1" } });
    const [p1] = await pagesContent(await buildQuotePdf(q, { business: NEGOCIO }));
    const lineas = p1.text.split("\n").filter((l) => l && nombre.includes(l) && l.split(" ").length > 1);
    expect(lineas.length).toBeGreaterThan(1);
    expect(lineas.join(" ")).toBe(nombre.replace("í", "\xed"));
    const bold = await (await PDFDocument.create()).embedFont(StandardFonts.HelveticaBold);
    // La columna "Trabajo" empieza 280 pt a la derecha del margen; el nombre usa 250 como máximo.
    for (const l of lineas) expect(bold.widthOfTextAtSize(l, 12)).toBeLessThanOrEqual(250);
  });

  describe("cálculo por partida", () => {
    it("lo pone como segunda línea gris bajo el concepto y no cambia los montos", async () => {
      const q = makeQuote({
        items: [{ ...item("Limpieza de superficie", 96, 35), calculo: "8 × 12 = 96 m²", fuente: "foto" }],
      });
      const [p1] = await pagesContent(await buildQuotePdf(q, { business: NEGOCIO }));
      expect(p1.text).toContain("Limpieza de superficie");
      expect(p1.text).toContain("8 \xd7 12 = 96 m\xb2 \xb7 de la foto");
      expect(p1.text).toContain("$3,360.00");
    });

    it("una partida estimada dice que hay que confirmar y una sin cálculo no agrega nada", async () => {
      const q = makeQuote({
        items: [{ ...item("Resane", 10, 120), fuente: "estimado" }, item("Pintura", 40, 95)],
      });
      const [p1] = await pagesContent(await buildQuotePdf(q, { business: NEGOCIO }));
      expect(p1.text).toContain("estimado, confirmar en la visita");
      expect(p1.text).not.toContain("de la nota");
    });
  });

  describe("caracteres especiales", () => {
    it("conserva acentos y ñ", async () => {
      const q = makeQuote({
        cliente: { nombre: "José Núñez Peña", telefono: "", direccion: "Calle Álamo 5, Col. Niños Héroes" },
        items: [item("Reparación de grietas en azotea", 2, 100)],
      });
      const [p1] = await pagesContent(await buildQuotePdf(q, { business: NEGOCIO }));
      expect(p1.text).toContain("Jos\xe9 N\xfa\xf1ez Pe\xf1a");
      expect(p1.text).toContain("Calle \xc1lamo 5");
      expect(p1.text).toContain("Reparaci\xf3n de grietas");
    });

    it("no se cae con emojis, saltos de línea ni caracteres fuera de WinAnsi", async () => {
      const q = makeQuote({
        cliente: { nombre: "Ana 😀 Ríos\nLópez", telefono: "", direccion: "" },
        trabajo: { oficio: "pintura", descripcion: "Pintura ✓ de “casa” → completa 👨‍👩‍👧", areaM2: null, notas: "Línea 1\nLínea 2\tfin 🚀 日本語", cuando: "" },
        faltantes: ["Confirmar color 🎨 con el cliente"],
      });
      const bytes = await buildQuotePdf(q, { business: NEGOCIO });
      const doc = await PDFDocument.load(bytes);
      expect(doc.getPageCount()).toBe(1);
      const [p1] = await pagesContent(bytes);
      expect(p1.text).toContain("Ana R\xedos");
      expect(p1.text).toContain("Pintura de “casa”".replace(/[“”]/g, (c) => (c === "“" ? "\x93" : "\x94")));
      expect(p1.text).toContain("Confirmar color con el cliente");
      expect(p1.text).toContain("L\xednea 1");
      expect(p1.text).toContain("L\xednea 2 fin");
    });

    it("una palabra sin espacios más ancha que la columna se parte en vez de salirse de la hoja", async () => {
      const q = makeQuote({ items: [item("X".repeat(200), 1, 10)], cliente: { nombre: "Cliente", telefono: "", direccion: "y".repeat(200) } });
      const pages = await pagesContent(await buildQuotePdf(q, { business: NEGOCIO }));
      for (const p of pages) for (const { x } of p.positions) expect(x).toBeLessThan(595.28);
    });
  });

  it("funciona sin conceptos ni notas", async () => {
    const bytes = await buildQuotePdf(makeQuote({ items: [], subtotal: 0, iva: 0, total: 0, anticipo: 0 }), { business: NEGOCIO });
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1);
  });

  it("no se cae con una fecha o montos inválidos", async () => {
    const q = makeQuote({ createdAt: "no-es-fecha", total: NaN, subtotal: NaN, iva: NaN, anticipo: NaN });
    expect((await PDFDocument.load(await buildQuotePdf(q, { business: NEGOCIO }))).getPageCount()).toBe(1);
  });
});
