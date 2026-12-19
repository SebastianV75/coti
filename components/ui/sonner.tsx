"use client"

import { Toaster as Sonner, type ToasterProps } from "sonner"
import { CircleCheckIcon, InfoIcon, TriangleAlertIcon, OctagonXIcon, Loader2Icon } from "lucide-react"

/* Coti es solo modo claro. Los avisos salen abajo al centro, donde está el pulgar. */
const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      theme="light"
      position="bottom-center"
      // Encima de la barra de secciones del celular (--barra-app) o del borde de la pantalla.
      mobileOffset={{ bottom: "calc(16px + max(var(--barra-app, 0px), env(safe-area-inset-bottom, 0px)))" }}
      className="ph-mask toaster group"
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
        },
      }}
      {...props}
    />
  )
}

export { Toaster }
