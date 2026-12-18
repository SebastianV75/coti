"use client";

import { useMemo, useState } from "react";
import { ChevronDownIcon, PencilIcon, PlusIcon, SearchIcon, Trash2Icon, XIcon } from "lucide-react";
import { toast } from "sonner";
import ListaViva from "@/components/ListaViva";
import ConceptoForm from "@/components/precios/ConceptoForm";
import ImportarLista from "@/components/precios/ImportarLista";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { categoriaKey, categoriasDe } from "@/lib/catalog";
import { coincide } from "@/lib/buscar";
import { margenDe, type ConceptoInput } from "@/lib/catalog-input";
import { CIERRE_DIALOGO_MS } from "@/lib/client/movimiento";
import { useRefrescar } from "@/lib/client/refrescar";
import { apiError } from "@/lib/client/api-error";
import { money, money2 } from "@/lib/format";
import type { PriceEntry } from "@/lib/types";

const conceptosTexto = (n: number) => `${n} ${n === 1 ? "concepto" : "conceptos"}`;

/** Con más conceptos que estos, la lista ya no cabe en una pantalla y aparece el buscador. */
const BUSCAR_DESDE = 8;

/**
 * Lista editable de "Mis precios", agrupada por categoría. El estado vive aquí: cada
 * alta, cambio, borrado o importación actualiza la lista con lo que devolvió la API.
 */
