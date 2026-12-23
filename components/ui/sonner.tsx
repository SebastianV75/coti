"use client"

import { Toaster as Sonner, type ToasterProps } from "sonner"
import { CircleCheckIcon, InfoIcon, TriangleAlertIcon, OctagonXIcon, Loader2Icon } from "lucide-react"

/* Coti is light mode only. Notices appear at the bottom center, where the thumb is. */
const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      theme="light"
      position="bottom-center"
      // Above the bar stuck to the bottom (--app-bar) or the screen edge.
      offset={{ bottom: "calc(24px + var(--app-bar, 0px))" }}
      mobileOffset={{ bottom: "calc(16px + max(var(--app-bar, 0px), env(safe-area-inset-bottom, 0px)))" }}
      className="ph-mask toaster group !font-sans"
      icons={{
        success: <CircleCheckIcon className="size-5 text-success" />,
        info: <InfoIcon className="size-5 text-info" />,
        warning: <TriangleAlertIcon className="size-5 text-warning" />,
        error: <OctagonXIcon className="size-5 text-destructive" />,
        loading: <Loader2Icon className="size-5 animate-spin [animation-duration:700ms]" />,
      }}
      style={
        {
          "--normal-bg": "var(--inverse)",
          "--normal-text": "var(--inverse-foreground)",
          "--normal-border": "var(--inverse)",
          "--border-radius": "var(--radius-xl)",
        } as React.CSSProperties
      }
      toastOptions={{
        classNames: {
          toast: "cn-toast !text-[0.9375rem] !font-semibold !shadow-xl",
          // Sonner paints it dark gray for its white notice; ours is black.
          description: "!text-inverse-foreground/80",
        },
      }}
      {...props}
    />
  )
}

export { Toaster }
