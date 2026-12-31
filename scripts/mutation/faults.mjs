// Faults injected into the seven money and quantity domain files to verify the unit tests catch them.
// Keep this file free of third-party imports: .github/scripts/mutation-needed.mjs imports it before pnpm install.

/** Unit test files that cover each domain file, ordered fastest-first so --bail 1 stops early. */
export const TESTS_BY_FILE = {
  "lib/pricing.ts": ["tests/unit/pricing.test.ts", "tests/unit/discount.test.ts"],
  "lib/deposit.ts": ["tests/unit/pricing.test.ts", "tests/unit/terms-deposit.test.ts"],
  "lib/discount.ts": ["tests/unit/discount.test.ts", "tests/unit/extras.test.ts"],
  "lib/extras.ts": ["tests/unit/extras.test.ts", "tests/unit/extras-owner.test.ts"],
  "lib/profit.ts": ["tests/unit/discount.test.ts", "tests/unit/private-costs.test.ts"],
  "lib/format.ts": ["tests/unit/format.test.ts"],
  "lib/edit-line-items.ts": ["tests/unit/edit-line-items.test.ts", "tests/unit/negotiate.test.ts"],
};

/**
 * Each fault replaces one exact, unique snippet in a domain file with a broken version.
 * Fault 3 from the original audit (`splitIva(target).base` without `Math.min(..., subtotal)`) is omitted
 * because for every cent-aligned subtotal and target < full, splitIva(target).base <= subtotal holds always.
 */
