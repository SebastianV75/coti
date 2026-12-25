import { PDFArray, PDFDocument, PDFRawStream, StandardFonts, decodePDFRawStream, type PDFRef } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { buildQuotePdf } from "@/lib/pdf";
import { BUSINESS, makeQuote } from "./helpers";

type PageContent = { text: string; positions: { x: number; y: number }[] };

/** Content of each page: the drawn text and the (x, y) position of each fragment. */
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
    // pdf-lib writes each text as <hex> Tj: it is decoded to latin1 so it can be searched.
    const text = [...raw.matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g)]
      .map((m) => Buffer.from(m[1], "hex").toString("latin1"))
      .join("\n");
    return { text, positions };
  });
}

const item = (description: string, quantity: number, unitPrice: number) => ({
  description,
  quantity,
  unit: "m²",
  unitPrice,
  total: quantity * unitPrice,
});

describe("buildQuotePdf", () => {
  it("the discount has its own row, and without one it is not mentioned", async () => {
    const q = makeQuote({ subtotal: 14800, discount: 1868.97, iva: 2068.97, total: 15000, deposit: 7500 });
    const [p1] = await pagesContent(await buildQuotePdf(q, { business: BUSINESS }));
    for (const text of ["Descuento", "-$1,868.97", "$14,800.00", "$2,068.97", "$15,000.00", "$7,500.00"]) expect(p1.text).toContain(text);
    const [plain] = await pagesContent(await buildQuotePdf(makeQuote(), { business: BUSINESS }));
    expect(plain.text).not.toContain("Descuento");
  });

  it("generates a valid PDF that can be opened again", async () => {
    const bytes = await buildQuotePdf(makeQuote(), { business: BUSINESS });
    expect(Buffer.from(bytes.slice(0, 5)).toString()).toBe("%PDF-");
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(1);
    const { width, height } = doc.getPage(0).getSize();
    expect(Math.round(width)).toBe(595);
    expect(Math.round(height)).toBe(842);
  });

  it("includes the folio, the client, the amounts and the business profile", async () => {
    const [p1] = await pagesContent(await buildQuotePdf(makeQuote({ folio: "COT-2026-0777" }), { business: BUSINESS }));
    expect(p1.text).toContain("COT-2026-0777");
    expect(p1.text).toContain("Cliente Prueba");
    expect(p1.text).toContain("$4,408.00");
    expect(p1.text).toContain("$2,204.00");
    expect(p1.text).toContain(BUSINESS.name);
    expect(p1.text).toContain("Tel. " + BUSINESS.phone);
    expect(p1.text).toContain("Cuatro mil cuatrocientos ocho pesos 00/100 M.N.");
  });

  it("uses the profile it is given and omits the RFC and email if there are none", async () => {
    const bytes = await buildQuotePdf(makeQuote(), {
      business: { ...BUSINESS, name: "Pinturas Ríos", rfc: "RIOS800101AB1", email: "hola@rios.mx", validityDays: 30 },
    });
    const [p1] = await pagesContent(bytes);
    expect(p1.text).toContain("Pinturas R\xedos");
    expect(p1.text).toContain("RFC RIOS800101AB1");
    expect(p1.text).toContain("hola@rios.mx");
    expect(p1.text).toContain("30 d\xedas naturales");
    const [plain] = await pagesContent(await buildQuotePdf(makeQuote(), { business: BUSINESS }));
    expect(plain.text).not.toContain("RFC");
  });

  it("uses the saved terms and the quote's deposit, not today's", async () => {
    const terms = { validityDays: 7, paymentTerms: "Pago acordado.", warranty: "3 meses." };
    const [a] = await pagesContent(
      await buildQuotePdf(makeQuote({ terms, deposit: 1322.4, depositRule: { type: "percent", value: 30 } }), { business: BUSINESS })
    );
    expect(a.text).toContain("7 d\xedas naturales");
    expect(a.text).toContain("Pago acordado.");
    expect(a.text).toContain("3 meses.");
    expect(a.text).not.toContain(BUSINESS.warranty);
    expect(a.text).toContain("ARRANCAR \xb7 30%");
    const [b] = await pagesContent(
      await buildQuotePdf(makeQuote({ deposit: 2000, depositRule: { type: "amount", value: 2000 } }), { business: BUSINESS })
    );
    expect(b.text).toContain("$2,000.00");
    expect(b.text).not.toContain("ARRANCAR \xb7");
  });

  it("sets the document metadata", async () => {
    const doc = await PDFDocument.load(await buildQuotePdf(makeQuote({ folio: "COT-2026-0555" }), { business: BUSINESS }));
    expect(doc.getTitle()).toContain("COT-2026-0555");
    expect(doc.getAuthor()).toBe(BUSINESS.name);
    expect(doc.getSubject()).toContain("Cliente Prueba");
    expect(doc.getCreator()).toBe("Coti");
  });

  it("builds the link to accept only if the public URL is known", async () => {
    const q = makeQuote({ id: "abc-123" });
    const [withUrl] = await pagesContent(await buildQuotePdf(q, { business: BUSINESS, baseUrl: "https://coti.example.com/" }));
    expect(withUrl.text).toContain("https://coti.example.com/pagar/abc-123");
    const [without] = await pagesContent(await buildQuotePdf(q, { business: BUSINESS }));
    expect(without.text).not.toContain("/pagar/");
    expect(without.text).toContain("link para aceptarla por WhatsApp");
  });

  describe("pagination", () => {
    const items = Array.from({ length: 60 }, (_, i) =>
      item(i % 5 === 0 ? `Concepto ${i + 1} con una descripción larga que ocupa más de una línea dentro de la tabla de partidas` : `Concepto ${i + 1}`, i + 1, 10)
    );
    const q = makeQuote({ items, subtotal: 100000, iva: 16000, total: 116000, deposit: 58000 });

    it("with 60 line items it uses several pages and no line item is lost", async () => {
      const bytes = await buildQuotePdf(q, { business: BUSINESS });
      const pages = await pagesContent(bytes);
      expect(pages.length).toBeGreaterThan(1);
      const all = pages.map((p) => p.text).join("\n");
      for (const n of [1, 30, 60]) expect(all).toContain(`Concepto ${n}`);
      // The totals appear only once, on the last page.
      expect(pages[pages.length - 1].text).toContain("$116,000.00");
      expect(pages[0].text).not.toContain("$116,000.00");
    });

    it("does not draw text outside the sheet", async () => {
      const pages = await pagesContent(await buildQuotePdf(q, { business: BUSINESS }));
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

    it("repeats the table header and numbers «Página X de Y» on all pages", async () => {
      const pages = await pagesContent(await buildQuotePdf(q, { business: BUSINESS }));
      pages.forEach((p, i) => {
        expect(p.text).toContain(`P\xe1gina ${i + 1} de ${pages.length}`);
      });
      // The pages that carry line items repeat the column titles.
      const withRows = pages.filter((p) => /Concepto \d+/.test(p.text.replace(/CONCEPTO/g, "")));
      expect(withRows.length).toBeGreaterThan(1);
      for (const p of withRows) expect(p.text).toContain("PRECIO UNIT.");
    });
  });

  describe("total in words in the document", () => {
    it.each([
      [0, "Cero pesos 00/100 M.N."],
      [18560.5, "Dieciocho mil quinientos sesenta pesos 50/100 M.N."],
      [1000000, "Un mill\xf3n de pesos 00/100 M.N."],
    ])("%s", async (total, inWords) => {
      const [p1] = await pagesContent(await buildQuotePdf(makeQuote({ total }), { business: BUSINESS }));
      expect(p1.text).toContain(inWords);
    });
  });

  describe("to confirm at the visit", () => {
    it("appears with the missing items", async () => {
      const [p1] = await pagesContent(
        await buildQuotePdf(makeQuote({ missing: ["Confirmar la medida real de la azotea", "Revisar humedad en el muro"] }), { business: BUSINESS })
      );
      expect(p1.text).toContain("POR CONFIRMAR EN LA VISITA");
      expect(p1.text).toContain("Confirmar la medida real de la azotea");
      expect(p1.text).toContain("Revisar humedad en el muro");
    });

    it("does not repeat the client's name or phone: the app asks for those", async () => {
      const missing = ["Falta el nombre del cliente.", "Falta el teléfono del cliente para mandarle la cotización.", "Revisar humedad en el muro"];
      const [p1] = await pagesContent(await buildQuotePdf(makeQuote({ missing }), { business: BUSINESS }));
      expect(p1.text).toContain("Revisar humedad en el muro");
      expect(p1.text).not.toContain("Falta el nombre");
      expect(p1.text).not.toContain("Falta el tel");
      const [only] = await pagesContent(await buildQuotePdf(makeQuote({ missing: missing.slice(0, 2) }), { business: BUSINESS }));
      expect(only.text).not.toContain("POR CONFIRMAR");
    });

    it("swaps the demo mode notice for a measurements one: the demo is for the owner", async () => {
      const demo = "La nota no trae medidas: usé 78 m² de ejemplo del demo. Mide en la visita.";
      const [p1] = await pagesContent(await buildQuotePdf(makeQuote({ missing: [demo, "Revisar humedad en el muro"] }), { business: BUSINESS }));
      expect(p1.text).toContain("Revisar humedad en el muro");
      expect(p1.text).not.toContain("del demo");
      // Only the demo notice: the section stays, because the example area goes into the price.
      const [only] = await pagesContent(await buildQuotePdf(makeQuote({ missing: [demo] }), { business: BUSINESS }));
      expect(only.text).toContain("POR CONFIRMAR");
      expect(only.text).toContain("Las medidas se confirman en la visita.");
    });

    it("does not appear if there are no missing items", async () => {
      for (const missing of [undefined, [], ["   "]]) {
        const [p1] = await pagesContent(await buildQuotePdf(makeQuote({ missing }), { business: BUSINESS }));
        expect(p1.text).not.toContain("POR CONFIRMAR");
      }
    });

    it("a long list is split across pages without losing items", async () => {
      const missing = Array.from({ length: 40 }, (_, i) => `Punto ${i + 1} por confirmar con el cliente durante la visita al domicilio`);
      const pages = await pagesContent(await buildQuotePdf(makeQuote({ missing }), { business: BUSINESS }));
      const all = pages.map((p) => p.text).join("\n");
      expect(pages.length).toBeGreaterThan(1);
      expect(all).toContain("Punto 1 por");
      expect(all).toContain("Punto 40 por");
    });
  });

  describe("quote the client can no longer accept", () => {
    const NOTICE = "Esta cotizaci\xf3n ya no est\xe1 vigente.";
    const old = new Date(Date.now() - (BUSINESS.validityDays + 2) * 86_400_000).toISOString();
    const url = { business: BUSINESS, baseUrl: "https://coti.example.com" };

    it.each([
      ["lost", { status: "lost" }],
      ["expired", { status: "sent", createdAt: old }],
    ])("%s: says so and does not invite to accept it, with or without the app's address", async (_, over) => {
      for (const options of [url, { business: BUSINESS, baseUrl: "" }]) {
        const [p1] = await pagesContent(await buildQuotePdf(makeQuote(over), options));
        // In the deposit box and in the terms.
        expect(p1.text.split(NOTICE)).toHaveLength(3);
        expect(p1.text).toContain("Ya no est\xe1 vigente");
        expect(p1.text).not.toMatch(/Acepte la|\/pagar\/|link para aceptarla|V\xe1lida hasta|es v\xe1lida por/);
      }
    });

    it.each([
      ["sent and still valid", { status: "sent" }, "Acepte la cotizaci\xf3n aqu\xed:"],
      // Accepting closes the deal: its validity no longer counts, same as in the client link.
      ["accepted, past its validity", { status: "accepted", createdAt: old }, "Aceptada. C\xf3mo dar el anticipo:"],
      ["deposit paid, past its validity", { status: "deposit_paid", createdAt: old }, "Anticipo pagado"],
    ])("%s: stays the same", async (_, over, text) => {
      const [p1] = await pagesContent(await buildQuotePdf(makeQuote(over), url));
      expect(p1.text).toContain(text);
      expect(p1.text).toContain("V\xe1lida hasta el");
      expect(p1.text).not.toContain("vigente");
    });
  });

  describe("quote with the deposit paid", () => {
    const q = makeQuote({ id: "pagada-1", status: "deposit_paid", paidAt: new Date().toISOString() });

    it("says «Anticipo pagado» and no longer offers the payment link", async () => {
      const [p1] = await pagesContent(await buildQuotePdf(q, { business: BUSINESS, baseUrl: "https://coti.example.com" }));
      expect(p1.text).toContain("Anticipo pagado");
      expect(p1.text).not.toContain("Acepte la cotización aquí");
      expect(p1.text).not.toContain("/pagar/");
      expect(p1.text).not.toContain("link para aceptarla por WhatsApp");
    });

    it("unpaid, the link stays, without asking to accept again", async () => {
      const [p1] = await pagesContent(await buildQuotePdf({ ...q, status: "accepted" }, { business: BUSINESS, baseUrl: "https://coti.example.com" }));
      expect(p1.text).toContain("Aceptada. Cómo dar el anticipo:");
      expect(p1.text).not.toContain("Acepte la cotización");
      expect(p1.text).toContain("https://coti.example.com/pagar/pagada-1");
      expect(p1.text).not.toContain("Anticipo pagado");
    });
  });

  it("names the balance, the date and the empty address the same as the app", async () => {
    const q = makeQuote({
      client: { name: "Laura", phone: "5213318425590", address: "" },
      job: { trade: "pintura", description: "Pintura", areaM2: null, notes: "", timing: "" },
    });
    const [p1] = await pagesContent(await buildQuotePdf(q, { business: BUSINESS }));
    expect(p1.text).toContain("Saldo al terminar el trabajo");
    expect(p1.text).not.toContain("contra entrega");
    expect(p1.text).toContain("Inicio: por definir");
    expect(p1.text).toContain("Direcci\xf3n por confirmar");
    expect(p1.text).toContain("Tel. 33 1842 5590");
  });

  it("a long client name is split into lines that do not invade the «Trabajo» column", async () => {
    const name = "Constructora e Inmobiliaria del Occidente de Jalisco Hermanos Ramírez y Asociados";
    const q = makeQuote({ client: { name, phone: "3312345678", address: "Calle 1" } });
    const [p1] = await pagesContent(await buildQuotePdf(q, { business: BUSINESS }));
    const lines = p1.text.split("\n").filter((l) => l && name.includes(l) && l.split(" ").length > 1);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.join(" ")).toBe(name.replace("í", "\xed"));
    const bold = await (await PDFDocument.create()).embedFont(StandardFonts.HelveticaBold);
    // The "Trabajo" column starts 280 pt to the right of the margin; the name uses 250 at most.
    for (const l of lines) expect(bold.widthOfTextAtSize(l, 12)).toBeLessThanOrEqual(250);
  });

  describe("calculation per line item", () => {
    it("puts it as a gray second line under the concept and does not change the amounts", async () => {
      const q = makeQuote({
        items: [{ ...item("Limpieza de superficie", 96, 35), calculation: "8 × 12 = 96 m²", source: "photo" }],
      });
      const [p1] = await pagesContent(await buildQuotePdf(q, { business: BUSINESS }));
      expect(p1.text).toContain("Limpieza de superficie");
      expect(p1.text).toContain("8 \xd7 12 = 96 m\xb2 \xb7 de la foto");
      expect(p1.text).toContain("$3,360.00");
    });

    it("an estimated line item says it must be confirmed and one without calculation adds nothing", async () => {
      const q = makeQuote({
        items: [{ ...item("Resane", 10, 120), source: "estimate" }, item("Pintura", 40, 95)],
      });
      const [p1] = await pagesContent(await buildQuotePdf(q, { business: BUSINESS }));
      expect(p1.text).toContain("estimado, confirmar en la visita");
      expect(p1.text).not.toContain("de la nota");
    });
  });

  describe("special characters", () => {
    it("keeps accents and ñ", async () => {
      const q = makeQuote({
        client: { name: "José Núñez Peña", phone: "", address: "Calle Álamo 5, Col. Niños Héroes" },
        items: [item("Reparación de grietas en azotea", 2, 100)],
      });
      const [p1] = await pagesContent(await buildQuotePdf(q, { business: BUSINESS }));
      expect(p1.text).toContain("Jos\xe9 N\xfa\xf1ez Pe\xf1a");
      expect(p1.text).toContain("Calle \xc1lamo 5");
      expect(p1.text).toContain("Reparaci\xf3n de grietas");
    });

    it("does not crash with emojis, line breaks or characters outside WinAnsi", async () => {
      const q = makeQuote({
        client: { name: "Ana 😀 Ríos\nLópez", phone: "", address: "" },
        job: { trade: "pintura", description: "Pintura ✓ de “casa” → completa 👨‍👩‍👧", areaM2: null, notes: "Línea 1\nLínea 2\tfin 🚀 日本語", timing: "" },
        missing: ["Confirmar color 🎨 con el cliente"],
      });
      const bytes = await buildQuotePdf(q, { business: BUSINESS });
      const doc = await PDFDocument.load(bytes);
      expect(doc.getPageCount()).toBe(1);
      const [p1] = await pagesContent(bytes);
      expect(p1.text).toContain("Ana R\xedos");
      expect(p1.text).toContain("Pintura de “casa”".replace(/[“”]/g, (c) => (c === "“" ? "\x93" : "\x94")));
      expect(p1.text).toContain("Confirmar color con el cliente");
      expect(p1.text).toContain("L\xednea 1");
      expect(p1.text).toContain("L\xednea 2 fin");
    });

    it("a word without spaces wider than the column is split instead of leaving the sheet", async () => {
      const q = makeQuote({ items: [item("X".repeat(200), 1, 10)], client: { name: "Cliente", phone: "", address: "y".repeat(200) } });
      const pages = await pagesContent(await buildQuotePdf(q, { business: BUSINESS }));
      for (const p of pages) for (const { x } of p.positions) expect(x).toBeLessThan(595.28);
    });
  });

  it("a long start text stays inside the «Trabajo» column", async () => {
    const start = async (timing: string) => {
      const q = makeQuote();
      const [p1] = await pagesContent(await buildQuotePdf({ ...q, job: { ...q.job, timing } }, { business: BUSINESS }));
      const lines = p1.text.split("\n");
      const from = lines.findIndex((l) => l.startsWith("Inicio:"));
      return lines.slice(from, lines.indexOf("CONCEPTO"));
    };
    const font = await (await PDFDocument.create()).embedFont(StandardFonts.Helvetica);
    const sentence = "Cuando el cliente entregue el local vacio, con la luz y el agua conectadas, y ya este en la obra todo el material pedido";
    expect(sentence).toHaveLength(120);
    for (const timing of [sentence, "x".repeat(120)]) {
      const lines = await start(timing);
      expect(lines.length).toBeGreaterThan(1);
      expect(lines.join("").replace(/\s/g, "")).toBe(`Inicio:${timing}`.replace(/\s/g, ""));
      // The column goes from 324 to the right margin, 551.28.
      for (const l of lines) expect(font.widthOfTextAtSize(l, 9.5)).toBeLessThanOrEqual(227.28);
    }
    expect(await start("La próxima semana")).toEqual(["Inicio: La pr\xf3xima semana"]);
  });

  it("writes the business phone like the client's", async () => {
    const [p1] = await pagesContent(await buildQuotePdf(makeQuote(), { business: { ...BUSINESS, phone: "5500000001" } }));
    expect(p1.text).toContain("Tel. 55 0000 0001");
    expect(p1.text).toContain("Tel. 33 1234 5678");
  });

  it("works without concepts or notes", async () => {
    const bytes = await buildQuotePdf(makeQuote({ items: [], subtotal: 0, iva: 0, total: 0, deposit: 0 }), { business: BUSINESS });
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1);
  });

  it("does not crash with an invalid date or amounts", async () => {
    const q = makeQuote({ createdAt: "no-es-fecha", total: NaN, subtotal: NaN, iva: NaN, deposit: NaN });
    expect((await PDFDocument.load(await buildQuotePdf(q, { business: BUSINESS }))).getPageCount()).toBe(1);
  });
});
