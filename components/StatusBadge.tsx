import type { QuoteStatus } from "@/lib/types";
import { STATUS_LABEL } from "@/lib/types";
import { Badge, type badgeVariants } from "@/components/ui/badge";
import type { VariantProps } from "class-variance-authority";

type Tone = NonNullable<VariantProps<typeof badgeVariants>["variant"]>;

/* Each quote status has a fixed tone throughout Coti. */
export const STATUS_TONE: Record<QuoteStatus, Tone> = {
  draft: "neutral",
  sent: "warning",
  accepted: "info",
  deposit_paid: "success",
  lost: "destructive",
};

export default function StatusBadge({
  status,
  overdue = false,
  className,
}: {
  status: QuoteStatus;
  /** Sent and its validity has passed (see isOverdue): it looks muted, like an old ticket. */
  overdue?: boolean;
  className?: string;
}) {
  return (
    <Badge variant={overdue ? "neutral" : STATUS_TONE[status]} className={className}>
      {overdue ? "Vencida" : STATUS_LABEL[status]}
    </Badge>
  );
}
