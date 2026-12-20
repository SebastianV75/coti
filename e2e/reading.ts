import type { Page } from "@playwright/test";
import type { PriceRead } from "../lib/price-rows";

/** Answers the price reading as the AI would (tests run without a key): one complete row and one without a price. */
export async function mockReading(page: Page, suffix = "", extra: Partial<PriceRead> = {}) {
  const body: PriceRead = {
    rows: [
      { concept: `Impermeabilizante acrílico${suffix}`, unit: "m²", price: 185, category: "Impermeabilización" },
      { concept: `Sellado de domo${suffix}`, unit: "pieza", price: null, category: "Impermeabilización" },
    ],
    ...extra,
  };
  await page.route("**/api/catalogo/leer", (route) => route.fulfill({ json: body }));
}
