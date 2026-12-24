"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { CheckIcon, HistoryIcon, XIcon } from "lucide-react";
import {
  TERMS_FIELDS,
  ACCOUNT_FIELDS,
  BusinessFields,
  saveBusiness,
  validate,
  type FieldKey,
  type Errors,
  type Values,
} from "@/components/business/fields";
import QuoteInProgress from "@/components/onboarding/QuoteInProgress";
import EditablePriceRows from "@/components/prices/EditablePriceRows";
import PriceReader, { type ReadList } from "@/components/prices/PriceReader";
import AnimatedList from "@/components/AnimatedList";
import { HeldSpinner, useEarlySubmit } from "@/components/EarlySubmit";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { track } from "@/lib/client/analytics";
import { apiError } from "@/lib/client/api-error";
import { useUnsaved } from "@/lib/client/unsaved";
import type { DraftRow, reviewRows as ReviewRows } from "@/lib/price-rows";
import { categoryKey } from "@/lib/catalog";
import { TEMPLATES } from "@/lib/templates";
import { cn } from "@/lib/utils";

const NO_PROBLEMS = new Map<string, string>();

const STEPS = ["Tu negocio", "Tus precios"] as const;
type StepNumber = 0 | 1;

/** What a quote cannot go out without. The rest starts filled in or can wait for Mi negocio. */
const REQUIRED: FieldKey[] = ["name", "phone", "city"];
const FOLDED: FieldKey[] = [...TERMS_FIELDS, ...ACCOUNT_FIELDS];

/** What is kept on the phone until each step is saved. */
type Unsaved = { step: StepNumber; values: Partial<Values>; samples: DraftRow[]; own: DraftRow[] };

/** The fields that say something else than what is saved. */
const changedValues = (values: Values, saved: Values): Partial<Values> =>
  Object.fromEntries(Object.entries(values).filter(([field, value]) => value !== saved[field as FieldKey]));

/**
 * The two steps of a new account, up to the first quote. The first one is saved on continue: if the person
 * closes and comes back, the page leaves them on their prices. What is not saved yet stays on the phone.
 */
export default function Onboarding({ user, initial, initialStep }: { user: string; initial: Values; initialStep: StepNumber }) {
  const [step, setStep] = useState<StepNumber>(initialStep);
  const [values, setValues] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [recovered, setRecovered] = useState(false);
  // They live here and not in step 2: if the person goes back, what they chose waits for them.
  const [samples, setSamples] = useState<DraftRow[]>([]);
  const [own, setOwn] = useState<DraftRow[]>([]);

  const changed = changedValues(values, saved);
  const dirty = Object.keys(changed).length > 0 || samples.length > 0 || own.length > 0;
  const forget = useUnsaved<Unsaved>(user, "onboarding", dirty ? { step, values: changed, samples, own } : undefined, (left) => {
    // What was typed while the page loaded is newer.
    const missing = Object.fromEntries(Object.entries(left.values).filter(([field]) => !(field in changed)));
    const next = { ...values, ...missing };
    setValues(next);
    if (!samples.length) setSamples(left.samples);
    if (!own.length) setOwn(left.own);
    // They had gone back to correct their business and did not get to save it.
    if (left.step === 0 && Object.keys(changedValues(next, saved)).length) setStep(0);
    setRecovered(true);
  });

  const title = useRef<HTMLHeadingElement>(null);
  const mounted = useRef(false);

  // On a step change, the tapped button disappears: focus goes to the new step's title.
  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    title.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, [step]);

  const applyChange = (field: FieldKey, value: string) => setValues((prev) => ({ ...prev, [field]: value }));

  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start lg:gap-14">
      <div className="flex min-w-0 flex-col gap-6">
        <ol aria-label="Pasos" className="grid grid-cols-2 gap-2">
          {STEPS.map((p, i) => (
            <li key={p} aria-current={i === step ? "step" : undefined} className="flex min-w-0 flex-col gap-2">
              <span
                aria-hidden
                className={cn(
                  "h-1.5 overflow-hidden rounded-full bg-border before:block before:size-full before:origin-left before:rounded-full before:bg-primary before:transition-[scale] before:duration-300 before:ease-out",
                  i > step && "before:scale-x-0"
                )}
              />
              <span
                className={cn(
                  "type-micro flex items-center gap-1.5",
                  i === step ? "font-semibold text-foreground" : "text-muted-foreground"
                )}
              >
                {i < step ? (
                  <CheckIcon aria-hidden strokeWidth={2.5} className="size-3.5 shrink-0 text-primary-text" />
                ) : (
                  <span aria-hidden className="tnum">
                    {i + 1}
                  </span>
                )}
                {p}
                {i < step && <span className="sr-only"> (listo)</span>}
              </span>
            </li>
          ))}
        </ol>

        {recovered && (
          <Alert role="status" className="flex animate-rise items-center gap-2.5">
            <HistoryIcon className="shrink-0" />
            <AlertDescription className="min-w-0 flex-1 text-foreground">
              <b className="font-semibold">Recuperamos lo que llenaste.</b> Sigue donde te quedaste.
            </AlertDescription>
          </Alert>
        )}

        {step === 0 ? (
          <BusinessStep
            titleRef={title}
            values={values}
            onChangeValue={applyChange}
            onReady={() => {
              setSaved(values);
              setRecovered(false);
              setStep(1);
            }}
          />
        ) : (
          <PricesStep
            titleRef={title}
            samples={samples}
            setSamples={setSamples}
            own={own}
            setOwn={setOwn}
            onBack={() => {
              setRecovered(false);
              setStep(0);
            }}
            onSaved={forget}
          />
        )}
      </div>
      <QuoteInProgress
        values={values}
        lines={[...own, ...samples]}
        className="max-lg:hidden lg:sticky lg:top-10 lg:pt-1"
      />
    </div>
  );
}

