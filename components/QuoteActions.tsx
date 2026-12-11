"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { Quote, QuoteStatus } from "@/lib/types";
import { money2 } from "@/lib/format";

export default function QuoteActions({ quote }: { quote: Quote }) {
  const router = useRouter();
  const [status, setStatus] = useState<QuoteStatus>(quote.status);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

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
    try {
      const res = await fetch(`/api/quotes/${quote.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: next }),
      });
      if (res.ok) {
        setStatus(next);
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  const sent = status === "enviada";
  const accepted = status === "aceptada";
  const paid = status === "anticipo_pagado";
  const lost = status === "perdida";

  return (
    <div className="card p-5">
      <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted">
        Total de la cotización
      </p>
      <p className="tnum mt-1 text-[30px] font-semibold tracking-tight text-ink">
        {money2(quote.total)}
      </p>
      <p className="mt-0.5 text-[12.5px] text-muted">
        Anticipo del 50%: <span className="font-medium text-ink">{money2(quote.anticipo)}</span>
      </p>

      <div className="mt-4 space-y-2">
        {!paid && !lost && (
          <a
            href={waUrl}
            target="_blank"
            rel="noreferrer"
            onClick={() => {
              if (!sent && !accepted) void change("enviada");
            }}
            className="btn btn-primary w-full"
          >
            <WhatsAppIcon />
            {sent ? "Reenviar por WhatsApp" : "Enviar por WhatsApp"}
          </a>
        )}

        <a
          href={`/api/quotes/${quote.id}/pdf`}
          target="_blank"
          rel="noreferrer"
          className="btn btn-ghost w-full"
        >
          <PdfIcon />
          Ver PDF de la cotización
        </a>

        <details className="group rounded-xl border border-line bg-[#fbf7ef] px-3 py-2">
          <summary className="cursor-pointer list-none text-[12px] font-medium text-muted marker:hidden">
            Ver el mensaje que se manda
          </summary>
          <p className="mt-2 whitespace-pre-wrap text-[12px] leading-relaxed text-ink/80">
            {message}
          </p>
        </details>

        {sent && (
          <button
            type="button"
            disabled={busy}
            onClick={() => change("aceptada")}
            className="btn btn-ink w-full"
          >
            El cliente aceptó
          </button>
        )}

        {accepted && (
          <a href={`/pagar/${quote.id}`} target="_blank" rel="noreferrer" className="btn btn-ink w-full">
            Cobrar anticipo · {money2(quote.anticipo)}
          </a>
        )}

        {paid && (
          <div className="rounded-xl bg-green-soft px-4 py-3 text-center">
            <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-green">
              Anticipo recibido
            </p>
            <p className="mt-0.5 text-[11.5px] text-green/80">El trabajo quedó apartado</p>
          </div>
        )}
      </div>

      <div className="mt-3 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={async () => {
            await navigator.clipboard.writeText(payUrl);
            setCopied(true);
            setTimeout(() => setCopied(false), 1800);
          }}
          className="text-[11.5px] font-medium text-muted hover:text-ink"
        >
          {copied ? "Link copiado" : "Copiar link de pago"}
        </button>
        {!lost && !paid && (
          <button
            type="button"
            disabled={busy}
            onClick={() => change("perdida")}
            className="text-[11.5px] font-medium text-muted hover:text-[#8d3b2c]"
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
