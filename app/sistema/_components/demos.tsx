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
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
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

/* The width does not change between faces: the button does not jump on save. */
export function ButtonFacesDemo() {
  const [saved, setSaved] = useState(false);
  return (
    <Button variant="outline" onClick={() => setSaved((v) => !v)}>
      <ButtonFaces active={saved ? "ready" : "save"} faces={{ save: "Guardar cambios", ready: "Guardado" }} />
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

export function SheetDemo() {
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button variant="ghost-muted">Cambiar anticipo</Button>
      </SheetTrigger>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>Cambiar anticipo</SheetTitle>
          <SheetDescription className="tnum">Total con IVA: $12,180.00.</SheetDescription>
        </SheetHeader>
        <div className="flex gap-2 border-t-[1.5px] border-dashed border-cut pt-5">
          <SheetClose asChild>
            <Button variant="outline" className="flex-1">
              Cancelar
            </Button>
          </SheetClose>
          <SheetClose asChild>
            <Button className="flex-1">Guardar</Button>
          </SheetClose>
        </div>
      </SheetContent>
    </Sheet>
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
