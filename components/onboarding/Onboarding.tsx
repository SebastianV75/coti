"use client";

import { useEffect, useId, useRef, useState } from "react";
import { CheckIcon, XIcon } from "lucide-react";
import {
  TERMS_FIELDS,
  ACCOUNT_FIELDS,
  DETAILS_FIELDS,
  BusinessFields,
  saveBusiness,
  validate,
  type FieldKey,
  type Errors,
  type Values,
} from "@/components/business/fields";
import QuoteInProgress, { type Line } from "@/components/onboarding/QuoteInProgress";
import AnimatedList from "@/components/AnimatedList";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { conceptInputSchema } from "@/lib/catalog-input";
import { track } from "@/lib/client/analytics";
import { apiError } from "@/lib/client/api-error";
import { TEMPLATES } from "@/lib/templates";
import { cn } from "@/lib/utils";

const STEPS = ["Tu negocio", "Condiciones", "Tus precios"] as const;
type StepNumber = 0 | 1 | 2;

/**
 * The three steps of a new account. Each one is saved on continue: if the person closes
 * and comes back, the page leaves them on the one they are missing.
 */
export default function Onboarding({ initial, initialStep }: { initial: Values; initialStep: 0 | 1 }) {
  const [step, setStep] = useState<StepNumber>(initialStep);
  const [values, setValues] = useState(initial);
  // It lives here and not in step 3: if the person goes back to Condiciones, what they chose waits for them.
  const [lines, setLines] = useState<Line[]>([]);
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
        <ol aria-label="Pasos" className="grid grid-cols-3 gap-2">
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
                  <span aria-hidden className="type-code tnum">
                    {i + 1}
                  </span>
                )}
                {p}
                {i < step && <span className="sr-only"> (listo)</span>}
              </span>
            </li>
          ))}
        </ol>

        {step === 0 && (
          <BusinessStep
            key="datos"
            titleRef={title}
            title="¿Quién cotiza?"
            text="Estos datos salen arriba de cada cotización."
            view={<QuoteInProgress compact step={0} values={values} className="lg:hidden" />}
            groups={[{ fields: DETAILS_FIELDS }]}
            values={values}
            onChangeValue={applyChange}
            onReady={() => setStep(1)}
          />
        )}
        {step === 1 && (
          <BusinessStep
            key="condiciones"
            titleRef={title}
            title="¿Con qué condiciones trabajas?"
            text="Te dejamos un texto para empezar. Léelo: es lo que le prometes a tu cliente."
            groups={[
              { fields: TERMS_FIELDS },
              {
                fields: ACCOUNT_FIELDS,
                title: "Cuenta para el anticipo",
                text: "Tu cliente la ve cuando acepta. Puedes dejarla vacía y ponerla después en Mi negocio.",
              },
            ]}
            values={values}
            onChangeValue={applyChange}
            onBack={() => setStep(0)}
            onReady={() => setStep(2)}
          />
        )}
        {step === 2 && (
          <PricesStep titleRef={title} lines={lines} setLines={setLines} onBack={() => setStep(1)} />
        )}
      </div>
      <QuoteInProgress
        step={step}
        values={values}
        lines={lines}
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
  title,
  text,
  view,
  groups,
  values,
  onChangeValue,
  onBack,
  onReady,
}: {
  titleRef: React.Ref<HTMLHeadingElement>;
  title: string;
  text: string;
  view?: React.ReactNode;
  groups: { fields: FieldKey[]; title?: string; text?: string }[];
  values: Values;
  onChangeValue: (field: FieldKey, value: string) => void;
  onBack?: () => void;
  onReady: () => void;
}) {
  const uid = useId();
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);

  // When a field is corrected its error is removed: something that is already right does not stay red.
  function applyChange(field: FieldKey, value: string) {
    onChangeValue(field, value);
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: undefined }));
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const r = validate(values, groups.flatMap((g) => g.fields), uid);
    if ("errors" in r) return setErrors(r.errors);
    setBusy(true);
    const form = await saveBusiness(r.data);
    setBusy(false);
    if (form) return setErrors({ form });
    onReady();
  }

  return (
    <form onSubmit={submit} noValidate aria-label={title} className="animate-fade-in flex flex-col gap-6">
      <Header ref={titleRef} title={title} text={text} />
      <div className="flex flex-col rounded-2xl bg-card shadow-md">
        {groups.map((g, i) => (
          <fieldset
            key={i}
            disabled={busy}
            className={cn("p-5 sm:p-6", i > 0 && "border-t-[1.5px] border-dashed border-cut")}
          >
            <legend className={g.title ? "type-heading float-left w-full text-foreground" : "sr-only"}>
              {g.title ?? title}
            </legend>
            {g.text && <p className="type-caption clear-both pb-4 pt-1 text-muted-foreground">{g.text}</p>}
            <BusinessFields uid={uid} fields={g.fields} values={values} errors={errors} onChangeValue={applyChange} />
          </fieldset>
        ))}
      </div>
      {view}
      <Buttons onBack={onBack} busy={busy} error={errors.form}>
        <Button type="submit" size="lg" disabled={busy} aria-busy={busy} className="max-sm:flex-1">
          {busy && <Spinner data-icon="inline-start" />}
          Continuar
        </Button>
      </Buttons>
    </form>
  );
}

