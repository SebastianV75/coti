"use client";

import { useMemo, useRef, useState } from "react";
import { CameraIcon, PencilIcon, PlusIcon, SearchIcon, TagsIcon, Trash2Icon, XIcon } from "lucide-react";
import { toast } from "sonner";
import AnimatedList from "@/components/AnimatedList";
import type ConfirmDialogContent from "@/components/ConfirmDialogContent";
import AddOption from "@/components/prices/AddOption";
import ConceptForm from "@/components/prices/ConceptForm";
import ImportList from "@/components/prices/ImportList";
import type { ReadList } from "@/components/prices/PriceReader";
import ReadPrices from "@/components/prices/ReadPrices";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { categoryKey, categoriesOf } from "@/lib/catalog";
import { normalizeSearch } from "@/lib/search";
import type { ConceptInput } from "@/lib/catalog-input";
import { profitText } from "@/lib/profit";
import { useRefresh } from "@/lib/client/refresh";
import { apiError } from "@/lib/client/api-error";
import type { Imported } from "@/lib/client/import-prices";
import { money, money2 } from "@/lib/format";
import type { PriceEntry } from "@/lib/types";

let dialogPromise: Promise<typeof ConfirmDialogContent> | null = null;
function loadDialog() {
  return (dialogPromise ??= import("@/components/ConfirmDialogContent").then(
    (m) => m.default,
    (err) => {
      dialogPromise = null;
      throw err;
    }
  ));
}

const conceptsText = (n: number) => `${n} ${n === 1 ? "concepto" : "conceptos"}`;

/** With more concepts than this, the list no longer fits on a screen and the search box appears. */
const SEARCH_FROM = 8;

