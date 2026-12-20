"use client";

import { useState } from "react";
import { toast } from "sonner";
import { ChevronDownIcon, LinkIcon, TagsIcon, XCircleIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ButtonFaces } from "@/components/ui/button-faces";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

export function ToastDemo() {
  return (
    <div className="flex flex-wrap gap-3">
      <Button variant="outline" onClick={() => toast.success("Link de pago copiado")}>
        <LinkIcon data-icon="inline-start" />
        Aviso de éxito
      </Button>
      <Button
        variant="outline"
        onClick={() =>
          toast.error("No se pudo guardar el cambio", {
            description: "Revisa tu internet e inténtalo otra vez.",
          })
        }
      >
        <XCircleIcon data-icon="inline-start" />
        Aviso de error
      </Button>
    </div>
  );
}

/* El ancho no cambia entre caras: el botón no brinca al guardar. */
export function ButtonFacesDemo() {
  const [guardado, setGuardado] = useState(false);
  return (
    <Button variant="outline" onClick={() => setGuardado((v) => !v)}>
      <ButtonFaces active={guardado ? "listo" : "guardar"} faces={{ guardar: "Guardar cambios", listo: "Guardado" }} />
    </Button>
  );
}

export function ConfirmDemo() {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button variant="destructive-ghost">Marcar perdida</Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>¿Marcar como perdida?</AlertDialogTitle>
          <AlertDialogDescription>
            La cotización de Roberto Salas deja de contar en tus pendientes. Puedes volver a
            mandarla después si el cliente cambia de opinión.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>No, dejarla así</AlertDialogCancel>
          <AlertDialogAction variant="destructive">Sí, marcar perdida</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function CollapsibleDemo() {
  const [open, setOpen] = useState(false);
  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      className="w-full max-w-md rounded-xl border bg-muted"
    >
      <CollapsibleTrigger asChild>
        <Button variant="ghost" className="w-full justify-between rounded-xl px-4">
          Ver el mensaje de WhatsApp
          <ChevronDownIcon
            data-icon="inline-end"
            className="transition-transform duration-200 group-data-[state=open]/button:rotate-180"
          />
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="px-4 pb-4">
        <p className="type-body-sm whitespace-pre-wrap text-foreground">
          Hola Roberto, soy Sebastián de Impermeabilizaciones Valenzuela. Te dejo la cotización
          de la azotea de 80 m².
        </p>
      </CollapsibleContent>
    </Collapsible>
  );
}

export function TooltipDemo() {
  return (
    <TooltipProvider delayDuration={150}>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button variant="outline" size="icon" aria-label="Mis precios">
            <TagsIcon />
          </Button>
        </TooltipTrigger>
        <TooltipContent side="right">Mis precios</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
