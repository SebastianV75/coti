import { ChevronDownIcon, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CardContent } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";

/** One way to add prices: a row of the same card that opens in place. */
export default function AddOption({
  icon: Icon,
  title,
  text,
  open,
  onOpenChange,
  children,
}: {
  icon: LucideIcon;
  title: string;
  text: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: React.ReactNode;
}) {
  return (
    <Collapsible open={open} onOpenChange={onOpenChange}>
      <CollapsibleTrigger asChild>
        <Button
          variant="ghost"
          className="h-auto min-h-16 w-full justify-start gap-4 rounded-none px-(--card-spacing) py-3 text-left whitespace-normal -outline-offset-2! active:not-aria-[haspopup]:scale-100 active:bg-muted aria-expanded:bg-transparent"
        >
          <Icon aria-hidden className="size-5 text-muted-foreground" />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="type-heading text-foreground">{title}</span>
            <span className="type-caption font-normal text-muted-foreground">{text}</span>
          </span>
          <ChevronDownIcon className="text-muted-foreground transition-[rotate] duration-200 ease-out group-data-[state=open]/button:rotate-180" />
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <CardContent className="pt-2 pb-(--card-spacing)">{children}</CardContent>
      </CollapsibleContent>
    </Collapsible>
  );
}
