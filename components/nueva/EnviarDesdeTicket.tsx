"use client";

import { useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { ArrowRightIcon, PencilIcon } from "lucide-react";
import Enlace from "@/components/Enlace";
import WhatsAppIcon from "@/components/icons/WhatsAppIcon";
import { faltaTelefono, normalizarTelefono } from "@/lib/cliente";
import { apiError } from "@/lib/client/api-error";
import { cambiarEstado, linkDePago, mensajeCotizacion, useOrigin } from "@/lib/client/enviar";
import { useRefrescar } from "@/lib/client/refrescar";
import type { Quote } from "@/lib/types";
import { waLink } from "@/lib/whatsapp";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";

/**
 * Mandar sin salir de /nueva. Con teléfono, "Enviar por WhatsApp" abre el chat con el mismo
 * mensaje que la página de la cotización y la marca como enviada. Sin teléfono, primero se
 * guarda (la misma ruta que "Coti pregunta") y luego aparece el botón: abrir WhatsApp después
 * de esperar al servidor lo bloquearía el navegador como ventana emergente.
 */
export default function EnviarDesdeTicket({ quote }: { quote: Quote }) {
  const uid = useId();
  const [telefono, setTelefono] = useState(quote.cliente.telefono);
  const [escrito, setEscrito] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [enviada, setEnviada] = useState(false);
  const [recienGuardado, setRecienGuardado] = useState(false);
  const enviarRef = useRef<HTMLAnchorElement | null>(null);
  const refrescar = useRefrescar();

  // El campo desaparece al guardar: el foco pasa al botón que lo reemplaza.
  useEffect(() => {
    if (recienGuardado) enviarRef.current?.focus();
  }, [recienGuardado]);

  const payUrl = linkDePago(useOrigin(), quote.id);
  const href = waLink(telefono, mensajeCotizacion(quote, payUrl));
  const conTelefono = !faltaTelefono({ ...quote.cliente, telefono });
  const inputId = `${uid}-telefono`;

  async function guardarTelefono(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!normalizarTelefono(escrito)) {
      setError("Escribe el teléfono a 10 dígitos, por ejemplo 33 1234 5678.");
      document.getElementById(inputId)?.focus();
      return;
    }
    setError(null);
    setGuardando(true);
    try {
      const res = await fetch(`/api/quotes/${quote.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cliente: { telefono: escrito } }),
      });
      if (res.ok) {
        const data = (await res.json()) as { quote: Quote };
        setTelefono(data.quote.cliente.telefono);
        refrescar();
        setRecienGuardado(true);
      } else {
        setError(await apiError(res, "No se pudo guardar el teléfono. Inténtalo otra vez."));
      }
    } catch {
      setError("Revisa tu internet e inténtalo otra vez.");
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div className="mt-4 flex flex-col gap-2">
      {conTelefono ? (
        <Button asChild size="lg" variant={enviada ? "outline" : "default"} className="w-full">
          <a
            ref={enviarRef}
            href={href}
            target="_blank"
            rel="noreferrer"
            onClick={async () => {
              if (enviada) return;
              setEnviada(true);
              const r = await cambiarEstado(quote.id, "enviada");
              if (r.ok) return refrescar();
              setEnviada(false);
              toast.error(r.titulo, { description: r.detalle });
            }}
          >
            <WhatsAppIcon data-icon="inline-start" />
            {enviada ? "Reenviar por WhatsApp" : "Enviar por WhatsApp"}
          </a>
        </Button>
      ) : (
        <form onSubmit={guardarTelefono} noValidate aria-label="Teléfono para mandarla" className="flex flex-col gap-2">
          <Label htmlFor={inputId}>¿A qué número se la mando?</Label>
          <div className="flex gap-2">
            <Input
              id={inputId}
              type="tel"
              inputMode="tel"
              autoComplete="off"
              value={escrito}
              onChange={(e) => setEscrito(e.target.value)}
              placeholder="33 1234 5678"
              maxLength={20}
              className="min-w-0 flex-1"
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${inputId}-error` : undefined}
            />
            <Button type="submit" variant="outline" className="h-10 shrink-0" disabled={guardando} aria-busy={guardando}>
              {guardando ? <Spinner /> : "Guardar"}
            </Button>
          </div>
          {error && <FieldError id={`${inputId}-error`}>{error}</FieldError>}
          <Button type="button" size="lg" className="w-full" disabled aria-describedby={`${inputId}-falta`}>
            <WhatsAppIcon data-icon="inline-start" />
            Enviar por WhatsApp
          </Button>
          <p id={`${inputId}-falta`} className="type-caption text-center text-muted-foreground">
            La nota no traía el teléfono del cliente.
          </p>
        </form>
      )}
      {enviada && (
        <p role="status" className="animate-rise type-caption text-center text-muted-foreground">
          Quedó como enviada. Coti te recuerda darle seguimiento.
        </p>
      )}
      <Button asChild variant="outline" className="h-11 w-full">
        <Enlace href={`/cotizacion/${quote.id}#editar`} pronto>
          <PencilIcon data-icon="inline-start" />
          Editar cotización
        </Enlace>
      </Button>
      <Button asChild variant="ghost-muted" className="h-11 w-full">
        <Enlace href={`/cotizacion/${quote.id}`} pronto>
          Ver la cotización completa
          <ArrowRightIcon data-icon="inline-end" />
        </Enlace>
      </Button>
    </div>
  );
}
