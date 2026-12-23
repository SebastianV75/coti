"use client"

import { cn } from "@/lib/utils"
import { Collapsible as CollapsiblePrimitive } from "radix-ui"

function Collapsible({
  ...props
}: React.ComponentProps<typeof CollapsiblePrimitive.Root>) {
  return <CollapsiblePrimitive.Root data-slot="collapsible" {...props} />
}

function CollapsibleTrigger({
  ...props
}: React.ComponentProps<typeof CollapsiblePrimitive.CollapsibleTrigger>) {
  return (
    <CollapsiblePrimitive.CollapsibleTrigger
      data-slot="collapsible-trigger"
      {...props}
    />
  )
}

/* `clip` and not `hidden`: a save bar stuck to the bottom keeps working inside. Opens in 200 ms and closes in 150 ms: the system responds quickly on close.
   Inside something hidden there is no animation to wait for: Radix would never get its end and would leave the content mounted (a microphone on). */
function CollapsibleContent({
  className,
  ...props
}: React.ComponentProps<typeof CollapsiblePrimitive.CollapsibleContent>) {
  return (
    <CollapsiblePrimitive.CollapsibleContent
      data-slot="collapsible-content"
      className={cn(
        "overflow-clip ease-out data-[state=open]:animate-collapsible-down data-[state=open]:duration-200 data-[state=closed]:animate-collapsible-up data-[state=closed]:duration-150 in-[[hidden]]:animate-none!",
        className
      )}
      {...props}
    />
  )
}

export { Collapsible, CollapsibleTrigger, CollapsibleContent }
