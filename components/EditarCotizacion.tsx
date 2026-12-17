"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ChevronDownIcon, MessageSquareQuoteIcon, PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useRefrescar } from "@/lib/client/refrescar";
import { apiError } from "@/lib/client/api-error";
import { parseMonto } from "@/lib/catalog-input";
import { MAX_NOMBRE_CHARS, MIN_DESCRIPCION_CHARS, normalizarNombre, normalizarTelefono } from "@/lib/cliente";
import { money2, telefonoMx } from "@/lib/format";
import { TEXT_LIMITS } from "@/lib/security/sanitize-read";
import type { LineItem, PriceEntry, Quote } from "@/lib/types";
import ListaViva from "@/components/ListaViva";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Field, FieldDescription, FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";

/** Lo que el editor necesita de Mis precios: sin costos, que no salen del servidor. */
export type ConceptoElegible = Pick<PriceEntry, "id" | "concepto" | "unidad" | "precio" | "categoria">;

type Partida = Pick<LineItem, "descripcion" | "cantidad" | "unidad" | "precioUnitario">;

type Fila = {
  key: string;
  /** Posición de la partida en la cotización; falta en los conceptos agregados. */
  partida?: number;
  conceptoId?: string;
  descripcion: string;
  unidad: string;
  precio: number;
  cantidad: string;
};

const filasDe = (items: Partida[]): Fila[] =>
  items.map((it, i) => ({
    key: `p${i}`,
    partida: i,
    descripcion: it.descripcion,
    unidad: it.unidad,
    precio: it.precioUnitario,
    cantidad: String(it.cantidad),
  }));

const cantidadValida = (s: string) => {
  const n = parseMonto(s);
  return n !== null && Math.round(n * 100) > 0 ? Math.round(n * 100) / 100 : null;
};

type PartidaBody = { partida: number; cantidad: number | null } | { conceptoId?: string; cantidad: number | null };

/**
 * Las partidas mientras se corrigen: cambiar cantidades, quitar o agregar conceptos de Mis
 * precios. Solo se mandan posiciones, ids y cantidades: los precios y los totales los pone el
 * servidor.
 */
function usePartidas(items: Partida[], catalogo: ConceptoElegible[], sinFilas: React.RefObject<HTMLElement | null>) {
  const uid = useId();
  // Las partidas con las que se abrió: la página puede volver a leerse mientras se edita.
  const [base, setBase] = useState(items);
  const [filas, setFilas] = useState<Fila[]>(() => filasDe(items));
  const [nuevo, setNuevo] = useState("");
  const [invalidas, setInvalidas] = useState<Set<string>>(new Set());
  const nuevas = useRef(0);

  const enLista = new Set(filas.map((f) => f.descripcion));
  const disponibles = catalogo.filter((c) => !enLista.has(c.concepto));
  const inputId = (f: Fila) => `${uid}-${f.key}`;

  return {
    uid,
    base,
    filas,
    nuevo,
    setNuevo,
    invalidas,
    disponibles,
    categorias: [...new Set(disponibles.map((c) => c.categoria))],
    inputId,
    cambiadas:
      filas.length !== base.length || filas.some((f, i) => f.partida !== i || f.cantidad !== String(base[i].cantidad)),

    reiniciar() {
      setBase(items);
      setFilas(filasDe(items));
      setInvalidas(new Set());
      setNuevo("");
    },

    cambiar(key: string, cantidad: string) {
      setFilas((fs) => fs.map((f) => (f.key === key ? { ...f, cantidad } : f)));
      if (invalidas.has(key)) setInvalidas((s) => new Set([...s].filter((k) => k !== key)));
    },

    quitar(key: string) {
      // El botón presionado desaparece: el foco pasa a la fila siguiente (o a la anterior, o al título).
      const i = filas.findIndex((f) => f.key === key);
      const vecina = filas[i + 1] ?? filas[i - 1];
      setFilas((fs) => fs.filter((f) => f.key !== key));
      requestAnimationFrame(() =>
        (vecina ? document.getElementById(`${inputId(vecina)}-quitar`) : sinFilas.current)?.focus()
      );
    },

    agregar() {
      const c = catalogo.find((x) => x.id === nuevo);
      if (!c) return;
      const key = `n${nuevas.current++}`;
      setFilas((fs) => [
        ...fs,
        {
          key,
          conceptoId: c.id,
          descripcion: c.concepto,
          unidad: c.unidad,
          precio: c.precio,
          cantidad: c.unidad === "servicio" ? "1" : "",
        },
      ]);
      setNuevo("");
      requestAnimationFrame(() => document.getElementById(`${uid}-${key}`)?.focus());
    },

    /** Marca las cantidades que no sirven; regresa el id del primer campo por corregir. */
    revisar(): string | null {
      const malas = filas.filter((f) => cantidadValida(f.cantidad) === null);
      setInvalidas(new Set(malas.map((f) => f.key)));
      return malas.length ? inputId(malas[0]) : null;
    },

    cuerpo: (): PartidaBody[] =>
      filas.map((f) =>
        f.partida !== undefined
          ? { partida: f.partida, cantidad: cantidadValida(f.cantidad) }
          : { conceptoId: f.conceptoId, cantidad: cantidadValida(f.cantidad) }
      ),
  };
}

