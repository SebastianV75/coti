import * as React from "react"
import { controlClass } from "@/components/ui/control"
import { cn } from "@/lib/utils"

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        controlClass,
        "flex field-sizing-content min-h-24 resize-none px-3.5 py-3 leading-normal placeholder:text-muted-foreground",
        className
      )}
      {...props}
    />
  )
}

export { Textarea }
