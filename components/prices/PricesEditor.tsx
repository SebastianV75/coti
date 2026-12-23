"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { CameraIcon, InfoIcon, ListPlusIcon, PlusIcon, SearchIcon, TagsIcon, XIcon } from "lucide-react";
import { toast } from "sonner";
import AnimatedList from "@/components/AnimatedList";
import type ConfirmDialogContent from "@/components/ConfirmDialogContent";
import PageHeader from "@/components/PageHeader";
import AddOption from "@/components/prices/AddOption";
import ConceptForm from "@/components/prices/ConceptForm";
import ImportList from "@/components/prices/ImportList";
import type { ReadList } from "@/components/prices/PriceReader";
import ReadPrices from "@/components/prices/ReadPrices";
import { lazySheet } from "@/components/quote-actions/useLazySheet";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { categoryKey, categoriesOf } from "@/lib/catalog";
import { normalizeSearch } from "@/lib/search";
import type { ConceptInput } from "@/lib/catalog-input";
import { profitShort } from "@/lib/profit";
import { useRefresh } from "@/lib/client/refresh";
import { apiError } from "@/lib/client/api-error";
import type { Imported } from "@/lib/client/import-prices";
import { money } from "@/lib/format";
import type { PriceEntry } from "@/lib/types";
import { cn } from "@/lib/utils";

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

