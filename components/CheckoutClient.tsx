"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { CircleAlertIcon, FileTextIcon, LockIcon, MessageCircleQuestionMarkIcon, TriangleAlertIcon } from "lucide-react";
import type { Quote } from "@/lib/types";
import { money2, TEXTO, unidadPlural } from "@/lib/format";
import { apiError } from "@/lib/client/api-error";
import Logo from "@/components/Logo";
import Folio from "@/components/Folio";
import { cn } from "@/lib/utils";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { ButtonFaces } from "@/components/ui/button-faces";
import { linkDeDuda } from "@/lib/whatsapp";

/** "Impermeabilización de azotea" → "impermeabilización de azotea", para ir después de "Tu cotización de". */
const minuscula = (s: string) => `${s.charAt(0).toLowerCase()}${s.slice(1)}`;

export default function CheckoutClient({
  quote,
  businessName,
  businessPhone = "",
  vigencia = "",
  porConfirmar = [],
  bloqueada = false,
}: {
  quote: Quote;
  businessName: string;
  /** Teléfono del negocio para "Tengo una duda". Vacío: no se ofrece. */
  businessPhone?: string;
  /** Fecha hasta la que vale la cotización, ya escrita ("26 de diciembre de 2026"). */
  vigencia?: string;
  /** Lo que se confirma en la visita, ya sin los datos del cliente. */
  porConfirmar?: string[];
  /** Cotización de ejemplo de la demo: se ve el cobro, pero no se puede pagar. */
  bloqueada?: boolean;
}) {
  const [state, setState] = useState<"form" | "paying" | "done">(
    quote.status === "anticipo_pagado" ? "done" : "form"
  );
  const [name, setName] = useState("");
  const [card, setCard] = useState("");
  const [exp, setExp] = useState("");
  const [cvc, setCvc] = useState("");
  const [error, setError] = useState<string | null>(null);

  const valid = card.replace(/\s/g, "").length >= 15 && exp.length >= 4 && cvc.length >= 3;

  // Evita cobrar dos veces si tocan "Pagar" dos veces seguidas.
  const paying = useRef(false);

  // Al terminar de pagar, el formulario desaparece: el foco pasa al aviso para no perderse.
  const doneRef = useRef<HTMLParagraphElement>(null);
  const justPaid = useRef(false);
  useEffect(() => {
    if (state === "done" && justPaid.current) doneRef.current?.focus();
  }, [state]);

  // Solo se celebra el pago recién hecho; si ya estaba pagada, aparece quieta.
  const celebrar = state === "done" && quote.status !== "anticipo_pagado";
  // Perdida: el negocio ya no la sigue; cobrarla dejaría un pago sin trabajo detrás.
  const vencida = quote.status === "perdida";
  const saldo = Math.max(0, quote.total - quote.anticipo);
  const duda = linkDeDuda(businessPhone, quote.folio);
  const trabajo = quote.trabajo.descripcion.trim();

  async function pay() {
    if (paying.current) return;
    paying.current = true;
    setState("paying");
    setError(null);
    try {
      const res = await fetch(`/api/quotes/${quote.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "anticipo_pagado" }),
      });
      if (!res.ok) {
        // Error real de la API (cotización de ejemplo, límite de solicitudes…): se muestra tal cual.
        setError(await apiError(res, "No se pudo registrar el pago. Inténtalo otra vez."));
        setState("form");
        paying.current = false;
        return;
      }
      await new Promise((r) => setTimeout(r, 900));
      justPaid.current = true;
      setState("done");
    } catch {
      setError("Revisa tu conexión e inténtalo otra vez.");
      setState("form");
      paying.current = false;
    }
  }

  return (
    <div className="flex w-full max-w-[420px] flex-col gap-4">
      <div className="flex flex-col items-center gap-1 text-center">
        <Logo />
        <p className="type-eyebrow flex items-center gap-1.5 text-muted-foreground">
          <LockIcon aria-hidden className="size-3.5" />
          Cobro seguro
        </p>
      </div>

      {/* Primero lo que se paga: las partidas, los totales y lo que queda por confirmar. */}
      {!vencida && (
        <section aria-labelledby="cotizacion-titulo" className="ticket-shadow">
          <div className="edge-perforated flex flex-col gap-5 rounded-md bg-card px-6 pb-6 pt-7">
            <div className="flex flex-col gap-1">
              <p className="type-caption flex flex-wrap items-center gap-x-2 gap-y-1 text-muted-foreground">
                <span className="break-words">{businessName}</span>
                <Folio>{quote.folio}</Folio>
              </p>
              <h1 id="cotizacion-titulo" className="type-title break-words text-foreground">
                {trabajo ? `Tu cotización de ${minuscula(trabajo)}` : "Tu cotización"}
              </h1>
            </div>

            <ul
              aria-label="Conceptos"
              className="divide-y-[1.5px] divide-dashed divide-cut border-y-[1.5px] border-dashed border-cut"
            >
              {quote.items.map((it, i) => (
                <li key={i} className="flex items-start justify-between gap-3 py-3">
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <span className="type-body-sm break-words text-foreground">{it.descripcion}</span>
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
                    <li key={i} className="break-words">
                      {f}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <p className="type-micro text-muted-foreground">
              {/* Ya pagada, la vigencia no aplica y su fecha suele estar vencida. */}
              {vigencia && state !== "done" ? `Válida hasta el ${vigencia}. ` : ""}La emite {businessName}. Precios en pesos mexicanos.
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

      {/* El ticket de cobro: perforado, con el importe en tinta y corte de talón. */}
      <div className={cn("ticket-shadow", celebrar && "animate-thunk [animation-delay:200ms]")}>
        <div className="edge-perforated rounded-md bg-card">
          <div className="flex flex-col gap-1 bg-console px-6 pb-6 pt-7 text-console-foreground">
            <p className="type-caption text-console-muted">
              {vencida ? "Cotización de" : state === "done" ? "Pagado a" : "Estás pagando a"}
            </p>
            {vencida ? (
              <h1 className="type-heading">{businessName}</h1>
            ) : (
              <h2 className="type-heading">{businessName}</h2>
            )}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="type-caption text-console-muted">Anticipo del 50%</span>
              <Folio className="text-console-active">{quote.folio}</Folio>
            </div>
            <p className="type-amount-xl mt-1 break-words">{money2(quote.anticipo)}</p>
            <p className="type-caption tnum text-console-muted">
              de un total de {money2(quote.total)} · {TEXTO.saldo}: {money2(saldo)}
            </p>
          </div>
          <div className="ticket-cut [--notch:var(--secondary)]" />

          {vencida ? (
            <div className="flex flex-col items-center gap-2 px-6 py-9 text-center">
              <p role="status" className="type-title text-foreground">
                Esta cotización ya no está vigente
              </p>
              <p className="type-body text-muted-foreground">
                Si todavía quieres el trabajo, pídele a{" "}
                <strong className="font-semibold text-foreground">{businessName}</strong> una cotización nueva.
              </p>
            </div>
          ) : state === "done" ? (
            <div className="flex flex-col items-center gap-2 px-6 py-9 text-center">
              <span
                aria-hidden
                data-sello="Pagado"
                className={cn("sello mb-3 text-[1.75rem] text-success", celebrar && "animate-stamp [animation-delay:80ms]")}
              />
              <p
                ref={doneRef}
                tabIndex={-1}
                role="status"
                className={cn("type-title text-foreground outline-none", celebrar && "animate-rise [animation-delay:220ms]")}
              >
                Anticipo recibido
              </p>
              <p className={cn("type-body text-muted-foreground", celebrar && "animate-rise [animation-delay:270ms]")}>
                Le avisamos al negocio. Tu trabajo con{" "}
                <strong className="font-semibold text-foreground">{businessName}</strong>{" "}
                quedó apartado.
              </p>
              <p className="mt-3 flex w-full items-baseline gap-2 border-t-[1.5px] border-dashed border-cut pt-3">
                <span className="type-caption text-muted-foreground">{TEXTO.saldo}</span>
                <span aria-hidden className="leader" />
                <span className="type-heading tnum text-foreground">{money2(saldo)}</span>
              </p>
              <p className="type-micro mt-2 text-muted-foreground">Pago de prueba · no se cobró dinero real</p>
            </div>
        ) : (
          <form
            className="flex flex-col gap-5 px-6 py-6"
            onSubmit={(e) => {
              e.preventDefault();
              if (!bloqueada && valid && state !== "paying") void pay();
            }}
          >
            {bloqueada && (
              <Alert role="note">
                <CircleAlertIcon />
                <AlertTitle>Es un cobro de ejemplo</AlertTitle>
                <AlertDescription>
                  <p>
                    Crea una cotización nueva para probar el pago.{" "}
                    <Link href="/nueva" className="font-semibold text-foreground underline underline-offset-2">
                      Nueva cotización
                    </Link>
                  </p>
                </AlertDescription>
              </Alert>
            )}

            <FieldGroup className="gap-4">
              <Field>
                <FieldLabel htmlFor="pago-nombre">Nombre en la tarjeta</FieldLabel>
                <Input
                  id="pago-nombre"
                  autoComplete="cc-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={quote.cliente.nombre || "Nombre como aparece en la tarjeta"}
                />
              </Field>

              <Field>
                <FieldLabel htmlFor="pago-tarjeta">Número de tarjeta</FieldLabel>
                <Input
                  id="pago-tarjeta"
                  required
                  autoComplete="cc-number"
                  className="tnum"
                  value={card}
                  inputMode="numeric"
                  onChange={(e) => {
                    const digits = e.target.value.replace(/\D/g, "").slice(0, 16);
                    setCard(digits.replace(/(.{4})/g, "$1 ").trim());
                  }}
                  placeholder="4242 4242 4242 4242"
                />
              </Field>

              <div className="grid grid-cols-2 gap-3">
                <Field>
                  <FieldLabel htmlFor="pago-vence">Vence (mes/año)</FieldLabel>
                  <Input
                    id="pago-vence"
                    required
                    autoComplete="cc-exp"
                    className="tnum"
                    value={exp}
                    inputMode="numeric"
                    onChange={(e) => {
                      const d = e.target.value.replace(/\D/g, "").slice(0, 4);
                      setExp(d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d);
                    }}
                    placeholder="12/28"
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="pago-cvc">Código de atrás</FieldLabel>
                  <Input
                    id="pago-cvc"
                    required
                    autoComplete="cc-csc"
                    className="tnum"
                    value={cvc}
                    inputMode="numeric"
                    onChange={(e) => setCvc(e.target.value.replace(/\D/g, "").slice(0, 4))}
                    placeholder="123"
                  />
                </Field>
              </div>
            </FieldGroup>

            {error && (
              <Alert variant="destructive">
                <TriangleAlertIcon />
                <AlertTitle>No se pudo procesar el pago</AlertTitle>
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            <div className="flex flex-col gap-2">
              <Button
                type="submit"
                size="lg"
                // El importe no se corta: si no cabe en una línea, el botón crece.
                className="h-auto min-h-12 w-full whitespace-normal py-2.5"
                disabled={bloqueada || !valid || state === "paying"}
                aria-busy={state === "paying"}
                aria-describedby={!bloqueada && !valid && state === "form" ? "pago-faltan" : undefined}
              >
                <ButtonFaces
                  active={state === "paying" ? "paying" : "idle"}
                  faces={{
                    idle: <span className="text-balance text-center">Aceptar y apartar con {money2(quote.anticipo)}</span>,
                    paying: (
                      <>
                        <Spinner />
                        Procesando…
                      </>
                    ),
                  }}
                />
              </Button>
              {!bloqueada && !valid && state === "form" && (
                <FieldDescription id="pago-faltan" className="text-center">
                  Llena el número de tarjeta, la fecha y el código para pagar.
                </FieldDescription>
              )}
            </div>

            <p className="type-micro text-center text-muted-foreground">
              Pago de prueba para el demo. No se cobra dinero real.
            </p>
          </form>
        )}
        </div>
      </div>

      <p className="type-micro text-center text-muted-foreground">
        Protegido por Coti · Guadalajara, México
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
