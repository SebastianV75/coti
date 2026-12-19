"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  BanknoteIcon,
  CheckIcon,
  ChevronDownIcon,
  EyeIcon,
  FileTextIcon,
  LinkIcon,
  RefreshCwIcon,
  RotateCcwIcon,
} from "lucide-react";
import { CIERRE_DIALOGO_MS } from "@/lib/client/movimiento";
import { useRefrescar } from "@/lib/client/refrescar";
import { estadoAlReabrir, type Quote, type QuoteStatus } from "@/lib/types";
import { longDate, money2 } from "@/lib/format";
import { apiError } from "@/lib/client/api-error";
import { registrar } from "@/lib/client/analitica";
import Cambio from "@/components/Cambio";
import CambiarAnticipo from "@/components/CambiarAnticipo";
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

export default function QuoteActions({
  quote,
  preguntando = false,
  sinTelefono = false,
  anticipo = null,
  vencida = false,
}: {
  quote: Quote;
  /** Enviada y ya pasó su vigencia: el cliente no la puede aceptar hasta renovarla. */
  vencida?: boolean;
  /** Coti pide un dato arriba: WhatsApp deja de ser el botón azul hasta que se complete. */
  preguntando?: boolean;
  /** Sin teléfono, wa.me abriría un chat sin destinatario: el botón espera a que se escriba. */
  sinTelefono?: boolean;
  /** Con qué se edita el anticipo; null cuando el monto ya quedó acordado o no hay total. */
  anticipo?: { costo: number | null; condicionesPago: string } | null;
}) {
  const router = useRouter();
  const refrescar = useRefrescar();
  const [status, setStatus] = useState<QuoteStatus>(quote.status);
  // Lo que cambia en el servidor (el cliente acepta desde su link) llega aquí al refrescar;
  // Navegacion refresca al volver a la app.
  const [statusServidor, setStatusServidor] = useState(quote.status);
  if (quote.status !== statusServidor) {
    setStatusServidor(quote.status);
    setStatus(quote.status);
  }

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
    // Los que se confirman en un diálogo quedan fuera de este bloque y también desaparecen.
    const hadFocus =
      next === "perdida" ||
      next === "anticipo_pagado" || (actionsRef.current?.contains(document.activeElement) ?? false);
    // El siguiente paso sale de inmediato; si el servidor no lo guarda, se regresa y se avisa.
    const antes = status;
    setBusy(true);
    focusNext.current = hadFocus;
    setStatus(next);
    const r = await cambiarEstado(quote.id, next);
    if (r.ok) {
      refrescar();
    } else {
      focusNext.current = hadFocus;
      setStatus(antes);
      toast.error(r.titulo, { description: r.detalle });
    }
    setBusy(false);
  }

  async function renovar() {
    setBusy(true);
    try {
      const res = await fetch(`/api/quotes/${quote.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ renovar: true }),
      });
      if (res.ok) {
        toast.success("Renovaste la cotización", { description: "Ya puedes mandarle el seguimiento." });
        refrescar();
      } else {
        toast.error("No se pudo renovar", { description: await apiError(res, "Inténtalo otra vez.") });
      }
    } catch {
      toast.error("Sin conexión", { description: "Revisa tu internet e inténtalo otra vez." });
    }
    setBusy(false);
  }

  async function borrar() {
    setBusy(true);
    try {
      const res = await fetch(`/api/quotes/${quote.id}`, { method: "DELETE" });
      if (res.ok) {
        toast.success(`Borraste la cotización ${quote.folio}.`);
        router.replace("/");
        refrescar();
        return;
      }
      toast.error("No se pudo borrar", { description: await apiError(res, "Inténtalo otra vez.") });
    } catch {
      toast.error("Sin conexión", { description: "Revisa tu internet e inténtalo otra vez." });
    }
    setBusy(false);
  }

  // En $0.00 no hay nada que mandar: primero se agregan los conceptos.
  const sinConceptos = quote.items.length === 0;
  const draft = status === "borrador";
  const sent = status === "enviada";
  const expired = sent && vencida;
  const accepted = status === "aceptada";
  const paid = status === "anticipo_pagado";
  const lost = status === "perdida";

  const nextStep: Record<QuoteStatus, string> = {
    borrador: sinConceptos ? "Agrega los conceptos del trabajo para poder mandarla." : "Mándasela al cliente por WhatsApp.",
    enviada: expired
      ? "Ya venció y tu cliente no la puede aceptar. Renuévala para mandarle el seguimiento."
      : "Espera su respuesta o mándale un recordatorio.",
    aceptada: "Pídele el anticipo y márcalo cuando llegue.",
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
        <p className="type-amount-xl break-words text-foreground">
          <Cambio valor={quote.total}>{money2(quote.total)}</Cambio>
        </p>

        <div
          className={cn(
            "flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 rounded-lg px-4 py-3 transition-colors duration-300",
            paid ? "bg-success-soft text-success" : "bg-primary-soft text-primary-soft-foreground"
          )}
        >
          <p className="type-label flex items-center gap-1.5">
            {paid && <CheckIcon aria-hidden className="size-4" strokeWidth={2.5} />}
            {paid ? "Anticipo cobrado" : quote.anticipoRegla.tipo === "porcentaje"
                ? `Anticipo para arrancar (${quote.anticipoRegla.valor}%)`
                : "Anticipo para arrancar"}
          </p>
          <p className="type-amount break-words">
            <Cambio valor={quote.anticipo}>{money2(quote.anticipo)}</Cambio>
          </p>
        </div>
        {anticipo && (draft || sent) && <CambiarAnticipo quote={quote} {...anticipo} />}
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
        {accepted && quote.aceptadaPorCliente && quote.aceptadaAt && (
          <p className="type-caption text-muted-foreground">
            Tu cliente la aceptó desde su link el {longDate(quote.aceptadaAt)}.
          </p>
        )}
        {quote.followUpAt && ((sent && !expired) || accepted) && (
          <p className="type-caption text-muted-foreground">
            {/* Una fecha que ya pasó no se promete: se dice que ya toca. */}
            {Date.parse(quote.followUpAt) <= Date.now()
              ? `Le toca seguimiento desde el ${longDate(quote.followUpAt)}.`
              : `Te lo recordamos el ${longDate(quote.followUpAt)}.`}
          </p>
        )}
      </div>

      <div ref={actionsRef} className="flex flex-col gap-2.5 p-5">
        {/* El botón principal siempre es el siguiente paso; los demás quedan como secundarios. */}
        {draft && !sinConceptos && (
          <>
            {botonWa("Enviar por WhatsApp", waUrl, true, () => {
              void change("enviada");
            })}
            {avisoSinTelefono}
          </>
        )}

        {sent && (
          <>
            {expired ? (
              <Button size="lg" className="w-full" disabled={busy} aria-busy={busy} onClick={() => void renovar()}>
                <ButtonFaces
                  active={busy ? "busy" : "idle"}
                  faces={{
                    idle: (
                      <>
                        <RefreshCwIcon />
                        Renovar vigencia
                      </>
                    ),
                    busy: (
                      <>
                        <Spinner />
                        Renovando…
                      </>
                    ),
                  }}
                />
              </Button>
            ) : (
              <>
                {botonWa("Mandar seguimiento", waSeguimiento, true)}
                {avisoSinTelefono}
              </>
            )}
            <Button variant="outline" size="lg" className="w-full" disabled={busy} aria-busy={busy} onClick={() => change("aceptada")}>
              <ButtonFaces
                active={busy ? "busy" : "idle"}
                faces={{
                  idle: (
                    <>
                      <CheckIcon strokeWidth={2.5} />
                      Me dijo que sí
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
          </>
        )}

        {accepted && (
          <>
            {botonWa("Pedir el anticipo por WhatsApp", waSeguimiento, true)}
            {avisoSinTelefono}
            <Confirmar
              titulo={`¿Ya recibiste ${money2(quote.anticipo)}?`}
              texto="Revisa el depósito en tu banco antes de marcarlo. Después ya no se puede cambiar."
              cancelar="Todavía no"
              accion="Sí, ya lo recibí"
              onConfirmar={() => void change("anticipo_pagado")}
            >
              <Button variant="outline" size="lg" className="w-full" disabled={busy} aria-busy={busy}>
                <BanknoteIcon data-icon="inline-start" />
                Ya recibí el anticipo
              </Button>
            </Confirmar>
          </>
        )}

        {lost && (
          <Button variant="outline" size="lg" className="w-full" disabled={busy} onClick={() => void change(estadoAlReabrir(quote))}>
            <RotateCcwIcon data-icon="inline-start" />
            Reabrir cotización
          </Button>
        )}

        {/* Atajos: lo que se consulta de vez en cuando, en una sola fila para no apilar botones. */}
        {!sinConceptos && (
          <div className="mt-1 grid auto-cols-fr grid-flow-col gap-2">
            {sent && (
              <Atajo
                href={sinTelefono ? undefined : waUrl}
                etiqueta="Reenviar"
                nombre="Reenviar por WhatsApp"
                icono={<WhatsAppIcon />}
              />
            )}
            <Atajo href={`/api/quotes/${quote.id}/pdf`} etiqueta="Ver PDF" icono={<FileTextIcon />} />
            {!lost && <Atajo href={`/pagar/${quote.id}`} etiqueta="Vista del cliente" icono={<EyeIcon />} />}
          </div>
        )}

        {!sinConceptos && (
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
        )}
      </div>

      {!paid && !lost && (
        <>
          <Separator />
          <div className="flex items-center justify-between gap-2 px-3 py-1.5">
            {!sinConceptos && (
            <Button
              variant="ghost"
              size="sm"
              className="h-11"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(payUrl);
                  registrar("quote_link_copied");
                  // Copiar el link es mandarlo: el cliente solo puede aceptar una cotización enviada.
                  if (draft) void change("enviada");
                  setCopied(true);
                  toast.success("Link copiado", {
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
              {copied ? "Link copiado" : "Copiar link del cliente"}
            </Button>
            )}
            {draft ? (
              <Confirmar
                titulo="¿Borrar esta cotización?"
                texto={`Todavía no se la mandas a nadie. Se borra la ${quote.folio} y no se puede recuperar.`}
                cancelar="No, conservarla"
                accion="Sí, borrar"
                destructiva
                onConfirmar={() => void borrar()}
              >
                <Button variant="destructive-ghost" size="sm" className="h-11" disabled={busy}>
                  Borrar
                </Button>
              </Confirmar>
            ) : (
              <Confirmar
                titulo="¿Marcar como perdida?"
                texto={`La cotización de ${quote.cliente.nombre || "este cliente"} deja de contar en tus pendientes y tu cliente ya no la puede aceptar.`}
                cancelar="No, dejarla así"
                accion="Sí, marcar perdida"
                destructiva
                onConfirmar={() => void change("perdida")}
              >
                <Button variant="destructive-ghost" size="sm" className="h-11" disabled={busy}>
                  Marcar perdida
                </Button>
              </Confirmar>
            )}
          </div>
        </>
      )}
    </Card>
  );
}

/**
 * Acción de consulta: icono arriba y texto corto abajo, para que tres quepan en una fila del celular.
 * Sin `href` queda desactivada (WhatsApp sin teléfono). `nombre` alarga el texto para lector de pantalla.
 */
function Atajo({
  href,
  etiqueta,
  nombre,
  icono,
}: {
  href?: string;
  etiqueta: string;
  nombre?: string;
  icono: React.ReactNode;
}) {
  const clase = "h-auto min-h-16 w-full min-w-0 flex-col gap-1 px-2 py-2.5 whitespace-normal text-center leading-tight";
  if (!href) {
    return (
      <Button variant="outline" size="sm" className={clase} disabled aria-label={nombre} aria-describedby="wa-sin-telefono">
        {icono}
        {etiqueta}
      </Button>
    );
  }
  return (
    <Button asChild variant="outline" size="sm" className={clase}>
      <a href={href} target="_blank" rel="noreferrer" aria-label={nombre}>
        {icono}
        {etiqueta}
      </a>
    </Button>
  );
}

/** Pregunta antes de lo que no se deshace. `children` es el botón que la abre. */
function Confirmar({
  titulo,
  texto,
  cancelar,
  accion,
  destructiva = false,
  onConfirmar,
  children,
}: {
  titulo: string;
  texto: string;
  cancelar: string;
  accion: string;
  destructiva?: boolean;
  onConfirmar: () => void;
  children: React.ReactNode;
}) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>{children}</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{titulo}</AlertDialogTitle>
          <AlertDialogDescription>{texto}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{cancelar}</AlertDialogCancel>
          {/* El cambio se ve de inmediato y quita este botón de la pantalla: espera a que el diálogo se cierre. */}
          <AlertDialogAction
            variant={destructiva ? "destructive" : "default"}
            onClick={() => setTimeout(onConfirmar, CIERRE_DIALOGO_MS)}
          >
            {accion}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
