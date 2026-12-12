"use client";

import { useEffect, useRef, useState } from "react";
import { LockIcon, TriangleAlertIcon } from "lucide-react";
import type { Quote } from "@/lib/types";
import { money2 } from "@/lib/format";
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

export default function CheckoutClient({ quote, businessName }: { quote: Quote; businessName: string }) {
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

      {/* El ticket de cobro: perforado, con el importe en tinta y corte de talón. */}
      <div className={cn("ticket-shadow", celebrar && "animate-thunk [animation-delay:200ms]")}>
        <div className="edge-perforated rounded-md bg-card">
          <div className="flex flex-col gap-1 bg-console px-6 pb-6 pt-7 text-console-foreground">
            <p className="type-caption text-console-muted">Estás pagando a</p>
            <h1 className="type-heading">{businessName}</h1>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="type-caption text-console-muted">Anticipo del 50%</span>
              <Folio className="text-console-active">{quote.folio}</Folio>
            </div>
            <p className="type-amount-xl mt-1 break-words">{money2(quote.anticipo)}</p>
            <p className="type-caption tnum text-console-muted">
              de un total de {money2(quote.total)} · el resto se paga al terminar
            </p>
          </div>
          <div className="ticket-cut [--notch:var(--secondary)]" />

          {state === "done" ? (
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
                <span className="type-caption text-muted-foreground">Falta al terminar</span>
                <span aria-hidden className="leader" />
                <span className="type-heading tnum text-foreground">{money2(quote.total - quote.anticipo)}</span>
              </p>
              <p className="type-micro mt-2 text-muted-foreground">Pago de prueba · no se cobró dinero real</p>
            </div>
        ) : (
          <form
            className="flex flex-col gap-5 px-6 py-6"
            onSubmit={(e) => {
              e.preventDefault();
              if (valid && state !== "paying") void pay();
            }}
          >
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
                className="w-full"
                disabled={!valid || state === "paying"}
                aria-busy={state === "paying"}
                aria-describedby={!valid && state === "form" ? "pago-faltan" : undefined}
              >
                <ButtonFaces
                  active={state === "paying" ? "paying" : "idle"}
                  faces={{
                    idle: <span className="truncate">Pagar {money2(quote.anticipo)}</span>,
                    paying: (
                      <>
                        <Spinner />
                        Procesando…
                      </>
                    ),
                  }}
                />
              </Button>
              {!valid && state === "form" && (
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
