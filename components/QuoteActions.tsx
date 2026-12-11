"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { Quote, QuoteStatus } from "@/lib/types";
import { longDate, money2 } from "@/lib/format";

export default function QuoteActions({ quote }: { quote: Quote }) {
  const router = useRouter();
  const [status, setStatus] = useState<QuoteStatus>(quote.status);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // El origen se lee después de montar: si se lee durante el render, el HTML del
  // servidor y el del navegador no coinciden y React marca error de hidratación.
  const [origin, setOrigin] = useState("https://coti.mx");
  useEffect(() => setOrigin(window.location.origin), []);
  const payUrl = `${origin}/pagar/${quote.id}`;

  const phone = quote.cliente.telefono.replace(/\D/g, "");
  const waPhone = phone.length === 10 ? `52${phone}` : phone;
  const message = `${quote.mensaje}\n\nTe dejo la cotización ${quote.folio}: ${payUrl}\n\nTotal ${money2(
    quote.total
  )} · Anticipo ${money2(quote.anticipo)}`;
  const waUrl = `https://wa.me/${waPhone}?text=${encodeURIComponent(message)}`;

  async function change(next: QuoteStatus) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/quotes/${quote.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: next }),
      });
      if (res.ok) {
        setStatus(next);
        router.refresh();
      } else {
        setError("No se pudo guardar el cambio. Inténtalo otra vez.");
      }
    } catch {
      setError("Sin conexión. Revisa tu internet e inténtalo otra vez.");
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
    <a
      href={waUrl}
      target="_blank"
      rel="noreferrer"
      onClick={() => {
        if (!sent && !accepted) void change("enviada");
      }}
      className={`btn w-full ${sent || accepted ? "btn-ghost" : "btn-primary"}`}
    >
      <WhatsAppIcon />
      {sent ? "Reenviar por WhatsApp" : "Enviar por WhatsApp"}
    </a>
  );

  return (
    <div className="card overflow-hidden">
      <div className="p-5">
        <p className="text-[13px] font-semibold text-muted-foreground">Total con IVA</p>
        <p className="tnum mt-0.5 break-words text-[34px] font-semibold leading-tight tracking-tight text-ink">
          {money2(quote.total)}
        </p>

        <div
          className={`mt-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 rounded-xl px-4 py-3 ${
            paid ? "bg-green-soft" : "bg-primary-soft"
          }`}
        >
          <p className={`text-[14px] font-semibold ${paid ? "text-green" : "text-[#8a3415]"}`}>
            {paid ? "Anticipo cobrado" : "Anticipo para arrancar (50%)"}
          </p>
          <p
            className={`tnum text-[22px] font-semibold leading-tight ${
              paid ? "text-green" : "text-[#8a3415]"
            }`}
          >
            {money2(quote.anticipo)}
          </p>
        </div>
      </div>

      <div className="border-t border-line bg-[#fbf7ef] px-5 py-4">
        <p className="text-[13px] font-semibold text-primary-text">Qué sigue</p>
        <p className="mt-1 text-[15px] leading-snug text-ink">{nextStep[status]}</p>
        {quote.followUpAt && (sent || accepted) && (
          <p className="mt-1 text-[13px] text-muted-foreground">
            Coti te recuerda darle seguimiento el {longDate(quote.followUpAt)}.
          </p>
        )}
      </div>

      <div className="space-y-2 p-5">
        {/* El botón principal siempre es el siguiente paso; los demás quedan como secundarios. */}
        {!sent && !accepted && whatsappButton}

        {sent && (
          <button
            type="button"
            disabled={busy}
            onClick={() => change("aceptada")}
            className="btn btn-primary w-full"
          >
            {busy ? "Guardando…" : "El cliente aceptó"}
          </button>
        )}

        {accepted && (
          <a href={`/pagar/${quote.id}`} target="_blank" rel="noreferrer" className="btn btn-primary w-full">
            Cobrar anticipo · {money2(quote.anticipo)}
          </a>
        )}

        {(sent || accepted) && whatsappButton}

        <a
          href={`/api/quotes/${quote.id}/pdf`}
          target="_blank"
          rel="noreferrer"
          className="btn btn-ghost w-full"
        >
          <PdfIcon />
          Ver PDF
        </a>

        {error && (
          <p role="alert" className="rounded-xl bg-[#fbeeea] px-4 py-3 text-[14px] text-[#8d3b2c]">
            {error}
          </p>
        )}

        <details className="rounded-xl border border-line bg-[#fbf7ef]">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between px-4 text-[14px] font-medium text-ink marker:hidden [&::-webkit-details-marker]:hidden">
            Ver el mensaje de WhatsApp
            <span aria-hidden className="text-muted-foreground">▾</span>
          </summary>
          <p className="whitespace-pre-wrap break-words px-4 pb-4 text-[14px] leading-relaxed text-ink/85">
            {message}
          </p>
        </details>
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-line px-3 py-1">
        <button
          type="button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(payUrl);
              setCopied(true);
              setTimeout(() => setCopied(false), 1800);
            } catch {
              setError("No se pudo copiar el link. Mantén presionado el mensaje para copiarlo.");
            }
          }}
          className="min-h-11 rounded-lg px-2 text-[14px] font-medium text-ink hover:bg-[#f1ebdf]"
        >
          <span aria-live="polite">{copied ? "Link copiado ✓" : "Copiar link de pago"}</span>
        </button>
        {!lost && !paid && (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              if (window.confirm("¿Marcar esta cotización como perdida?")) void change("perdida");
            }}
            className="min-h-11 rounded-lg px-2 text-[14px] font-medium text-muted-foreground hover:bg-[#f1e6e3] hover:text-[#8d3b2c]"
          >
            Marcar perdida
          </button>
        )}
      </div>
    </div>
  );
}

function WhatsAppIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18a8 8 0 0 1-4.1-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8 8 0 1 1 12 20Zm4.5-5.9c-.2-.1-1.4-.7-1.7-.8-.2-.1-.4-.1-.5.1l-.7.9c-.1.2-.3.2-.5.1-.3-.1-1.1-.4-2.1-1.3-.8-.7-1.3-1.6-1.4-1.8-.1-.2 0-.4.1-.5l.5-.6c.1-.2.1-.3 0-.5l-.7-1.7c-.2-.4-.4-.4-.5-.4h-.5c-.2 0-.5.1-.7.3-.3.3-.9.9-.9 2.1s.9 2.4 1 2.5c.1.2 1.8 2.7 4.3 3.8.6.3 1.1.4 1.5.6.6.2 1.2.2 1.6.1.5-.1 1.4-.6 1.6-1.1.2-.6.2-1 .1-1.1 0-.1-.2-.1-.4-.2Z" />
    </svg>
  );
}

function PdfIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z" />
      <path d="M14 3v5h5M9 13h6M9 17h6" />
    </svg>
  );
}
