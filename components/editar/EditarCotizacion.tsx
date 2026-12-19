"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ChevronDownIcon, MessageSquareQuoteIcon, PencilIcon } from "lucide-react";
import CamposDatos from "@/components/editar/CamposDatos";
import CamposPartidas, { SIN_CONCEPTOS } from "@/components/editar/CamposPartidas";
import TextoGuardar from "@/components/editar/TextoGuardar";
import { CAMPOS, DEL_CLIENTE, datosDe, errorDe, type Campo } from "@/components/editar/datos";
import { guardarCambios } from "@/components/editar/guardar";
import { usePartidas, type ConceptoElegible, type Partida } from "@/components/editar/usePartidas";
import { useRefrescar } from "@/lib/client/refrescar";
import { money2 } from "@/lib/format";
import type { Quote } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";

const ANCLA_EDITAR = "#editar";

type Editable = Pick<Quote, "id" | "status" | "cliente" | "trabajo" | "transcripcion"> & { items: Partida[] };

/**
 * El dueño corrige lo que entendió Coti: partidas, datos del cliente y del trabajo, en un solo
 * formulario que se guarda de una vez. Mientras está abierto, la cotización (`children`) se
 * oculta: así no se manda una versión a medio corregir. Al guardar, la página se vuelve a leer.
 */
