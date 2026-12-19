"use client";

import { useEffect, useRef, useState } from "react";
import { CheckIcon, CopyIcon, FileTextIcon, MessageCircleQuestionMarkIcon, TriangleAlertIcon } from "lucide-react";
import { toast } from "sonner";
import type { QuoteStatus } from "@/lib/types";
import type { QuoteCliente } from "@/lib/ganancia";
import { etiquetaAnticipo } from "@/lib/anticipo";
import { money2, TEXTO, unidadPlural } from "@/lib/format";
import { apiError } from "@/lib/client/api-error";
import Logo from "@/components/Logo";
import Folio from "@/components/Folio";
import WhatsAppIcon from "@/components/icons/WhatsAppIcon";
import { cn } from "@/lib/utils";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { linkDeComprobante, linkDeDuda } from "@/lib/whatsapp";

/** "Impermeabilización de azotea" → "impermeabilización de azotea", para ir después de "Tu cotización de". */
const minuscula = (s: string) => `${s.charAt(0).toLowerCase()}${s.slice(1)}`;

/** A dónde deposita el cliente. Sin CLABE no hay cuenta que mostrar. */
export type Cuenta = { clabe: string; banco: string; titular: string };

/**
 * Lo que ve el cliente en su link, sin cuenta: la cotización, el botón para aceptarla y, ya
 * aceptada, a dónde depositar el anticipo. Coti no cobra ni guarda datos de tarjetas.
 */
