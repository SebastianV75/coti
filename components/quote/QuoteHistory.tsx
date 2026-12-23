import { ChevronDownIcon, HistoryIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { dayText, longDate } from "@/lib/format";
import { eventText, historyOf } from "@/lib/job-progress";
import type { Quote } from "@/lib/types";

/** What happened to the quote and when, corrections included. The latest goes first: it is what is looked up. */
export default function QuoteHistory({ quote }: { quote: Quote }) {
  const events = [...historyOf(quote)].reverse();
  if (!events.length) return null;
  return (
    <Collapsible className="rounded-2xl bg-muted inset-shadow-well">
      <CollapsibleTrigger asChild>
        <Button variant="ghost" className="w-full justify-between rounded-2xl px-4 font-medium">
          <span className="flex items-center gap-2">
            <HistoryIcon aria-hidden className="text-muted-foreground" />
            Historial
          </span>
          <ChevronDownIcon
            data-icon="inline-end"
            className="text-muted-foreground transition-[rotate] duration-200 ease-out group-data-[state=open]/button:rotate-180"
          />
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <ol className="flex flex-col gap-2.5 px-4 pb-4">
          {events.map((e, i) => (
            <li key={`${e.at}-${i}`} className="flex flex-col">
              <span className="type-body-sm text-foreground">{eventText(e, (day) => dayText(day))}</span>
              <time dateTime={e.at} className="type-caption text-muted-foreground">
                {longDate(e.at)}
              </time>
            </li>
          ))}
        </ol>
      </CollapsibleContent>
    </Collapsible>
  );
}
