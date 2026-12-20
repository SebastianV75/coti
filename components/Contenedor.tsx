import { cn } from "@/lib/utils";

/**
 * Ancho y márgenes laterales de toda página: 1120 px como máximo, 16 px a los lados en celular,
 * 24 px desde `sm` y 32 px desde `xl`, donde la página convive con la barra lateral. El espacio
 * vertical y la distribución los pone cada pantalla.
 */
export default function Contenedor({
  as: Etiqueta = "div",
  className,
  ...props
}: React.ComponentProps<"div"> & { as?: "div" | "main" }) {
  return <Etiqueta className={cn("mx-auto max-w-pagina px-4 sm:px-6 xl:px-8", className)} {...props} />;
}
