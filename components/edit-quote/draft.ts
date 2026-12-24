import { FIELDS, type FieldKey } from "@/components/edit-quote/details";
import { itemsChanged, rowsOf, sameNumber, type EditableLineItem, type Row, type SelectableConcept } from "@/components/edit-quote/useLineItems";
import { normalizeName, normalizePhone } from "@/lib/client-details";

/* What is kept on the phone while a quote is edited, and how it meets the quote again. */

type Details = Record<FieldKey, string>;

/** The quote as the page has it now. */
export type CurrentQuote = { items: EditableLineItem[]; details: Details; version: string };

/** The form as it was left. `base*` and `version` are the quote it was written over. */
export type EditDraft = {
  version: string;
  baseItems: EditableLineItem[];
  rows: Row[];
  removesDiscount: boolean;
  baseDetails: Details;
  details: Details;
};

const isText = (v: unknown) => typeof v === "string";
const isNumber = (v: unknown) => typeof v === "number";
const areDetails = (d?: Partial<Details>) => FIELDS.every((f) => isText(d?.[f]));

/** What the phone had is a whole form. */
export function isEditDraft(saved: unknown): saved is EditDraft {
  const d = saved as Partial<EditDraft> | null;
  return (
    isText(d?.version) &&
    areDetails(d?.baseDetails) &&
    areDetails(d?.details) &&
    Array.isArray(d?.baseItems) &&
    d.baseItems.every((it) => isText(it?.description) && isText(it.unit) && isNumber(it.quantity) && isNumber(it.unitPrice)) &&
    Array.isArray(d.rows) &&
    d.rows.every(
      (r) => [r?.description, r?.unit, r?.quantity, r?.priceText].every(isText) && (r.price === null || isNumber(r.price))
    )
  );
}

const wrote = (d: Pick<EditDraft, "baseDetails" | "details">, field: FieldKey) => d.details[field].trim() !== d.baseDetails[field].trim();

export const detailsChanged = (d: Pick<EditDraft, "baseDetails" | "details">) => FIELDS.some((f) => wrote(d, f));

/** The same thing once saved: the server tidies up names and phones. */
function sameDetail(field: FieldKey, a: string, b: string): boolean {
  if (field === "phone") return (normalizePhone(a) ?? a.trim()) === (normalizePhone(b) ?? b.trim());
  // Notes keep their line breaks.
  if (field === "notes") return a.trim() === b.trim();
  return normalizeName(a) === normalizeName(b);
}

/** The quote already says what was written: it was saved and the answer never arrived. */
const alreadySaved = (rows: Row[], items: EditableLineItem[]) =>
  rows.length === items.length &&
  rows.every(
    (r, i) =>
      normalizeName(r.description) === normalizeName(items[i].description) &&
      r.unit === items[i].unit &&
      sameNumber(r.quantity, items[i].quantity) &&
      sameNumber(r.priceText, items[i].unitPrice)
  );

/** Added concepts against today's "Mis precios": what is saved has to be the price on screen. */
function withCatalog(row: Row, catalog: SelectableConcept[]): Row {
  if (row.conceptId === undefined) return row;
  const concept = catalog.find((c) => c.id === row.conceptId && c.concept === row.description && c.unit === row.unit);
  if (concept) return { ...row, price: concept.price };
  // It is no longer in the list, or it is another one now: it goes in as it was written.
  return { ...row, conceptId: undefined, custom: { save: false }, price: null };
}

/**
 * What was left, over the quote as it is now: what the person did not touch follows the quote, and what they wrote
 * stays as they wrote it. Null if there is nothing of theirs left to save.
 */
export function recoverDraft(saved: EditDraft, now: CurrentQuote, catalog: SelectableConcept[]): EditDraft | null {
  const baseDetails = { ...now.details };
  const details = { ...now.details };
  for (const f of FIELDS) {
    if (!wrote(saved, f) || sameDetail(f, saved.details[f], now.details[f])) continue;
    baseDetails[f] = saved.baseDetails[f];
    details[f] = saved.details[f];
  }
  const ownItems = itemsChanged(saved.rows, saved.baseItems) && !(saved.version !== now.version && alreadySaved(saved.rows, now.items));
  const draft: EditDraft = ownItems
    ? {
        version: saved.version,
        baseItems: saved.baseItems,
        // With keys of their own: the ones added from here on count from zero.
        rows: saved.rows.map((r, i) => ({ ...withCatalog(r, catalog), key: `r${i}` })),
        removesDiscount: saved.removesDiscount,
        baseDetails,
        details,
      }
    : { version: now.version, baseItems: now.items, rows: rowsOf(now.items), removesDiscount: false, baseDetails, details };
  return ownItems || detailsChanged(draft) ? draft : null;
}

/** The quote changed elsewhere right where the person wrote: saving would replace that without them knowing. */
export function overwrites(draft: EditDraft, now: CurrentQuote): boolean {
  return (
    (draft.version !== now.version && itemsChanged(draft.rows, draft.baseItems)) ||
    FIELDS.some(
      (f) => wrote(draft, f) && !sameDetail(f, draft.baseDetails[f], now.details[f]) && !sameDetail(f, draft.details[f], now.details[f])
    )
  );
}
