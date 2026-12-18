"use client";

import { useEffect, useId, useRef, useState } from "react";
import { CheckIcon, XIcon } from "lucide-react";
import {
  CAMPOS_CONDICIONES,
  CAMPOS_CUENTA,
  CAMPOS_DATOS,
  CamposNegocio,
  guardarNegocio,
  validar,
  type Campo,
  type Errores,
  type Valores,
} from "@/components/negocio/campos";
import ListaViva from "@/components/ListaViva";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { conceptoInputSchema } from "@/lib/catalog-input";
import { registrar } from "@/lib/client/analitica";
import { apiError } from "@/lib/client/api-error";
import { PLANTILLAS } from "@/lib/plantillas";
import { cn } from "@/lib/utils";

const PASOS = ["Tu negocio", "Condiciones", "Tus precios"] as const;
type Paso = 0 | 1 | 2;

/**
 * Los tres pasos de una cuenta nueva. Cada uno se guarda al continuar: si la persona cierra
 * y vuelve, la página la deja en el que le falta.
 */
export default function Bienvenida({ inicial, pasoInicial }: { inicial: Valores; pasoInicial: 0 | 1 }) {
  const [paso, setPaso] = useState<Paso>(pasoInicial);
  const [valores, setValores] = useState(inicial);
  const titulo = useRef<HTMLHeadingElement>(null);
  const montado = useRef(false);

  // Al cambiar de paso, el botón tocado desaparece: el foco va al título del paso nuevo.
  useEffect(() => {
    if (!montado.current) {
      montado.current = true;
      return;
    }
    titulo.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, [paso]);

  const cambiar = (campo: Campo, valor: string) => setValores((prev) => ({ ...prev, [campo]: valor }));

  return (
    <div className="flex flex-col gap-6">
      <ol aria-label="Pasos" className="flex gap-2">
        {PASOS.map((p, i) => (
          <li key={p} aria-current={i === paso ? "step" : undefined} className="flex flex-1 flex-col gap-1.5">
            <span
              aria-hidden
              className={cn(
                "h-1.5 overflow-hidden rounded-full bg-border before:block before:size-full before:origin-left before:rounded-full before:bg-primary before:transition-[scale] before:duration-300 before:ease-out",
                i > paso && "before:scale-x-0"
              )}
            />
            <span className={cn("type-micro", i === paso ? "font-semibold text-foreground" : "text-muted-foreground")}>
              {i + 1}. {p}
              {i < paso && <span className="sr-only"> (listo)</span>}
            </span>
          </li>
        ))}
      </ol>

      {paso === 0 && (
        <PasoNegocio
          key="datos"
          tituloRef={titulo}
          titulo="¿Quién cotiza?"
          texto="Estos datos salen arriba de cada cotización."
          grupos={[{ campos: CAMPOS_DATOS }]}
          valores={valores}
          onCambio={cambiar}
          onListo={() => setPaso(1)}
        />
      )}
      {paso === 1 && (
        <PasoNegocio
          key="condiciones"
          tituloRef={titulo}
          titulo="¿Con qué condiciones trabajas?"
          texto="Te dejamos un texto para empezar. Léelo: es lo que le prometes a tu cliente."
          grupos={[
            { campos: CAMPOS_CONDICIONES },
            {
              campos: CAMPOS_CUENTA,
              titulo: "Cuenta para el anticipo",
              texto: "Tu cliente la ve cuando acepta. Puedes dejarla vacía y ponerla después en Mi negocio.",
            },
          ]}
          valores={valores}
          onCambio={cambiar}
          onAtras={() => setPaso(0)}
          onListo={() => setPaso(2)}
        />
      )}
      {paso === 2 && <PasoPrecios tituloRef={titulo} onAtras={() => setPaso(1)} />}
    </div>
  );
}

function Encabezado({ ref, titulo, texto }: { ref: React.Ref<HTMLHeadingElement>; titulo: string; texto: string }) {
  return (
    <div className="flex flex-col gap-2">
      <h1 ref={ref} tabIndex={-1} className="type-title-lg text-foreground outline-none">
        {titulo}
      </h1>
      <p className="type-body-lg text-muted-foreground">{texto}</p>
    </div>
  );
}

function PasoNegocio({
  tituloRef,
  titulo,
  texto,
  grupos,
  valores,
  onCambio,
  onAtras,
  onListo,
}: {
  tituloRef: React.Ref<HTMLHeadingElement>;
  titulo: string;
  texto: string;
  grupos: { campos: Campo[]; titulo?: string; texto?: string }[];
  valores: Valores;
  onCambio: (campo: Campo, valor: string) => void;
  onAtras?: () => void;
  onListo: () => void;
}) {
  const uid = useId();
  const [errores, setErrores] = useState<Errores>({});
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const r = validar(valores, grupos.flatMap((g) => g.campos), uid);
    if ("errores" in r) return setErrores(r.errores);
    setBusy(true);
    const form = await guardarNegocio(r.data);
    setBusy(false);
    if (form) return setErrores({ form });
    onListo();
  }

  return (
    <form onSubmit={submit} noValidate aria-label={titulo} className="animate-fade-in flex flex-col gap-6">
      <Encabezado ref={tituloRef} titulo={titulo} texto={texto} />
      <div className="flex flex-col rounded-2xl bg-card shadow-md">
        {grupos.map((g, i) => (
          <fieldset
            key={i}
            disabled={busy}
            className={cn("p-5 sm:p-6", i > 0 && "border-t-[1.5px] border-dashed border-cut")}
          >
            <legend className={g.titulo ? "type-heading float-left w-full text-foreground" : "sr-only"}>
              {g.titulo ?? titulo}
            </legend>
            {g.texto && <p className="type-caption clear-both pb-4 pt-1 text-muted-foreground">{g.texto}</p>}
            <CamposNegocio uid={uid} campos={g.campos} valores={valores} errores={errores} onCambio={onCambio} />
          </fieldset>
        ))}
      </div>
      {errores.form && (
        <p role="alert" className="type-body-sm text-destructive">
          {errores.form}
        </p>
      )}
      <Botones onAtras={onAtras} busy={busy}>
        <Button type="submit" size="lg" disabled={busy} aria-busy={busy} className="max-sm:w-full">
          {busy && <Spinner data-icon="inline-start" />}
          Continuar
        </Button>
      </Botones>
    </form>
  );
}

