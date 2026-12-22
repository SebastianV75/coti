import { ChevronDownIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";

/** What the business commits to, the same text as in the PDF: it is read before accepting, not after downloading. */
export default function ClientTerms({ warranty, paymentTerms }: { warranty: string; paymentTerms: string }) {
  const terms = [
    { name: "Garantía", text: warranty.trim() },
    { name: "Forma de pago", text: paymentTerms.trim() },
  ].filter((t) => t.text);
  if (!terms.length) return null;
  return (
    <Collapsible className="rounded-lg bg-muted inset-shadow-well">
      <CollapsibleTrigger asChild>
        <Button type="button" variant="ghost" className="w-full justify-between rounded-lg px-4 font-medium">
          {terms.length === 2 ? "Garantía y forma de pago" : terms[0].name}
          <ChevronDownIcon
            data-icon="inline-end"
            className="text-muted-foreground transition-[rotate] duration-200 ease-out group-data-[state=open]/button:rotate-180"
          />
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <dl className="flex flex-col gap-3 px-4 pb-4">
          {terms.map((t) => (
            <div key={t.name}>
              <dt className={terms.length === 2 ? "type-eyebrow text-muted-foreground" : "sr-only"}>{t.name}</dt>
              <dd className="type-body-sm whitespace-pre-line text-foreground">{t.text}</dd>
            </div>
          ))}
        </dl>
      </CollapsibleContent>
    </Collapsible>
  );
}
