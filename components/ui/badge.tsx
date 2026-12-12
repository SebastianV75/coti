import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"
import { Slot } from "radix-ui"

/*
 * Badge de Coti: un sello de talonario en mono. Los estados de cotización suben en
 * tinta conforme avanzan (punteado = borrador, contorno = en curso, relleno =
 * cobrado). El texto lleva el significado; el color lo refuerza.
 */
const badgeVariants = cva(
  "group/badge inline-flex h-7 w-fit shrink-0 items-center justify-center gap-1.5 overflow-hidden rounded-sm border-[1.5px] border-transparent px-2 font-mono text-[0.8125rem] font-semibold tracking-[0.04em] whitespace-nowrap uppercase tabular-nums transition-colors data-[dot=true]:before:size-2.5 data-[dot=true]:before:shrink-0 data-[dot=true]:before:rounded-[2px] data-[dot=true]:before:bg-current data-[dot=true]:before:content-[''] [&>svg]:pointer-events-none [&>svg]:size-3.5!",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground [a]:hover:bg-primary-hover",
        secondary: "bg-secondary text-secondary-foreground [a]:hover:bg-secondary-hover",
        outline: "border-input bg-card text-foreground [a]:hover:bg-muted",
        brand: "border-current/40 bg-primary-soft text-primary-soft-foreground",
        neutral: "border-dashed border-current/55 bg-neutral-soft text-neutral-soft-foreground",
        warning: "border-current/55 bg-warning-soft text-warning",
        info: "border-current/55 bg-info-soft text-info",
        success: "bg-success text-card",
        destructive: "border-current/45 bg-destructive-soft text-destructive",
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
