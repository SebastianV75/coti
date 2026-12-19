import { PDFArray, PDFDocument, PDFRawStream, decodePDFRawStream, type PDFRef } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { money2 } from "@/lib/format";
import { gananciaEstimada, paraCliente, pctDelPrecio, sinCostos, textoGanancia } from "@/lib/ganancia";
import { buildQuotePdf } from "@/lib/pdf";
import { safeMessage } from "@/lib/pricing";
import { recordatorioMensaje } from "@/lib/seguimiento";
import type { LineItem } from "@/lib/types";
import { NEGOCIO, leer, makeQuote, pedir, setupDb } from "./helpers";
import * as quotesRoute from "@/app/api/quotes/route";
import * as quoteRoute from "@/app/api/quotes/[id]/route";
import { CATALOG } from "@/lib/catalog";
import { systemPrompt, toolSchema } from "@/lib/ai";
import type { Quote } from "@/lib/types";

/** Texto dibujado en todas las páginas del PDF (pdf-lib escribe cada texto como <hex> Tj). */
async function pdfText(bytes: Uint8Array): Promise<string> {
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

const items: LineItem[] = [
  { descripcion: "Instalación de minisplit 1 ton", cantidad: 2, unidad: "servicio", precioUnitario: 2837, total: 5674, costoUnitario: 1913 },
  { descripcion: "Carga de gas R410", cantidad: 3, unidad: "kg", precioUnitario: 451, total: 1353, costoUnitario: 287.5 },
  { descripcion: "Visita y diagnóstico", cantidad: 1, unidad: "servicio", precioUnitario: 450, total: 450 },
];
const quote = makeQuote({
  items,
  subtotal: 7477,
  iva: 1196.32,
  total: 8673.32,
  anticipo: 4336.66,
  trabajo: { oficio: "Climas", descripcion: "Instalación de dos minisplits", areaM2: null, notas: "", cuando: "" },
});
/** Cifras que solo conoce el dueño: costos unitarios, costo total y ganancia. */
const PRIVADAS = ["1,913", "1913", "287.5", "287.50", "4,688.50", "2,338.50", "2338.5"];

describe("ganancia estimada (solo para el dueño)", () => {
  it("suma venta y costo de las partidas con costo y cuenta las que no tienen", () => {
    expect(gananciaEstimada(items)).toEqual({
      ganancia: 2338.5,
      costo: 4688.5,
      venta: 7027,
      gananciaPct: 33,
      conCosto: 2,
      sinCosto: 1,
    });
    expect(gananciaEstimada([items[2]])).toMatchObject({ ganancia: 0, gananciaPct: null, conCosto: 0, sinCosto: 1 });
  });

  it("la ganancia se dice igual en Mis precios y en la cotización: dinero y % del precio", () => {
    expect(textoGanancia(35, 20)).toBe("Ganancia $15.00 (43% del precio)");
    const partida = { ...items[0], cantidad: 1, total: 35, costoUnitario: 20 };
    expect(gananciaEstimada([partida])).toMatchObject({ ganancia: 15, gananciaPct: 43 });
    expect(pctDelPrecio(90, 100)).toBe(-11);
    expect(pctDelPrecio(35, 0)).toBe(100);
    expect(pctDelPrecio(0, 20)).toBeNull();
    expect(textoGanancia(0, 20)).not.toContain("%");
  });

  it("sinCostos quita los costos sin tocar lo demás ni la cotización original", () => {
    const c = sinCostos(quote);
    expect(c.items.every((i) => !("costoUnitario" in i))).toBe(true);
    expect(c.items.map((i) => i.total)).toEqual(items.map((i) => i.total));
    expect(c.total).toBe(quote.total);
    expect(quote.items[0].costoUnitario).toBe(1913);
    expect(JSON.stringify(c)).not.toMatch(/costo/i);
  });
});

describe("lo que ve el cliente no trae costos ni ganancia", () => {
  it("el PDF", async () => {
    const text = await pdfText(await buildQuotePdf(quote, { business: NEGOCIO }));
    expect(text).toContain("Instalaci\xf3n de minisplit 1 ton");
    expect(text).toContain("$2,837.00");
    for (const cifra of PRIVADAS) expect(text).not.toContain(cifra);
    expect(text).not.toMatch(/costo|ganancia|margen/i);
  });

  it("el mensaje de WhatsApp al enviar y el recordatorio", () => {
    const payUrl = `https://coti.mx/pagar/${quote.id}`;
    const mensaje = safeMessage(quote.mensaje, quote.cliente.nombre, quote.trabajo.descripcion);
    // Misma plantilla que arma components/QuoteActions.tsx al enviar.
    const alEnviar = `${mensaje}\n\nAquí está la cotización ${quote.folio}: ${payUrl}\n\nTotal ${money2(quote.total)} · Anticipo ${money2(quote.anticipo)}`;
    const recordatorios = (["enviada", "aceptada"] as const).map((status) => recordatorioMensaje({ ...quote, status }, payUrl));
    for (const texto of [alEnviar, ...recordatorios]) {
      for (const cifra of PRIVADAS) expect(texto).not.toContain(cifra);
      expect(texto).not.toMatch(/costo|ganancia|margen/i);
    }
  });

  it("safeMessage quita cifras de dinero que la IA pudiera poner, costos incluidos", () => {
    const m = safeMessage("Hola Laura, el costo es de $1,913 y la ganancia $2,338.50.", "Laura", "Instalación");
    expect(m).not.toContain("1,913");
    expect(m).not.toContain("2,338.50");
  });
});

describe("costos de demostración del catálogo de ejemplo", () => {
  setupDb();
  const COSTOS = CATALOG.map((p) => p.costo!);

  it("los 15 conceptos de ejemplo traen costo con una ganancia de 30 a 45 % del precio", () => {
    expect(CATALOG).toHaveLength(15);
    for (const p of CATALOG) {
      expect(typeof p.costo, p.id).toBe("number");
      const ganancia = (p.precio - p.costo!) / p.precio;
      expect(ganancia, p.id).toBeGreaterThanOrEqual(0.3);
      expect(ganancia, p.id).toBeLessThanOrEqual(0.45);
    }
  });

  it("una cotización nueva tiene ganancia estimada, pero la API, el listado y el PDF no traen costos", async () => {
    const form = new FormData();
    form.append("note", "Impermeabilizar azotea de 8 por 12 con grietas para la señora Laura, cel 33 1234 5678");
    const res = await quotesRoute.POST(pedir("/api/quotes", { method: "POST", body: form }));
    expect(res.status).toBe(200);
    const creada = (await res.json()) as { quote: Quote };
    expect(JSON.stringify(creada)).not.toMatch(/costo/i);

    // Guardada sí tiene los costos: el dueño ve la ganancia estimada.
    const guardada = (await leer(creada.quote.id))!;
    expect(guardada.items.every((i) => typeof i.costoUnitario === "number")).toBe(true);
    const g = gananciaEstimada(guardada.items);
    expect(g.conCosto).toBe(guardada.items.length);
    expect(g.ganancia).toBeGreaterThan(0);

    const detalle = await quoteRoute.GET(pedir(`/api/quotes/${guardada.id}`), {
      params: Promise.resolve({ id: guardada.id }),
    });
    const listado = await quotesRoute.GET(pedir("/api/quotes"));
    const pdf = await pdfText(await buildQuotePdf(guardada, { business: NEGOCIO }));
    const costoTotal = money2(g.costo);
    for (const texto of [JSON.stringify(await detalle.json()), JSON.stringify(await listado.json()), pdf]) {
      expect(texto).not.toMatch(/costo|ganancia|margen/i);
      expect(texto).not.toContain(costoTotal);
    }
  });

  it("la página de pago recibe solo lo que muestra: sin transcripción, pasos ni datos de contacto", () => {
    const privada = makeQuote({
      ...quote,
      cliente: { nombre: "Laura", telefono: "3312345678", direccion: "Av. Siempre Viva 742" },
      transcripcion: "nota privada: al cliente súbele 20%",
      mensaje: "Hola Laura",
      steps: [{ id: "s1", tool: "fotos", label: "Fotos", detail: "hallazgo interno", ms: 5, status: "ok" }],
      faltantes: ["confirmar medida"],
      trabajo: { ...quote.trabajo, notas: "notas internas" },
    });
    const c = paraCliente(privada);
    expect(Object.keys(c).sort()).toEqual(
      ["anticipo", "anticipoRegla", "folio", "id", "items", "iva", "status", "subtotal", "total", "trabajo"].sort()
    );
    expect(c.trabajo).toEqual({ descripcion: "Instalación de dos minisplits" });
    expect(c.items[0]).toEqual({ descripcion: items[0].descripcion, cantidad: 2, unidad: "servicio", total: 5674 });
    const json = JSON.stringify(c);
    for (const dato of ["súbele", "hallazgo interno", "3312345678", "Siempre Viva", "Laura", "notas internas", "confirmar medida"]) {
      expect(json).not.toContain(dato);
    }
  });

  it("la página de pago recibe la cotización sin costos", () => {
    const q = makeQuote({ items: CATALOG.slice(0, 3).map((p) => ({ descripcion: p.concepto, cantidad: 1, unidad: p.unidad, precioUnitario: p.precio, total: p.precio, costoUnitario: p.costo })) });
    expect(JSON.stringify(paraCliente(q))).not.toMatch(/costoUnitario/);
  });

  it("los costos no entran al prompt de Claude", () => {
    const prompt = systemPrompt(CATALOG, { nombre: "Impermeabilizaciones Valenzuela" });
    const schema = JSON.stringify(toolSchema(CATALOG));
    expect(prompt).toContain(CATALOG[0].concepto);
    for (const texto of [prompt, schema]) {
      expect(texto).not.toMatch(/costo/i);
      for (const c of COSTOS) expect(texto).not.toMatch(new RegExp(`\\b${c}\\b`));
    }
  });
});