/**
 * Back and Continue. On phones they stick to the bottom, as in /negocio: step 2 is long and the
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
      <div className="flex items-center gap-2 sm:justify-between">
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
  lines,
  setLines,
  onBack,
}: {
  titleRef: React.Ref<HTMLHeadingElement>;
  lines: Line[];
  setLines: React.Dispatch<React.SetStateAction<Line[]>>;
  onBack: () => void;
}) {
  const uid = useId();
  const [invalidKeys, setInvalidKeys] = useState<ReadonlySet<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const selected = new Set(lines.map((l) => l.trade));

  function toggle(trade: string) {
    setError(null);
    if (selected.has(trade)) return setLines((prev) => prev.filter((l) => l.trade !== trade));
    const template = TEMPLATES.find((p) => p.trade === trade);
    if (!template) return;
    setLines((prev) => [
      ...prev,
      ...template.concepts.map((c) => ({
        key: `${trade}-${c.concept}`,
        trade,
        concept: c.concept,
        unit: c.unit,
        price: String(c.price),
      })),
    ]);
  }

  async function finish(withPrices: Line[]) {
    const parsedLines = withPrices.map((l) => ({
      key: l.key,
      r: conceptInputSchema.safeParse({
        concept: l.concept,
        unit: l.unit,
        price: l.price,
        category: l.trade,
      }),
    }));
    const failed = parsedLines.filter((x) => !x.r.success).map((x) => x.key);
    setInvalidKeys(new Set(failed));
    if (failed.length) {
      setError("Revisa los precios marcados: deben ser un número mayor a cero.");
      document.getElementById(`${uid}-${failed[0]}`)?.focus();
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/bienvenida", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ concepts: parsedLines.map((x) => x.r.data) }),
      });
      if (res.ok) {
        // sendBeacon: the page leaves right away and the request is not canceled.
        track("onboarding_completed", { prices_count: withPrices.length }, { send_instantly: true, transport: "sendBeacon" });
        return window.location.assign("/");
      }
      setError(await apiError(res, "No se pudieron guardar los precios. Intenta de nuevo."));
    } catch {
      setError("Revisa tu internet e inténtalo otra vez. Lo que elegiste sigue aquí.");
    }
    setBusy(false);
  }

  return (
    <form
      noValidate
      aria-label="Tus precios"
      className="animate-fade-in flex flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        void finish(lines);
      }}
    >
      <Header
        ref={titleRef}
        title="¿Qué trabajos haces?"
        text="Elige uno o varios y te cargamos una lista para empezar. Coti solo cotiza con tus precios."
      />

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

      {lines.length > 0 ? (
        <div className="flex flex-col gap-3">
          <p className="type-body-sm rounded-lg bg-warning-soft px-4 py-3 text-foreground">
            <strong className="font-semibold">Cambia estos precios por los tuyos.</strong> Son números de muestra: no
            vienen de un estudio de mercado.
          </p>
          <AnimatedList
            aria-label="Conceptos y precios"
            className="divide-y-[1.5px] divide-dashed divide-cut rounded-2xl bg-card shadow-md"
            items={lines}
            getKey={(l) => l.key}
            row={(l) => (
              <div className="flex items-center gap-2 py-2.5 pl-4 pr-1.5 sm:pl-6 sm:pr-3">
                <label htmlFor={`${uid}-${l.key}`} className="flex min-w-0 flex-1 flex-col">
                  <span className="type-body-sm break-words text-foreground">{l.concept}</span>
                  <span className="type-code text-muted-foreground">por {l.unit}</span>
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
                    setLines((prev) => prev.map((x) => (x.key === l.key ? { ...x, price: e.target.value } : x)))
                  }
                  className="tnum h-11 w-24 shrink-0 text-right"
                />
                <Button
                  type="button"
                  variant="ghost-muted"
                  size="icon"
                  className="size-11 shrink-0"
                  aria-label={`Quitar ${l.concept}`}
                  onClick={() => setLines((prev) => prev.filter((x) => x.key !== l.key))}
                >
                  <XIcon />
                </Button>
              </div>
            )}
          />
          <p className="type-caption text-muted-foreground">
            Después puedes agregar más, poner tus costos o pegar tu lista de Excel en Mis precios.
          </p>
        </div>
      ) : (
        <p className="type-body-sm text-muted-foreground">
          ¿No está tu oficio, o ya tienes tu lista en Excel? Entra sin precios y cárgala en Mis precios.
        </p>
      )}

      <Buttons onBack={onBack} busy={busy} error={error}>
        <Button
          type="submit"
          size="lg"
          variant={lines.length ? "default" : "outline"}
          disabled={busy}
          aria-busy={busy}
          className="max-sm:flex-1"
        >
          {busy && <Spinner data-icon="inline-start" />}
          {lines.length === 0
            ? "Entrar sin precios"
            : `Guardar ${lines.length} ${lines.length === 1 ? "precio" : "precios"} y entrar`}
        </Button>
      </Buttons>
    </form>
  );
}
