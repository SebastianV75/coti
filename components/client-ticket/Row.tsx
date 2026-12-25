import { cn } from "@/lib/utils";

/** A line of the account on the client's paper: what it is, a dotted leader and the amount. */
export default function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={cn("flex items-baseline gap-2", strong && "mt-1 border-t-[1.5px] border-dashed border-cut pt-2.5")}>
      <dt className={cn(strong ? "type-heading text-foreground" : "type-caption text-muted-foreground", "leader-after")}>
        {label}
      </dt>
      <dd className={cn("tnum break-all text-right", strong ? "type-amount text-foreground" : "type-caption text-foreground")}>
        {value}
      </dd>
    </div>
  );
}