function CamposPartidas({ p, vacia }: { p: ReturnType<typeof usePartidas>; vacia: string }) {
  return (
    <>
      {p.filas.length === 0 ? (
        <p className="type-body-sm rounded-xl border border-dashed border-input px-3 py-3 text-muted-foreground">
          {vacia}
        </p>
      ) : (
        <ListaViva
          className="flex flex-col divide-y rounded-xl border"
          items={p.filas}
          clave={(f) => f.key}
          fila={(f) => {
            const id = p.inputId(f);
            const mala = p.invalidas.has(f.key);
            return (
              <div className="flex flex-col gap-2 px-3 py-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <Label htmlFor={id} className="type-body-sm break-words text-foreground">
                      {f.descripcion}
                    </Label>
                    <span className="type-micro tnum text-muted-foreground">
                      {money2(f.precio)} por {f.unidad}
                    </span>
                  </div>
                  <Button
                    id={`${id}-quitar`}
                    type="button"
                    variant="destructive-ghost"
                    size="icon-sm"
                    className="hit-44"
                    aria-label={`Quitar ${f.descripcion}`}
                    onClick={() => p.quitar(f.key)}
                  >
                    <Trash2Icon />
                  </Button>
                </div>
                <div className="flex items-center gap-2">
                  <Input
                    id={id}
                    inputMode="decimal"
                    autoComplete="off"
                    value={f.cantidad}
                    onChange={(e) => p.cambiar(f.key, e.target.value)}
                    placeholder="0"
                    maxLength={12}
                    className="tnum w-32"
                    aria-invalid={mala ? true : undefined}
                    aria-describedby={mala ? `${id}-error` : undefined}
                  />
                  <span className="type-caption text-muted-foreground">{f.unidad}</span>
                </div>
                {mala && <FieldError id={`${id}-error`}>Escribe una cantidad mayor que cero.</FieldError>}
              </div>
            );
          }}
        />
      )}

      {p.disponibles.length > 0 && (
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${p.uid}-nuevo`}>Agregar concepto</Label>
          <div className="flex gap-2">
            <NativeSelect
              id={`${p.uid}-nuevo`}
              value={p.nuevo}
              onChange={(e) => p.setNuevo(e.target.value)}
            >
              <option value="">Elige de Mis precios…</option>
              {p.categorias.map((cat) => (
                <optgroup key={cat} label={cat}>
                  {p.disponibles
                    .filter((c) => c.categoria === cat)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.concepto} · {money2(c.precio)}/{c.unidad}
                      </option>
                    ))}
                </optgroup>
              ))}
            </NativeSelect>
            <Button type="button" variant="outline" size="icon" aria-label="Agregar" disabled={!p.nuevo} onClick={p.agregar}>
              <PlusIcon />
            </Button>
          </div>
        </div>
      )}
    </>
  );
}

const SIN_CONCEPTOS = "No reconocí ninguno de tus conceptos en la nota. Elige abajo los que lleva el trabajo.";

type Guardado = { quote: Quote } | { error: string; detalle: string };

async function guardarCambios(id: Quote["id"], cambios: object): Promise<Guardado> {
  try {
    const res = await fetch(`/api/quotes/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(cambios),
    });
    if (res.ok) return (await res.json()) as { quote: Quote };
    return { error: "No se pudo guardar la cotización", detalle: await apiError(res, "Inténtalo otra vez.") };
  } catch {
    return { error: "Sin conexión", detalle: "Revisa tu internet e inténtalo otra vez." };
  }
}

