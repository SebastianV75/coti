"use client";

import { useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { BanknoteIcon, ChevronDownIcon, ChevronRightIcon, CircleCheckBigIcon, PhoneIcon, SendIcon } from "lucide-react";
import { useRefresh } from "@/lib/client/refresh";
import AppLink from "@/components/AppLink";
import BusyLabel from "@/components/BusyLabel";
import WhatsAppIcon from "@/components/icons/WhatsAppIcon";
import { MarkPaidButton, ReminderButton } from "@/components/QuoteShortcuts";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardHeader, CardTitle } from "@/components/ui/card";
import { normalizePhone } from "@/lib/client-details";
import { apiError } from "@/lib/client/api-error";
import { longDate, money2 } from "@/lib/format";
import { followUpStatus, POSTPONE_DAYS, type TodayItem } from "@/lib/follow-up";
import { balanceOf, jobTotal } from "@/lib/job-progress";
import { adviceFor, adviceText } from "@/lib/quote-views";
import type { QuoteSummary } from "@/lib/quote-summary";
import { cn } from "@/lib/utils";
import { telLink } from "@/lib/whatsapp";

/** How long the postponed row takes to close. */
const EXIT_MS = 220;
/** Pending rows fetched per "Ver más" tap. */
const TODAY_MORE = 20;
/** Max rows requested per API call when refreshing an expanded list. */
const MAX_CHUNK = 100;

type Item = TodayItem<QuoteSummary>;

type LoadedToday = {
  /** Server `items` reference these extra rows were fetched against. */
  snapshot: Item[];
  requested: number;
  extra: Item[];
  total: number;
};

type TodayLoadError = {
  snapshot: Item[];
  requested: number;
};

/** What was postponed: this wait, not the quote. With another date or status it waits for something else and shows again. */
const waitKey = (q: QuoteSummary) => `${q.id} ${q.status} ${q.followUpAt}`;

async function fetchTodayRange(offset: number, count: number, signal?: AbortSignal): Promise<{ items: Item[]; total: number }> {
  const out: Item[] = [];
  let total = 0;
  let pos = offset;
  let left = count;
  while (left > 0) {
    const limit = Math.min(left, MAX_CHUNK);
    const res = await fetch(`/api/quotes?view=today&offset=${pos}&limit=${limit}`, { signal });
    if (!res.ok) {
      const err = new Error(await apiError(res, "Inténtalo otra vez."));
      (err as { isHttp?: boolean }).isHttp = true;
      throw err;
    }
    const data = (await res.json()) as { items: Item[]; total: number; hasMore: boolean };
    total = data.total;
    out.push(...data.items);
    if (!data.hasMore || data.items.length < limit) break;
    pos += data.items.length;
    left -= data.items.length;
  }
  return { items: out, total };
}

/**
 * "Hoy" on the dashboard: everything that waits for the contractor in a single list, with the next step first and
 * already open (lib/follow-up.ts → todayList). Only one row is open at a time, so there is a single blue button.
 */
