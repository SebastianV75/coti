"use client";

import { useState } from "react";
import type { Quote } from "@/lib/types";
import { money2 } from "@/lib/format";

export default function CheckoutClient({ quote }: { quote: Quote }) {
  const [state, setState] = useState<"form" | "paying" | "done">(
    quote.status === "anticipo_pagado" ? "done" : "form"
  );
  const [name, setName] = useState("");
  const [card, setCard] = useState("");
  const [exp, setExp] = useState("");
  const [cvc, setCvc] = useState("");
  const [error, setError] = useState<string | null>(null);

  const valid = card.replace(/\s/g, "").length >= 15 && exp.length >= 4 && cvc.length >= 3;

  async function pay() {
    setState("paying");
    setError(null);
    try {
      const res = await fetch(`/api/quotes/${quote.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "anticipo_pagado" }),
      });
      if (!res.ok) throw new Error();
      await new Promise((r) => setTimeout(r, 900));
      setState("done");
    } catch {
      setError("No se pudo procesar el pago. Revisa tu conexión e inténtalo otra vez.");
      setState("form");
    }
  }

  return (
    <div className="w-full max-w-[400px]">
      <div className="mb-4 text-center">
        <p className="display text-[22px] text-ink">coti</p>
        <p className="text-[13px] text-muted-foreground">Cobro seguro</p>
      </div>

      <div className="overflow-hidden rounded-2xl bg-white shadow-[0_20px_60px_-30px_rgba(28,25,20,0.5)]">
        <div className="bg-[#17140f] px-6 py-5 text-white">
          <p className="text-[13px] text-white/70">Estás pagando a</p>
          <p className="mt-0.5 text-[16px] font-semibold">Impermeabilizaciones Valenzuela</p>
          <p className="mt-3 text-[13px] text-white/70">
            Anticipo del 50% · {quote.folio}
          </p>
          <p className="tnum mt-0.5 break-words text-[34px] font-semibold leading-tight">
            {money2(quote.anticipo)}
          </p>
          <p className="tnum mt-1 text-[13px] text-white/70">
            de un total de {money2(quote.total)} · el resto se paga al terminar
          </p>
        </div>

        {state === "done" ? (
          <div className="px-6 py-10 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-green-soft text-[22px] text-green">
              ✓
            </div>
            <p className="mt-4 text-[17px] font-semibold text-ink">Anticipo recibido</p>
            <p className="mt-1 text-[15px] leading-relaxed text-muted-foreground">
              Le avisamos al negocio. Tu trabajo con{" "}
              <strong className="text-ink">Impermeabilizaciones Valenzuela</strong> quedó apartado.
            </p>
            <p className="mt-5 text-[13px] text-muted-foreground">Pago de prueba · no se cobró dinero real</p>
          </div>
        ) : (
          <div className="px-6 py-5">
            <label htmlFor="pago-nombre" className="label">Nombre en la tarjeta</label>
            <input
              id="pago-nombre"
              autoComplete="cc-name"
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={quote.cliente.nombre || "Nombre como aparece en la tarjeta"}
            />

            <label htmlFor="pago-tarjeta" className="label mt-4">Número de tarjeta</label>
            <input
              id="pago-tarjeta"
              autoComplete="cc-number"
              className="input tnum"
              value={card}
              inputMode="numeric"
              onChange={(e) => {
                const digits = e.target.value.replace(/\D/g, "").slice(0, 16);
                setCard(digits.replace(/(.{4})/g, "$1 ").trim());
              }}
              placeholder="4242 4242 4242 4242"
            />

            <div className="mt-4 grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="pago-vence" className="label">Vence (mes/año)</label>
                <input
                  id="pago-vence"
                  autoComplete="cc-exp"
                  className="input tnum"
                  value={exp}
                  inputMode="numeric"
                  onChange={(e) => {
                    const d = e.target.value.replace(/\D/g, "").slice(0, 4);
                    setExp(d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d);
                  }}
                  placeholder="12/28"
                />
              </div>
              <div>
                <label htmlFor="pago-cvc" className="label">Código de atrás</label>
                <input
                  id="pago-cvc"
                  autoComplete="cc-csc"
                  className="input tnum"
                  value={cvc}
                  inputMode="numeric"
                  onChange={(e) => setCvc(e.target.value.replace(/\D/g, "").slice(0, 4))}
                  placeholder="123"
                />
              </div>
            </div>

            {error && (
              <p role="alert" className="mt-4 rounded-xl bg-[#fbeeea] px-4 py-3 text-[14px] text-[#8d3b2c]">
                {error}
              </p>
            )}

            <button
              type="button"
              onClick={pay}
              disabled={!valid || state === "paying"}
              className="btn btn-primary mt-5 h-14 w-full text-[17px]"
            >
              {state === "paying" ? "Procesando…" : `Pagar ${money2(quote.anticipo)}`}
            </button>
            {!valid && state === "form" && (
              <p className="mt-2 text-center text-[14px] text-muted-foreground">
                Llena el número de tarjeta, la fecha y el código para pagar.
              </p>
            )}

            <p className="mt-3 text-center text-[13px] leading-relaxed text-muted-foreground">
              Pago de prueba para el demo. No se cobra dinero real.
            </p>
          </div>
        )}
      </div>

      <p className="mt-4 text-center text-[13px] text-muted-foreground">
        Protegido por Coti · Guadalajara, México
      </p>
    </div>
  );
}
