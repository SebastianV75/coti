import { cn } from "@/lib/utils";

/* Marca de Coti: la palabra en Archivo condensada, como rótulo, y el punto terracota. */
export default function Logo({
  tone = "ink",
  size = "default",
  className,
}: {
  tone?: "ink" | "paper";
  size?: "sm" | "default";
  className?: string;
}) {
  return (
    <span className={cn("inline-flex items-baseline gap-1", className)}>
      <span
        className={cn(
          "font-display font-extrabold leading-none [font-stretch:75%]",
          size === "sm" ? "text-[1.5rem]" : "text-[1.875rem]",
          tone === "paper" ? "text-console-foreground" : "text-foreground"
        )}
      >
        coti
      </span>
      <span aria-hidden className="mb-[3px] size-2 rounded-[2px] bg-primary" />
    </span>
  );
}