export default function TodayList({ items, totalCount }: { items: Item[]; totalCount?: number }) {
  const refresh = useRefresh();
  const uid = useId();
  const list = useRef<HTMLUListElement>(null);
  const [postponed, setPostponed] = useState<ReadonlySet<string>>(new Set());
  // Row being closed: it stays mounted for as long as the animation lasts and then leaves the list.
  const [leaving, setLeaving] = useState<ReadonlySet<string>>(new Set());
  // undefined until one is tapped: the first one is open. null: they closed them all.
  const [chosen, setChosen] = useState<string | null | undefined>(undefined);
  // Target row count the contractor expanded to; one effect fulfills it for each server `items` snapshot.
  const [wanted, setWanted] = useState(items.length);
  const [expandOffset, setExpandOffset] = useState(items.length);
  const [loaded, setLoaded] = useState<LoadedToday | null>(null);
  const [loadError, setLoadError] = useState<TodayLoadError | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  const serverTotal = totalCount ?? items.length;
  const target = Math.min(wanted, serverTotal);
  const sameSnapshot = loaded !== null && loaded.snapshot === items;
  const hasFreshLoaded = sameSnapshot && loaded.requested === target;
  const hasFailed = loadError !== null && loadError.snapshot === items && loadError.requested === target;
  const needsFetch = target > items.length && !hasFreshLoaded && !hasFailed;

  // Deduplicate by id so an item promoted into the top 5 on refresh never appears twice while extra rows reload.
  const activeExtra = serverTotal <= items.length ? [] : (loaded?.extra ?? []);
  const baseIds = new Set(items.map((i) => i.quote.id));
  const allItems = activeExtra.length ? [...items, ...activeExtra.filter((i) => !baseIds.has(i.quote.id))] : items;

  const visible = allItems.filter((i) => !postponed.has(waitKey(i.quote)));
  const staying = visible.filter((i) => !leaving.has(waitKey(i.quote)));
  const baseTotal = serverTotal <= items.length ? serverTotal : sameSnapshot ? loaded.total : serverTotal;
  // Only count rows still present in the current snapshot so router.refresh() never double-subtracts.
  const leavingHere = allItems.filter((i) => leaving.has(waitKey(i.quote))).length;
  const totalStaying = Math.max(staying.length, baseTotal - leavingHere);
  const moreCount = Math.max(0, totalStaying - staying.length);
  // If the open one was handled and left the list, the next step takes its place.
  const open = chosen === null || staying.some((i) => i.quote.id === chosen) ? chosen : staying[0]?.quote.id;

  useEffect(() => {
    if (!needsFetch) return;
    const ctrl = new AbortController();
    const isSame = loaded !== null && loaded.snapshot === items;
    const offset = isSame ? expandOffset : items.length;
    const count = Math.max(1, target - offset);

    void fetchTodayRange(offset, count, ctrl.signal)
      .then((data) => {
        if (ctrl.signal.aborted) return;
        const freshBaseIds = new Set(items.map((i) => i.quote.id));
        const nextExtra = isSame
          ? (() => {
              const seen = new Set([...items, ...loaded.extra].map((i) => i.quote.id));
              return [...loaded.extra, ...data.items.filter((i) => !seen.has(i.quote.id))];
            })()
          : data.items.filter((i) => !freshBaseIds.has(i.quote.id));
        setLoaded({ snapshot: items, requested: target, extra: nextExtra, total: data.total });
        setLoadError(null);
      })
      .catch((err) => {
        if (ctrl.signal.aborted || (err as { name?: string })?.name === "AbortError") return;
        setLoadError({ snapshot: items, requested: target });
        // Only surface a toast when expanding the current view; background refresh failures keep loaded rows intact.
        if (isSame || loaded === null) {
          const isHttp = Boolean((err as { isHttp?: boolean })?.isHttp);
          toast.error("No se pudieron cargar más pendientes", {
            description: isHttp && err instanceof Error ? err.message : "Revisa tu internet e inténtalo otra vez.",
          });
        }
      });

    return () => ctrl.abort();
  }, [needsFetch, items, target, expandOffset, loaded, retryCount]);

  function requestMore() {
    if (needsFetch) return;
    setLoadError(null);
    // Offset from staying rows (excluding locally postponed ones) so a pending refresh never skips a row.
    setExpandOffset(staying.length);
    setWanted(Math.max(wanted, staying.length) + TODAY_MORE);
    setRetryCount((n) => n + 1);
  }

  async function postpone(q: QuoteSummary) {
    const next = staying[staying.findIndex((i) => i.quote.id === q.id) + 1] ?? staying.find((i) => i.quote.id !== q.id);
    if (next) list.current?.querySelector<HTMLElement>(`[data-row="${CSS.escape(next.quote.id)}"]`)?.focus({ preventScroll: true });
    const key = waitKey(q);
    // The row closes on tap; if the server does not save it, it comes back and a notice is shown.
    setLeaving((prev) => new Set(prev).add(key));
    const close = setTimeout(() => setPostponed((prev) => new Set(prev).add(key)), EXIT_MS);
    const goBack = () => {
      clearTimeout(close);
      const without = (prev: ReadonlySet<string>) => new Set([...prev].filter((k) => k !== key));
      setLeaving(without);
      setPostponed(without);
    };
    try {
      const res = await fetch(`/api/quotes/${q.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ postponeDays: POSTPONE_DAYS }),
      });
      if (res.ok) {
        const data = (await res.json()) as { quote?: { followUpAt?: string } };
        toast.success(`Seguimiento de ${clientName(q)} pospuesto`, {
          description: data.quote?.followUpAt
            ? `Te lo recordamos el ${longDate(data.quote.followUpAt)}.`
            : `Te lo recordamos en ${POSTPONE_DAYS} días.`,
        });
        refresh();
      } else {
        goBack();
        toast.error("No se pudo posponer", { description: await apiError(res, "Inténtalo otra vez.") });
      }
    } catch {
      goBack();
      toast.error("Sin conexión", { description: "Revisa tu internet e inténtalo otra vez." });
    }
  }

  return (
    <Card className="gap-0 py-0 shadow-lg" data-testid="today">
      <CardHeader className={cn("py-4", visible.length > 0 && "border-b [.border-b]:pb-4")}>
        <CardTitle as="h2">Hoy</CardTitle>
        {totalStaying > 0 && (
          <CardAction className="type-caption tnum self-center text-muted-foreground">
            {totalStaying} {totalStaying === 1 ? "pendiente" : "pendientes"}
          </CardAction>
        )}
      </CardHeader>

      {visible.length === 0 ? (
        <p role="status" className="type-body-sm -mt-1 flex animate-fade-in items-center gap-2 px-4 pb-4 text-muted-foreground sm:px-6">
          <CircleCheckBigIcon aria-hidden className="size-4 shrink-0 text-success" />
          Al día: nadie espera tu mensaje.
        </p>
      ) : (
        <ul ref={list} className="divide-y">
          {visible.map((item, i) => {
            const q = item.quote;
            const on = q.id === open;
            const gone = leaving.has(waitKey(q));
            return (
              <li
                key={q.id}
                inert={gone || undefined}
                className={cn("grid transition-[grid-template-rows,opacity] ease-out", gone ? "grid-rows-[0fr] opacity-0" : "grid-rows-[1fr]")}
                style={{ transitionDuration: `${EXIT_MS}ms` }}
              >
                <div className="min-h-0 min-w-0 overflow-hidden">
                  <h3 className="@container">
                    <button
                      type="button"
                      data-row={q.id}
                      aria-expanded={on}
                      aria-controls={`${uid}-${q.id}`}
                      onClick={() => setChosen(on ? null : q.id)}
                      // With large text the client's name takes its own row, whole, and the amount the next, with the arrow.
                      // Two columns then: a third empty one would keep its gap and cut a long amount.
                      className="@max-[17.8rem]:grid-cols-[minmax(0,1fr)_auto] @max-[17.8rem]:gap-x-1 @max-[17.8rem]:*:first:col-span-full @max-[17.8rem]:*:first:break-words @max-[17.8rem]:*:first:whitespace-normal @max-[17.8rem]:*:[.type-heading]:text-[min(1.0625rem,7vw)] grid w-full grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3 gap-y-1 px-4 py-3.5 text-left transition-colors duration-120 ease-out focus-visible:-outline-offset-3! active:bg-secondary [@media(hover:hover)]:hover:bg-muted sm:px-6"
                    >
                      <span className="type-heading truncate text-foreground">{clientName(q)}</span>
                      <span className="type-heading tnum whitespace-nowrap text-foreground">{money2(jobTotal(q))}</span>
                      <ChevronDownIcon
                        aria-hidden
                        className={cn("size-5 text-muted-foreground transition-[rotate] duration-200 ease-out", on && "rotate-180")}
                      />
                      <span className={cn("type-body-sm col-span-full", i === 0 ? "font-semibold text-foreground" : "text-muted-foreground")}>
                        {/* The next step carries the mark, as on the quote. */}
                        <span className={cn(i === 0 && "mark-highlight")}>{reason(item)}</span>
                      </span>
                    </button>
                  </h3>
                  <div
                    id={`${uid}-${q.id}`}
                    // `inert` takes its buttons from the keyboard and the screen reader as soon as it starts closing.
                    // `invisible` arrives when the animation ends: it covers the browsers without `inert`.
                    inert={!on}
                    className={cn(
                      "grid transition-[grid-template-rows,visibility] duration-200 ease-out",
                      on ? "visible grid-rows-[1fr]" : "invisible grid-rows-[0fr]"
                    )}
                  >
                    <div className="min-h-0 min-w-0 overflow-hidden">
                      <div className="flex flex-col gap-3 px-4 pt-0.5 pb-4 sm:px-6">
                        <AppLink
                          href={`/cotizacion/${q.id}`}
                          aria-label={`Ver cotización ${q.folio} de ${clientName(q)}`}
                          className="type-caption tnum -my-2 flex min-h-11 items-center gap-1 self-start text-muted-foreground hover:text-foreground"
                        >
                          <span>
                            <span className="font-semibold text-primary-text">Ver cotización</span> {q.folio}
                            {item.kind === "follow-up" && adviceText(q) && ` · ${followUpStatus("sent", item.daysSinceSent)}`}
                          </span>
                          <ChevronRightIcon aria-hidden className="size-4 shrink-0" />
                        </AppLink>
                        <div className="flex flex-wrap gap-2">
                          <Actions item={item} />
                          {/* A deposit or a balance is still owed: it is asked for or marked, not postponed. */}
                          {item.kind === "follow-up" && (
                            <Button
                              variant="ghost-muted"
                              className="px-4 max-sm:flex-1"
                              aria-label={`Posponer ${POSTPONE_DAYS} días el seguimiento de ${clientName(q)}`}
                              onClick={() => void postpone(q)}
                            >
                              <span>
                                Posponer<span className="max-sm:sr-only"> {POSTPONE_DAYS} días</span>
                              </span>
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {moreCount > 0 && (
        <div className="flex justify-center border-t px-4 py-2 sm:px-6">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-11"
            onClick={requestMore}
            disabled={needsFetch}
            aria-busy={needsFetch}
          >
            <BusyLabel busy={needsFetch} busyText="Cargando…">
              Ver más pendientes ({moreCount})
            </BusyLabel>
          </Button>
        </div>
      )}
    </Card>
  );
}

const clientName = (q: QuoteSummary) => q.client.name || "Cliente sin nombre";

/** Why it is on the list, in one line. */
function reason({ kind, quote: q, detail }: Item): string {
  if (kind === "deposit") return `Aceptó. Falta el anticipo de ${money2(q.deposit)}.`;
  if (kind === "balance") return `Terminaste el trabajo. Falta el saldo de ${money2(balanceOf(q))}.`;
  if (kind === "draft") return `${detail}.`;
  return adviceText(q) ?? `${detail}. No ha respondido.`;
}

/** On phones the first button takes the whole row; the second one shares the next with "Posponer". */
const FIRST = "max-sm:w-full";
const SECOND = "max-sm:flex-1 max-sm:px-3";

function Actions({ item: { kind, quote: q } }: { item: Item }) {
  const name = clientName(q);
  const wa = (text: string, label: string, first: boolean) => (
    <ReminderButton
      quote={q}
      label={`${label} a ${name}`}
      variant={first ? "default" : "outline"}
      className={first ? FIRST : SECOND}
      icon={<WhatsAppIcon data-icon="inline-start" />}
    >
      {text}
    </ReminderButton>
  );
  const inQuote = (text: string, label: string, icon: React.ReactNode, first: boolean) => (
    <Button asChild variant={first ? "default" : "outline"} className={first ? FIRST : SECOND}>
      <AppLink href={`/cotizacion/${q.id}`} aria-label={`${label} ${name}`}>
        {icon}
        {text}
      </AppLink>
    </Button>
  );
  // Without a number WhatsApp can reach, it would open a chat with no one: the quote is where it is added.
  const phone = normalizePhone(q.client.phone) !== null;
  const addPhone = (first: boolean) => inQuote("Agregar su teléfono", "Agregar su teléfono a", <PhoneIcon data-icon="inline-start" />, first);

  if (kind === "draft") return inQuote("Terminar y mandar", "Terminar y mandar la cotización de", <SendIcon data-icon="inline-start" />, true);

  if (kind === "deposit" || kind === "balance") {
    const deposit = kind === "deposit";
    const paid = (
      <MarkPaidButton quote={q} variant={deposit ? "default" : "outline"} className={deposit ? FIRST : SECOND} name={name}>
        <BanknoteIcon data-icon="inline-start" />
        {deposit ? "Ya recibí el anticipo" : "Ya recibí el saldo"}
      </MarkPaidButton>
    );
    return deposit ? (
      <>
        {paid}
        {phone ? wa("Pedir el anticipo", "Pedir el anticipo", false) : addPhone(false)}
      </>
    ) : (
      <>
        {phone ? wa("Cobrar el saldo", "Cobrar el saldo", true) : addPhone(true)}
        {paid}
      </>
    );
  }

  if (!phone) return addPhone(true);
  const advice = adviceFor(q);
  if (advice === "resend") return wa("Reenviar link", "Reenviar link", true);
  if (advice === "remind") return wa("Mandar recordatorio", "Mandar recordatorio", true);
  return (
    <>
      <Button asChild className={FIRST}>
        <a href={telLink(q.client.phone)} aria-label={`Llamarle a ${name}`}>
          <PhoneIcon data-icon="inline-start" />
          Llamarle
        </a>
      </Button>
      {wa("Recordatorio", "Mandar recordatorio", false)}
    </>
  );
}