export const FAULTS = [
  // --- lib/pricing.ts (7 faults) ---
  {
    id: "pricing-cm2-to-m2-factor",
    file: "lib/pricing.ts",
    find: 'if (given === "cm²" && target === "m²") return 0.0001;',
    replace: 'if (given === "cm²" && target === "m²") return 0.01;',
    impact: "Square centimeters convert to m² 100 times too large, inflating the quote 100x.",
  },
  {
    id: "pricing-cm-to-ml-factor",
    file: "lib/pricing.ts",
    find: 'if (given === "cm" && target === "ml") return 0.01;',
    replace: 'if (given === "cm" && target === "ml") return 0.1;',
    impact: "Centimeters convert to linear meters 10 times too large, overcharging the client 10x.",
  },
  {
    id: "pricing-bare-meters-ml",
    file: "lib/pricing.ts",
    find: 'if (given === "metros" && (target === "m²" || target === "ml")) return 1;',
    replace: 'if (given === "metros" && target === "m²") return 1;',
    impact: "Bare metros stop matching linear-meter concepts, dropping valid work from the quote.",
  },
  {
    id: "pricing-line-total-no-round2",
    file: "lib/pricing.ts",
    find: "return round2(quantity * unitPrice);",
    replace: "return quantity * unitPrice;",
    impact: "Line item totals keep floating-point fractions of a cent instead of rounding to cents.",
  },
  {
    id: "pricing-quantity-cap-strict",
    file: "lib/pricing.ts",
    find: "    if (quantity > limit) {",
    replace: "    if (quantity >= limit) {",
    impact: "A valid quantity right at the unit cap (like 5,000 m²) is rejected as abnormal.",
  },
  {
    id: "pricing-summed-quantity-cap",
    file: "lib/pricing.ts",
    find: "    if (acc.quantity > limit) {",
    replace: "    if (acc.quantity > limit * 100) {",
    impact: "Repeated readings of the same concept bypass the quantity cap and create an absurd quote.",
  },
  {
    id: "pricing-duplicate-concept-subtracts",
    file: "lib/pricing.ts",
    find: "quantity: prev.quantity ? round2(prev.quantity + quantity) : quantity,",
    replace: "quantity: prev.quantity ? round2(prev.quantity - quantity) : quantity,",
    impact: "Two readings of the same concept subtract from each other instead of adding up.",
  },

  // --- lib/deposit.ts (5 faults) ---
  {
    id: "deposit-percent-no-round2",
    file: "lib/deposit.ts",
    find: ": round2((total * rule.value) / 100);",
    replace: ": (total * rule.value) / 100;",
    impact: "Percentage deposits keep fractional cents instead of rounding to cents.",
  },
  {
    id: "deposit-fixed-uncapped",
    file: "lib/deposit.ts",
    find: "Math.min(round2(rule.value), total)",
    replace: "round2(rule.value)",
    impact: "A fixed deposit larger than the total asks the client to pay more than the job costs.",
  },
  {
    id: "deposit-percent-divisor",
    file: "lib/deposit.ts",
    find: "round2((total * rule.value) / 100)",
    replace: "round2((total * rule.value) / 10)",
    impact: "Percentage deposits come out 10 times too large (30% becomes 300%).",
  },
  {
    id: "deposit-from-cost-floors",
    file: "lib/deposit.ts",
    find: "Math.ceil(cost / 100) * 100",
    replace: "Math.floor(cost / 100) * 100",
    impact: "Deposit suggested from cost rounds down instead of up, leaving the contractor short on materials.",
    tests: ["tests/unit/terms-deposit.test.ts", "tests/unit/pricing.test.ts"],
  },
  {
    id: "deposit-from-cost-uncapped",
    file: "lib/deposit.ts",
    find: "return Math.min(Math.ceil(cost / 100) * 100, total);",
    replace: "return Math.ceil(cost / 100) * 100;",
    impact: "Deposit suggested from cost can exceed the quote total when cost is close to the price.",
    tests: ["tests/unit/terms-deposit.test.ts", "tests/unit/pricing.test.ts"],
  },

  // --- lib/discount.ts (8 faults) ---
  {
    id: "discount-iva-rate",
    file: "lib/discount.ts",
    find: "export const IVA = 0.16;",
    replace: "export const IVA = 0.15;",
    impact: "IVA is calculated at 15% instead of 16%, undercharging tax on every quote.",
  },
  {
    id: "discount-split-iva-formula",
    file: "lib/discount.ts",
    find: "const base = round2(total / (1 + IVA));",
    replace: "const base = round2(total * (1 - IVA));",
    impact: "Agreed totals subtract 16% instead of dividing by 1.16, distorting base and IVA.",
  },
  {
    id: "discount-split-iva-odd-cent",
    file: "lib/discount.ts",
    find: "return { base, iva: round2(total - base) };",
    replace: "return { base, iva: round2(base * IVA) };",
    impact: "Base plus IVA stops adding up to the agreed total when an odd cent is left over.",
  },
  {
    id: "discount-full-total-no-iva",
    file: "lib/discount.ts",
    find: "return round2(subtotal + round2(subtotal * IVA));",
    replace: "return round2(subtotal);",
    impact: "Full total omits 16% IVA, breaking discount limits and savings figures.",
  },
  {
    id: "discount-percent-adds",
    file: "lib/discount.ts",
    find: "const base = round2(subtotal - discount);",
    replace: "const base = round2(subtotal + discount);",
    impact: "A percentage discount raises the subtotal instead of lowering it.",
  },
  {
    id: "discount-amount-adds",
    file: "lib/discount.ts",
    find: 'rule.type === "total" ? rule.value : round2(full - rule.value);',
    replace: 'rule.type === "total" ? rule.value : round2(full + rule.value);',
    impact: "A peso discount adds to the target instead of subtracting, silently cancelling the discount.",
  },
  {
    id: "discount-target-zero-guard",
    file: "lib/discount.ts",
    find: "if (target >= full || target <= 0) return { discount: 0, iva: round2(subtotal * IVA), total: full };",
    replace: "if (target > full || target < 0) return { discount: 0, iva: round2(subtotal * IVA), total: full };",
    impact: "A discount equal to the full total (or a $0 target) slips past the guard and turns the quote total into $0.00.",
  },
  {
    id: "discount-savings-sign",
    file: "lib/discount.ts",
    find: "return round2(fullTotal(q.subtotal) - q.total);",
    replace: "return round2(q.total - fullTotal(q.subtotal));",
    impact: "Savings shown to the contractor and client come out negative.",
  },

  // --- lib/extras.ts (5 faults) ---
  {
    id: "extras-max-total-boundary",
    file: "lib/extras.ts",
    find: "if (total > EXTRA_TOTAL_MAX) throw new AppError",
    replace: "if (total >= EXTRA_TOTAL_MAX) throw new AppError",
    impact: "An extra at the exact allowed maximum ($1,000,000) is wrongly rejected.",
  },
  {
    id: "extras-zero-allowed",
    file: "lib/extras.ts",
    find: "if (!(total > 0)) throw new AppError",
    replace: "if (total < 0) throw new AppError",
    impact: "A $0.00 or NaN extra is accepted and saved on the quote.",
  },
  {
    id: "extras-new-extra-no-round2",
    file: "lib/extras.ts",
    find: "const total = round2(input.total);",
    replace: "const total = input.total;",
    impact: "Sub-cent extra amounts (like $0.004) bypass the zero check and store fractional cents.",
  },
  {
    id: "extras-with-extra-no-round2",
    file: "lib/extras.ts",
    find: "return { ...q, extrasTotal: round2(q.extrasTotal + amount) };",
    replace: "return { ...q, extrasTotal: q.extrasTotal + amount };",
    impact: "Previewing an extra leaves floating-point noise (like 0.30000000000000004) in the balance.",
    tests: ["tests/unit/extras-owner.test.ts", "tests/unit/extras.test.ts"],
  },
  {
    id: "extras-cancelled-counts-in-balance",
    file: "lib/extras.ts",
    find: 'const isAccepted = (state: ExtraState) => state === "client" || state === "verbal";',
    replace: 'const isAccepted = (state: ExtraState) => state === "client" || state === "verbal" || state === "cancelled";',
    impact: "Cancelled extras stay counted in the balance the client is asked to pay.",
  },

  // --- lib/profit.ts (5 faults) ---
  {
    id: "profit-pct-divides-by-cost",
    file: "lib/profit.ts",
    find: "return price > 0 ? Math.round(((price - cost) / price) * 100) : null;",
    replace: "return price > 0 ? Math.round(((price - cost) / cost) * 100) : null;",
    impact: "Profit percentage divides by cost (markup) instead of price (margin), overstating profit.",
    tests: ["tests/unit/private-costs.test.ts", "tests/unit/discount.test.ts"],
  },
  {
    id: "profit-short-breakeven-as-loss",
    file: "lib/profit.ts",
    find: "if (cost > price) return `Pierdes ${money2(round2(cost - price))}`;",
    replace: "if (cost >= price) return `Pierdes ${money2(round2(cost - price))}`;",
    impact: "Breaking even (cost equals price) displays as a loss instead of $0.00 gain.",
    tests: ["tests/unit/private-costs.test.ts", "tests/unit/discount.test.ts"],
  },
  {
    id: "profit-cost-ignores-quantity",
    file: "lib/profit.ts",
    find: "cost += it.unitCost * it.quantity;",
    replace: "cost += it.unitCost;",
    impact: "Estimated job cost counts only one unit per line item instead of multiplying by quantity.",
    tests: ["tests/unit/private-costs.test.ts", "tests/unit/discount.test.ts"],
  },
  {
    id: "profit-discount-not-prorated",
    file: "lib/profit.ts",
    find: "sale = round2(subtotal > 0 ? sale - (discount * sale) / subtotal : sale);",
    replace: "sale = round2(subtotal > 0 ? sale - discount : sale);",
    impact: "Line items with a cost absorb the whole quote discount even when other items have no cost.",
  },
  {
    id: "profit-loss-text-warns-at-zero",
    file: "lib/profit.ts",
    find: "if (profit >= 0) return null;",
    replace: "if (profit > 0) return null;",
    impact: "Breaking even triggers a false below-cost warning when the contractor is not losing money.",
  },

  // --- lib/format.ts (5 faults) ---
  {
    id: "format-round2-drops-toprecision",
    file: "lib/format.ts",
    find: "return Math.round(Number((n * 100).toPrecision(15))) / 100;",
    replace: "return Math.round(n * 100) / 100;",
    impact: "Half-cent amounts with binary noise (like 0.03 * 9.5) round down instead of up.",
  },
  {
    id: "format-round2-floors",
    file: "lib/format.ts",
    find: "return Math.round(Number((n * 100).toPrecision(15))) / 100;",
    replace: "return Math.floor(Number((n * 100).toPrecision(15))) / 100;",
    impact: "Every rounded amount truncates cents down instead of rounding to the nearest cent.",
  },
  {
    id: "format-compact-drops-abs",
    file: "lib/format.ts",
    find: "if (compact && Math.abs(n) >= 1000)",
    replace: "if (compact && n >= 1000)",
    impact: "Negative amounts below -$1,000 lose compact k formatting because the minus sign breaks the check.",
  },
  {
    id: "format-thousands-comma-omitted",
    file: "lib/format.ts",
    find: 'digits.replace(/\\B(?=(\\d{3})+(?!\\d))/g, ",")',
    replace: "digits",
    impact: "Amounts of four or more digits render without thousands commas ($8676.80 instead of $8,676.80).",
  },
  {
    id: "format-money-exact-skips-round2",
    file: "lib/format.ts",
    find: "return Number.isInteger(round2(n)) ? money(n) : money2(n);",
    replace: "return Number.isInteger(n) ? money(n) : money2(n);",
    impact: "Unit prices like 7.999 show cents ($8.00) instead of rounding cleanly to whole pesos ($8).",
  },

  // --- lib/edit-line-items.ts (5 faults) ---
  {
    id: "edit-quantity-no-round2",
    file: "lib/edit-line-items.ts",
    find: "const c = round2(quantity);",
    replace: "const c = quantity;",
    impact: "Edited quantities keep more than two decimals instead of rounding to hundredths.",
  },
  {
    id: "edit-quantity-cap-relaxed",
    file: "lib/edit-line-items.ts",
    find: "  if (c > limit) {",
    replace: "  if (c > limit * 10) {",
    impact: "Edited quantities up to 10x the unit cap slip through without being rejected.",
  },
  {
    id: "edit-agreed-total-survives-item-change",
    file: "lib/edit-line-items.ts",
    find: 'const kept = changed && quote.discountRule?.type === "total" ? undefined : quote.discountRule;',
    replace: "const kept = quote.discountRule;",
    impact: "An agreed total stays pinned after adding more work, giving the new line items away for free.",
    tests: ["tests/unit/negotiate.test.ts", "tests/unit/edit-line-items.test.ts"],
  },
  {
    id: "edit-unit-price-ignored-same-qty",
    file: "lib/edit-line-items.ts",
    find: "items.push(unitPrice === prev.unitPrice ? prev : { ...prev, unitPrice, total: lineTotal(quantity, unitPrice) });",
    replace: "items.push(prev);",
    impact: "Changing a line item's unit price without changing its quantity silently keeps the old price.",
    tests: ["tests/unit/negotiate.test.ts", "tests/unit/edit-line-items.test.ts"],
  },
  {
    id: "edit-qty-change-keeps-old-total",
    file: "lib/edit-line-items.ts",
    find: "const newQuote: LineItem = { ...prev, quantity, unitPrice, total: lineTotal(quantity, unitPrice) };",
    replace: "const newQuote: LineItem = { ...prev, quantity, unitPrice, total: prev.total };",
    impact: "Changing a line item's quantity leaves its money total frozen at the old amount.",
  },
];

/** Files whose changes require running the mutation check in CI. */
export const WATCHED_FILES = [
  ...Object.keys(TESTS_BY_FILE),
  ...new Set(Object.values(TESTS_BY_FILE).flat()),
  "human/numeros.ts",
  "package.json",
  "scripts/mutation/faults.mjs",
  "scripts/mutation/run.mjs",
  "scripts/mutation/vitest.config.mjs",
  "tests/unit/mutation.test.ts",
  ".github/scripts/mutation-needed.mjs",
  ".github/workflows/ci.yml",
];
