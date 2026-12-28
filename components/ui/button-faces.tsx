import * as React from "react"
import { cn } from "@/lib/utils"

/*
 * Faces of a button that changes state ("Guardar" → "Guardando…").
 * All of them live in the same grid cell: the button takes the width of the
 * longest and does not jump on change. The new face enters with opacity, 3 px of
 * displacement and a slight blur that joins the two and avoids seeing a crossfade.
 * Only the active face is announced; the others stay hidden from the reader.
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
    <span data-slot="button-faces" className={cn("grid min-w-0 max-w-full place-items-center", className)}>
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
