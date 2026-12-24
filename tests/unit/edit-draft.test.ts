import { describe, expect, it } from "vitest";
import { detailsOf } from "@/components/edit-quote/details";
import { isEditDraft, overwrites, recoverDraft, type CurrentQuote, type EditDraft } from "@/components/edit-quote/draft";
import { bodyOf, rowsOf, type Row } from "@/components/edit-quote/useLineItems";
import { isOnboardingDraft } from "@/components/onboarding/draft";
import { parseUnsaved } from "@/lib/client/unsaved";
import { applyLineItems } from "@/lib/edit-line-items";
import { editQuoteBodySchema } from "@/lib/schemas";

const items = [
  { description: "Limpieza", quantity: 78, unit: "m²", unitPrice: 20 },
  { description: "Impermeabilizante", quantity: 78, unit: "m²", unitPrice: 210 },
];
const details = detailsOf({
  client: { name: "Laura", phone: "523312345678", address: "" },
  job: { description: "Impermeabilizar la azotea", timing: "", notes: "" },
} as unknown as Parameters<typeof detailsOf>[0]);
const now: CurrentQuote = { items, details, version: "v1" };
const catalog = [{ id: "c1", concept: "Sellado", unit: "ml", price: 180, category: "Impermeabilización" }];
const added: Row = { key: "n0", conceptId: "c1", description: "Sellado", unit: "ml", price: 180, priceText: "180", quantity: "12" };

/** The form as it was left, over `now`. */
const left = (changes: Partial<EditDraft> = {}): EditDraft => ({
  version: "v1",
  baseItems: items,
  rows: rowsOf(items),
  removesDiscount: false,
  baseDetails: details,
  details,
  ...changes,
});
/** Another quantity in the second line item. */
const rows80 = rowsOf(items).map((r, i) => (i === 1 ? { ...r, quantity: "80" } : r));
/** The quote after someone changed its prices elsewhere. */
const elsewhere: CurrentQuote = { ...now, version: "v2", items: [items[0], { ...items[1], unitPrice: 190 }] };

describe("recovering what was left in the editor", () => {
  it("over the same quote it comes back as it was", () => {
    const draft = recoverDraft(left({ rows: [...rows80, added], details: { ...details, name: "Lorena" } }), now, catalog)!;
    expect(draft.rows.map((r) => [r.description, r.quantity, r.lineItem])).toEqual([
      ["Limpieza", "78", 0],
      ["Impermeabilizante", "80", 1],
      ["Sellado", "12", undefined],
    ]);
    expect(draft.details.name).toBe("Lorena");
    expect(overwrites(draft, now)).toBe(false);
  });

  it("the keys do not clash with the concepts added afterwards", () => {
    const draft = recoverDraft(left({ rows: [...rows80, added] }), now, catalog)!;
    const keys = draft.rows.map((r) => r.key);
    expect(new Set(keys).size).toBe(3);
    expect(keys).not.toContain("n0");
  });

  it("if the prices changed elsewhere, it is kept in sight but it would overwrite them", () => {
    const draft = recoverDraft(left({ rows: rows80 }), elsewhere, catalog)!;
    expect(draft.rows[1].quantity).toBe("80");
    expect(draft.version).toBe("v1");
    expect(overwrites(draft, elsewhere)).toBe(true);
  });

  it("only details written: the new prices of the quote stay and it can be saved", () => {
    const draft = recoverDraft(left({ details: { ...details, address: "Roble 12" } }), elsewhere, catalog)!;
    expect(draft).toMatchObject({ version: "v2", baseItems: elsewhere.items });
    expect(draft.rows[1].priceText).toBe("190");
    expect(overwrites(draft, elsewhere)).toBe(false);
  });

  it("a detail changed elsewhere is only a conflict if it is the same one", () => {
    const changed: CurrentQuote = { ...now, details: { ...details, name: "Laura Díaz" } };
    const other = recoverDraft(left({ details: { ...details, address: "Roble 12" } }), changed, catalog)!;
    expect(other.details).toMatchObject({ name: "Laura Díaz", address: "Roble 12" });
    expect(overwrites(other, changed)).toBe(false);

    const same = recoverDraft(left({ details: { ...details, name: "Lorena" } }), changed, catalog)!;
    expect(same.details.name).toBe("Lorena");
    expect(overwrites(same, changed)).toBe(true);
  });

  it("nothing comes back if it was saved and the answer got lost", () => {
    const saved: CurrentQuote = {
      version: "v2",
      items: [items[0], { ...items[1], quantity: 80 }, { description: "Sellado", quantity: 12, unit: "ml", unitPrice: 180 }],
      details: { ...details, name: "Lorena Díaz", phone: "55 9876 5432" },
    };
    const draft = left({ rows: [...rows80, added], details: { ...details, name: " Lorena  Díaz", phone: "5598765432" } });
    expect(recoverDraft(draft, saved, catalog)).toBeNull();
    expect(overwrites(draft, saved)).toBe(true); // the line items go by position: the server would refuse them
  });

  it("an added concept is saved with the price on screen, also if Mis precios changed", () => {
    const draft = recoverDraft(left({ rows: [...rowsOf(items), added] }), now, [{ ...catalog[0], price: 200 }])!;
    expect(draft.rows[2]).toMatchObject({ conceptId: "c1", price: 200, priceText: "180" });
  });

  it("an added concept that left Mis precios stays as a free-form one", () => {
    const draft = recoverDraft(left({ rows: [...rowsOf(items), added] }), now, [])!;
    expect(draft.rows[2]).toMatchObject({ custom: { save: false }, description: "Sellado", priceText: "180", quantity: "12" });
    expect(draft.rows[2].conceptId).toBeUndefined();
  });
});

