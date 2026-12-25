"use client";

import * as React from "react";
import AppLink from "@/components/AppLink";
import { clearQuoteListPlace, peekQuoteListPlace } from "@/lib/client/quote-list-place";
import { returnHrefForPlace } from "@/lib/quote-list-place";

type LinkProps = Omit<React.ComponentProps<typeof AppLink>, "href" | "scroll">;

/**
 * Back link on `/cotizacion/[id]` ("‹ Cotizaciones" on phones, "Todas las cotizaciones" on desktop).
 * If the contractor arrived from the dashboard list, returns to `/` or `/?todas=1` without forcing a scroll
 * to the top so `QuoteFilter` restores their search, filter, loaded rows and scroll place.
 * If they opened the quote link directly (or from `/nueva`), navigates to a clean `/` at the top.
 */
export function BackToQuotesLink({
  businessId,
  quoteId,
  onClick,
  ...props
}: LinkProps & { businessId: string; quoteId: string }) {
  const [target, setTarget] = React.useState<{ href: string; preserve: boolean }>({
    href: "/",
    preserve: false,
  });

  React.useLayoutEffect(() => {
    const place = peekQuoteListPlace({ businessId, quoteId });
    setTarget(place ? { href: returnHrefForPlace(place), preserve: true } : { href: "/", preserve: false });
  }, [businessId, quoteId]);

  return (
    <AppLink
      href={target.href}
      soon={target.preserve}
      scroll={!target.preserve}
      onClick={(e) => {
        onClick?.(e);
        if (!target.preserve) clearQuoteListPlace();
      }}
      {...props}
    />
  );
}

/**
 * Link that intentionally leaves any saved quote-list place behind (Logo, "Inicio", "Nueva cotización",
 * and leaving `/nueva`), so the contractor arrives at a clean dashboard at the top.
 */
export function ResetQuotesLink({
  href,
  onClick,
  ...props
}: React.ComponentProps<typeof AppLink>) {
  return (
    <AppLink
      href={href}
      onClick={(e) => {
        onClick?.(e);
        clearQuoteListPlace({ reset: href === "/" });
      }}
      {...props}
    />
  );
}