function Header({ ref, title, text }: { ref: React.Ref<HTMLHeadingElement>; title: string; text: string }) {
  return (
    <div className="flex flex-col gap-2">
      <h1 ref={ref} tabIndex={-1} className="type-title-lg text-foreground outline-none">
        {title}
      </h1>
      <p className="type-body-lg text-muted-foreground">{text}</p>
    </div>
  );
}

function BusinessStep({
  titleRef,
  values,
  onChangeValue,
  onReady,
}: {
  titleRef: React.Ref<HTMLHeadingElement>;
  values: Values;
  onChangeValue: (field: FieldKey, value: string) => void;
  onReady: () => void;
}) {
  const uid = useId();
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);

  // When a field is corrected its error is removed: something that is already right does not stay red.
  function applyChange(field: FieldKey, value: string) {
    onChangeValue(field, value);
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: undefined }));
  }

  async function submit() {
    const r = await validate(values, [...REQUIRED, ...FOLDED], uid);
    if ("errors" in r) {
      // An error inside what is folded cannot stay hidden.
      if (FOLDED.some((f) => r.errors[f])) setOpen(true);
      return setErrors(r.errors);
    }
    setBusy(true);
    const form = await saveBusiness(r.data);
    setBusy(false);
    if (form) return setErrors({ form });
    onReady();
  }

  const early = useEarlySubmit(submit);

  return (
    <form {...early} noValidate aria-label="Tu negocio" className="animate-fade-in flex flex-col gap-6">
      <Header ref={titleRef} title="¿Quién cotiza?" text="Estos datos salen arriba de cada cotización." />
      <Card className="gap-0 py-0">
        <fieldset disabled={busy} className="p-(--card-spacing)">
          <legend className="sr-only">Datos del negocio</legend>
          <BusinessFields uid={uid} fields={REQUIRED} values={values} errors={errors} onChangeValue={applyChange} />
        </fieldset>
        <Collapsible open={open} onOpenChange={setOpen} className="border-t">
          {/* Closed, it still says what the person is promising: it goes in every quote. */}
          <div className="flex items-start justify-between gap-4 px-(--card-spacing) py-4">
            <div className="flex min-w-0 flex-col gap-1">
              <h2 className="type-heading text-foreground">Condiciones</h2>
              {!open && (
                <div className="type-caption text-muted-foreground">
                  <p>
                    Anticipo del {values.depositPct || 0} % y {values.validityDays || 0} días de vigencia.
                  </p>
                  <p className="line-clamp-2">Garantía: {values.warranty.trim() || "sin texto."}</p>
                </div>
              )}
            </div>
            <CollapsibleTrigger asChild>
              <Button type="button" variant="ghost" className="-my-1.5 -mr-3 h-11 px-3 text-primary-text">
                {open ? "Cerrar" : "Cambiar"}
                <span className="sr-only"> las condiciones</span>
              </Button>
            </CollapsibleTrigger>
          </div>
          <CollapsibleContent>
            <fieldset disabled={busy} className="flex flex-col gap-6 px-(--card-spacing) pb-(--card-spacing)">
              <legend className="sr-only">Condiciones</legend>
              <BusinessFields uid={uid} fields={TERMS_FIELDS} values={values} errors={errors} onChangeValue={applyChange} />
              <div className="flex flex-col gap-4">
                <div className="flex flex-col gap-1">
                  <h3 className="type-heading text-foreground">Cuenta para el anticipo</h3>
                  <p className="type-caption text-muted-foreground">
                    Tu cliente la ve cuando acepta. Puedes ponerla después en Mi negocio.
                  </p>
                </div>
                <BusinessFields uid={uid} fields={ACCOUNT_FIELDS} values={values} errors={errors} onChangeValue={applyChange} />
              </div>
            </fieldset>
          </CollapsibleContent>
        </Collapsible>
      </Card>
      <QuoteInProgress compact values={values} className="lg:hidden" />
      <Buttons busy={busy} error={errors.form}>
        <Button type="submit" size="lg" disabled={busy} aria-busy={busy} className="max-sm:flex-1">
          {busy ? <Spinner data-icon="inline-start" /> : <HeldSpinner />}
          Continuar
        </Button>
      </Buttons>
    </form>
  );
}

