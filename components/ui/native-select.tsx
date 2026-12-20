import * as React from "react"
import { controlClass } from "@/components/ui/control"
import { cn } from "@/lib/utils"

/**
 * Browser `<select>` with the same look as `Input`: on phones it opens the native
 * picker, which is easier to use with the thumb than a custom menu.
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
