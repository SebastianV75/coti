import { cn } from "@/lib/utils";

/* Marca de Coti: la palabra en serif y el punto terracota. */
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
          "font-display font-semibold leading-none tracking-tight",
          size === "sm" ? "text-[1.375rem]" : "text-[1.625rem]",
          tone === "paper" ? "text-console-foreground" : "text-foreground"
        )}
      >
        coti
      </span>
      <span aria-hidden className="mb-0.5 size-[7px] rounded-full bg-primary" />
    </span>
  );
}
