import "@/lib/client/old-phones";
import "@/lib/client/back-closes";
import { startTransition, useEffect, useLayoutEffect, useState } from "react";
import { hydrateRoot } from "react-dom/client";
import { AppRouterContext, type AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { PathnameContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import NewQuote from "@/components/new-quote/NewQuote";
import { getOtherDrafts, readCapture } from "@/components/new-quote/capture";
import Offline from "@/components/Offline";
import ChargeExtra from "@/components/quote-actions/ChargeExtra";
import SignOutButton from "@/components/SignOutButton";
import { Toaster } from "@/components/ui/sonner";
import { getPending, getUnsaved } from "@/lib/client/outbox";
import type { ClientExtra } from "@/lib/extras";

/**
 * What a tab of the test loads: Coti's real screens inside a small frame that does what Next's router would. It is
 * bundled as in production and each page load runs all of it again, so that what lives in memory starts from scratch.
 */

export type Route = "/" | "/nueva" | "/cotizacion/q1" | "/negocio";
export type Shown = { route: Route; extras: readonly ClientExtra[] };

const QUOTE = { id: "q1", folio: "COT-3", total: 11_600, extrasTotal: 0, deposit: 5800, client: { name: "Rosa", phone: "3316772210" }, job: { description: "Barda" } };

export function Frame({ shown: { route, extras }, router }: { shown: Shown; router: AppRouterInstance }) {
  return (
    <AppRouterContext.Provider value={router}>
      <PathnameContext.Provider value={route}>
        <Offline business="b1" />
        {route === "/nueva" && <NewQuote business="b1" initialExample={null} />}
        {route === "/cotizacion/q1" && <ChargeExtra user="u1" quote={QUOTE} extras={extras} noPhone={false} />}
        {route === "/negocio" && <SignOutButton user="u1" />}
        <Toaster />
      </PathnameContext.Provider>
    </AppRouterContext.Provider>
  );
}

/** Puts the page to work. The first value it shows has to be the one its HTML was made with. */
export function start(root: Element, first: Shown, router: AppRouterInstance) {
  let change: (next: Shown) => void = () => {};
  function Page() {
    const [shown, setShown] = useState(first);
    const [, setRoute] = useState(first.route);
    useEffect(() => void (change = setShown), []);
    // Next's router renders again as soon as it changes the screen, and with that React finishes with the one that left
    // before anything else runs. Without this a photo could finish in between, which does not happen in the real app.
    useLayoutEffect(() => setRoute(shown.route), [shown.route]);
    return <Frame shown={shown} router={router} />;
  }
  hydrateRoot(root, <Page />);
  return {
    /** As a transition, like Next's router: what changed on this screen before is painted first. */
    show: (next: Shown) => startTransition(() => change(next)),
    /** What the page holds in memory even if no screen shows it now. */
    memory: () => [readCapture("b1"), getPending(), getOtherDrafts(), getUnsaved()] as const,
  };
}