function Botones({ onAtras, busy, children }: { onAtras?: () => void; busy: boolean; children: React.ReactNode }) {
  return (
    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
      {onAtras ? (
        <Button type="button" variant="ghost-muted" disabled={busy} onClick={onAtras}>
          Atrás
        </Button>
      ) : (
        <span />
      )}
      {children}
    </div>
  );
}

type Linea = { clave: string; oficio: string; concepto: string; unidad: string; precio: string };

function PasoPrecios({ tituloRef, onAtras }: { tituloRef: React.Ref<HTMLHeadingElement>; onAtras: () => void }) {
  const uid = useId();
  const [lineas, setLineas] = useState<Linea[]>([]);
  const [malas, setMalas] = useState<ReadonlySet<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const elegidos = new Set(lineas.map((l) => l.oficio));

  function alternar(oficio: string) {
    setError(null);
    if (elegidos.has(oficio)) return setLineas((prev) => prev.filter((l) => l.oficio !== oficio));
    const plantilla = PLANTILLAS.find((p) => p.oficio === oficio);
    if (!plantilla) return;
    setLineas((prev) => [
      ...prev,
      ...plantilla.conceptos.map((c) => ({
        clave: `${oficio}-${c.concepto}`,
        oficio,
        concepto: c.concepto,
        unidad: c.unidad,
        precio: String(c.precio),
      })),
    ]);
  }

  async function terminar(conPrecios: Linea[]) {
    const leidas = conPrecios.map((l) => ({
      clave: l.clave,
      r: conceptoInputSchema.safeParse({
        concepto: l.concepto,
        unidad: l.unidad,
        precio: l.precio,
        categoria: l.oficio,
      }),
    }));
    const fallidas = leidas.filter((x) => !x.r.success).map((x) => x.clave);
    setMalas(new Set(fallidas));
    if (fallidas.length) {
      setError("Revisa los precios marcados: deben ser un número mayor a cero.");
      document.getElementById(`${uid}-${fallidas[0]}`)?.focus();
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/bienvenida", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conceptos: leidas.map((x) => x.r.data) }),
      });
      if (res.ok) {
        // sendBeacon: la página se va enseguida y el envío no se cancela.
        registrar("onboarding_completed", { prices_count: conPrecios.length }, { send_instantly: true, transport: "sendBeacon" });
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
        void terminar(lineas);
      }}
    >
      <Encabezado
        ref={tituloRef}
        titulo="¿Qué trabajos haces?"
        texto="Elige uno o varios y te cargamos una lista para empezar. Coti solo cotiza con tus precios."
      />

      <fieldset disabled={busy}>
        <legend className="sr-only">Oficios</legend>
        <div className="flex flex-wrap gap-2">
          {PLANTILLAS.map(({ oficio }) => {
            const activo = elegidos.has(oficio);
            return (
              <Button
                key={oficio}
                type="button"
                variant="outline"
                aria-pressed={activo}
                onClick={() => alternar(oficio)}
                className={cn("h-11 px-4", activo && "border-primary bg-primary-soft text-primary-soft-foreground hover:bg-primary-soft")}
              >
                {activo && <CheckIcon data-icon="inline-start" strokeWidth={2.5} />}
                {oficio}
              </Button>
            );
          })}
        </div>
      </fieldset>

      {lineas.length > 0 ? (
        <div className="flex flex-col gap-3">
          <p className="type-body-sm rounded-lg bg-warning-soft px-4 py-3 text-foreground">
            <strong className="font-semibold">Cambia estos precios por los tuyos.</strong> Son números de muestra: no
            vienen de un estudio de mercado.
          </p>
          <ListaViva
            aria-label="Conceptos y precios"
            className="divide-y-[1.5px] divide-dashed divide-cut rounded-2xl bg-card shadow-md"
            items={lineas}
            clave={(l) => l.clave}
            fila={(l) => (
              <div className="flex items-center gap-2 py-2.5 pl-4 pr-1.5 sm:pl-6 sm:pr-3">
                <label htmlFor={`${uid}-${l.clave}`} className="flex min-w-0 flex-1 flex-col">
                  <span className="type-body-sm break-words text-foreground">{l.concepto}</span>
                  <span className="type-code text-muted-foreground">por {l.unidad}</span>
                </label>
                <span aria-hidden className="type-body-sm text-muted-foreground">
                  $
                </span>
                <Input
                  id={`${uid}-${l.clave}`}
                  value={l.precio}
                  inputMode="decimal"
                  autoComplete="off"
                  maxLength={12}
                  aria-invalid={malas.has(l.clave) || undefined}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) =>
                    setLineas((prev) => prev.map((x) => (x.clave === l.clave ? { ...x, precio: e.target.value } : x)))
                  }
                  className="tnum h-11 w-24 shrink-0 text-right"
                />
                <Button
                  type="button"
                  variant="ghost-muted"
                  size="icon"
                  className="size-11 shrink-0"
                  aria-label={`Quitar ${l.concepto}`}
                  onClick={() => setLineas((prev) => prev.filter((x) => x.clave !== l.clave))}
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

      {error && (
        <p role="alert" className="type-body-sm text-destructive">
          {error}
        </p>
      )}

      <Botones onAtras={onAtras} busy={busy}>
        <Button
          type="submit"
          size="lg"
          variant={lineas.length ? "default" : "outline"}
          disabled={busy}
          aria-busy={busy}
          className="max-sm:w-full"
        >
          {busy && <Spinner data-icon="inline-start" />}
          {lineas.length === 0
            ? "Entrar sin precios"
            : `Guardar ${lineas.length} ${lineas.length === 1 ? "precio" : "precios"} y entrar`}
        </Button>
      </Botones>
    </form>
  );
}
