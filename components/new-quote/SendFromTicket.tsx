"use client";

import { useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { ArrowRightIcon, PencilIcon } from "lucide-react";
import AppLink from "@/components/AppLink";
import ExternalLink from "@/components/ExternalLink";
import WhatsAppIcon from "@/components/icons/WhatsAppIcon";
import { missingPhone, normalizePhone } from "@/lib/client-details";
import { apiError } from "@/lib/client/api-error";
import { changeStatus, paymentLink, quoteMessage, useOrigin } from "@/lib/client/send";
import { useRefresh } from "@/lib/client/refresh";
import type { Quote } from "@/lib/types";
import { waLink } from "@/lib/whatsapp";
import { Button } from "@/components/ui/button";
import { ButtonFaces } from "@/components/ui/button-faces";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";

/**
 * Send without leaving /nueva. With a phone, "Enviar por WhatsApp" opens the chat with the same
 * message as the quote page and marks it as sent. Without a phone, it is saved
 * first (the same route as "Coti pregunta") and then the button appears: opening WhatsApp after
 * waiting for the server would be blocked by the browser as a pop-up.
 */
export default function SendFromTicket({ quote }: { quote: Quote }) {
  const uid = useId();
  const [phone, setPhone] = useState(quote.client.phone);
  const [written, setWritten] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [sent, setSent] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const sendRef = useRef<HTMLAnchorElement | null>(null);
  const refresh = useRefresh();

  // The field disappears on save: focus moves to the button that replaces it.
  useEffect(() => {
    if (justSaved) sendRef.current?.focus();
  }, [justSaved]);

  const payUrl = paymentLink(useOrigin(), quote.id);
  const href = waLink(phone, quoteMessage(quote, payUrl));
  const withPhone = !missingPhone({ ...quote.client, phone });
  const inputId = `${uid}-phone`;

  async function savePhone(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!normalizePhone(written)) {
      setError("Escribe el teléfono a 10 dígitos, por ejemplo 33 1234 5678.");
      document.getElementById(inputId)?.focus();
      return;
    }
    setError(null);
    setSaving(true);
    try {
      const res = await fetch(`/api/quotes/${quote.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ client: { phone: written } }),
      });
      if (res.ok) {
        const data = (await res.json()) as { quote: Quote };
        setPhone(data.quote.client.phone);
        refresh();
        setJustSaved(true);
      } else {
        setError(await apiError(res, "No se pudo guardar el teléfono. Inténtalo otra vez."));
      }
    } catch {
      setError("Revisa tu internet e inténtalo otra vez.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mt-4 flex flex-col gap-2">
      {withPhone ? (
        <Button asChild size="lg" variant={sent ? "outline" : "default"} className="w-full">
          <ExternalLink
            ref={sendRef}
            href={href}
            icon={<WhatsAppIcon data-icon="inline-start" />}
            onClick={async () => {
              if (sent) return;
              setSent(true);
              const r = await changeStatus(quote.id, "sent");
              if (r.ok) return refresh();
              setSent(false);
              toast.error(r.title, { description: r.detail });
            }}
          >
            {sent ? "Reenviar por WhatsApp" : "Enviar por WhatsApp"}
          </ExternalLink>
        </Button>
      ) : (
        <form onSubmit={savePhone} noValidate aria-label="Teléfono para mandarla" className="flex flex-col gap-2">
          <Label htmlFor={inputId}>¿A qué número se la mando?</Label>
          <div className="flex gap-2">
            <Input
              id={inputId}
              type="tel"
              inputMode="tel"
              autoComplete="off"
              value={written}
              onChange={(e) => setWritten(e.target.value)}
              placeholder="33 1234 5678"
              maxLength={20}
              className="min-w-0 flex-1"
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${inputId}-error` : undefined}
            />
            {/* Blue: without a phone, saving it is the next step and Enviar waits disabled. */}
            <Button type="submit" disabled={saving} aria-busy={saving}>
              <ButtonFaces active={saving ? "busy" : "idle"} faces={{ idle: "Guardar", busy: <Spinner /> }} />
            </Button>
          </div>
          {error && <FieldError id={`${inputId}-error`}>{error}</FieldError>}
          <Button type="button" size="lg" className="w-full" disabled aria-describedby={`${inputId}-missing`}>
            <WhatsAppIcon data-icon="inline-start" />
            Enviar por WhatsApp
          </Button>
          <p id={`${inputId}-missing`} className="type-caption text-center text-muted-foreground">
            La nota no traía el teléfono del cliente.
          </p>
        </form>
      )}
      {sent && (
        <p role="status" className="animate-rise type-caption text-center text-muted-foreground">
          Quedó como enviada. Coti te recuerda darle seguimiento.
        </p>
      )}
      <Button asChild variant="outline" className="h-11 w-full">
        <AppLink href={`/cotizacion/${quote.id}#editar`} soon>
          <PencilIcon data-icon="inline-start" />
          Editar cotización
        </AppLink>
      </Button>
      <Button asChild variant="ghost-muted" className="h-11 w-full">
        <AppLink href={`/cotizacion/${quote.id}`} soon>
          Ver la cotización completa
          <ArrowRightIcon data-icon="inline-end" />
        </AppLink>
      </Button>
    </div>
  );
}