/**
 * Back and Continue. On phones they stick to the bottom, as in /negocio: the steps are long and the
 * button does not get lost. The submit error goes right here, next to the button that caused it.
 */
function Buttons({
  onBack,
  busy,
  error,
  children,
}: {
  onBack?: () => void;
  busy: boolean;
  error?: string | null;
  children: React.ReactNode;
}) {
  return (
    <div
      data-slot="sticky-bar"
      className="flex flex-col gap-3 max-sm:sticky max-sm:bottom-0 max-sm:z-20 max-sm:-mx-4 max-sm:border-t max-sm:bg-background/95 max-sm:px-4 max-sm:pt-3 max-sm:pb-[calc(0.75rem+env(safe-area-inset-bottom))] max-sm:shadow-[0_-6px_16px_-12px_rgb(0_0_0/0.25)] max-sm:backdrop-blur-sm"
    >
      {error && (
        <p role="alert" className="animate-fade-in type-body-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex items-center gap-2 max-sm:*:min-w-0 max-sm:*:px-4 sm:justify-between">
        {onBack ? (
          <Button type="button" variant="ghost-muted" size="lg" disabled={busy} onClick={onBack}>
            Atrás
          </Button>
        ) : (
          <span className="max-sm:hidden" />
        )}
        {children}
      </div>
    </div>
  );
}

function PricesStep({
  titleRef,
  samples: chosen,
  setSamples,
  own,
  setOwn,
  onBack,
  onSaved,
}: {
  titleRef: React.Ref<HTMLHeadingElement>;
  /** Sample prices of the chosen trades. */
  samples: DraftRow[];
  setSamples: React.Dispatch<React.SetStateAction<DraftRow[]>>;
  /** The person's own prices, read from a photo or a dictation. */
  own: DraftRow[];
  setOwn: React.Dispatch<React.SetStateAction<DraftRow[]>>;
  onBack: () => void;
  /** Before leaving for the first quote. */
  onSaved: () => Promise<void>;
}) {
  const uid = useId();
  const [invalidKeys, setInvalidKeys] = useState<ReadonlySet<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [checkRows, setCheckRows] = useState<typeof ReviewRows | null>(null);
  const ownPrices = useRef<HTMLElement>(null);
  const selected = new Set(chosen.map((l) => l.category));
  // The person's own price wins over the sample of the same concept.
  const samples = useMemo(() => {
    const names = new Set(own.map((r) => categoryKey(r.concept)));
    return chosen.filter((l) => !names.has(categoryKey(l.concept)));
  }, [chosen, own]);
  useEffect(() => {
    if (!own.length || checkRows) return;
    let active = true;
    import("@/lib/price-rows").then(
      (m) => {
        if (active) setCheckRows(() => m.reviewRows);
      },
      () => {}
    );
    return () => {
      active = false;
    };
  }, [own.length, checkRows]);
  const problems = useMemo(() => (own.length && checkRows ? checkRows(own, []).problems : NO_PROBLEMS), [own, checkRows]);
  const total = own.length + samples.length;

  function toggle(trade: string) {
    setError(null);
    if (selected.has(trade)) return setSamples((prev) => prev.filter((l) => l.category !== trade));
    const template = TEMPLATES.find((p) => p.trade === trade);
    if (!template) return;
    setSamples((prev) => [
      ...prev,
      ...template.concepts.map((c) => ({
        key: `${trade}-${c.concept}`,
        category: trade,
        concept: c.concept,
        unit: c.unit,
        price: String(c.price),
      })),
    ]);
  }

  function addOwn({ rows, warning }: ReadList) {
    setError(null);
    setNotice(warning ?? null);
    setOwn((prev) => [...prev, ...rows]);
  }

  async function finish() {
    if (problems.size) {
      setError(`Completa o quita ${problems.size === 1 ? "la fila marcada" : `las ${problems.size} filas marcadas`}.`);
      const first = own.findIndex((r) => problems.has(r.key));
      ownPrices.current?.querySelectorAll<HTMLInputElement>("[data-price]")[first]?.focus();
      return;
    }
    const allRows = [...own, ...samples];
    let concepts: unknown[] = [];
    if (allRows.length) {
      let conceptInputSchema: (typeof import("@/lib/catalog-input"))["conceptInputSchema"];
      try {
        ({ conceptInputSchema } = await import("@/lib/catalog-input"));
      } catch {
        setError("Revisa tu internet e inténtalo otra vez. Lo que elegiste sigue aquí.");
        return;
      }
      const parsed = allRows.map((l) => ({ key: l.key, r: conceptInputSchema.safeParse(l) }));
      const failed = parsed.filter((x) => !x.r.success).map((x) => x.key);
      setInvalidKeys(new Set(failed));
      if (failed.length) {
        // The reason of each one, once: "El precio no puede pasar de $1,000,000."
        const reasons = new Set(parsed.flatMap((x) => x.r.error?.issues[0]?.message ?? []));
        setError(`Revisa ${failed.length === 1 ? "el precio marcado" : "los precios marcados"}. ${[...reasons].join(" ")}`);
        document.getElementById(`${uid}-${failed[0]}`)?.focus();
        return;
      }
      concepts = parsed.map((x) => x.r.data);
    }
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/bienvenida", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ concepts }),
      });
      if (res.ok) {
        // sendBeacon: the page leaves right away and the request is not canceled.
        track("onboarding_completed", { prices_count: total }, { send_instantly: true, transport: "sendBeacon" });
        await onSaved();
        // With prices the next thing is the first quote; without them, the dashboard says how to load them.
        return window.location.assign(total ? "/nueva" : "/");
      }
      setError(await apiError(res, "No se pudieron guardar los precios. Intenta de nuevo."));
    } catch {
      setError("Revisa tu internet e inténtalo otra vez. Lo que elegiste sigue aquí.");
    }
    setBusy(false);
  }

  const early = useEarlySubmit(finish);

  return (
    <form {...early} noValidate aria-label="Tus precios" className="animate-fade-in flex flex-col gap-8">
      <Header
        ref={titleRef}
        title="Pon tus precios"
        text="Tómale foto a tu libreta, tu lista o una cotización vieja. Coti la lee y tú revisas cada precio."
      />

      <section ref={ownPrices} aria-label="Tus propios precios" className="-mt-2 flex flex-col gap-3">
        {own.length > 0 && (
          <Card className="gap-0 px-(--card-spacing) py-0">
            <EditablePriceRows rows={own} problems={problems} onChange={setOwn} />
          </Card>
        )}
        {notice && (
          <p role="status" className="type-caption font-semibold text-warning">
            {notice}
          </p>
        )}
        <PriceReader
          onRead={addOwn}
          alternative="Mientras, elige tu oficio aquí abajo, o entra sin precios y cárgalos después en Mis precios."
        />
      </section>

      <section aria-labelledby={`${uid}-trades`} className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <h2 id={`${uid}-trades`} className="type-title text-foreground">
            ¿No los tienes a la mano?
          </h2>
          <p className="type-body-sm text-muted-foreground">Elige tu oficio y empieza con una lista de muestra.</p>
        </div>
        <fieldset disabled={busy}>
          <legend className="sr-only">Oficios</legend>
          <div className="flex flex-wrap gap-2">
            {TEMPLATES.map(({ trade }) => {
              const active = selected.has(trade);
              return (
                <Button
                  key={trade}
                  type="button"
                  variant="outline"
                  aria-pressed={active}
                  onClick={() => toggle(trade)}
                  className={cn("h-11 px-4", active && "border-primary bg-primary-soft text-primary-soft-foreground hover:bg-primary-soft")}
                >
                  {active && <CheckIcon data-icon="inline-start" strokeWidth={2.5} />}
                  {trade}
                </Button>
              );
            })}
          </div>
        </fieldset>
      </section>

      {samples.length > 0 && (
        <section aria-labelledby={`${uid}-samples`} className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <h2 id={`${uid}-samples`} className="type-title text-foreground">
              Precios de muestra
            </h2>
            <p className="type-body-sm text-muted-foreground">
              <strong className="font-semibold text-foreground">Cámbialos por los tuyos</strong> antes de mandar una cotización
              real: son ejemplos tomados de fuentes públicas, no los precios de tu zona.
            </p>
          </div>
          <Card className="gap-0 py-0">
            <AnimatedList
              aria-label="Conceptos y precios"
              className="divide-y"
              items={samples}
              getKey={(l) => l.key}
              row={(l) => (
                <div className="flex items-center gap-2 py-2.5 pl-4 pr-1.5 sm:pl-6 sm:pr-3">
                  <label htmlFor={`${uid}-${l.key}`} className="flex min-w-0 flex-1 flex-col">
                    <span className="type-body-sm break-words text-foreground">{l.concept}</span>
                    <span className="type-caption text-muted-foreground">por {l.unit}</span>
                  </label>
                  <span aria-hidden className="type-body-sm text-muted-foreground">
                    $
                  </span>
                  <Input
                    id={`${uid}-${l.key}`}
                    value={l.price}
                    inputMode="decimal"
                    autoComplete="off"
                    maxLength={12}
                    aria-invalid={invalidKeys.has(l.key) || undefined}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) =>
                      setSamples((prev) => prev.map((x) => (x.key === l.key ? { ...x, price: e.target.value } : x)))
                    }
                    className="tnum w-24 shrink-0 text-right"
                  />
                  <Button
                    type="button"
                    variant="ghost-muted"
                    size="icon"
                    className="shrink-0"
                    aria-label={`Quitar ${l.concept}`}
                    onClick={() => setSamples((prev) => prev.filter((x) => x.key !== l.key))}
                  >
                    <XIcon />
                  </Button>
                </div>
              )}
            />
          </Card>
        </section>
      )}

      <Buttons onBack={onBack} busy={busy} error={error}>
        <Button
          type="submit"
          size="lg"
          variant={total ? "default" : "outline"}
          disabled={busy}
          aria-busy={busy}
          className="max-sm:flex-1"
        >
          {busy ? <Spinner data-icon="inline-start" /> : <HeldSpinner />}
          {total === 0 ? "Entrar sin precios" : "Guardar y cotizar"}
        </Button>
      </Buttons>
    </form>
  );
}
