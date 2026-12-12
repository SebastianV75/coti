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
import { cambiarEstado, linkDePago, mensajeCotizacion, useOrigin } from "@/lib/client/enviar";
import { recordatorioMensaje } from "@/lib/seguimiento";
import { cn } from "@/lib/utils";
import { waLink } from "@/lib/whatsapp";
import WhatsAppIcon from "@/components/icons/WhatsAppIcon";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Spinner } from "@/components/ui/spinner";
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

/** `bloqueada`: cotización de ejemplo de la demo; se puede ver y mandar, pero no cambia de estado. */
export default function QuoteActions({
  quote,
  bloqueada = false,
  preguntando = false,
  sinTelefono = false,
}: {
  quote: Quote;
  bloqueada?: boolean;
  /** Coti pide un dato arriba: WhatsApp deja de ser el botón azul hasta que se complete. */
  preguntando?: boolean;
  /** Sin teléfono, wa.me abriría un chat sin destinatario: el botón espera a que se escriba. */
  sinTelefono?: boolean;
}) {
  const router = useRouter();
  const [status, setStatus] = useState<QuoteStatus>(quote.status);
  // Lo que cambia en el servidor (el cobro se paga en otra pestaña) llega aquí al refrescar.
  const [statusServidor, setStatusServidor] = useState(quote.status);
  if (quote.status !== statusServidor) {
    setStatusServidor(quote.status);
    setStatus(quote.status);
  }

  // El cobro se abre en otra pestaña: al volver, se vuelve a leer la cotización para ver si ya pagaron.
  const esperandoPago = status === "enviada" || status === "aceptada";
  useEffect(() => {
    if (!esperandoPago) return;
    const alVolver = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    document.addEventListener("visibilitychange", alVolver);
    return () => document.removeEventListener("visibilitychange", alVolver);
  }, [esperandoPago, router]);
  const [busy, setBusy] = useState(false);
  // El marcatextos solo se dibuja cuando el estado cambia aquí, no al abrir la página.
  const initialStatus = useRef(quote.status);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1800);
    return () => clearTimeout(t);
  }, [copied]);

  // Al cambiar de estado, el botón tocado desaparece: el foco pasa a la siguiente acción.
  const actionsRef = useRef<HTMLDivElement>(null);
  const focusNext = useRef(false);
  useEffect(() => {
    if (!focusNext.current) return;
    focusNext.current = false;
    actionsRef.current?.querySelector<HTMLElement>("a[href], button:not([disabled])")?.focus();
  }, [status]);

  const payUrl = linkDePago(useOrigin(), quote.id);
  const message = mensajeCotizacion(quote, payUrl);
  const waUrl = waLink(quote.cliente.telefono, message);
  // Enviada: el seguimiento; aceptada: el link del anticipo. El mismo texto que usa el tablero.
  const seguimiento = recordatorioMensaje({ ...quote, status }, payUrl);
  const waSeguimiento = waLink(quote.cliente.telefono, seguimiento);

  async function change(next: QuoteStatus) {
    // Se revisa antes de deshabilitar el botón, que al deshabilitarse suelta el foco.
    // Solo si el foco estaba en estas acciones (enviar por WhatsApp abre otra pestaña).
    // "Marcar perdida" vive en un diálogo fuera de este bloque y también desaparece.
    const hadFocus =
      next === "perdida" || (actionsRef.current?.contains(document.activeElement) ?? false);
    setBusy(true);
    const r = await cambiarEstado(quote.id, next);
    if (r.ok) {
      focusNext.current = hadFocus;
      setStatus(next);
      router.refresh();
    } else {
      toast.error(r.titulo, { description: r.detalle });
    }
    setBusy(false);
  }

  const sent = status === "enviada";
  const accepted = status === "aceptada";
  const paid = status === "anticipo_pagado";
  const lost = status === "perdida";

  const nextStep: Record<QuoteStatus, string> = {
    borrador: "Mándasela al cliente por WhatsApp.",
    enviada: "Dale seguimiento por WhatsApp. Cuando diga que sí, márcala como aceptada.",
    aceptada: "Mándale el link del anticipo por WhatsApp para apartar la fecha.",
    anticipo_pagado: "Anticipo recibido. El trabajo quedó apartado.",
    perdida: "Esta cotización no siguió adelante.",
  };

  /**
   * Botón de WhatsApp. Sin teléfono, wa.me abriría un chat sin destinatario: queda
   * desactivado y dice por qué (el aviso va una sola vez, debajo del botón principal).
   */
  const botonWa = (label: string, href: string, principal: boolean, onClick?: () => void) =>
    sinTelefono ? (
      <Button key={label} variant="outline" size="lg" className="w-full" disabled aria-describedby="wa-sin-telefono">
        <WhatsAppIcon data-icon="inline-start" />
        <span className="truncate">{label}</span>
      </Button>
    ) : (
      <Button key={label} asChild variant={principal && !preguntando ? "default" : "outline"} size="lg" className="w-full">
        <a href={href} target="_blank" rel="noreferrer" onClick={onClick}>
          <WhatsAppIcon data-icon="inline-start" />
          <span className="truncate">{label}</span>
        </a>
      </Button>
    );
  const avisoSinTelefono = sinTelefono && (
    <p id="wa-sin-telefono" className="type-caption text-center text-muted-foreground">
      Escribe el teléfono arriba para mandarla.
    </p>
  );

  return (
    <Card className="gap-0 py-0 shadow-lg">
      <div className="flex flex-col gap-3 p-5">
        <p className="type-eyebrow text-muted-foreground">Total con IVA</p>
        <p className="type-amount-xl break-words text-foreground">{money2(quote.total)}</p>

        <div
          className={cn(
            "flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 rounded-lg px-4 py-3",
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

      {/* Corte de talón: arriba el dinero, abajo lo que toca hacer. */}
      <div className="ticket-cut" />
      <div className="mx-3 mt-4 flex flex-col gap-1 rounded-xl bg-muted px-3 py-3.5 inset-shadow-well">
        <p className="type-eyebrow text-muted-foreground">Qué sigue</p>
        <p aria-live="polite" className="type-body-lg text-foreground">
          <span
            key={status}
            className={cn(
              "mark-highlight font-semibold",
              status !== initialStatus.current && "animate-highlight"
            )}
          >
            {nextStep[status]}
          </span>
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

      <div ref={actionsRef} className="flex flex-col gap-2.5 p-5">
        {/* El botón principal siempre es el siguiente paso; los demás quedan como secundarios. */}
        {!sent && !accepted && !paid && !lost && (
          <>
            {botonWa("Enviar por WhatsApp", waUrl, true, () => {
              if (!bloqueada) void change("enviada");
            })}
            {avisoSinTelefono}
          </>
        )}

        {sent && (
          <>
            {botonWa("Mandar seguimiento", waSeguimiento, true)}
            {avisoSinTelefono}
            {!bloqueada && (
              <Button variant="outline" size="lg" className="w-full" disabled={busy} aria-busy={busy} onClick={() => change("aceptada")}>
                <ButtonFaces
                  active={busy ? "busy" : "idle"}
                  faces={{
                    idle: (
                      <>
                        <CheckIcon strokeWidth={2.5} />
                        El cliente aceptó
                      </>
                    ),
                    busy: (
                      <>
                        <Spinner />
                        Guardando…
                      </>
                    ),
                  }}
                />
              </Button>
            )}
            {botonWa("Reenviar por WhatsApp", waUrl, false)}
          </>
        )}

        {accepted && (
          <>
            {botonWa("Mandar link de anticipo por WhatsApp", waSeguimiento, true)}
            {avisoSinTelefono}
            {/* Abre el cobro tal como lo ve el cliente: sirve para probar el pago. */}
            <Button asChild variant="outline" size="lg" className="w-full">
              <a href={`/pagar/${quote.id}`} target="_blank" rel="noreferrer">
                <BanknoteIcon data-icon="inline-start" />
                <span className="truncate">Cobrar anticipo · {money2(quote.anticipo)}</span>
              </a>
            </Button>
          </>
        )}

        <Button asChild variant="outline" className="w-full">
          <a href={`/api/quotes/${quote.id}/pdf`} target="_blank" rel="noreferrer">
            <FileTextIcon data-icon="inline-start" />
            Ver PDF
          </a>
        </Button>

        <Collapsible className="mt-1 rounded-xl bg-muted inset-shadow-well">
          <CollapsibleTrigger asChild>
            <Button variant="ghost" className="w-full justify-between rounded-xl px-4 font-medium">
              Ver el mensaje de WhatsApp
              <ChevronDownIcon
                data-icon="inline-end"
                className="text-muted-foreground transition-[rotate] duration-200 ease-out group-data-[state=open]/button:rotate-180"
              />
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent>
            {/* El mensaje se ve como le llega al cliente: un globo de chat. */}
            <div className="px-3 pb-3">
              <p className="type-body-sm whitespace-pre-wrap break-words rounded-xl rounded-tr-none bg-success-soft px-3.5 py-3 text-foreground shadow-sm">
                {sent || accepted ? seguimiento : message}
              </p>
            </div>
          </CollapsibleContent>
        </Collapsible>
      </div>

      {!paid && !lost && (
        <>
          <Separator />
          <div className="flex items-center justify-between gap-2 px-3 py-1.5">
            <Button
              variant="ghost"
              size="sm"
              className="h-11"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(payUrl);
                  setCopied(true);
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
              {/* El icono cambia a palomita un momento: confirma sin esperar al aviso. */}
              <span
                key={copied ? "ok" : "link"}
                data-icon="inline-start"
                aria-hidden
                className="flex transition-[opacity,scale,filter] duration-200 ease-out starting:scale-50 starting:opacity-0 starting:blur-[2px]"
              >
                {copied ? <CheckIcon className="text-success" strokeWidth={2.5} /> : <LinkIcon />}
              </span>
              {copied ? "Link copiado" : "Copiar link de pago"}
            </Button>
            {!bloqueada && (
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
                      La cotización de {quote.cliente.nombre || "este cliente"} deja de contar en tus pendientes y ya no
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
        </>
      )}
    </Card>
  );
}
