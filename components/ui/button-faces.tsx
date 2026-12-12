import * as React from "react"
import { cn } from "@/lib/utils"

/*
 * Caras de un botón que cambia de estado ("Guardar" → "Guardando…").
 * Todas viven en la misma celda de la rejilla: el botón toma el ancho de la
 * más larga y no brinca al cambiar. La cara nueva entra con opacidad, 3 px de
 * desplazamiento y un desenfoque leve que une las dos y evita ver un cruce.
 * Solo la cara activa se anuncia; las demás quedan ocultas para el lector.
 */
function ButtonFaces<K extends string>({
  active,
  faces,
  className,
}: {
  active: K
  faces: Record<K, React.ReactNode>
  className?: string
}) {
  return (
    <span data-slot="button-faces" className={cn("grid min-w-0 place-items-center", className)}>
      {(Object.keys(faces) as K[]).map((key) => {
        const on = key === active
        return (
          <span
            key={key}
            aria-hidden={on ? undefined : true}
            data-active={on || undefined}
            className="col-start-1 row-start-1 inline-flex min-w-0 max-w-full items-center justify-center gap-2 transition-[opacity,translate,filter] duration-200 ease-out not-data-active:pointer-events-none not-data-active:translate-y-[3px] not-data-active:opacity-0 not-data-active:blur-[3px]"
          >
            {faces[key]}
          </span>
        )
      })}
    </span>
  )
}

export { ButtonFaces }
