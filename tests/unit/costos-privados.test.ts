import { PDFArray, PDFDocument, PDFRawStream, decodePDFRawStream, type PDFRef } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { money2 } from "@/lib/format";
import { estimatedProfit, forClient, pctOfPrice, noCosts, profitText } from "@/lib/ganancia";
import { buildQuotePdf } from "@/lib/pdf";
import { safeMessage } from "@/lib/pricing";
import { reminderMessage } from "@/lib/seguimiento";
import type { LineItem } from "@/lib/types";
import { BUSINESS, readIt, makeQuote, request, setupDb } from "./helpers";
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
  { description: "Instalación de minisplit 1 ton", quantity: 2, unit: "servicio", unitPrice: 2837, total: 5674, unitCost: 1913 },
  { description: "Carga de gas R410", quantity: 3, unit: "kg", unitPrice: 451, total: 1353, unitCost: 287.5 },
  { description: "Visita y diagnóstico", quantity: 1, unit: "servicio", unitPrice: 450, total: 450 },
];
const quote = makeQuote({
  items,
  subtotal: 7477,
  iva: 1196.32,
  total: 8673.32,
  deposit: 4336.66,
  job: { trade: "Climas", description: "Instalación de dos minisplits", areaM2: null, notes: "", timing: "" },
});
/** Cifras que solo conoce el dueño: costos unitarios, costo total y ganancia. */
const PRIVATE = ["1,913", "1913", "287.5", "287.50", "4,688.50", "2,338.50", "2338.5"];

describe("ganancia estimada (solo para el dueño)", () => {
  it("suma venta y costo de las partidas con costo y cuenta las que no tienen", () => {
    expect(estimatedProfit(items)).toEqual({
      profit: 2338.5,
      cost: 4688.5,
      sale: 7027,
      profitPct: 33,
      withCost: 2,
      noCost: 1,
    });
    expect(estimatedProfit([items[2]])).toMatchObject({ profit: 0, profitPct: null, withCost: 0, noCost: 1 });
  });

  it("la ganancia se dice igual en Mis precios y en la cotización: dinero y % del precio", () => {
    expect(profitText(35, 20)).toBe("Ganancia $15.00 (43% del precio)");
    const lineItem = { ...items[0], quantity: 1, total: 35, unitCost: 20 };
    expect(estimatedProfit([lineItem])).toMatchObject({ profit: 15, profitPct: 43 });
    expect(pctOfPrice(90, 100)).toBe(-11);
    expect(pctOfPrice(35, 0)).toBe(100);
    expect(pctOfPrice(0, 20)).toBeNull();
    expect(profitText(0, 20)).not.toContain("%");
  });

  it("sinCostos quita los costos sin tocar lo demás ni la cotización original", () => {
    const c = noCosts(quote);
    expect(c.items.every((i) => !("unitCost" in i))).toBe(true);
    expect(c.items.map((i) => i.total)).toEqual(items.map((i) => i.total));
    expect(c.total).toBe(quote.total);
    expect(quote.items[0].unitCost).toBe(1913);
    expect(JSON.stringify(c)).not.toMatch(/costo/i);
  });
});

