import type { Values } from "@/components/business/fields";
import type { DraftRow } from "@/lib/price-rows";

/** What is kept on the phone until each step is saved. */
export type OnboardingDraft = { step: 0 | 1; values: Partial<Values>; samples: DraftRow[]; own: DraftRow[] };

const isText = (v: unknown) => typeof v === "string";
const areRows = (rows: unknown) =>
  Array.isArray(rows) && rows.every((r: Partial<DraftRow> | null) => [r?.key, r?.concept, r?.unit, r?.price, r?.category].every(isText));

/** What the phone had is whole: without its prices the second step could not be shown. */
export function isOnboardingDraft(saved: unknown): saved is OnboardingDraft {
  const d = saved as Partial<OnboardingDraft> | null;
  return (
    (d?.step === 0 || d?.step === 1) &&
    typeof d.values === "object" &&
    d.values !== null &&
    Object.values(d.values).every(isText) &&
    areRows(d.samples) &&
    areRows(d.own)
  );
}
