"use client";

import { useEffect, useState } from "react";
import { ChevronDownIcon } from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { PROSE, type Topic } from "@/components/Topics";

/**
 * Help topics as questions that open: on the phone the full list is seen on one
 * screen and only what is needed is read. The first one arrives open. `#id` opens its topic.
 */
export default function CollapsibleTopics({ topics, children }: { topics: Topic[]; children?: React.ReactNode }) {
  const [openItems, setOpenItems] = useState<ReadonlySet<string>>(() => new Set(topics.slice(0, 1).map((t) => t.id)));

  // A link to /ayuda#cobrar opens that topic (on arrival or when tapping another link on the same page).
  useEffect(() => {
    const openFromAnchor = () => {
      const id = decodeURIComponent(window.location.hash.slice(1));
      if (id && topics.some((t) => t.id === id)) setOpenItems((prev) => new Set(prev).add(id));
    };
    openFromAnchor();
    window.addEventListener("hashchange", openFromAnchor);
    return () => window.removeEventListener("hashchange", openFromAnchor);
  }, [topics]);

  const applyChange = (id: string, open: boolean) =>
    setOpenItems((prev) => {
      const next = new Set(prev);
      if (open) next.add(id);
      else next.delete(id);
      return next;
    });

  return (
    <div className="flex max-w-[720px] flex-col gap-8">
      <ul className="flex flex-col overflow-clip rounded-2xl bg-card shadow-md">
        {topics.map((t) => (
          <li key={t.id} id={t.id} className="scroll-mt-32 border-dashed border-cut not-first:border-t-[1.5px]">
            <Collapsible open={openItems.has(t.id)} onOpenChange={(v) => applyChange(t.id, v)} className="group/topic">
              <h2 className="type-heading text-foreground">
                <CollapsibleTrigger className="flex min-h-14 w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors duration-150 ease-out hover:bg-muted/60 focus-visible:-outline-offset-3! sm:px-6">
                  {t.title}
                  <ChevronDownIcon
                    aria-hidden
                    className="size-5 shrink-0 text-muted-foreground transition-[rotate] duration-200 ease-out group-data-[state=open]/tema:rotate-180"
                  />
                </CollapsibleTrigger>
              </h2>
              <CollapsibleContent>
                <div className={`${PROSE} px-4 pb-5 sm:px-6`}>{t.content}</div>
              </CollapsibleContent>
            </Collapsible>
          </li>
        ))}
      </ul>
      {children}
    </div>
  );
}
