import { describe, expect, it } from "vitest";
import { discounted, discountProblem, fullTotal, roundTotals, savings, splitIva } from "@/lib/discount";
import { calculateTotals } from "@/lib/pricing";
import { estimatedProfit, forClient, lossText } from "@/lib/profit";
import { quoteMessage } from "@/lib/client/send";
import { clientVersion } from "@/lib/quote-store";
import type { DepositRule, DiscountRule } from "@/lib/types";
import { makeQuote } from "./helpers";

const HALF: DepositRule = { type: "percent", value: 50 };
const cents = (n: number) => Math.round(n * 100);

describe("discount", () => {
  it("leaves the total in the agreed figure, IVA included", () => {
    const t = calculateTotals([{ total: 14000 }], HALF, { type: "total", value: 15000 });
    // 12,931.03 + its exact 16 % is 14,999.99: the IVA takes the cent.
    expect(t).toEqual({ subtotal: 14000, discount: 1068.97, iva: 2068.97, total: 15000, deposit: 7500 });
    expect(savings(t)).toBe(1240);
  });

  it("takes off a percentage or pesos of what the client pays", () => {
    expect(calculateTotals([{ total: 1000 }], HALF, { type: "percent", value: 10 })).toMatchObject({ discount: 100, iva: 144, total: 1044 });
    expect(calculateTotals([{ total: 1000 }], HALF, { type: "amount", value: 160 })).toMatchObject({ total: 1000, deposit: 500 });
  });

  it("a fixed deposit never exceeds the discounted total", () => {
    expect(calculateTotals([{ total: 1000 }], { type: "amount", value: 900 }, { type: "total", value: 500 }).deposit).toBe(500);
  });

  it("splitIva gives the odd cent to IVA so base + iva equals the agreed total", () => {
    // 15,000 / 1.16 = 12,931.03448... -> base 12,931.03, iva 15,000 - 12,931.03 = 2,068.97
    expect(splitIva(15000)).toEqual({ base: 12931.03, iva: 2068.97 });
  });

  it("ignores a discount that would drop the total to zero or below", () => {
    // Subtotal 1,000 -> IVA 160, full total 1,160.
    expect(discounted(1000, { type: "amount", value: 1160 })).toEqual({ discount: 0, iva: 160, total: 1160 });
    expect(discounted(1000, { type: "total", value: 0 })).toEqual({ discount: 0, iva: 160, total: 1160 });
    expect(discounted(1000, { type: "amount", value: 1200 })).toEqual({ discount: 0, iva: 160, total: 1160 });
    expect(discounted(1000, { type: "total", value: 1160 })).toEqual({ discount: 0, iva: 160, total: 1160 });
  });

  it("always adds up to the cent, and the IVA is never more than one cent away from 16 %", () => {
    let seed = 7;
    const next = (max: number) => (seed = (seed * 48271) % 2147483647) % max;
    for (let i = 0; i < 20_000; i++) {
      const subtotal = (next(50_000_000) + 200) / 100;
      const full = fullTotal(subtotal);
      const rules: DiscountRule[] = [
        { type: "total", value: (next(cents(full) - 1) + 1) / 100 },
        { type: "amount", value: (next(cents(full) - 1) + 1) / 100 },
        { type: "percent", value: (next(9900) + 1) / 100 },
      ];
      for (const rule of rules) {
        const { discount, iva, total } = discounted(subtotal, rule);
        const label = JSON.stringify({ subtotal, rule });
        if (cents(subtotal) - cents(discount) + cents(iva) !== cents(total)) throw new Error(`does not add up: ${label}`);
        if (Math.abs(cents(iva) - (cents(subtotal) - cents(discount)) * 0.16) > 1.0001) throw new Error(`IVA off: ${label}`);
        if (discount < 0 || discount > subtotal || total > full) throw new Error(`out of range: ${label}`);
        if (rule.type === "total" && total !== rule.value) throw new Error(`not the agreed figure: ${label}`);
        if (rule.type === "amount" && cents(full) - cents(total) !== cents(rule.value)) throw new Error(`not the agreed discount: ${label}`);
      }
    }
  });

  it("says why it does not fit", () => {
    expect(discountProblem(1000, { type: "total", value: 1160 })).toMatch(/ya es el total/);
    expect(discountProblem(1000, { type: "total", value: 1500 })).toMatch(/sube el precio de una partida/);
    expect(discountProblem(1000, { type: "amount", value: 1160 })).toMatch(/menor que el total/);
    expect(discountProblem(0.01, { type: "percent", value: 99 })).toMatch(/\$0\.00/);
    expect(discountProblem(1000, { type: "total", value: 1159.99 })).toBeNull();
  });

  it("offers round figures below the total", () => {
    expect(roundTotals(16240)).toEqual([16200, 16000, 15000]);
    expect(roundTotals(15000)).toEqual([14900, 14000, 10000].filter((n) => n >= 10500));
    expect(roundTotals(850).every((n) => n < 850 && n % 10 === 0)).toBe(true);
    expect(roundTotals(0)).toEqual([]);
  });
});