const loadSheet = lazySheet(() => import("@/components/prices/EditConceptSheet"));
type EditSheet = Awaited<ReturnType<typeof loadSheet>>;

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
  const [editing, setEditing] = useState<PriceEntry | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [EditView, setEditView] = useState<EditSheet | null>(null);
  // With the list empty, the fastest way to fill it is open. With a list, what is done most
  // is reviewing or correcting a price: everything stays closed so the list is visible.
  const [addOpen, setAddOpen] = useState(initial.length === 0);
  const [reading, setReading] = useState(initial.length === 0);
  const [adding, setAdding] = useState(false);
  const [read, setRead] = useState<ReadList | null>(null);
  const [query, setQuery] = useState("");
  const [deleting, setDeleting] = useState<PriceEntry | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [Dialog, setDialog] = useState<typeof ConfirmDialogContent | null>(null);
  // With bad signal the sheet can be closed while it saves: the result is then told in a notice.
  const openId = useRef<string | null>(null);
  // Until it is known, that concept does not open again: it would show the old price and could save it on top.
  const [saving, setSaving] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    openId.current = editOpen && editing ? editing.id : null;
  }, [editOpen, editing]);
  const refresh = useRefresh();

  const preloadDialog = () => {
    if (!Dialog) void loadDialog().then((Comp) => setDialog(() => Comp), () => {});
  };

  async function askDelete(p: PriceEntry) {
    try {
      const Comp = Dialog ?? (await loadDialog());
      setDialog(() => Comp);
      setDeleting(p);
      setDeleteOpen(true);
    } catch {
      toast.error("Sin conexión", { description: "Revisa tu internet e inténtalo otra vez." });
    }
  }

  const preloadEdit = () => {
    if (!EditView) void loadSheet().then((Comp) => setEditView(() => Comp), () => {});
  };

  async function edit(p: PriceEntry) {
    if (saving.has(p.id)) return;
    try {
      const Comp = EditView ?? (await loadSheet());
      setEditView(() => Comp);
      preloadDialog();
      // The validator of the form: without waiting for it, so saving seldom has to.
      void import("@/lib/catalog-input").catch(() => {});
      // On phones the notices sit where the sheet has its buttons.
      toast.dismiss();
      setEditing(p);
      setEditOpen(true);
    } catch {
      toast.error("Sin conexión", { description: "Revisa tu internet e inténtalo otra vez." });
    }
  }

  // By its id and not by the element: with another category the row is drawn again in another card.
  const focusRow = (id: string) =>
    document.querySelector<HTMLElement>(`li[data-concept-id="${CSS.escape(id)}"]:not([inert]) button`)?.focus();

  function toggleAdd() {
    // What was already read waits here.
    if (addOpen && !read?.rows.length) setReading(false);
    setAddOpen(!addOpen);
  }

  // What was read can come back from a notice ("Deshacer", "Revisar") with everything closed.
  useEffect(() => {
    if (!read) return;
    setAddOpen(true);
    setReading(true);
  }, [read]);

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

  function markSaving(id: string, busy: boolean) {
    setSaving((prev) => {
      const next = new Set(prev);
      if (busy) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  /** The sheet says it while it is open; closed, a notice does. */
  function tellIfClosed(id: string, error: string) {
    if (openId.current !== id) toast.error("No se guardaron los cambios", { description: error });
  }

  async function sendChange(id: string, details: ConceptInput): Promise<string | null> {
    let res: Response;
    try {
      res = await fetch(`/api/catalogo/${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(details),
      });
    } catch {
      const error = "Sin conexión. Revisa tu internet e inténtalo otra vez.";
      tellIfClosed(id, error);
      return error;
    }
    if (!res.ok) {
      const error = await apiError(res, "No se pudieron guardar los cambios. Intenta de nuevo.");
      if (openId.current !== id) toast.error(error);
      return error;
    }
    let concept: PriceEntry;
    try {
      ({ concept } = (await res.json()) as { concept: PriceEntry });
    } catch {
      // The server answered, but the answer did not arrive whole: it may have been saved.
      const error = "No sabemos si se guardó. Recarga la página para revisarlo.";
      if (openId.current !== id) toast.error(error);
      return error;
    }
    setConcepts((prev) => prev.map((p) => (p.id === id ? concept : p)));
    if (openId.current === id) setEditOpen(false);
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

  const empty = concepts.length === 0;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Mis precios"
        description={empty ? "Coti solo cotiza con esta lista. Lo que no esté aquí queda para la visita." : undefined}
        actions={
          !empty && (
            <Button type="button" variant="outline" className="h-11" aria-expanded={addOpen} aria-controls="add-prices" onClick={toggleAdd}>
              {addOpen ? <XIcon data-icon="inline-start" /> : <PlusIcon data-icon="inline-start" />}
              {addOpen ? "Cerrar" : "Agregar"}
            </Button>
          )
        }
      />

      {/* Hidden and not removed: a list pasted halfway is still there on opening it again. */}
      <Card id="add-prices" role="group" aria-label="Agregar precios" hidden={!addOpen && !empty} className="gap-0 divide-y overflow-clip py-0">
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
              active={reading && (addOpen || empty)}
            />
          </div>
        </AddOption>
        <AddOption
          icon={ListPlusIcon}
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
        <h2 id="my-list" className="sr-only">
          Tu lista
        </h2>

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

        {empty ? (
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
                  <CardAction className="type-caption tnum self-center text-muted-foreground">
                    {conceptsText(items.length)}
                  </CardAction>
                </CardHeader>
                <AnimatedList
                  className="divide-y"
                  items={items}
                  getKey={(p) => p.id}
                  propsOf={(p) => ({ "data-testid": "concept", "data-concept-id": p.id })}
                  row={(p) => <ConceptRow p={p} saving={saving.has(p.id)} onPreload={preloadEdit} onEdit={() => void edit(p)} />}
                />
              </Card>
            ))}
          </div>
        )}
      </section>

      {!empty && (
        <Alert variant="muted" role="note">
          <InfoIcon />
          <AlertDescription>
            Coti solo cotiza con esta lista: lo que no esté aquí queda para la visita. El costo y la ganancia solo los ves tú. Llevas{" "}
            {conceptsText(concepts.length)} de {maximum}.
          </AlertDescription>
        </Alert>
      )}

      {EditView && editing && (
        <EditView
          open={editOpen}
          onOpenChange={setEditOpen}
          onClosed={(next) => (next === "erase" ? void askDelete(editing) : focusRow(editing.id))}
          concept={editing}
          categories={categories}
          saving={saving.has(editing.id)}
          send={(details) => sendChange(editing.id, details)}
          onBusy={(busy) => markSaving(editing.id, busy)}
          onError={(error) => tellIfClosed(editing.id, error)}
        />
      )}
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
          onCloseFocus={() => focusRow(deleting.id)}
        />
      )}
    </div>
  );
}

/** The whole row is the button: it opens the concept to change its price, its details or delete it. */
function ConceptRow({ p, saving, onPreload, onEdit }: { p: PriceEntry; saving: boolean; onPreload: () => void; onEdit: () => void }) {
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      aria-disabled={saving || undefined}
      onPointerEnter={onPreload}
      onFocus={onPreload}
      onClick={onEdit}
      className="grid min-h-16 w-full grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 gap-y-0.5 px-4 py-3 text-left transition-colors duration-120 ease-out focus-visible:-outline-offset-3! active:bg-secondary [@media(hover:hover)]:hover:bg-muted sm:px-6"
    >
      <span className="sr-only">Editar</span>{" "}
      <span className="type-label min-w-0 break-words text-foreground">{p.concept}</span>{" "}
      <span className="type-heading tnum text-right text-foreground">{money(p.price)}</span>{" "}
      <span className={cn("type-caption tnum min-w-0", p.cost !== undefined && p.cost > p.price && !saving ? "text-warning" : "text-muted-foreground")}>
        {saving ? "Guardando…" : p.cost === undefined ? "Sin costo anotado" : profitShort(p.price, p.cost)}
      </span>{" "}
      <span className="type-caption text-right text-muted-foreground">por {p.unit}</span>
    </button>
  );
}