describe("lo que ve el cliente no trae costos ni ganancia", () => {
  it("el PDF", async () => {
    const text = await pdfText(await buildQuotePdf(quote, { business: BUSINESS }));
    expect(text).toContain("Instalaci\xf3n de minisplit 1 ton");
    expect(text).toContain("$2,837.00");
    for (const figure of PRIVATE) expect(text).not.toContain(figure);
    expect(text).not.toMatch(/costo|ganancia|margen/i);
  });

  it("el mensaje de WhatsApp al enviar y el recordatorio", () => {
    const payUrl = `https://coti.mx/pagar/${quote.id}`;
    const message = safeMessage(quote.message, quote.client.name, quote.job.description);
    // Misma plantilla que arma components/QuoteActions.tsx al enviar.
    const onSend = `${message}\n\nAquí está la cotización ${quote.folio}: ${payUrl}\n\nTotal ${money2(quote.total)} · Anticipo ${money2(quote.deposit)}`;
    const reminders = (["sent", "accepted"] as const).map((status) => reminderMessage({ ...quote, status }, payUrl));
    for (const msg of [onSend, ...reminders]) {
      for (const figure of PRIVATE) expect(msg).not.toContain(figure);
      expect(msg).not.toMatch(/costo|ganancia|margen/i);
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
  const COSTS = CATALOG.map((p) => p.cost!);

  it("los 15 conceptos de ejemplo traen costo con una ganancia de 30 a 45 % del precio", () => {
    expect(CATALOG).toHaveLength(15);
    for (const p of CATALOG) {
      expect(typeof p.cost, p.id).toBe("number");
      const profit = (p.price - p.cost!) / p.price;
      expect(profit, p.id).toBeGreaterThanOrEqual(0.3);
      expect(profit, p.id).toBeLessThanOrEqual(0.45);
    }
  });

  it("una cotización nueva tiene ganancia estimada, pero la API, el listado y el PDF no traen costos", async () => {
    const form = new FormData();
    form.append("note", "Impermeabilizar azotea de 8 por 12 con grietas para la señora Laura, cel 33 1234 5678");
    const res = await quotesRoute.POST(request("/api/quotes", { method: "POST", body: form }));
    expect(res.status).toBe(200);
    const createdQuote = (await res.json()) as { quote: Quote };
    expect(JSON.stringify(createdQuote)).not.toMatch(/costo/i);

    // Guardada sí tiene los costos: el dueño ve la ganancia estimada.
    const savedOne = (await readIt(createdQuote.quote.id))!;
    expect(savedOne.items.every((i) => typeof i.unitCost === "number")).toBe(true);
    const g = estimatedProfit(savedOne.items);
    expect(g.withCost).toBe(savedOne.items.length);
    expect(g.profit).toBeGreaterThan(0);

    const detailText = await quoteRoute.GET(request(`/api/quotes/${savedOne.id}`), {
      params: Promise.resolve({ id: savedOne.id }),
    });
    const listing = await quotesRoute.GET(request("/api/quotes"));
    const pdf = await pdfText(await buildQuotePdf(savedOne, { business: BUSINESS }));
    const totalCost = money2(g.cost);
    for (const msg of [JSON.stringify(await detailText.json()), JSON.stringify(await listing.json()), pdf]) {
      expect(msg).not.toMatch(/costo|ganancia|margen/i);
      expect(msg).not.toContain(totalCost);
    }
  });

  it("la página de pago recibe solo lo que muestra: sin transcripción, pasos ni datos de contacto", () => {
    const privateValue = makeQuote({
      ...quote,
      client: { name: "Laura", phone: "3312345678", address: "Av. Siempre Viva 742" },
      transcript: "nota privada: al cliente súbele 20%",
      message: "Hola Laura",
      steps: [{ id: "s1", tool: "fotos", label: "Fotos", detail: "hallazgo interno", ms: 5, status: "ok" }],
      missing: ["confirmar medida"],
      job: { ...quote.job, notes: "notas internas" },
    });
    const c = forClient(privateValue);
    expect(Object.keys(c).sort()).toEqual(
      ["deposit", "depositRule", "folio", "id", "items", "iva", "status", "subtotal", "total", "job"].sort()
    );
    expect(c.job).toEqual({ description: "Instalación de dos minisplits" });
    expect(c.items[0]).toEqual({ description: items[0].description, quantity: 2, unit: "servicio", total: 5674 });
    const json = JSON.stringify(c);
    for (const detail of ["súbele", "hallazgo interno", "3312345678", "Siempre Viva", "Laura", "notas internas", "confirmar medida"]) {
      expect(json).not.toContain(detail);
    }
  });

  it("la página de pago recibe la cotización sin costos", () => {
    const q = makeQuote({ items: CATALOG.slice(0, 3).map((p) => ({ description: p.concept, quantity: 1, unit: p.unit, unitPrice: p.price, total: p.price, unitCost: p.cost })) });
    expect(JSON.stringify(forClient(q))).not.toMatch(/unitCost/);
  });

  it("los costos no entran al prompt de Claude", () => {
    const prompt = systemPrompt(CATALOG, { name: "Impermeabilizaciones Valenzuela" });
    const schema = JSON.stringify(toolSchema(CATALOG));
    expect(prompt).toContain(CATALOG[0].concept);
    for (const msg of [prompt, schema]) {
      expect(msg).not.toMatch(/costo/i);
      for (const c of COSTS) expect(msg).not.toMatch(new RegExp(`\\b${c}\\b`));
    }
  });
});
