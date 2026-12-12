import { cn } from "@/lib/utils";

/* Folio como sello de talonario: mono, en tinta terracota y con marco. */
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
        "type-code inline-flex h-7 w-fit shrink-0 items-center rounded-sm border-[1.5px] border-current px-2 tracking-wide whitespace-nowrap text-primary-text tabular-nums",
        className
      )}
    >
      {children}
    </span>
  );
}
