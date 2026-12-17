"use client"

import * as React from "react"
import { cn } from "@/lib/utils"
import { Separator as SeparatorPrimitive } from "radix-ui"

function Separator({
  className,
  orientation = "horizontal",
  decorative = true,
  ...props
}: React.ComponentProps<typeof SeparatorPrimitive.Root>) {
  return (
    <SeparatorPrimitive.Root
      data-slot="separator"
      decorative={decorative}
      orientation={orientation}
      className={cn(
        /* Línea de corte: guiones, como en la impresión de un ticket. */
        "shrink-0 border-cut data-horizontal:w-full data-horizontal:border-t-[1.5px] data-horizontal:border-dashed data-vertical:self-stretch data-vertical:border-l-[1.5px] data-vertical:border-dashed",
        className
      )}
      {...props}
    />
  )
}

export { Separator }
