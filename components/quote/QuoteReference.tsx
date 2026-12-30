import { ChevronDownIcon, MessageSquareQuoteIcon } from "lucide-react";
import EstimatedProfit from "@/components/EstimatedProfit";
import QuoteHistory from "@/components/quote/QuoteHistory";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import type { Quote, QuoteExtra } from "@/lib/types";

/** Reference material: the estimated profit, what happened and what the person told Coti. */
export default function QuoteReference({ quote, extras }: { quote: Quote; extras: readonly QuoteExtra[] }) {
  return (
    <>
      <EstimatedProfit items={quote.items} discount={quote.discount} />
      <QuoteHistory quote={quote} extras={extras} />

      {quote.transcript && (
        /* Reference item: closed and sunken, so it does not compete with the actions. */
        <Collapsible className="rounded-2xl bg-muted inset-shadow-well">
          <CollapsibleTrigger asChild>
            <Button variant="ghost" className="w-full justify-between rounded-2xl px-4 font-medium">
              <span className="flex items-center gap-2">
                {/* The note may have been voice or written: the title and the icon work for both. */}
                <MessageSquareQuoteIcon aria-hidden className="text-muted-foreground" />
                Lo que le contaste a Coti
              </span>
              <ChevronDownIcon
                data-icon="inline-end"
                className="text-muted-foreground transition-[rotate] duration-200 ease-out group-data-[state=open]/button:rotate-180"
              />
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent>
            <blockquote className="type-body-sm break-words px-4 pb-4 text-foreground">
              “{quote.transcript}”
            </blockquote>
          </CollapsibleContent>
        </Collapsible>
      )}
    </>
  );
}
