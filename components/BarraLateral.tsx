"use client";

import { PlusIcon } from "lucide-react";
import ColapsarBarra from "@/components/ColapsarBarra";
import Enlace from "@/components/Enlace";
import Logo from "@/components/Logo";
import Pestanas, { Rotulo } from "@/components/Pestanas";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { TooltipProvider } from "@/components/ui/tooltip";

/**
 * Barra lateral de escritorio (desde `xl`, parte de `TopBar`): logo, "Nueva cotización", las
 * secciones y la cuenta al pie. Fija y a todo el alto; ancha o angosta (solo íconos, ver
 * `ColapsarBarra`). Su ancho y el espacio que el cuerpo le deja salen de --barra-lateral en
 * globals.css. Lo que se esconde al angostarla lleva `data-etiqueta` y cada ícono dice su nombre
 * con un tooltip, que solo aparece angosta.
 */
export default function BarraLateral({
  items,
  active,
  cta,
  negocio,
}: {
  items: React.ComponentProps<typeof Pestanas>["items"];
  active?: string;
  cta: "primary" | "quiet";
  negocio: { nombre: string; responsable?: string; iniciales: string };
}) {
  return (
    // Sin contenido "flotable": el nombre se va en cuanto el puntero sale del ícono, no cuando se vuelve a mover.
    <TooltipProvider delayDuration={150} disableHoverableContent>
      <div
        data-slot="sidebar"
        className="fixed inset-y-0 left-0 hidden flex-col gap-4 overflow-x-hidden border-r-[1.5px] border-dashed border-cut bg-background px-3 pt-4 pb-3 xl:flex"
      >
        <div className="flex h-11 items-center">
          <Enlace
            href="/"
            aria-label="Coti, inicio"
            data-etiqueta=""
            className="flex h-11 min-w-0 items-center overflow-hidden rounded-lg"
          >
            {/* Margen y no relleno en el enlace: así encoge hasta cero y el botón queda centrado en la barra angosta. */}
            <Logo className="mx-3" />
          </Enlace>
          <ColapsarBarra />
        </div>
        {/* En /nueva queda marcado como la pantalla actual, sin azul: ahí el azul es generar. */}
        <Rotulo texto="Nueva cotización">
          <Button
            asChild
            size="sm"
            variant={cta === "primary" && active !== "nueva" ? "default" : "outline"}
            className="hit-44 w-full justify-start"
          >
            <Enlace href="/nueva" aria-current={active === "nueva" ? "page" : undefined}>
              <PlusIcon data-icon="inline-start" strokeWidth={2.5} />
              <span data-etiqueta="" className="min-w-0 overflow-hidden">
                Nueva cotización
              </span>
            </Enlace>
          </Button>
        </Rotulo>
        <Pestanas items={items} active={active} lateral className="flex flex-col gap-1" />
        {/* La cuenta al pie, tras la línea de corte: lleva a sus datos y a cerrar sesión. */}
        <div className="mt-auto border-t-[1.5px] border-dashed border-cut pt-3">
          <Rotulo texto="Mi negocio">
            <Enlace
              href="/negocio"
              className="ph-mask flex h-14 min-w-0 items-center gap-2.5 overflow-hidden rounded-lg px-1 transition-colors duration-150 hover:bg-muted"
            >
              <span className="sr-only">Mi negocio</span>
              <Avatar aria-hidden>
                <AvatarFallback className="bg-primary-soft text-xs font-semibold text-primary-soft-foreground">
                  {negocio.iniciales}
                </AvatarFallback>
              </Avatar>
              <span data-etiqueta="" className="flex min-w-0 flex-col leading-tight">
                <span className="truncate type-micro font-semibold text-foreground">{negocio.nombre}</span>
                {negocio.responsable && (
                  <span className="truncate type-micro text-muted-foreground">{negocio.responsable}</span>
                )}
              </span>
            </Enlace>
          </Rotulo>
        </div>
      </div>
    </TooltipProvider>
  );
}
