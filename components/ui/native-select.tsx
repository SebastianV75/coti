import * as React from "react"
import { cn } from "cn"

/**
 * `<select>` del navegador con el mismo aspecto que `Input`: en celular abre el selector
 * nativo, que es más fácil de usar con el pulgar que un menú propio.
 */
function NativeSelect({ className, ...props }: React.ComponentProps<"select">) {
  return (
    <select
      data-slot="native-select"
      className={cn(
        "h-12 w-full min-w-0 rounded-xl border border-input bg-card px-3 py-2 text-base text-foreground inset-shadow-well transition-[border-color,box-shadow] outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/25 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-[3px] aria-invalid:ring-destructive/20",
        className
      )}
      {...props}
    />
  )
}

export { NativeSelect }
