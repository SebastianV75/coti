"use client";

import { useMemo, useState } from "react";
import { ChevronDownIcon, PencilIcon, PlusIcon, SearchIcon, Trash2Icon, XIcon } from "lucide-react";
import { toast } from "sonner";
import AnimatedList from "@/components/ListaViva";
import ConceptForm from "@/components/precios/ConceptoForm";
import ImportList from "@/components/precios/ImportarLista";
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
import { categoryKey, categoriesOf } from "@/lib/catalog";
import { isMatch } from "@/lib/buscar";
import type { ConceptInput } from "@/lib/catalog-input";
import { profitText } from "@/lib/ganancia";
import { DIALOG_CLOSE_MS } from "@/lib/client/movimiento";
import { useRefresh } from "@/lib/client/refrescar";
import { apiError } from "@/lib/client/api-error";
import { money, money2 } from "@/lib/format";
import type { PriceEntry } from "@/lib/types";

const conceptsText = (n: number) => `${n} ${n === 1 ? "concepto" : "conceptos"}`;

/** Con más conceptos que estos, la lista ya no cabe en una pantalla y aparece el buscador. */
const SEARCH_FROM = 8;

/**
 * Lista editable de "Mis precios", agrupada por categoría. El estado vive aquí: cada
 * alta, cambio, borrado o importación actualiza la lista con lo que devolvió la API.
 */
