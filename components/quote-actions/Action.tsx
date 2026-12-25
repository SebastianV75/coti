"use client";

import { createContext, useContext } from "react";

/** Where the list of actions is being drawn: the card (on phones, its fixed bar) or the "Más acciones" sheet. */
export const ActionPlace = createContext<"card" | "sheet">("card");

/** Closes the "Más acciones" sheet after a task opened from it saves; null outside the sheet. */
export const CloseMoreSheet = createContext<(() => void) | null>(null);

/**
 * One action of the quote. The list is written once and drawn in both places: on phones the ones with `bar` stay
 * in the fixed bar and the rest go to the sheet; on desktop the card shows them all.
 */
export default function Action({ bar = false, children }: { bar?: boolean; children: React.ReactNode }) {
  const place = useContext(ActionPlace);
  if (place === "sheet") return bar ? null : children;
  return bar ? children : <div className="max-lg:hidden">{children}</div>;
}
