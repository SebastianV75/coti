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

  const valid = card.replace(/\s/g, "").length >= 15 && exp.length >= 4 && cvc.length >= 3;

  async function pay() {
    setState("paying");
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
      setState("form");
    }
  }

  return (
    <div className="w-full max-w-[400px]">
      <div className="mb-4 text-center">
        <p className="display text-[22px] text-ink">coti</p>
        <p className="text-[11px] text-muted">Cobro seguro</p>
      </div>

      <div className="overflow-hidden rounded-2xl bg-white shadow-[0_20px_60px_-30px_rgba(28,25,20,0.5)]">
        <div className="bg-[#17140f] px-6 py-5 text-white">
          <p className="text-[11px] uppercase tracking-[0.12em] text-white/50">Estás pagando a</p>
          <p className="mt-0.5 text-[15px] font-semibold">Impermeabilizaciones Valenzuela</p>
          <p className="mt-3 text-[11px] uppercase tracking-[0.12em] text-white/50">
            Anticipo 50% · {quote.folio}
          </p>
          <p className="tnum mt-0.5 text-[32px] font-semibold">{money2(quote.anticipo)}</p>
        </div>

        {state === "done" ? (
          <div className="px-6 py-10 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-green-soft text-[22px] text-green">
              ✓
            </div>
            <p className="mt-4 text-[17px] font-semibold text-ink">Anticipo recibido</p>
            <p className="mt-1 text-[13px] leading-relaxed text-muted">
              Le avisamos al negocio. Tu trabajo con{" "}
              <strong className="text-ink">Impermeabilizaciones Valenzuela</strong> quedó apartado.
            </p>
            <p className="mt-5 text-[11.5px] text-muted">Pago de prueba · no se cobró dinero real</p>
          </div>
        ) : (
          <div className="px-6 py-5">
            <label className="label">Nombre en la tarjeta</label>
            <input
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={quote.cliente.nombre || "Nombre como aparece en la tarjeta"}
            />

            <label className="label mt-4">Número de tarjeta</label>
            <input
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
                <label className="label">Vence</label>
                <input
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
                <label className="label">CVC</label>
                <input
                  className="input tnum"
                  value={cvc}
                  inputMode="numeric"
                  onChange={(e) => setCvc(e.target.value.replace(/\D/g, "").slice(0, 4))}
                  placeholder="123"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={pay}
              disabled={!valid || state === "paying"}
              className="btn btn-primary mt-5 h-12 w-full text-[14px]"
            >
              {state === "paying" ? "Procesando…" : `Pagar ${money2(quote.anticipo)}`}
            </button>

            <p className="mt-3 text-center text-[11px] leading-relaxed text-muted">
              Pago de prueba para el demo. No se cobra dinero real.
            </p>
          </div>
        )}
      </div>

      <p className="mt-4 text-center text-[11px] text-muted">
        Protegido por Coti · Guadalajara, México
      </p>
    </div>
  );
}
