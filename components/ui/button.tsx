import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"
import { Slot } from "radix-ui"

/*
 * Botón de Coti: una tecla con relieve. 48 px por defecto: se usa con el pulgar y
 * a veces con guantes. Un solo `default` (azul) por vista: es el siguiente paso.
 * Como enlace, se queda presionado mientras llega la página (components/Enlace.tsx).
 * Deshabilitado queda plano y hundido; ocupado (`aria-busy`) conserva su color.
 */
const raised =
  "key active:not-aria-[haspopup]:key-down has-data-pendiente:key-down disabled:not-aria-busy:translate-y-0.5 disabled:not-aria-busy:border-transparent disabled:not-aria-busy:bg-muted disabled:not-aria-busy:text-muted-foreground disabled:not-aria-busy:shadow-none disabled:not-aria-busy:inset-shadow-well"
const flat =
  "active:not-aria-[haspopup]:scale-[0.97] disabled:not-aria-busy:opacity-50"

const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-transparent bg-clip-padding font-semibold whitespace-nowrap transition-[background-color,border-color,color,box-shadow,scale,translate] duration-150 ease-out outline-none select-none [-webkit-tap-highlight-color:transparent] disabled:pointer-events-none aria-invalid:border-destructive [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-[1.125rem]",
  {
    variants: {
      variant: {
        default: cn(
          raised,
          "bg-primary text-primary-foreground [--edge:var(--primary-edge)] [--light:var(--shine)] hover:bg-primary-hover"
        ),
        inverse: cn(
          raised,
          "bg-inverse text-inverse-foreground [--edge:var(--inverse-edge)] [--light:var(--shine)] hover:bg-inverse-hover"
        ),
        outline: cn(
          raised,
          "border-input bg-card text-foreground [--edge:var(--input)] hover:bg-muted aria-expanded:bg-muted"
        ),
        secondary: cn(
          raised,
          "bg-secondary text-secondary-foreground hover:bg-secondary-hover aria-expanded:bg-secondary-hover"
        ),
        ghost: cn(flat, "text-foreground hover:bg-muted aria-expanded:bg-muted"),
        "ghost-muted": cn(flat, "text-muted-foreground hover:bg-muted hover:text-foreground"),
        destructive: cn(
          raised,
          "bg-destructive text-destructive-foreground [--edge:var(--destructive-edge)] [--light:var(--shine)] hover:bg-destructive/90"
        ),
        "destructive-ghost": cn(flat, "text-muted-foreground hover:bg-destructive-soft hover:text-destructive"),
        paper: cn(raised, "bg-console-foreground text-console [--edge:var(--neutral-edge)] hover:bg-card"),
        link: "h-auto! px-0! text-primary-text underline-offset-4 hover:underline disabled:opacity-50",
      },
      size: {
        default:
          "h-12 px-5 text-[0.9375rem] has-data-[icon=inline-end]:pr-4 has-data-[icon=inline-start]:pl-4",
        xs: "h-8 gap-1.5 rounded-lg px-2.5 text-[0.8125rem] [&_svg:not([class*='size-'])]:size-3.5",
        sm: "h-10 gap-1.5 rounded-lg px-3.5 text-sm has-data-[icon=inline-end]:pr-3 has-data-[icon=inline-start]:pl-3 [&_svg:not([class*='size-'])]:size-4",
        lg: "h-14 px-6 text-[1.0625rem] has-data-[icon=inline-end]:pr-5 has-data-[icon=inline-start]:pl-5 [&_svg:not([class*='size-'])]:size-5",
        icon: "size-12",
        "icon-xs": "size-8 rounded-lg [&_svg:not([class*='size-'])]:size-3.5",
        "icon-sm": "size-10 rounded-lg [&_svg:not([class*='size-'])]:size-4",
        "icon-lg": "size-14 rounded-full [&_svg:not([class*='size-'])]:size-6",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }) {
  const Comp = asChild ? Slot.Root : "button"

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