/**
 * Editable "Mis precios" list, grouped by category. The state lives here: each
 * create, change, delete or import updates the list with what the API returned.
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
  // With the list empty, the fastest way to fill it is open. With a list, what is done most
  // is reviewing or correcting a price: everything stays closed so the list is visible.
  const [reading, setReading] = useState(initial.length === 0);
  const [adding, setAdding] = useState(false);
  const [read, setRead] = useState<ReadList | null>(null);
  const [query, setQuery] = useState("");
  const [deleting, setDeleting] = useState<PriceEntry | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [Dialog, setDialog] = useState<typeof ConfirmDialogContent | null>(null);
  const deleteTriggerRef = useRef<HTMLElement | null>(null);
  const refresh = useRefresh();

  const preloadDialog = () => {
    if (!Dialog) void loadDialog().then((Comp) => setDialog(() => Comp), () => {});
  };

  async function askDelete(p: PriceEntry, trigger: HTMLElement) {
    deleteTriggerRef.current = trigger;
    if (Dialog) {
      setDeleting(p);
      setDeleteOpen(true);
      return;
    }
    try {
      const Comp = await loadDialog();
      setDialog(() => Comp);
      setDeleting(p);
      setDeleteOpen(true);
    } catch {
      toast.error("Sin conexión", { description: "Revisa tu internet e inténtalo otra vez." });
    }
  }

  const categories = useMemo(() => categoriesOf(concepts), [concepts]);
  const indexedConcepts = useMemo(
    () =>
      concepts.map((p) => ({
        entry: p,
        catKey: categoryKey(p.category),
        searchText: normalizeSearch(`${p.concept} ${p.category}`),
      })),
    [concepts]
  );
  const searchBox = concepts.length > SEARCH_FROM;
  const term = searchBox ? query.trim() : "";
  const groups = useMemo(() => {
    const words = term ? normalizeSearch(term).split(" ").filter(Boolean) : [];
    const byCat = new Map<string, PriceEntry[]>();
    for (const item of indexedConcepts) {
      if (words.length && !words.every((w) => item.searchText.includes(w))) continue;
      let list = byCat.get(item.catKey);
      if (!list) {
        list = [];
        byCat.set(item.catKey, list);
      }
      list.push(item.entry);
    }
    return categories
      .map((category) => ({ category, items: byCat.get(categoryKey(category)) ?? [] }))
      .filter((g) => g.items.length > 0);
  }, [categories, indexedConcepts, term]);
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
    // The row closes on confirm; if the server does not delete it, it returns to its place and a notice is shown.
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

  function imported({ added, updated }: Imported) {
    const changed = new Map(updated.map((p) => [p.id, p]));
    setConcepts((prev) => [...prev.map((p) => changed.get(p.id) ?? p), ...added]);
    refresh();
  }

  const full = (
    <p className="type-body-sm text-muted-foreground">
      Llegaste al máximo de {maximum} conceptos. Borra alguno para agregar otro.
    </p>
  );

  return (
    <div className="flex flex-col gap-8">
      <Card className="gap-0 divide-y overflow-clip py-0">
        <AddOption
          icon={CameraIcon}
          title="Foto, PDF o voz"
          text="De una lista, un recibo o una cotización vieja"
          open={reading}
          onOpenChange={setReading}
        >
          {/* With the list full it can still change prices. */}
          <div className="flex flex-col gap-3">
            {filledIn && full}
            <ReadPrices
              read={read}
              onChange={setRead}
              existing={concepts}
              available={Math.max(0, maximum - concepts.length)}
              onImported={imported}
            />
          </div>
        </AddOption>
        <AddOption
          icon={PlusIcon}
          title="Agregar un concepto"
          text="Uno por uno, con su precio"
          open={adding}
          onOpenChange={setAdding}
        >
          {filledIn ? (
            full
          ) : (
            <ConceptForm name="Agregar concepto" categories={categories} buttonText="Agregar a mi lista" send={add} />
          )}
        </AddOption>
        <ImportList existing={concepts} available={Math.max(0, maximum - concepts.length)} onImported={imported} />
      </Card>

      <section aria-labelledby="my-list" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="my-list" className="type-title text-foreground">
            Tu lista
          </h2>
          {concepts.length > 0 && (
            <p className="type-code text-muted-foreground">
              {conceptsText(concepts.length)} de {maximum} · {categories.length}{" "}
              {categories.length === 1 ? "categoría" : "categorías"}
            </p>
          )}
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
          <Card>
            <Empty className="py-4">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <TagsIcon />
                </EmptyMedia>
                <EmptyTitle as="h3">Todavía no hay conceptos</EmptyTitle>
                <EmptyDescription>Empieza arriba: una foto o un PDF de tu lista, tu voz, uno por uno o desde Excel.</EmptyDescription>
              </EmptyHeader>
            </Empty>
          </Card>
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
              <Card key={categoryKey(category)} className="gap-0 py-0" data-testid="category">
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
                    editing === p.id ? {} : { "data-testid": "concept", "data-concept-id": p.id }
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
                      <ConceptRow
                        p={p}
                        onEdit={() => setEditing(p.id)}
                        onPreloadDelete={preloadDialog}
                        onDelete={(el) => void askDelete(p, el)}
                      />
                    )
                  }
                />
              </Card>
            ))}
          </div>
        )}
      </section>
      {Dialog && deleting && (
        <Dialog
          open={deleteOpen}
          onOpenChange={setDeleteOpen}
          title={`¿Borrar «${deleting.concept}»?`}
          text="Coti ya no lo usará en cotizaciones nuevas. Las cotizaciones que ya hiciste no cambian."
          cancel="Cancelar"
          action="Borrar concepto"
          destructive
          onConfirm={() => void erase(deleting)}
          onCloseFocus={() => deleteTriggerRef.current?.focus()}
        />
      )}
    </div>
  );
}

function ConceptRow({
  p,
  onEdit,
  onPreloadDelete,
  onDelete,
}: {
  p: PriceEntry;
  onEdit: () => void;
  onPreloadDelete: () => void;
  onDelete: (trigger: HTMLElement) => void;
}) {
  return (
    <div className="flex flex-col gap-2 px-4 py-3 sm:px-6">
      <div className="flex items-start justify-between gap-4">
        <span className="flex min-w-0 flex-col gap-1">
          <span className="type-body-sm min-w-0 break-words text-foreground">{p.concept}</span>
          {p.cost !== undefined && (
            // The profit drops whole to another line; it only splits if it does not fit on one.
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
      {/* Apart: Borrar is not hit when reaching for Editar. */}
      <div className="flex flex-wrap items-center gap-4">
        <Button type="button" variant="ghost-muted" size="xs" className="hit-44" onClick={onEdit} aria-label={`Editar ${p.concept}`}>
          <PencilIcon data-icon="inline-start" aria-hidden />
          Editar
        </Button>
        <Button
          type="button"
          variant="destructive-ghost"
          size="xs"
          className="hit-44"
          aria-label={`Borrar ${p.concept}`}
          aria-haspopup="dialog"
          onPointerEnter={onPreloadDelete}
          onFocus={onPreloadDelete}
          onClick={(e) => onDelete(e.currentTarget)}
        >
          <Trash2Icon data-icon="inline-start" aria-hidden />
          Borrar
        </Button>
      </div>
    </div>
  );
}
