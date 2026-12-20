/**
 * Known accessibility violations (serious or critical). Key: `<page>:<axe rule>`,
 * value: affected axe selectors. While they are here they do not break the suite; any new
 * violation does. The UI agent fixes them and deletes the entry.
 */
export const A11Y_BASELINE: Record<string, string[]> = {};