function TextoGuardar({ busy }: { busy: boolean }) {
  return busy ? (
    <>
      <Spinner data-icon="inline-start" />
      Guardando…
    </>
  ) : (
    "Guardar"
  );
}

/** La cotización quedó sin conceptos: lo primero es elegirlos, sin abrir el editor completo. */
export function AgregarConceptos({ quoteId, catalogo }: { quoteId: Quote["id"]; catalogo: ConceptoElegible[] }) {
  const refrescar = useRefrescar();
  const uid = useId();
  const tituloRef = useRef<HTMLHeadingElement>(null);
  const p = usePartidas(SIN_PARTIDAS, catalogo, tituloRef);
  const [busy, setBusy] = useState(false);

  async function guardar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const mala = p.revisar();
    if (mala) return document.getElementById(mala)?.focus();
    if (p.filas.length === 0) return;
    setBusy(true);
    const r = await guardarCambios(quoteId, { partidas: p.cuerpo() });
    if ("error" in r) {
      setBusy(false);
      toast.error(r.error, { description: r.detalle });
      return;
    }
    // Sigue ocupado: con las partidas guardadas, la página se vuelve a leer y quita este formulario.
    toast.success("Conceptos guardados", { description: `Nuevo total: ${money2(r.quote.total)}.` });
    refrescar();
  }

  return (
    <Card size="sm">
      <form
        onSubmit={guardar}
        noValidate
        aria-labelledby={`${uid}-titulo`}
        className="flex flex-col gap-4 px-(--card-spacing)"
      >
        <div className="flex flex-col gap-1">
          <h2 id={`${uid}-titulo`} ref={tituloRef} tabIndex={-1} className="type-heading text-foreground outline-none">
            Agrega los conceptos
          </h2>
          <p className="type-body-sm text-muted-foreground">
            Los precios salen de Mis precios; Coti recalcula el total al guardar.
          </p>
        </div>
        <CamposPartidas p={p} vacia={SIN_CONCEPTOS} />
        <Button type="submit" className="w-full" disabled={busy || p.filas.length === 0}>
          <TextoGuardar busy={busy} />
        </Button>
      </form>
    </Card>
  );
}

const SIN_PARTIDAS: Partida[] = [];

const ANCLA_EDITAR = "#editar";

type Campo = "nombre" | "telefono" | "direccion" | "descripcion" | "cuando" | "notas";
const CAMPOS: readonly Campo[] = ["nombre", "telefono", "direccion", "descripcion", "cuando", "notas"];
const DEL_CLIENTE: readonly Campo[] = ["nombre", "telefono", "direccion"];

type Editable = Pick<Quote, "id" | "status" | "cliente" | "trabajo" | "transcripcion"> & { items: Partida[] };

const datosDe = ({ cliente, trabajo }: Editable): Record<Campo, string> => ({
  nombre: cliente.nombre,
  telefono: cliente.telefono ? telefonoMx(cliente.telefono) : "",
  direccion: cliente.direccion ?? "",
  descripcion: trabajo.descripcion,
  cuando: trabajo.cuando ?? "",
  notas: trabajo.notas ?? "",
});

