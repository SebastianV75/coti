import { cn } from "@/lib/utils";

/* Folio impreso: mono en tinta azul. El marco queda solo para los sellos de estado. */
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
