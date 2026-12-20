import { WORDMARK } from "@/lib/brand";
import { cn } from "@/lib/utils";

/*
 * Marca de Coti: "coti" en Archivo condensada, como rótulo, y el punto
 * cuadrado azul eléctrico. Se dibuja con los trazos de lib/brand.ts para que sea
 * idéntica al ícono y a las imágenes para compartir.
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
  // Ancho explícito: dentro de un flex en columna el SVG se estiraría y quedaría centrado.
  const height = size === "sm" ? 1.125 : 1.375;
  // "fluid": ocupa el ancho de su contenedor (la marca grande del pie de la portada).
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
