import { PDFArray, PDFDocument, PDFRawStream, decodePDFRawStream, type PDFRef } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { money2 } from "@/lib/format";
import { estimatedProfit, forClient, pctOfPrice, noCosts, profitShort, profitText } from "@/lib/profit";
import { buildQuotePdf } from "@/lib/pdf";
import { safeMessage } from "@/lib/pricing";
import { reminderMessage } from "@/lib/follow-up";
import type { LineItem } from "@/lib/types";
import { BUSINESS, readStored, makeQuote, request, setupDb } from "./helpers";
import * as quotesRoute from "@/app/api/quotes/route";
import * as quoteRoute from "@/app/api/quotes/[id]/route";
import { CATALOG } from "@/lib/catalog";
import { systemPrompt, toolSchema } from "@/lib/ai";
import type { Quote } from "@/lib/types";

/** Text drawn on all the pages of the PDF (pdf-lib writes each text as <hex> Tj). */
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
/** Figures only the owner knows: unit costs, total cost and profit. */
const PRIVATE = ["1,913", "1913", "287.5", "287.50", "4,688.50", "2,338.50", "2338.5"];

describe("estimated profit (owner only)", () => {
  it("adds up sale and cost of the line items with cost and counts the ones without", () => {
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

  it("the profit is stated the same in Mis precios and in the quote: money and % of the price", () => {
    expect(profitText(35, 20)).toBe("Ganancia $15.00 (43% del precio)");
    const lineItem = { ...items[0], quantity: 1, total: 35, unitCost: 20 };
    expect(estimatedProfit([lineItem])).toMatchObject({ profit: 15, profitPct: 43 });
    expect(pctOfPrice(90, 100)).toBe(-11);
    expect(pctOfPrice(35, 0)).toBe(100);
    expect(pctOfPrice(0, 20)).toBeNull();
    expect(profitText(0, 20)).not.toContain("%");
  });

  it("a row of the price list says what is earned, or what is lost below cost", () => {
    expect(profitShort(35, 20)).toBe("Ganas $15.00 (43%)");
    expect(profitShort(20, 20)).toBe("Ganas $0.00 (0%)");
    expect(profitShort(90.1, 100)).toBe("Pierdes $9.90");
    expect(profitShort(0, 0)).toBe("Ganas $0.00");
  });

  it("noCosts removes the costs without touching anything else or the original quote", () => {
    const c = noCosts(quote);
    expect(c.items.every((i) => !("unitCost" in i))).toBe(true);
    expect(c.items.map((i) => i.total)).toEqual(items.map((i) => i.total));
    expect(c.total).toBe(quote.total);
    expect(quote.items[0].unitCost).toBe(1913);
    expect(JSON.stringify(c)).not.toMatch(/costo/i);
  });
});

describe("what the client sees carries no costs or profit", () => {
  it("the PDF", async () => {
    const text = await pdfText(await buildQuotePdf(quote, { business: BUSINESS }));
    expect(text).toContain("Instalaci\xf3n de minisplit 1 ton");
    expect(text).toContain("$2,837.00");
    for (const figure of PRIVATE) expect(text).not.toContain(figure);
    expect(text).not.toMatch(/costo|ganancia|margen/i);
  });

  it("the WhatsApp message when sending and the reminder", () => {
    const payUrl = `https://coti.mx/pagar/${quote.id}`;
    const message = safeMessage(quote.message, quote.client.name, quote.job.description);
    // Same template that components/QuoteActions.tsx builds when sending.
    const onSend = `${message}\n\nAquí está la cotización ${quote.folio}: ${payUrl}\n\nTotal ${money2(quote.total)} · Anticipo ${money2(quote.deposit)}`;
    const reminders = (["sent", "accepted"] as const).map((status) => reminderMessage({ ...quote, status }, payUrl));
    for (const msg of [onSend, ...reminders]) {
      for (const figure of PRIVATE) expect(msg).not.toContain(figure);
      expect(msg).not.toMatch(/costo|ganancia|margen/i);
    }
  });

  it("safeMessage removes money figures the AI might put, costs included", () => {
    const m = safeMessage("Hola Laura, el costo es de $1,913 y la ganancia $2,338.50.", "Laura", "Instalación");
    expect(m).not.toContain("1,913");
    expect(m).not.toContain("2,338.50");
  });
});

describe("demo costs of the example catalog", () => {
  setupDb();
  const COSTS = CATALOG.map((p) => p.cost!);

  it("the 15 example concepts carry a cost with a profit of 30 to 45 % of the price", () => {
    expect(CATALOG).toHaveLength(15);
    for (const p of CATALOG) {
      expect(typeof p.cost, p.id).toBe("number");
      const profit = (p.price - p.cost!) / p.price;
      expect(profit, p.id).toBeGreaterThanOrEqual(0.3);
      expect(profit, p.id).toBeLessThanOrEqual(0.45);
    }
  });

  it("a new quote has estimated profit, but the API, the list and the PDF carry no costs", async () => {
    const form = new FormData();
    form.append("note", "Impermeabilizar azotea de 8 por 12 con grietas para la señora Laura, cel 33 1234 5678");
    const res = await quotesRoute.POST(request("/api/quotes", { method: "POST", body: form }));
    expect(res.status).toBe(200);
    const createdQuote = (await res.json()) as { quote: Quote };
    expect(JSON.stringify(createdQuote)).not.toMatch(/costo/i);

    // Saved, it does have the costs: the owner sees the estimated profit.
    const saved = (await readStored(createdQuote.quote.id))!;
    expect(saved.items.every((i) => typeof i.unitCost === "number")).toBe(true);
    const g = estimatedProfit(saved.items);
    expect(g.withCost).toBe(saved.items.length);
    expect(g.profit).toBeGreaterThan(0);

    const detailBody = await quoteRoute.GET(request(`/api/quotes/${saved.id}`), {
      params: Promise.resolve({ id: saved.id }),
    });
    const listing = await quotesRoute.GET(request("/api/quotes"));
    const pdf = await pdfText(await buildQuotePdf(saved, { business: BUSINESS }));
    const totalCost = money2(g.cost);
    for (const msg of [JSON.stringify(await detailBody.json()), JSON.stringify(await listing.json()), pdf]) {
      expect(msg).not.toMatch(/costo|ganancia|margen/i);
      expect(msg).not.toContain(totalCost);
    }
  });

  it("the payment page receives only what it shows: no transcript, steps or contact data", () => {
    const withCosts = makeQuote({
      ...quote,
      client: { name: "Laura", phone: "3312345678", address: "Av. Siempre Viva 742" },
      transcript: "nota privada: al cliente súbele 20%",
      message: "Hola Laura",
      steps: [{ id: "s1", tool: "fotos", label: "Fotos", detail: "hallazgo interno", ms: 5, status: "ok" }],
      missing: ["confirmar medida"],
      job: { ...quote.job, notes: "notas internas" },
    });
    const c = forClient(withCosts);
    expect(Object.keys(c).sort()).toEqual(
      ["deposit", "depositRule", "folio", "id", "items", "iva", "status", "subtotal", "total", "extrasTotal", "job"].sort()
    );
    expect(c.job).toEqual({ description: "Instalación de dos minisplits" });
    expect(c.items[0]).toEqual({ description: items[0].description, quantity: 2, unit: "servicio", total: 5674 });
    const json = JSON.stringify(c);
    for (const detail of ["súbele", "hallazgo interno", "3312345678", "Siempre Viva", "Laura", "notas internas", "confirmar medida"]) {
      expect(json).not.toContain(detail);
    }
  });

  it("the payment page receives the quote without costs", () => {
    const q = makeQuote({ items: CATALOG.slice(0, 3).map((p) => ({ description: p.concept, quantity: 1, unit: p.unit, unitPrice: p.price, total: p.price, unitCost: p.cost })) });
    expect(JSON.stringify(forClient(q))).not.toMatch(/unitCost/);
  });

  it("the costs do not enter Claude's prompt", () => {
    const prompt = systemPrompt(CATALOG, { name: "Impermeabilizaciones Valenzuela" });
    const schema = JSON.stringify(toolSchema(CATALOG));
    expect(prompt).toContain(CATALOG[0].concept);
    for (const msg of [prompt, schema]) {
      expect(msg).not.toMatch(/costo/i);
      for (const c of COSTS) expect(msg).not.toMatch(new RegExp(`\\b${c}\\b`));
    }
  });
});