/** Lo que el servidor también revisa, dicho junto al campo. */
function errorDe(campo: Campo, valor: string): string | null {
  if (campo === "nombre" && normalizarNombre(valor).length < 2) return "Escribe el nombre del cliente.";
  if (campo === "telefono" && !normalizarTelefono(valor)) return "Escribe el teléfono a 10 dígitos, por ejemplo 33 1234 5678.";
  if (campo === "descripcion" && valor.trim().length < MIN_DESCRIPCION_CHARS) return "Escribe qué trabajo es.";
  return null;
}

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

  /** Atributos que llevan igual todos los campos de datos. */
  const campo = (c: Campo, ayuda = false) => ({
    id: campoId(c),
    name: c,
    value: datos[c],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => escribir(c, e.target.value),
    autoComplete: "off",
    "aria-invalid": errores[c] ? true : undefined,
    "aria-describedby":
      [ayuda && `${campoId(c)}-ayuda`, errores[c] && `${campoId(c)}-error`].filter(Boolean).join(" ") || undefined,
  });
  const error = (c: Campo) => errores[c] && <FieldError id={`${campoId(c)}-error`}>{errores[c]}</FieldError>;

  return (
    <>
      <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
        {encabezado}
        {!abierto && (
          <Button ref={abrirRef} variant="outline" className="h-11 w-full sm:w-auto" onClick={abrir}>
            <PencilIcon data-icon="inline-start" />
            Editar cotización
          </Button>
        )}
      </div>

      {abierto && (
        <Card className="animate-rise mt-6">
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

              <div className="flex min-w-0 flex-col gap-8">
                <section aria-labelledby={`${uid}-cliente`} className="flex flex-col gap-4">
                  <h3 id={`${uid}-cliente`} className="type-heading text-foreground">
                    Cliente
                  </h3>
                  <Field data-invalid={errores.nombre ? true : undefined}>
                    <Label htmlFor={campoId("nombre")}>Nombre del cliente</Label>
                    <Input {...campo("nombre")} placeholder="Ej. Laura Mendoza" maxLength={MAX_NOMBRE_CHARS} />
                    {error("nombre")}
                  </Field>
                  <Field data-invalid={errores.telefono ? true : undefined}>
                    <Label htmlFor={campoId("telefono")}>Teléfono del cliente</Label>
                    <Input {...campo("telefono")} type="tel" inputMode="tel" placeholder="33 1234 5678" maxLength={20} />
                    {error("telefono")}
                  </Field>
                  <Field>
                    <Label htmlFor={campoId("direccion")}>Dirección</Label>
                    <Input {...campo("direccion")} placeholder="Calle, número y colonia" maxLength={TEXT_LIMITS.direccion} />
                  </Field>
                </section>

                <section aria-labelledby={`${uid}-trabajo`} className="flex flex-col gap-4">
                  <h3 id={`${uid}-trabajo`} className="type-heading text-foreground">
                    Trabajo
                  </h3>
                  <Field data-invalid={errores.descripcion ? true : undefined}>
                    <Label htmlFor={campoId("descripcion")}>Qué trabajo es</Label>
                    <Textarea {...campo("descripcion", true)} maxLength={TEXT_LIMITS.descripcion} className="min-h-0" />
                    <FieldDescription id={`${campoId("descripcion")}-ayuda`}>
                      Si lo cambias, Coti vuelve a escribir el mensaje de WhatsApp.
                    </FieldDescription>
                    {error("descripcion")}
                  </Field>
                  <Field>
                    <Label htmlFor={campoId("cuando")}>Cuándo empieza</Label>
                    <Input {...campo("cuando")} placeholder="Ej. la próxima semana" maxLength={TEXT_LIMITS.cuando} />
                  </Field>
                  <Field>
                    <Label htmlFor={campoId("notas")}>Notas</Label>
                    <Textarea {...campo("notas", true)} maxLength={TEXT_LIMITS.notas} />
                    <FieldDescription id={`${campoId("notas")}-ayuda`}>Tu cliente las ve en la cotización.</FieldDescription>
                  </Field>
                </section>
              </div>
            </div>

            <div className="flex gap-2 sm:justify-end">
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