export default function VistaCliente({
  quote,
  version,
  businessName,
  businessPhone,
  cuenta,
  vigencia,
  vencida,
  porConfirmar,
}: {
  quote: QuoteCliente;
  /** Huella de esta versión (versionCliente): si el negocio la cambió, el servidor no la acepta. */
  version: string;
  businessName: string;
  /** Teléfono del negocio para "Tengo una duda". Vacío: no se ofrece. */
  businessPhone: string;
  cuenta: Cuenta | null;
  /** Fecha hasta la que vale la cotización, ya escrita ("26 de diciembre de 2026"). */
  vigencia: string;
  /** Pasó su vigencia sin que la aceptaran. */
  vencida: boolean;
  /** Lo que se confirma en la visita, ya sin los datos del cliente. */
  porConfirmar: string[];
}) {
  const [status, setStatus] = useState<QuoteStatus>(quote.status);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Al aceptar, el botón desaparece: el foco pasa al aviso para no perderse.
  const listoRef = useRef<HTMLParagraphElement>(null);
  const recienAceptada = status === "aceptada" && quote.status !== "aceptada";
  useEffect(() => {
    if (recienAceptada) listoRef.current?.focus();
  }, [recienAceptada]);

  const aceptada = status === "aceptada";
  const pagada = status === "anticipo_pagado";
  // Perdida: el negocio ya no la sigue. Vencida: los precios ya no están comprometidos.
  const cerrada = status === "perdida" || (vencida && !aceptada && !pagada);
  const saldo = Math.max(0, quote.total - quote.anticipo);
  const duda = linkDeDuda(businessPhone, quote.folio);
  const comprobante = linkDeComprobante(businessPhone, quote.folio, money2(quote.anticipo));
  const trabajo = quote.trabajo.descripcion.trim();

  async function aceptar() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/pagar/${quote.id}/aceptar`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ version }),
      });
      if (res.ok) setStatus(((await res.json()) as { status: QuoteStatus }).status);
      else setError(await apiError(res, "No se pudo registrar su respuesta. Inténtelo otra vez."));
    } catch {
      setError("Revise su conexión e inténtelo otra vez.");
    } finally {
      setBusy(false);
    }
  }

  // wrap-anywhere se hereda: un nombre larguísimo sin espacios se parte en vez de ensanchar la página.
  return (
    <div className="flex w-full max-w-[420px] flex-col gap-4 wrap-anywhere">
      <div className="flex justify-center">
        <Logo />
      </div>

      {/* Primero lo que se acepta: las partidas, los totales y lo que queda por confirmar. */}
      {!cerrada && (
        <section aria-labelledby="cotizacion-titulo" className="ticket-shadow">
          <div className="edge-perforated flex flex-col gap-5 rounded-md bg-card px-6 pb-6 pt-7">
            <div className="flex flex-col gap-1">
              <p className="type-caption flex flex-wrap items-center gap-x-2 gap-y-1 text-muted-foreground">
                <span>{businessName}</span>
                <Folio>{quote.folio}</Folio>
              </p>
              <h1 id="cotizacion-titulo" className="type-title text-foreground">
                {trabajo ? `Su cotización de ${minuscula(trabajo)}` : "Su cotización"}
              </h1>
            </div>

            <ul
              aria-label="Conceptos"
              className="divide-y-[1.5px] divide-dashed divide-cut border-y-[1.5px] border-dashed border-cut"
            >
              {quote.items.map((it, i) => (
                <li key={i} className="flex items-start justify-between gap-3 py-3">
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <span className="type-body-sm text-foreground">{it.descripcion}</span>
                    <span className="type-code tnum text-muted-foreground">
                      {it.cantidad} {unidadPlural(it.cantidad, it.unidad)}
                    </span>
                  </div>
                  <span className="type-body-sm tnum shrink-0 text-right font-semibold text-foreground">
                    {money2(it.total)}
                  </span>
                </li>
              ))}
            </ul>

            <dl className="flex flex-col gap-1.5">
              <Fila label="Subtotal" value={money2(quote.subtotal)} />
              <Fila label="IVA 16%" value={money2(quote.iva)} />
              <Fila label="Total" value={money2(quote.total)} strong />
            </dl>

            {porConfirmar.length > 0 && (
              <div className="flex flex-col gap-2 rounded-lg bg-muted px-4 py-3.5 inset-shadow-well">
                <p className="type-eyebrow text-muted-foreground">Por confirmar en la visita</p>
                <ul className="type-body-sm flex list-disc flex-col gap-1 pl-4 text-foreground marker:text-primary-text">
                  {porConfirmar.map((f, i) => (
                    <li key={i}>
                      {f}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <p className="type-micro text-muted-foreground">
              {/* Ya aceptada, la vigencia no aplica y su fecha puede estar vencida. */}
              {vigencia && !aceptada && !pagada ? `Válida hasta el ${vigencia}. ` : ""}La emite {businessName}. Precios en pesos mexicanos.
            </p>

            <div className="flex flex-col gap-2">
              <Button asChild variant="outline" className="w-full">
                <a href={`/api/quotes/${quote.id}/pdf`} target="_blank" rel="noreferrer">
                  <FileTextIcon data-icon="inline-start" />
                  Descargar PDF
                </a>
              </Button>
              {duda && (
                <Button asChild variant="ghost-muted" className="h-11 w-full">
                  <a href={duda} target="_blank" rel="noreferrer">
                    <MessageCircleQuestionMarkIcon data-icon="inline-start" />
                    Tengo una duda
                  </a>
                </Button>
              )}
            </div>
          </div>
        </section>
      )}

      {/* El talón: el importe en tinta y, debajo, lo que toca hacer. */}
      <div className={cn("ticket-shadow", recienAceptada && "animate-thunk [animation-delay:200ms]")}>
        <div className="edge-perforated rounded-md bg-card">
          <div className="flex flex-col gap-1 bg-console px-6 pb-6 pt-7 text-console-foreground">
            {cerrada ? (
              <>
                <p className="type-caption text-console-muted">Cotización de</p>
                <h1 className="type-heading">{businessName}</h1>
                <Folio className="mt-2 self-start text-console-active">{quote.folio}</Folio>
              </>
            ) : (
              <>
                <h2 className="type-caption text-console-muted">{etiquetaAnticipo(quote)} para apartar la fecha</h2>
                <p className="type-amount-xl mt-1">{money2(quote.anticipo)}</p>
                <p className="type-caption tnum text-console-muted">
                  de un total de {money2(quote.total)} · {TEXTO.saldo}: {money2(saldo)}
                </p>
              </>
            )}
          </div>
          <div className="ticket-cut [--notch:var(--secondary)]" />

          <div className="flex flex-col gap-4 px-6 py-7">
            {cerrada ? (
              <div className="flex flex-col items-center gap-2 text-center">
                <p role="status" className="type-title text-foreground">
                  Esta cotización ya no está vigente
                </p>
                <p className="type-body text-muted-foreground">
                  Si todavía quiere el trabajo, pídale a{" "}
                  <strong className="font-semibold text-foreground">{businessName}</strong> una cotización nueva.
                </p>
                {duda && (
                  <Button asChild variant="outline" className="mt-2 w-full">
                    <a href={duda} target="_blank" rel="noreferrer">
                      <WhatsAppIcon data-icon="inline-start" />
                      Escribirle por WhatsApp
                    </a>
                  </Button>
                )}
              </div>
            ) : pagada ? (
              <div className="flex flex-col items-center gap-2 text-center">
                <span aria-hidden data-sello="Pagado" className="sello mb-3 text-[1.75rem] text-success" />
                <p role="status" className="type-title text-foreground">
                  Anticipo recibido
                </p>
                <p className="type-body text-muted-foreground">
                  <strong className="font-semibold text-foreground">{businessName}</strong> ya recibió su anticipo. Su
                  trabajo quedó apartado.
                </p>
              </div>
            ) : aceptada ? (
              <>
                <div className="flex flex-col items-center gap-2 text-center">
                  <span
                    aria-hidden
                    data-sello="Aceptada"
                    className={cn("sello mb-3 text-[1.75rem] text-info", recienAceptada && "animate-stamp [animation-delay:80ms]")}
                  />
                  <p ref={listoRef} tabIndex={-1} role="status" className="type-title text-foreground outline-none">
                    Usted aceptó la cotización
                  </p>
                  <p className="type-body text-muted-foreground">
                    {cuenta
                      ? "Para apartar la fecha, deposite el anticipo a esta cuenta."
                      : `${businessName} le dirá cómo dar el anticipo para apartar la fecha.`}
                  </p>
                </div>
                {cuenta && <DatosCuenta cuenta={cuenta} negocio={businessName} folio={quote.folio} />}
                {comprobante && (
                  <Button asChild size="lg" variant={cuenta ? "default" : "outline"} className="w-full">
                    <a href={cuenta ? comprobante : (duda ?? comprobante)} target="_blank" rel="noreferrer">
                      <WhatsAppIcon data-icon="inline-start" />
                      {cuenta ? "Mandar mi comprobante" : "Escribirle por WhatsApp"}
                    </a>
                  </Button>
                )}
              </>
            ) : (
              <>
                {error && (
                  <Alert variant="destructive">
                    <TriangleAlertIcon />
                    <AlertTitle>No se guardó su respuesta</AlertTitle>
                    <AlertDescription>{error}</AlertDescription>
                  </Alert>
                )}
                <Button type="button" size="lg" className="w-full" disabled={busy || quote.items.length === 0} aria-busy={busy} onClick={aceptar}>
                  {busy ? <Spinner data-icon="inline-start" /> : <CheckIcon data-icon="inline-start" strokeWidth={2.5} />}
                  Acepto la cotización
                </Button>
                <p className="type-caption text-center text-muted-foreground">
                  {quote.items.length === 0
                    ? `${businessName} todavía está preparando esta cotización.`
                    : `Todavía no paga nada. Después le decimos cómo dar el anticipo a ${businessName}.`}
                </p>
              </>
            )}
          </div>
        </div>
      </div>

      <p className="type-micro text-center text-muted-foreground">
        Hecha con Coti. El trato y el pago son directamente con {businessName}.{" "}
        <a href="/privacidad#cliente" className="font-semibold text-foreground underline underline-offset-2">
          Cómo se usan sus datos
        </a>
      </p>
    </div>
  );
}

function Fila({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={cn("flex items-baseline gap-2", strong && "mt-1 border-t-[1.5px] border-dashed border-cut pt-2.5")}>
      <dt className={cn(strong ? "type-heading text-foreground" : "type-caption text-muted-foreground", "leader-after")}>
        {label}
      </dt>
      <dd className={cn("tnum break-all text-right", strong ? "type-amount text-foreground" : "type-caption text-foreground")}>
        {value}
      </dd>
    </div>
  );
}

function DatosCuenta({ cuenta, negocio, folio }: { cuenta: Cuenta; negocio: string; folio: string }) {
  const [copiada, setCopiada] = useState(false);
  useEffect(() => {
    if (!copiada) return;
    const t = setTimeout(() => setCopiada(false), 1800);
    return () => clearTimeout(t);
  }, [copiada]);

  return (
    <div className="flex flex-col gap-3 rounded-lg bg-muted px-4 py-3.5 inset-shadow-well">
      <div className="flex items-center justify-between gap-2">
        <dl className="min-w-0">
          <dt className="type-eyebrow text-muted-foreground">CLABE</dt>
          {/* En grupos para revisarla contra la app del banco; al copiar van los 18 dígitos juntos. */}
          <dd className="type-body-sm tnum font-mono font-semibold text-foreground">
            {cuenta.clabe.replace(/^(\d{3})(\d{3})(\d{11})(\d)$/, "$1 $2 $3 $4")}
          </dd>
        </dl>
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={copiada ? "CLABE copiada" : "Copiar CLABE"}
          className="size-11 shrink-0"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(cuenta.clabe);
              setCopiada(true);
              toast.success("CLABE copiada");
            } catch {
              toast.error("No se pudo copiar", { description: "Mantenga presionada la CLABE para copiarla." });
            }
          }}
        >
          <span
            key={copiada ? "ok" : "copiar"}
            aria-hidden
            className="flex transition-[opacity,scale,filter] duration-200 ease-out starting:scale-50 starting:opacity-0 starting:blur-[2px]"
          >
            {copiada ? <CheckIcon className="text-success" strokeWidth={2.5} /> : <CopyIcon />}
          </span>
        </Button>
      </div>
      <dl className="flex flex-col gap-3">
        {cuenta.banco && <Dato label="Banco" value={cuenta.banco} />}
        <Dato label="A nombre de" value={cuenta.titular || negocio} />
        <Dato label="Concepto" value={folio} />
      </dl>
    </div>
  );
}

function Dato({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="type-eyebrow text-muted-foreground">{label}</dt>
      <dd className="type-body-sm text-foreground">{value}</dd>
    </div>
  );
}
