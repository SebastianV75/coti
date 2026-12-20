import { cn } from "@/lib/utils";

/* Printed folio: mono in blue ink. The frame is kept only for status stamps. */
export default function Folio({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "type-code inline-flex w-fit shrink-0 items-center font-semibold tracking-wide whitespace-nowrap text-primary-text tabular-nums",
        className
      )}
    >
      {children}
    </span>
  );
}
