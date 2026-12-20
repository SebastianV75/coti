import { WORDMARK } from "@/lib/brand";
import { cn } from "@/lib/utils";

/*
 * Coti brand mark: "coti" in condensed Archivo, like a sign, and the electric
 * blue square dot. It is drawn with the strokes of lib/brand.ts so it is
 * identical to the icon and to the share images.
 */
export default function Logo({
  tone = "ink",
  size = "default",
  className,
}: {
  tone?: "ink" | "paper";
  size?: "sm" | "default" | "fluid";
  className?: string;
}) {
  const { dot } = WORDMARK;
  // Explicit width: inside a column flex the SVG would stretch and end up centered.
  const height = size === "sm" ? 1.125 : 1.375;
  // "fluid": takes the width of its container (the large brand in the landing page footer).
  const measurement = size === "fluid" ? { width: "100%", height: "auto" } : { height: `${height}rem`, width: `${(height * WORDMARK.w) / WORDMARK.h}rem` };
  return (
    <svg
      viewBox={`0 0 ${WORDMARK.w} ${WORDMARK.h}`}
      role="img"
      aria-label="Coti"
      style={measurement}
      className={cn(
        "block shrink-0",
        tone === "paper" ? "text-console-foreground" : "text-foreground",
        className
      )}
    >
      <path d={WORDMARK.d} fill="currentColor" />
      <rect
        x={dot.x}
        y={dot.y}
        width={dot.size}
        height={dot.size}
        rx={dot.r}
        className={tone === "paper" ? "fill-console-active" : "fill-primary"}
      />
    </svg>
  );
}
