import { BanknoteIcon, CheckIcon, CircleCheckBigIcon, ClockIcon, FilePenLineIcon, HandCoinsIcon, SendIcon, XIcon, type LucideIcon } from "lucide-react";
import type { QuoteStatus } from "@/lib/types";
import { STATUS_LABEL } from "@/lib/types";
import { Badge, type badgeVariants } from "@/components/ui/badge";
import type { VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

type Tone = NonNullable<VariantProps<typeof badgeVariants>["variant"]>;

/* Each quote status has a fixed tone throughout Coti. */
export const STATUS_TONE: Record<QuoteStatus, Tone> = {
  draft: "neutral",
  sent: "warning",
  accepted: "info",
  deposit_paid: "success",
  finished: "warning",
  closed: "success",
  lost: "destructive",
};

/* And its own icon: in full sun, or for someone who does not tell the colors apart, the shape tells them. */
const STATUS_ICON: Record<QuoteStatus, LucideIcon> = {
  draft: FilePenLineIcon,
  sent: SendIcon,
  accepted: CheckIcon,
  deposit_paid: BanknoteIcon,
  finished: HandCoinsIcon,
  closed: CircleCheckBigIcon,
  lost: XIcon,
};

/* Without the stamp: in a list of many, only the ink and the icon. */
const PLAIN: Partial<Record<Tone, string>> = {
  neutral: "text-muted-foreground",
  warning: "text-warning",
  info: "text-info",
  success: "text-success",
  destructive: "text-destructive",
};

export default function StatusBadge({
  status,
  overdue = false,
  plain = false,
  className,
}: {
  status: QuoteStatus;
  /** Sent and its validity has passed (see isOverdue): it looks muted, like an old ticket. */
  overdue?: boolean;
  /** For the rows of a list; the stamp stays for the quote itself. */
  plain?: boolean;
  className?: string;
}) {
  const Icon = overdue ? ClockIcon : STATUS_ICON[status];
  if (plain) {
    return (
      <span className={cn("type-caption inline-flex items-center gap-1.5 font-semibold whitespace-nowrap", PLAIN[overdue ? "neutral" : STATUS_TONE[status]], className)}>
        <Icon aria-hidden strokeWidth={2.5} className="size-3.5 shrink-0" />
        {overdue ? "Vencida" : STATUS_LABEL[status]}
      </span>
    );
  }
  return (
    <Badge variant={overdue ? "neutral" : STATUS_TONE[status]} className={className}>
      <Icon aria-hidden strokeWidth={2.5} />
      {overdue ? "Vencida" : STATUS_LABEL[status]}
    </Badge>
  );
}
