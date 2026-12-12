"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  BanknoteIcon,
  CheckIcon,
  ChevronDownIcon,
  FileTextIcon,
  LinkIcon,
} from "lucide-react";
import type { Quote, QuoteStatus } from "@/lib/types";
import { longDate, money2 } from "@/lib/format";
import { apiError } from "@/lib/client/api-error";
import { cn } from "@/lib/utils";
import { waLink } from "@/lib/whatsapp";
import WhatsAppIcon from "@/components/icons/WhatsAppIcon";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Spinner } from "@/components/ui/spinner";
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

/** `bloqueada`: cotización de ejemplo de la demo; se puede ver y mandar, pero no cambia de estado. */
export default function QuoteActions({ quote, bloqueada = false }: { quote: Quote; bloqueada?: boolean }) {
  const router = useRouter();
  const [status, setStatus] = useState<QuoteStatus>(quote.status);
  const [busy, setBusy] = useState(false);

  // Al cambiar de estado, el botón tocado desaparece: el foco pasa a la siguiente acción.
  const actionsRef = useRef<HTMLDivElement>(null);
  const focusNext = useRef(false);
  useEffect(() => {
    if (!focusNext.current) return;
    focusNext.current = false;
    actionsRef.current?.querySelector<HTMLElement>("a[href], button:not([disabled])")?.focus();
  }, [status]);

  // El origen se lee después de montar: si se lee durante el render, el HTML del
  // servidor y el del navegador no coinciden y React marca error de hidratación.
  const [origin, setOrigin] = useState("https://coti.mx");
  useEffect(() => setOrigin(window.location.origin), []);
  const payUrl = `${origin}/pagar/${quote.id}`;

  const message = `${quote.mensaje}\n\nTe dejo la cotización ${quote.folio}: ${payUrl}\n\nTotal ${money2(
    quote.total
  )} · Anticipo ${money2(quote.anticipo)}`;
  const waUrl = waLink(quote.cliente.telefono, message);

  async function change(next: QuoteStatus) {
    // Se revisa antes de deshabilitar el botón, que al deshabilitarse suelta el foco.
    // Solo si el foco estaba en estas acciones (enviar por WhatsApp abre otra pestaña).
    // "Marcar perdida" vive en un diálogo fuera de este bloque y también desaparece.
    const hadFocus =
      next === "perdida" || (actionsRef.current?.contains(document.activeElement) ?? false);
    setBusy(true);
    try {
      const res = await fetch(`/api/quotes/${quote.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: next }),
      });
      if (res.ok) {
        focusNext.current = hadFocus;
        setStatus(next);
        router.refresh();
      } else {
        toast.error("No se pudo guardar el cambio", {
          description: await apiError(res, "Inténtalo otra vez."),
        });
      }
    } catch {
      toast.error("Sin conexión", {
        description: "Revisa tu internet e inténtalo otra vez.",
      });
    } finally {
      setBusy(false);
    }
  }

  const sent = status === "enviada";
  const accepted = status === "aceptada";
  const paid = status === "anticipo_pagado";
  const lost = status === "perdida";

  const nextStep: Record<QuoteStatus, string> = {
    borrador: "Mándasela al cliente por WhatsApp.",
    enviada: "Espera la respuesta del cliente. Cuando diga que sí, márcala como aceptada.",
    aceptada: "Cobra el anticipo para apartar la fecha del trabajo.",
    anticipo_pagado: "Anticipo recibido. El trabajo quedó apartado.",
    perdida: "Esta cotización no siguió adelante.",
  };

  const whatsappButton = !paid && !lost && (
    <Button asChild variant={sent || accepted ? "outline" : "default"} size="lg" className="w-full">
      <a
        href={waUrl}
        target="_blank"
        rel="noreferrer"
        onClick={() => {
          if (!sent && !accepted && !bloqueada) void change("enviada");
        }}
      >
        <WhatsAppIcon data-icon="inline-start" />
        {sent ? "Reenviar por WhatsApp" : "Enviar por WhatsApp"}
      </a>
    </Button>
  );

  return (
    <Card className="gap-0 py-0 shadow-lg">
      <div className="flex flex-col gap-3 p-5">
        <p className="type-label text-muted-foreground">Total con IVA</p>
        <p className="type-amount-xl break-words text-foreground">{money2(quote.total)}</p>

        <div
          className={cn(
            "flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 rounded-xl px-4 py-3",
            paid ? "bg-success-soft text-success" : "bg-primary-soft text-primary-soft-foreground"
          )}
        >
          <p className="type-label flex items-center gap-1.5">
            {paid && <CheckIcon aria-hidden className="size-4" strokeWidth={2.5} />}
            {paid ? "Anticipo cobrado" : "Anticipo para arrancar (50%)"}
          </p>
          <p className="type-amount break-words">{money2(quote.anticipo)}</p>
        </div>
      </div>

      <div className="flex flex-col gap-1 border-y bg-muted px-5 py-4">
        <p className="type-eyebrow text-muted-foreground">Qué sigue</p>
        <p aria-live="polite" className="type-body-lg text-foreground">
          <span className="mark-highlight font-semibold">{nextStep[status]}</span>
        </p>
        {bloqueada && (
          <p className="type-caption text-muted-foreground">
            Es una cotización de ejemplo: en la demo no se le cambia el estado.
          </p>
        )}
        {quote.followUpAt && (sent || accepted) && (
          <p className="type-caption text-muted-foreground">
            Coti te recuerda darle seguimiento el {longDate(quote.followUpAt)}.
          </p>
        )}
      </div>

      <div ref={actionsRef} className="flex flex-col gap-2 p-5">
        {/* El botón principal siempre es el siguiente paso; los demás quedan como secundarios. */}
        {!sent && !accepted && whatsappButton}

        {sent && !bloqueada && (
          <Button size="lg" className="w-full" disabled={busy} onClick={() => change("aceptada")}>
            {busy ? (
              <>
                <Spinner data-icon="inline-start" />
                Guardando…
              </>
            ) : (
              <>
                <CheckIcon data-icon="inline-start" strokeWidth={2.5} />
                El cliente aceptó
              </>
            )}
          </Button>
        )}

        {accepted && (
          <Button asChild size="lg" className="w-full">
            <a href={`/pagar/${quote.id}`} target="_blank" rel="noreferrer">
              <BanknoteIcon data-icon="inline-start" />
              <span className="truncate">Cobrar anticipo · {money2(quote.anticipo)}</span>
            </a>
          </Button>
        )}

        {(sent || accepted) && whatsappButton}

        <Button asChild variant="outline" className="w-full">
          <a href={`/api/quotes/${quote.id}/pdf`} target="_blank" rel="noreferrer">
            <FileTextIcon data-icon="inline-start" />
            Ver PDF
          </a>
        </Button>

        <Collapsible className="mt-1 rounded-xl border bg-muted">
          <CollapsibleTrigger asChild>
            <Button variant="ghost" className="w-full justify-between rounded-xl px-4 font-medium">
              Ver el mensaje de WhatsApp
              <ChevronDownIcon
                data-icon="inline-end"
                className="text-muted-foreground transition-transform duration-200 group-data-[state=open]/button:rotate-180"
              />
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent>
            <p className="type-body-sm whitespace-pre-wrap break-words px-4 pb-4 text-foreground">
              {message}
            </p>
          </CollapsibleContent>
        </Collapsible>
      </div>

      <Separator />
      <div className="flex items-center justify-between gap-2 px-3 py-1.5">
        <Button
          variant="ghost"
          size="sm"
          className="h-11"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(payUrl);
              toast.success("Link de pago copiado", {
                description: "Pégalo en el chat del cliente.",
              });
            } catch {
              toast.error("No se pudo copiar el link", {
                description: "Abre el mensaje de WhatsApp y cópialo desde ahí.",
              });
            }
          }}
        >
          <LinkIcon data-icon="inline-start" />
          Copiar link de pago
        </Button>
        {!lost && !paid && !bloqueada && (
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="destructive-ghost" size="sm" className="h-11" disabled={busy}>
                Marcar perdida
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>¿Marcar como perdida?</AlertDialogTitle>
                <AlertDialogDescription>
                  La cotización de {quote.cliente.nombre} deja de contar en tus pendientes y ya no
                  se puede cobrar desde aquí.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>No, dejarla así</AlertDialogCancel>
                <AlertDialogAction variant="destructive" onClick={() => void change("perdida")}>
                  Sí, marcar perdida
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}
      </div>
    </Card>
  );
}