describe("what is sent on saving", () => {
  it("an added concept is saved with the price on screen, even if it went up in Mis precios meanwhile", () => {
    const { rows } = recoverDraft(left({ rows: [...rowsOf(items), added] }), now, catalog)!;
    const quote = { items: items.map((it) => ({ ...it, total: it.quantity * it.unitPrice })), missing: [] };
    const raised = [{ ...catalog[0], price: 230 }];
    const { lineItems } = editQuoteBodySchema.parse({ lineItems: bodyOf(rows), version: "v1" });
    expect(applyLineItems(quote, lineItems!, raised).items.at(-1)).toMatchObject({ description: "Sellado", unitPrice: 180, total: 2160 });
  });

  it("a line item that was already there only carries its price if the owner wrote another one", () => {
    const [first, second] = rowsOf(items);
    expect(bodyOf([first, { ...second, priceText: "190" }])).toEqual([
      { lineItem: 0, quantity: 78 },
      { lineItem: 1, quantity: 78, unitPrice: 190 },
    ]);
  });
});

describe("what the phone had and cannot be used", () => {
  const custom: Row = { key: "n1", custom: { save: false }, description: "", unit: "servicio", price: null, priceText: "", quantity: "1" };
  const edit = left({ rows: [...rows80, added, custom] });
  const row = { key: "m1", concept: "Sellado", unit: "ml", price: "", category: "Impermeabilización" };
  const onboarding = { step: 1, values: { name: "Azoteas" }, samples: [row], own: [] };

  it("a whole form is read as it was, also with fields still empty", () => {
    expect(parseUnsaved(JSON.stringify(edit), isEditDraft)).toEqual(edit);
    expect(parseUnsaved(JSON.stringify(onboarding), isOnboardingDraft)).toEqual(onboarding);
  });

  it("cut, empty or without one of its parts, it is as if there were nothing", () => {
    for (const text of ["", '{"version":', "null", "{}", "[]"]) {
      expect(parseUnsaved(text, isEditDraft), text).toBeNull();
      expect(parseUnsaved(text, isOnboardingDraft), text).toBeNull();
    }
    for (const part of ["version", "baseItems", "rows", "baseDetails", "details"])
      expect(parseUnsaved(JSON.stringify({ ...edit, [part]: undefined }), isEditDraft), part).toBeNull();
    for (const part of ["step", "values", "samples", "own"])
      expect(parseUnsaved(JSON.stringify({ ...onboarding, [part]: undefined }), isOnboardingDraft), part).toBeNull();
    expect(parseUnsaved(JSON.stringify({ ...edit, rows: [null] }), isEditDraft)).toBeNull();
    expect(parseUnsaved(JSON.stringify({ ...onboarding, own: [{}] }), isOnboardingDraft)).toBeNull();
  });
});