describe("who sees what", () => {
  const items = [{ description: "Muro", quantity: 10, unit: "m²", unitPrice: 100, total: 1000, unitCost: 90 }];

  it("the profit counts the discount, and falls below zero", () => {
    expect(estimatedProfit(items, 200)).toMatchObject({ sale: 800, cost: 900, profit: -100 });
    // Half of the sale has no cost: it carries half of the discount.
    const mixed = [...items, { description: "Flete", quantity: 1, unit: "viaje", unitPrice: 1000, total: 1000 }];
    expect(estimatedProfit(mixed, 200)).toMatchObject({ sale: 900, profit: 0, noCost: 1 });
    // The agreed figure is the sale plus IVA, whatever the split.
    const t = calculateTotals(items, HALF, { type: "total", value: 1000 });
    expect(cents(estimatedProfit(items, t.discount).sale) + cents(t.iva)).toBe(cents(t.total));
  });

  it("warns the owner below cost, and not at cost or above", () => {
    const costs = { cost: 900, sale: 1000, noCost: 0 };
    expect(lossText(costs, 0, 1000)).toBeNull();
    expect(lossText(costs, 100, 1000)).toBeNull();
    expect(lossText(costs, 100.01, 1000)).toBe("Quedas $0.01 por debajo de tu costo.");
    expect(lossText({ ...costs, noCost: 2 }, 400, 2000)).toBe("Quedas $100.00 por debajo de tu costo, sin contar 2 conceptos sin costo.");
    expect(lossText({ cost: 1100, sale: 1000, noCost: 0 }, 0, 1000)).toBe("Quedas $100.00 por debajo de tu costo.");
  });

  it("the WhatsApp message carries the total with the discount, and says so", () => {
    const q = makeQuote({ total: 15000, deposit: 7500, discount: 100 });
    expect(quoteMessage(q, "https://x")).toContain("Total con descuento $15,000.00 · Anticipo $7,500.00");
    expect(quoteMessage({ ...q, discount: undefined }, "https://x")).toContain("\n\nTotal $15,000.00");
  });

  it("the client sees the discount and no costs, and their version changes with it", () => {
    const plain = makeQuote({ items });
    const q = makeQuote({ items, ...calculateTotals(items, HALF, { type: "total", value: 1000 }), discountRule: { type: "total", value: 1000 } });
    const seen = forClient(q);
    expect(seen).toMatchObject({ discount: q.discount, total: 1000 });
    expect(JSON.stringify(seen)).not.toMatch(/unitCost|discountRule/);
    expect(clientVersion(q)).not.toBe(clientVersion(plain));
    // A quote without a discount keeps the fingerprint it had before discounts existed.
    expect("discount" in forClient(plain)).toBe(false);
    expect("discount" in forClient(makeQuote({ items, discount: 0 }))).toBe(false);
  });

  it("does not take a discount that rounds to $0.00", () => {
    expect(discountProblem(7.41, { type: "amount", value: 0.01 })).toMatch(/muy chico/);
    expect(discountProblem(100, { type: "amount", value: 0.01 })).toBeNull();
  });
});
