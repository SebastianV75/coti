import * as React from "react"
import { controlClass } from "@/components/ui/control"
import { cn } from "@/lib/utils"

/**
 * `<select>` del navegador con el mismo aspecto que `Input`: en celular abre el selector
 * nativo, que es más fácil de usar con el pulgar que un menú propio.
 */
function NativeSelect({ className, ...props }: React.ComponentProps<"select">) {
  return (
    <select
      data-slot="native-select"
      className={cn(
        controlClass,
        "h-12 min-w-0 px-3 py-2 disabled:pointer-events-none",
        className
      )}
      {...props}
    />
  )
}

export { NativeSelect }
