import type { QuoteStatus } from "@/lib/types";
import { STATUS_LABEL } from "@/lib/types";
import { Badge, type badgeVariants } from "@/components/ui/badge";
import type { VariantProps } from "class-variance-authority";

type Tone = NonNullable<VariantProps<typeof badgeVariants>["variant"]>;

/* Cada estado de cotización tiene un tono fijo en todo Coti. */
export const STATUS_TONE: Record<QuoteStatus, Tone> = {
  borrador: "neutral",
  enviada: "warning",
  aceptada: "info",
  anticipo_pagado: "success",
  perdida: "destructive",
};

export default function StatusBadge({
  status,
  className,
}: {
  status: QuoteStatus;
  className?: string;
}) {
  return (
    <Badge variant={STATUS_TONE[status]} dot className={className}>
      {STATUS_LABEL[status]}
    </Badge>
  );
}