export default function PricesEditor({
  initial,
  maximum,
}: {
  initial: PriceEntry[];
  maximum: number;
}) {
  const [concepts, setConcepts] = useState(initial);
  const [editing, setEditing] = useState<string | null>(null);
  // Con la lista vacía, agregar es lo único que hay que hacer: abierto. Con lista, lo que más se
  // hace es revisar o corregir un precio: el formulario queda cerrado para que la lista se vea.
  const [adding, setAdding] = useState(initial.length === 0);
  const [query, setQuery] = useState("");
  const refresh = useRefresh();

  const categories = useMemo(() => categoriesOf(concepts), [concepts]);
  const searchBox = concepts.length > SEARCH_FROM;
  const term = searchBox ? query.trim() : "";
  const groups = useMemo(
    () =>
      categories
        .map((category) => ({
          category,
          items: concepts.filter(
            (p) =>
              categoryKey(p.category) === categoryKey(category) &&
              isMatch(`${p.concept} ${p.category}`, term)
          ),
        }))
        .filter((g) => g.items.length > 0),
    [categories, concepts, term]
  );
  const found = groups.reduce((n, g) => n + g.items.length, 0);
  const filledIn = concepts.length >= maximum;

  async function add(details: ConceptInput): Promise<string | null> {
    const res = await fetch("/api/catalogo", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(details),
    });
    if (!res.ok) return apiError(res, "No se pudo guardar el concepto. Intenta de nuevo.");
    const { concept } = (await res.json()) as { concept: PriceEntry };
    setConcepts((prev) => [...prev, concept]);
    refresh();
    toast.success(`Agregaste «${concept.concept}» en ${concept.category}.`);
    return null;
  }

  async function save(id: string, details: ConceptInput): Promise<string | null> {
    const res = await fetch(`/api/catalogo/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(details),
    });
    if (!res.ok) return apiError(res, "No se pudieron guardar los cambios. Intenta de nuevo.");
    const { concept } = (await res.json()) as { concept: PriceEntry };
    setConcepts((prev) => prev.map((p) => (p.id === id ? concept : p)));
    setEditing(null);
    refresh();
    toast.success("Cambios guardados.");
    return null;
  }

  async function erase(p: PriceEntry) {
    // La fila se cierra al confirmar; si el servidor no la borra, vuelve a su lugar y se avisa.
    const place = concepts.findIndex((x) => x.id === p.id);
    setConcepts((prev) => prev.filter((x) => x.id !== p.id));
    const goBack = () => setConcepts((prev) => [...prev.slice(0, place), p, ...prev.slice(place)]);
    try {
      const res = await fetch(`/api/catalogo/${encodeURIComponent(p.id)}`, { method: "DELETE" });
      if (!res.ok) {
        goBack();
        toast.error(await apiError(res, "No se pudo borrar el concepto. Intenta de nuevo."));
        return;
      }
      toast.success(`Borraste «${p.concept}».`);
      refresh();
    } catch {
      goBack();
      toast.error("Sin conexión", { description: "Revisa tu internet e inténtalo otra vez." });
    }
  }

  return (
    <div className="flex flex-col gap-7">
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Collapsible asChild open={adding} onOpenChange={setAdding}>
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
                {filledIn ? (
                  <p className="type-body-sm text-muted-foreground">
                    Llegaste al máximo de {maximum} conceptos. Borra alguno para agregar otro.
                  </p>
                ) : (
                  <ConceptForm
                    name="Agregar concepto"
                    categories={categories}
                    buttonText="Agregar a mi lista"
                    send={add}
                  />
                )}
              </CardContent>
            </CollapsibleContent>
          </Card>
        </Collapsible>

        <ImportList
          existing={concepts}
          available={Math.max(0, maximum - concepts.length)}
          onImported={(newItems) => {
            setConcepts((prev) => [...prev, ...newItems]);
            refresh();
          }}
        />
      </div>

      <section aria-labelledby="mi-lista" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="mi-lista" className="type-title text-foreground">
            Tu lista
          </h2>
          <p className="type-code text-muted-foreground">
            {conceptsText(concepts.length)} de {maximum} · {categories.length}{" "}
            {categories.length === 1 ? "categoría" : "categorías"}
          </p>
        </div>

        {searchBox && (
          <div className="relative">
            <SearchIcon aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Buscar en tu lista"
              placeholder="Buscar concepto o categoría"
              enterKeyHint="search"
              autoComplete="off"
              className="pl-10"
            />
          </div>
        )}
        <p role="status" className="sr-only">
          {term ? `${found} ${found === 1 ? "concepto encontrado" : "conceptos encontrados"}` : ""}
        </p>

        {concepts.length === 0 ? (
          <p className="type-body-sm text-muted-foreground">
            Todavía no hay conceptos. Agrega el primero o pega tu lista.
          </p>
        ) : groups.length === 0 ? (
          <div className="flex flex-col items-start gap-2 rounded-2xl bg-muted px-4 py-4 inset-shadow-well">
            <p className="type-body-sm text-foreground">Nada en tu lista se llama «{query.trim()}».</p>
            <Button type="button" variant="outline" size="sm" className="h-11" onClick={() => setQuery("")}>
              <XIcon data-icon="inline-start" />
              Borrar la búsqueda
            </Button>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {groups.map(({ category, items }) => (
              <Card key={categoryKey(category)} className="gap-0 py-0" data-testid="categoria">
                <CardHeader className="border-b py-4 [.border-b]:pb-4">
                  <CardTitle as="h3">{category}</CardTitle>
                  <CardAction className="type-code self-center text-muted-foreground">
                    {conceptsText(items.length)}
                  </CardAction>
                </CardHeader>
                <AnimatedList
                  className="divide-y"
                  items={items}
                  getKey={(p) => p.id}
                  propsOf={(p) =>
                    editing === p.id ? {} : { "data-testid": "concepto", "data-concepto-id": p.id }
                  }
                  row={(p) =>
                    editing === p.id ? (
                      <div className="animate-rise px-4 py-4 sm:px-6">
                        <ConceptForm
                          name={`Editar ${p.concept}`}
                          initial={p}
                          categories={categories}
                          buttonText="Guardar cambios"
                          send={(details) => save(p.id, details)}
                          onCancel={() => setEditing(null)}
                        />
                      </div>
                    ) : (
                      <ConceptRow p={p} onEdit={() => setEditing(p.id)} onDelete={() => erase(p)} />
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

function ConceptRow({
  p,
  onEdit,
  onDelete,
}: {
  p: PriceEntry;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="flex flex-col gap-2 px-4 py-3 sm:px-6">
      <div className="flex items-start justify-between gap-4">
        <span className="flex min-w-0 flex-col gap-1">
          <span className="type-body-sm min-w-0 break-words text-foreground">{p.concept}</span>
          {p.cost !== undefined && (
            // La ganancia baja entera a otra línea; solo se parte si no cabe en una.
            <span className="type-code flex flex-wrap gap-x-[1ch] text-muted-foreground">
              <span className="whitespace-nowrap">Costo {money2(p.cost)} ·</span>{" "}
              <span>{profitText(p.price, p.cost)}</span>
            </span>
          )}
        </span>
        <span className="flex shrink-0 flex-col items-end">
          <span className="type-heading tnum text-foreground">{money(p.price)}</span>
          <span className="type-code text-muted-foreground">por {p.unit}</span>
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-1">
        <Button type="button" variant="ghost-muted" size="xs" className="hit-44" onClick={onEdit} aria-label={`Editar ${p.concept}`}>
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
              aria-label={`Borrar ${p.concept}`}
            >
              <Trash2Icon data-icon="inline-start" aria-hidden />
              Borrar
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>¿Borrar «{p.concept}»?</AlertDialogTitle>
              <AlertDialogDescription>
                Coti ya no lo usará en cotizaciones nuevas. Las cotizaciones que ya hiciste no cambian.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancelar</AlertDialogCancel>
              {/* Espera a que el diálogo se cierre: si no, taparía la fila mientras se va. */}
              <AlertDialogAction variant="destructive" onClick={() => setTimeout(onDelete, DIALOG_CLOSE_MS)}>
                Borrar concepto
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </div>
  );
}