export default function EditarCotizacion({
  quote,
  catalogo,
  encabezado,
  children,
}: {
  quote: Editable;
  catalogo: ConceptoElegible[];
  encabezado: React.ReactNode;
  children: React.ReactNode;
}) {
  const refrescar = useRefrescar();
  const uid = useId();
  const [abierto, setAbierto] = useState(false);
  const [base, setBase] = useState(() => datosDe(quote));
  const [datos, setDatos] = useState(base);
  const [errores, setErrores] = useState<Partial<Record<Campo, string>>>({});
  const [busy, setBusy] = useState(false);
  // El botón que abre el editor y el título: el foco va y vuelve entre ellos al abrir y cerrar.
  const abrirRef = useRef<HTMLButtonElement>(null);
  const tituloRef = useRef<HTMLHeadingElement>(null);
  const p = usePartidas(quote.items, catalogo, tituloRef);

  // Se llegó con "Editar cotización" desde el ticket de /nueva. El ancla se quita al abrir, para
  // que recargar o volver no lo abra otra vez; al guardar no, porque Next aplicaría el cambio de
  // dirección después de refresh() y dejaría en pantalla los datos anteriores.
  useLayoutEffect(() => {
    if (window.location.hash !== ANCLA_EDITAR) return;
    setAbierto(true);
    requestAnimationFrame(() => window.history.replaceState(null, "", window.location.pathname));
  }, []);

  // El foco se mueve cuando el título o el botón ya están en la página.
  const estaba = useRef(abierto);
  useEffect(() => {
    if (estaba.current === abierto) return;
    estaba.current = abierto;
    (abierto ? tituloRef : abrirRef).current?.focus();
  }, [abierto]);

  const campoId = (c: Campo) => `${uid}-${c}`;
  // Vacía desde el principio: se pueden corregir los datos y dejar los conceptos para después.
  const sinPartidas = p.filas.length === 0 && p.base.length > 0;

  function abrir() {
    const actuales = datosDe(quote);
    setBase(actuales);
    setDatos(actuales);
    setErrores({});
    p.reiniciar();
    setAbierto(true);
  }

  const cerrar = () => setAbierto(false);

  function escribir(campo: Campo, valor: string) {
    setDatos((d) => ({ ...d, [campo]: valor }));
    if (errores[campo]) setErrores((e) => ({ ...e, [campo]: undefined }));
  }

  async function guardar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (sinPartidas) return;
    const cambiados = CAMPOS.filter((c) => datos[c].trim() !== base[c].trim());
    const malos = cambiados.filter((c) => errorDe(c, datos[c]));
    setErrores(Object.fromEntries(malos.map((c) => [c, errorDe(c, datos[c])])));
    const partidaMala = p.cambiadas ? p.revisar() : null;
    const primero = partidaMala ?? (malos.length ? campoId(malos[0]) : null);
    if (primero) return document.getElementById(primero)?.focus();
    if (!p.cambiadas && cambiados.length === 0) return cerrar();

    const de = (campos: Campo[]) => (campos.length ? Object.fromEntries(campos.map((c) => [c, datos[c]])) : undefined);
    setBusy(true);
    const r = await guardarCambios(quote.id, {
      partidas: p.cambiadas ? p.cuerpo() : undefined,
      datos: cambiados.length
        ? {
            cliente: de(cambiados.filter((c) => DEL_CLIENTE.includes(c))),
            trabajo: de(cambiados.filter((c) => !DEL_CLIENTE.includes(c))),
          }
        : undefined,
    });
    setBusy(false);
    if ("error" in r) {
      toast.error(r.error, { description: r.detalle });
      return;
    }
    const avisos = [
      p.cambiadas && `Nuevo total: ${money2(r.quote.total)}.`,
      quote.status === "enviada" && "El cliente tiene la versión anterior: reenvíasela por WhatsApp.",
    ].filter(Boolean);
    toast.success("Cotización guardada", { description: avisos.join(" ") || undefined });
    cerrar();
    refrescar();
  }

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4 sm:mt-3">
        {encabezado}
        {!abierto && (
          <Button ref={abrirRef} variant="outline" className="h-11 w-full sm:w-auto" onClick={abrir}>
            <PencilIcon data-icon="inline-start" />
            Editar cotización
          </Button>
        )}
      </div>

      {abierto && (
        /* overflow-clip y no hidden: hidden haría de la tarjeta un contenedor de scroll y la barra de Guardar no se pegaría. */
        <Card className="animate-rise mt-6 overflow-clip">
          <form
            onSubmit={guardar}
            noValidate
            aria-labelledby={`${uid}-titulo`}
            className="flex flex-col gap-6 px-(--card-spacing)"
          >
            <div className="flex flex-col gap-1">
              <h2 id={`${uid}-titulo`} ref={tituloRef} tabIndex={-1} className="type-title text-foreground outline-none">
                Editar cotización
              </h2>
              <p className="type-body-sm text-muted-foreground">Corrige lo que haga falta y guarda todo junto.</p>
            </div>

            {quote.transcripcion && (
              <Collapsible className="rounded-xl bg-muted inset-shadow-well">
                <CollapsibleTrigger asChild>
                  <Button type="button" variant="ghost" className="w-full justify-between rounded-xl px-3.5 font-medium">
                    <span className="flex items-center gap-2">
                      <MessageSquareQuoteIcon aria-hidden className="text-muted-foreground" />
                      Ver lo que le contaste a Coti
                    </span>
                    <ChevronDownIcon
                      data-icon="inline-end"
                      className="text-muted-foreground transition-[rotate] duration-200 ease-out group-data-[state=open]/button:rotate-180"
                    />
                  </Button>
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <blockquote className="type-body-sm break-words px-3.5 pb-3 text-foreground">“{quote.transcripcion}”</blockquote>
                </CollapsibleContent>
              </Collapsible>
            )}

            <div className="grid gap-8 lg:grid-cols-2">
              <section aria-labelledby={`${uid}-partidas`} className="flex min-w-0 flex-col gap-4">
                <div className="flex flex-col gap-1">
                  <h3 id={`${uid}-partidas`} className="type-heading text-foreground">
                    Partidas
                  </h3>
                  <p className="type-body-sm text-muted-foreground">
                    Los precios salen de Mis precios; Coti recalcula el total al guardar.
                  </p>
                </div>
                <CamposPartidas
                  p={p}
                  vacia={p.base.length === 0 ? SIN_CONCEPTOS : "Deja al menos una partida: agrega un concepto de Mis precios."}
                />
              </section>

              <CamposDatos uid={uid} campoId={campoId} datos={datos} errores={errores} escribir={escribir} />
            </div>

            {/* En celular el formulario es largo: Guardar queda pegado abajo, como en /negocio. */}
            <div className="flex gap-2 max-sm:sticky max-sm:bottom-0 max-sm:z-20 max-sm:-mx-(--card-spacing) max-sm:border-t max-sm:bg-card/95 max-sm:px-(--card-spacing) max-sm:pt-3 max-sm:pb-[calc(0.75rem+env(safe-area-inset-bottom))] max-sm:shadow-[0_-6px_16px_-12px_rgb(0_0_0/0.25)] max-sm:backdrop-blur-sm sm:justify-end">
              <Button
                type="button"
                variant="outline"
                className="h-11 flex-1 sm:min-w-36 sm:flex-none"
                disabled={busy}
                onClick={cerrar}
              >
                Cancelar
              </Button>
              <Button type="submit" className="h-11 flex-1 sm:min-w-36 sm:flex-none" disabled={busy || sinPartidas}>
                <TextoGuardar busy={busy} />
              </Button>
            </div>
          </form>
        </Card>
      )}

      <div hidden={abierto}>{children}</div>
    </>
  );
}