export default function PreciosEditor({
  inicial,
  maximo,
}: {
  inicial: PriceEntry[];
  maximo: number;
}) {
  const [conceptos, setConceptos] = useState(inicial);
  const [editando, setEditando] = useState<string | null>(null);
  // Con la lista vacía, agregar es lo único que hay que hacer: abierto. Con lista, lo que más se
  // hace es revisar o corregir un precio: el formulario queda cerrado para que la lista se vea.
  const [agregando, setAgregando] = useState(inicial.length === 0);
  const [busqueda, setBusqueda] = useState("");
  const refrescar = useRefrescar();

  const categorias = useMemo(() => categoriasDe(conceptos), [conceptos]);
  const buscador = conceptos.length > BUSCAR_DESDE;
  const termino = buscador ? busqueda.trim() : "";
  const grupos = useMemo(
    () =>
      categorias
        .map((categoria) => ({
          categoria,
          items: conceptos.filter(
            (p) =>
              categoriaKey(p.categoria) === categoriaKey(categoria) &&
              coincide(`${p.concepto} ${p.categoria}`, termino)
          ),
        }))
        .filter((g) => g.items.length > 0),
    [categorias, conceptos, termino]
  );
  const encontrados = grupos.reduce((n, g) => n + g.items.length, 0);
  const lleno = conceptos.length >= maximo;

  async function agregar(datos: ConceptoInput): Promise<string | null> {
    const res = await fetch("/api/catalogo", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(datos),
    });
    if (!res.ok) return apiError(res, "No se pudo guardar el concepto. Intenta de nuevo.");
    const { concepto } = (await res.json()) as { concepto: PriceEntry };
    setConceptos((prev) => [...prev, concepto]);
    refrescar();
    toast.success(`Agregaste «${concepto.concepto}» en ${concepto.categoria}.`);
    return null;
  }

  async function guardar(id: string, datos: ConceptoInput): Promise<string | null> {
    const res = await fetch(`/api/catalogo/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(datos),
    });
    if (!res.ok) return apiError(res, "No se pudieron guardar los cambios. Intenta de nuevo.");
    const { concepto } = (await res.json()) as { concepto: PriceEntry };
    setConceptos((prev) => prev.map((p) => (p.id === id ? concepto : p)));
    setEditando(null);
    refrescar();
    toast.success("Cambios guardados.");
    return null;
  }

  async function borrar(p: PriceEntry) {
    // La fila se cierra al confirmar; si el servidor no la borra, vuelve a su lugar y se avisa.
    const lugar = conceptos.findIndex((x) => x.id === p.id);
    setConceptos((prev) => prev.filter((x) => x.id !== p.id));
    const regresar = () => setConceptos((prev) => [...prev.slice(0, lugar), p, ...prev.slice(lugar)]);
    try {
      const res = await fetch(`/api/catalogo/${encodeURIComponent(p.id)}`, { method: "DELETE" });
      if (!res.ok) {
        regresar();
        toast.error(await apiError(res, "No se pudo borrar el concepto. Intenta de nuevo."));
        return;
      }
      toast.success(`Borraste «${p.concepto}».`);
      refrescar();
    } catch {
      regresar();
      toast.error("Sin conexión", { description: "Revisa tu internet e inténtalo otra vez." });
    }
  }

  return (
    <div className="flex flex-col gap-7">
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Collapsible asChild open={agregando} onOpenChange={setAgregando}>
          <Card className="gap-0 py-2.5 sm:py-3">
            <CollapsibleTrigger asChild>
              <Button
                variant="ghost"
                className="mx-2 h-auto justify-between rounded-xl px-3 py-2.5 text-left whitespace-normal sm:mx-4"
              >
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="type-heading flex items-center gap-2 text-foreground">
                    <PlusIcon aria-hidden className="size-4 text-muted-foreground" />
                    Agregar un concepto
                  </span>
                  <span className="type-caption font-normal text-muted-foreground">Uno por uno, con su precio</span>
                </span>
                <ChevronDownIcon
                  data-icon="inline-end"
                  className="text-muted-foreground transition-[rotate] duration-200 ease-out group-data-[state=open]/button:rotate-180"
                />
              </Button>
            </CollapsibleTrigger>
            <CollapsibleContent>
              <CardContent className="pt-4 pb-3">
                {lleno ? (
                  <p className="type-body-sm text-muted-foreground">
                    Llegaste al máximo de {maximo} conceptos. Borra alguno para agregar otro.
                  </p>
                ) : (
                  <ConceptoForm
                    nombre="Agregar concepto"
                    categorias={categorias}
                    textoBoton="Agregar a mi lista"
                    enviar={agregar}
                  />
                )}
              </CardContent>
            </CollapsibleContent>
          </Card>
        </Collapsible>

        <ImportarLista
          existentes={conceptos}
          disponibles={Math.max(0, maximo - conceptos.length)}
          onImportados={(nuevos) => {
            setConceptos((prev) => [...prev, ...nuevos]);
            refrescar();
          }}
        />
      </div>

      <section aria-labelledby="mi-lista" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="mi-lista" className="type-title text-foreground">
            Tu lista
          </h2>
          <p className="type-code text-muted-foreground">
            {conceptosTexto(conceptos.length)} de {maximo} · {categorias.length}{" "}
            {categorias.length === 1 ? "categoría" : "categorías"}
          </p>
        </div>

        {buscador && (
          <div className="relative">
            <SearchIcon aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              aria-label="Buscar en tu lista"
              placeholder="Buscar concepto o categoría"
              enterKeyHint="search"
              autoComplete="off"
              className="pl-10"
            />
          </div>
        )}
        <p role="status" className="sr-only">
          {termino ? `${encontrados} ${encontrados === 1 ? "concepto encontrado" : "conceptos encontrados"}` : ""}
        </p>

        {conceptos.length === 0 ? (
          <p className="type-body-sm text-muted-foreground">
            Todavía no hay conceptos. Agrega el primero o pega tu lista.
          </p>
        ) : grupos.length === 0 ? (
          <div className="flex flex-col items-start gap-2 rounded-2xl bg-muted px-4 py-4 inset-shadow-well">
            <p className="type-body-sm text-foreground">Nada en tu lista se llama «{busqueda.trim()}».</p>
            <Button type="button" variant="outline" size="sm" className="h-11" onClick={() => setBusqueda("")}>
              <XIcon data-icon="inline-start" />
              Borrar la búsqueda
            </Button>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {grupos.map(({ categoria, items }) => (
              <Card key={categoriaKey(categoria)} className="gap-0 py-0" data-testid="categoria">
                <CardHeader className="border-b py-4 [.border-b]:pb-4">
                  <CardTitle as="h3">{categoria}</CardTitle>
                  <CardAction className="type-code self-center text-muted-foreground">
                    {conceptosTexto(items.length)}
                  </CardAction>
                </CardHeader>
                <ListaViva
                  className="divide-y"
                  items={items}
                  clave={(p) => p.id}
                  propsDe={(p) =>
                    editando === p.id ? {} : { "data-testid": "concepto", "data-concepto-id": p.id }
                  }
                  fila={(p) =>
                    editando === p.id ? (
                      <div className="animate-rise px-4 py-4 sm:px-6">
                        <ConceptoForm
                          nombre={`Editar ${p.concepto}`}
                          inicial={p}
                          categorias={categorias}
                          textoBoton="Guardar cambios"
                          enviar={(datos) => guardar(p.id, datos)}
                          onCancel={() => setEditando(null)}
                        />
                      </div>
                    ) : (
                      <FilaConcepto p={p} onEditar={() => setEditando(p.id)} onBorrar={() => borrar(p)} />
                    )
                  }
                />
              </Card>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function FilaConcepto({
  p,
  onEditar,
  onBorrar,
}: {
  p: PriceEntry;
  onEditar: () => void;
  onBorrar: () => void;
}) {
  const margen = p.costo !== undefined ? margenDe(p.costo, p.precio) : null;
  return (
    <div className="flex flex-col gap-2 px-4 py-3 sm:px-6">
      <div className="flex items-start justify-between gap-4">
        <span className="flex min-w-0 flex-col gap-1">
          <span className="type-body-sm min-w-0 break-words text-foreground">{p.concepto}</span>
          {p.costo !== undefined && (
            // Cada dato se parte entero: "margen" no queda en una línea y el porcentaje en otra.
            <span className="type-code flex flex-wrap gap-x-[1ch] text-muted-foreground">
              <span className="whitespace-nowrap">
                Costo {money2(p.costo)}
                {margen !== null ? " ·" : ""}
              </span>{" "}
              {margen !== null && <span className="whitespace-nowrap">margen {margen}%</span>}
            </span>
          )}
        </span>
        <span className="flex shrink-0 flex-col items-end">
          <span className="type-heading tnum text-foreground">{money(p.precio)}</span>
          <span className="type-code text-muted-foreground">por {p.unidad}</span>
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-1">
        <Button type="button" variant="ghost-muted" size="xs" className="hit-44" onClick={onEditar} aria-label={`Editar ${p.concepto}`}>
          <PencilIcon data-icon="inline-start" aria-hidden />
          Editar
        </Button>
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button
              type="button"
              variant="destructive-ghost"
              size="xs"
              className="hit-44"
              aria-label={`Borrar ${p.concepto}`}
            >
              <Trash2Icon data-icon="inline-start" aria-hidden />
              Borrar
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>¿Borrar «{p.concepto}»?</AlertDialogTitle>
              <AlertDialogDescription>
                Coti ya no lo usará en cotizaciones nuevas. Las cotizaciones que ya hiciste no cambian.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancelar</AlertDialogCancel>
              {/* Espera a que el diálogo se cierre: si no, taparía la fila mientras se va. */}
              <AlertDialogAction variant="destructive" onClick={() => setTimeout(onBorrar, CIERRE_DIALOGO_MS)}>
                Borrar concepto
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </div>
  );
}
