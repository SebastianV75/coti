import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"
import { Slot } from "radix-ui"

/*
 * Badge de Coti. Los estados de cotización usan las variantes de tono
 * (neutral, warning, info, success, destructive) con una muestra cuadrada,
 * como las de un muestrario de pintura: el texto lleva el significado,
 * el color lo refuerza.
 */
const badgeVariants = cva(
  "group/badge inline-flex h-7 w-fit shrink-0 items-center justify-center gap-2 overflow-hidden rounded-md border border-transparent px-2.5 text-[0.8125rem] font-semibold whitespace-nowrap transition-colors has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2 data-[dot=true]:pl-1.5 data-[dot=true]:before:size-3.5 data-[dot=true]:before:shrink-0 data-[dot=true]:before:rounded-[3px] data-[dot=true]:before:bg-current data-[dot=true]:before:content-[''] [&>svg]:pointer-events-none [&>svg]:size-3.5!",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground [a]:hover:bg-primary-hover",
        secondary: "bg-secondary text-secondary-foreground [a]:hover:bg-secondary-hover",
        outline: "border-input bg-card text-foreground [a]:hover:bg-muted",
        brand: "bg-primary-soft text-primary-soft-foreground",
        neutral: "bg-neutral-soft text-neutral-soft-foreground",
        warning: "bg-warning-soft text-warning",
        info: "bg-info-soft text-info",
        success: "bg-success-soft text-success",
        destructive: "bg-destructive-soft text-destructive",
        console: "bg-console-line text-console-muted",
        ghost: "text-muted-foreground hover:bg-muted",
        link: "text-primary-text underline-offset-4 hover:underline",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

function Badge({
  className,
  variant = "default",
  dot = false,
  asChild = false,
  ...props
}: React.ComponentProps<"span"> &
  VariantProps<typeof badgeVariants> & { asChild?: boolean; dot?: boolean }) {
  const Comp = asChild ? Slot.Root : "span"

  return (
    <Comp
      data-slot="badge"
      data-variant={variant}
      data-dot={dot || undefined}
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  )
}

export { Badge, badgeVariants }
