import type { Metadata } from "next";
import {
  ArrowRightIcon,
  CameraIcon,
  CheckIcon,
  FileTextIcon,
  InfoIcon,
  MicIcon,
  PlusIcon,
  ReceiptTextIcon,
  TriangleAlertIcon,
  XIcon,
} from "lucide-react";
import Container from "@/components/Container";
import Logo from "@/components/Logo";
import StatusBadge from "@/components/StatusBadge";
import PageHeader from "@/components/PageHeader";
import Folio from "@/components/Folio";
import Ruler from "@/components/Ruler";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import type { QuoteStatus } from "@/lib/types";
import { money2 } from "@/lib/format";
import { ColorPair } from "./_components/color-pair";
import { StateMatrix, previewState } from "./_components/state-matrix";
import { ButtonFacesDemo, CollapsibleDemo, ConfirmDemo, SheetDemo, ToastDemo, TooltipDemo } from "./_components/demos";

export const metadata: Metadata = {
  title: "Sistema de diseño",
  robots: { index: false, follow: false },
};

const SECTIONS = [
  ["personalidad", "Personalidad"],
  ["marca", "Marca"],
  ["color", "Color"],
  ["tipografia", "Tipografía"],
  ["forma", "Forma y elevación"],
  ["motivos", "Motivos"],
  ["botones", "Botones"],
  ["estados", "Estados"],
  ["campos", "Campos"],
  ["avisos", "Avisos y carga"],
  ["superficies", "Superficies"],
  ["reglas", "Reglas"],
  ["recetas", "Recetas"],
] as const;

const PAIRS: [string, string, string][] = [
  ["Página", "background", "foreground"],
  ["Página · texto secundario", "background", "muted-foreground"],
  ["Tarjeta", "card", "card-foreground"],
  ["Tarjeta · texto secundario", "card", "muted-foreground"],
  ["Acción principal", "primary", "primary-foreground"],
  ["Acción principal · hover", "primary-hover", "primary-foreground"],
  ["Texto de marca", "background", "primary-text"],
  ["Marca suave", "primary-soft", "primary-soft-foreground"],
  ["Secundario", "secondary", "secondary-foreground"],
  ["Lavado", "muted", "muted-foreground"],
  ["Inverso", "inverse", "inverse-foreground"],
  ["Marcatextos", "highlight", "highlight-foreground"],
  ["Destructivo", "destructive", "destructive-foreground"],
  ["Error suave", "destructive-soft", "destructive"],
  ["Éxito", "success-soft", "success"],
  ["Aviso", "warning-soft", "warning"],
  ["Información", "info-soft", "info"],
  ["Borrador", "neutral-soft", "neutral-soft-foreground"],
  ["Consola", "console", "console-foreground"],
  ["Consola · secundario", "console", "console-muted"],
  ["Consola · paso listo", "console", "console-success"],
  ["Consola · trabajando", "console", "console-active"],
];

const BORDERS: [string, string, string][] = [
  ["Borde de campo sobre tarjeta", "card", "input"],
  ["Borde de campo sobre página", "background", "input"],
  ["Anillo de foco sobre página", "background", "ring"],
];

const PALETTE: { group: string; items: [string, string][] }[] = [
  {
    group: "Papel y tinta",
    items: [
      ["paper-50", "Tarjeta"],
      ["paper-100", "Página"],
      ["paper-150", "Lavado"],
      ["paper-200", "Secundario"],
      ["paper-300", "Secundario hover"],
      ["paper-400", "Línea"],
      ["stone-500", "Borde de campo"],
      ["stone-600", "Texto secundario"],
      ["ink-900", "Tinta"],
      ["ink-950", "Consola"],
      ["site-300", "Amarillo de obra"],
    ],
  },
  {
    group: "Azul eléctrico",
    items: [
      ["cobalt-50", "Sobre azul"],
      ["cobalt-100", "Marca suave"],
      ["cobalt-500", "Primario"],
      ["cobalt-600", "Primario hover"],
      ["cobalt-700", "Texto de marca"],
      ["cobalt-800", "Texto sobre suave"],
    ],
  },
  {
    group: "Estados",
    items: [
      ["leaf-100", "Éxito suave"],
      ["leaf-700", "Éxito"],
      ["ochre-100", "Aviso suave"],
      ["ochre-700", "Aviso"],
      ["violet-100", "Info suave"],
      ["violet-700", "Info"],
      ["brick-100", "Error suave"],
      ["brick-700", "Error"],
    ],
  },
];

const TYPE: [string, string, string, string][] = [
  ["type-hero", "40–96 / 0.92 / 800", "Solo el hero de la portada", "Foto + nota de voz"],
  ["type-display", "34–52 / 0.98 / 800", "Título de portada", "Cotiza antes de salir de la obra."],
  ["type-title-lg", "28–38 / 1.02 / 700", "Título de pantalla", "Cuéntale el trabajo a Coti."],
  ["type-title", "20 / 1.25 / 650", "Título de diálogo", "¿Marcar como perdida?"],
  ["type-heading", "17 / 1.35 / 600", "Título de tarjeta", "Fotos del trabajo"],
  ["type-body-lg", "17 / 1.55 / 400", "Introducción", "Coti toma estos números y no inventa otros."],
  ["type-body", "16 / 1.55 / 400", "Texto corrido", "Espera la respuesta del cliente."],
  ["type-body-sm", "15 / 1.5 / 400", "Texto de apoyo", "La azotea, el muro, la fuga."],
  ["type-caption", "14 / 1.45 / 400", "Notas y ayudas", "Tarda unos segundos."],
  ["type-micro", "13 / 1.4 / 400", "Lo más chico permitido", "El trato y el pago son directamente con el negocio"],
  ["type-label", "14 / 1.4 / 600", "Etiqueta de campo", "Número de tarjeta"],
  ["type-eyebrow", "13 / 1.3 / 500 · Geist Mono", "Rótulo del ticket", "Concepto · Importe"],
  ["type-code", "13 / 1.4 / 500 · Geist Mono", "Folios, medidas, herramientas", "COT-2026-0118 · 80 m² · leer_fotos 1.2s"],
  ["type-amount-xl", "36–48 / 1 / 800 · tabular", "Total de la cotización", "$1,234,567.89"],
  ["type-amount", "28 / 1.05 / 750 · tabular", "Cifras del tablero", "$48,720"],
];

const RADII: [string, string, string][] = [
  ["rounded-sm", "4 px", "Sellos de estado"],
  ["rounded-md", "6 px", "Tickets, miniaturas"],
  ["rounded-lg", "8 px", "Botones chicos"],
  ["rounded-xl", "10 px", "Botones, campos, avisos"],
  ["rounded-2xl", "14 px", "Tarjetas, diálogos"],
  ["rounded-3xl", "16 px", "Consola"],
  ["rounded-4xl", "Círculo", "Botón de grabar"],
];

const SHADOWS: [string, string][] = [
  ["shadow-xs", "Filo mínimo"],
  ["shadow-sm", "Pestaña activa, globo de mensaje"],
  ["shadow-md", "Tarjetas: filo de 1 px, casi sin sombra"],
  ["shadow-lg", "Tarjeta destacada, consola"],
  ["shadow-xl", "Diálogos y avisos"],
];

const BUTTON_VARIANTS = [
  "default",
  "inverse",
  "outline",
  "secondary",
  "ghost",
  "destructive",
  "destructive-ghost",
  "link",
] as const;

const STATUSES: [QuoteStatus, string][] = [
  ["draft", "Coti la armó, falta mandarla."],
  ["sent", "Ya la tiene el cliente. Hay que dar seguimiento."],
  ["accepted", "El cliente dijo que sí. Falta cobrar el anticipo."],
  ["deposit_paid", "Anticipo en la cuenta. Fecha apartada."],
  ["finished", "Trabajo terminado. Falta cobrar el saldo."],
  ["closed", "Saldo en la cuenta. Trabajo cerrado."],
  ["lost", "El cliente no siguió adelante."],
];

export default function SystemPage() {
  return (
    <div className="min-h-screen">
      <header className="border-b bg-card">
        <Container className="flex flex-col gap-6 py-8 sm:py-12">
          <Logo />
          <PageHeader
            eyebrow="Sistema de diseño · v1"
            title="Hueso, tinta y azul eléctrico."
            size="lg"
            description="Cómo se ve y cómo habla Coti. Cada pantalla se arma con estos tokens y componentes, hechos sobre shadcn/ui."
          />
          <nav aria-label="Secciones" className="flex flex-wrap gap-1">
            {SECTIONS.map(([id, label]) => (
              <Button key={id} variant="ghost-muted" size="sm" className="h-11" asChild>
                <a href={`#${id}`}>{label}</a>
              </Button>
            ))}
          </nav>
        </Container>
      </header>

      <Container as="main" className="flex flex-col gap-16 py-12">
        <Section id="personalidad" title="Personalidad" lead="Para quien cotiza con el celular en la mano, a pleno sol y a veces con guantes.">
          <div className="grid gap-4 md:grid-cols-3">
            {[
              ["Se lee en segundos", "Qué cotización es, cuánto es el total, cuánto es el anticipo y qué sigue. Todo eso arriba, grande y con números tabulares."],
              ["Un paso claro por pantalla", "Un solo botón azul por vista: el siguiente paso. Lo demás es secundario y no compite."],
              ["Del oficio, no de una app", "La cotización es un ticket: bordes perforados, línea de corte, cifras en mono y un total grande. Nada de brillos ni degradados."],
            ].map(([t, d]) => (
              <Card key={t} size="sm">
                <CardHeader>
                  <CardTitle>{t}</CardTitle>
                  <CardDescription>{d}</CardDescription>
                </CardHeader>
              </Card>
            ))}
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            {[
              ["Táctil primero", "Botones y campos de 48 px. Las acciones van a todo lo ancho en celular."],
              ["Contraste AA siempre", "Texto a 4.5:1 o más, bordes de campo y foco a 3:1 o más. Se lee a pleno sol."],
              ["Español llano", "Habla como el maestro de obra: “Mándasela por WhatsApp”, no “Compartir recurso”."],
            ].map(([t, d]) => (
              <div key={t} className="flex flex-col gap-1 rounded-2xl bg-muted p-5">
                <p className="type-heading">{t}</p>
                <p className="type-body-sm text-muted-foreground">{d}</p>
              </div>
            ))}
          </div>
        </Section>

        <Section id="marca" title="Marca" lead="“coti” dibujado como rótulo y un punto cuadrado: el remate de una cotización terminada. Siempre se usa el componente Logo o los archivos de public/brand, nunca texto escrito.">
          <div className="grid gap-4 md:grid-cols-3">
            <Demo title="Sobre papel" note="Tinta con punto azul. Es la versión de todos los días.">
              <Logo />
              <Logo size="sm" />
            </Demo>
            <Demo title="Sobre oscuro" note="Para la consola del agente y el pago. El punto se aclara para no perder contraste.">
              <div className="flex w-full items-center gap-4 rounded-lg bg-console px-4 py-3">
                <Logo tone="paper" />
                <Logo tone="paper" size="sm" />
              </div>
            </Demo>
            <Demo title="Ícono" note="“c.” blanca sobre tinta, con el punto azul. Pantalla de inicio y pestaña.">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand/coti-icono.svg" alt="Ícono de Coti" width={72} height={72} />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand/coti-icono.svg" alt="" width={40} height={40} />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand/coti-icono.svg" alt="" width={20} height={20} />
            </Demo>
          </div>
          <ul className="type-body-sm grid gap-2 text-muted-foreground md:grid-cols-3">
            <li>El punto siempre es el acento que más contrasta con el fondo: azul sobre papel y azul claro sobre oscuro.</li>
            <li>El punto es cuadrado con esquinas suaves, como los sellos y las muestras de color. Nunca redondo.</li>
            <li>Los trazos viven en lib/brand.ts y se regeneran con scripts/brand.py. Las imágenes para compartir usan los mismos.</li>
          </ul>
        </Section>

        <Section id="color" title="Color" lead="Roles, no colores sueltos. Cada par trae su contraste medido en vivo.">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {PAIRS.map(([name, bg, fg]) => (
              <ColorPair key={name} name={name} background={bg} foreground={fg} />
            ))}
          </div>
          <SubTitle>Bordes de control y foco (mínimo 3:1)</SubTitle>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {BORDERS.map(([name, bg, fg]) => (
              <ColorPair key={name} name={name} background={bg} foreground={fg} />
            ))}
          </div>
          <SubTitle>Paleta</SubTitle>
          <div className="flex flex-col gap-6">
            {PALETTE.map((g) => (
              <div key={g.group} className="flex flex-col gap-3">
                <p className="type-label text-muted-foreground">{g.group}</p>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-5">
                  {g.items.map(([token, use]) => (
                    <div key={token} className="flex flex-col overflow-hidden rounded-xl border bg-card">
                      <div className="h-14 border-b" style={{ background: `var(--${token})` }} />
                      <div className="flex flex-col p-3">
                        <span className="type-label">{use}</span>
                        <span className="type-micro font-mono text-muted-foreground">--{token}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </Section>

        <Section id="tipografia" title="Tipografía" lead="Geist gruesa y apretada para títulos y montos, normal para leer. Geist Mono para folios, medidas y el rótulo del ticket. Nada por debajo de 13 px.">
          <Card className="py-0">
            <div className="flex flex-col divide-y">
              {TYPE.map(([token, spec, use, sample]) => (
                <div key={token} className="grid gap-2 px-5 py-4 md:grid-cols-[180px_1fr] md:items-baseline md:gap-6">
                  <div className="flex flex-col">
                    <span className="type-micro font-mono text-foreground">{token}</span>
                    <span className="type-micro text-muted-foreground">{spec}</span>
                    <span className="type-micro text-muted-foreground">{use}</span>
                  </div>
                  <p className={`${token} min-w-0 truncate`}>{sample}</p>
                </div>
              ))}
            </div>
          </Card>
          <Card>
            <CardContent className="flex max-w-[68ch] flex-col gap-3">
              <p className="type-label text-muted-foreground">Texto corrido</p>
              <p className="type-body">
                Coti escucha la nota de voz, lee las fotos y busca en <strong>tus precios</strong>.
                Arma la cotización con IVA y el anticipo que tú pides, y te la deja lista para mandar por
                WhatsApp. El total siempre va en números tabulares:{" "}
                <span className="tnum font-semibold">{money2(18420)}</span> y{" "}
                <span className="tnum font-semibold">{money2(9210)}</span> se alinean columna con
                columna. Si falta un dato, lo deja anotado para la visita.
              </p>
            </CardContent>
          </Card>
        </Section>

        <Section id="forma" title="Forma y elevación" lead="Radios con un uso cada uno. Sombras cálidas que separan papel de papel.">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
            {RADII.map(([cls, value, use]) => (
              <div key={cls} className="flex flex-col gap-2">
                <div className={`${cls} h-16 border-2 border-input bg-card`} />
                <span className="type-micro font-mono">{cls}</span>
                <span className="type-micro text-muted-foreground">
                  {value} · {use}
                </span>
              </div>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
            {SHADOWS.map(([cls, use]) => (
              <div key={cls} className={`${cls} flex h-24 flex-col justify-end rounded-2xl border bg-card p-3`}>
                <span className="type-micro font-mono">{cls}</span>
                <span className="type-micro text-muted-foreground">{use}</span>
              </div>
            ))}
          </div>
          <SubTitle>Iconos · lucide, trazo 2</SubTitle>
          <div className="flex flex-wrap items-center gap-6">
            {[CameraIcon, MicIcon, FileTextIcon, ReceiptTextIcon, CheckIcon, ArrowRightIcon, PlusIcon, XIcon].map(
              (Icon, i) => (
                <span key={i} className="flex items-center gap-3">
                  <Icon className="size-4 text-muted-foreground" aria-hidden />
                  <Icon className="size-5 text-foreground" aria-hidden />
                  <Icon className="size-6 text-primary-text" aria-hidden />
                </span>
              )
            )}
          </div>
        </Section>

        <Section id="motivos" title="Motivos del oficio" lead="Tres detalles que hacen que Coti se vea de la obra y no de una app genérica. Se usan poco y siempre en el mismo lugar.">
          <div className="grid gap-4 md:grid-cols-3">
            <Demo title="Línea de corte" note="Guiones como los de la impresión térmica. Solo dentro del ticket: fuera, la línea es continua.">
              <Ruler />
              <Ruler className="text-foreground" />
            </Demo>
            <Demo title="Folio" note="Siempre en Geist Mono y azul, sin marco: el marco es de los sellos de estado.">
              <Folio>COT-2026-0118</Folio>
              <Folio>COT-2026-0004</Folio>
            </Demo>
            <Demo title="Marcatextos de obra" note="Solo para lo que sigue. Nunca en botones ni en más de una frase por pantalla.">
              <p className="type-body-lg">
                <span className="mark-highlight font-semibold">Cobra el anticipo</span> para apartar la fecha.
              </p>
            </Demo>
          </div>
          <Card className="edge-perforated pt-8">
            <CardContent className="flex flex-col gap-2">
              <p className="type-eyebrow text-muted-foreground">Talonario</p>
              <p className="type-body-sm text-muted-foreground">
                El documento de la cotización y el recibo de pago llevan el borde perforado de una hoja
                arrancada de la libreta de notas.
              </p>
            </CardContent>
          </Card>
        </Section>

        <Section id="botones" title="Botones" lead="Un solo botón azul por vista: el siguiente paso. El tamaño normal mide 48 px.">
          <Card>
            <CardContent className="flex flex-col gap-3">
              <StateMatrix
                rows={BUTTON_VARIANTS}
                states={["default", "hover", "focus", "active", "disabled"]}
                render={(variant, state) => (
                  <Button variant={variant} {...previewState(state)}>
                    {variant === "destructive" || variant === "destructive-ghost"
                      ? "Marcar perdida"
                      : "Enviar"}
                  </Button>
                )}
              />
            </CardContent>
          </Card>
          <div className="grid gap-4 md:grid-cols-2">
            <Demo title="Tamaños" note="xs y sm solo para acciones de apoyo en escritorio. lg para el paso final.">
              <div className="flex flex-wrap items-end gap-3">
                <Button size="xs" variant="outline">xs · 32</Button>
                <Button size="sm" variant="outline">sm · 40</Button>
                <Button variant="outline">default · 48</Button>
                <Button size="lg">lg · 56</Button>
              </div>
            </Demo>
            <Demo title="Con icono, cargando y largo" note="El icono va antes del texto; la flecha, después.">
              <div className="flex flex-wrap items-center gap-3">
                <Button variant="outline">
                  <FileTextIcon data-icon="inline-start" />
                  Ver PDF
                </Button>
                <Button variant="inverse">
                  Cotizar un trabajo
                  <ArrowRightIcon data-icon="inline-end" />
                </Button>
                <Button disabled>
                  <Spinner data-icon="inline-start" />
                  Guardando…
                </Button>
                <Button size="icon" variant="outline" aria-label="Agregar">
                  <PlusIcon />
                </Button>
                <ButtonFacesDemo />
                <Button className="w-full">Acepto la cotización · {money2(1234567.89)}</Button>
              </div>
            </Demo>
          </div>
        </Section>

        <Section id="estados" title="Estados de cotización" lead="Cada estado es un sello, como en un ticket, y siempre lleva su nombre: el color refuerza, no reemplaza.">
          <Card className="py-0">
            <div className="flex flex-col divide-y">
              {STATUSES.map(([status, meaning]) => (
                <div key={status} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4">
                  <span className="w-40 shrink-0">
                    <StatusBadge status={status} />
                  </span>
                  <span className="type-body-sm text-muted-foreground">{meaning}</span>
                </div>
              ))}
            </div>
          </Card>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="brand">Nuevo</Badge>
            <Folio>COT-2026-0118</Folio>
            <Badge variant="outline">Electricidad</Badge>
            <Badge>Recomendado</Badge>
            <span className="rounded-xl bg-console p-2">
              <Badge variant="console">Demo</Badge>
            </span>
          </div>
        </Section>

        <Section id="campos" title="Campos" lead="48 px de alto, 16 px de letra para que el celular no haga zoom, etiqueta siempre visible.">
          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <CardContent>
                <FieldGroup>
                  <Field>
                    <FieldLabel htmlFor="s-name">Nombre en la tarjeta</FieldLabel>
                    <Input id="s-name" placeholder="Como aparece en la tarjeta" autoComplete="off" />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="s-card">Número de tarjeta</FieldLabel>
                    <Input id="s-card" className="tnum" defaultValue="4242 4242 4242 4242" inputMode="numeric" />
                    <FieldDescription>Son los 16 números del frente.</FieldDescription>
                  </Field>
                  <Field data-invalid>
                    <FieldLabel htmlFor="s-expiry">Vence (mes/año)</FieldLabel>
                    <Input id="s-expiry" aria-invalid defaultValue="13/2" />
                    <FieldError>Revisa la fecha: el mes va del 01 al 12.</FieldError>
                  </Field>
                  <Field data-disabled>
                    <FieldLabel htmlFor="s-folio">Folio</FieldLabel>
                    <Input id="s-folio" disabled defaultValue="COT-2026-0118" />
                  </Field>
                </FieldGroup>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="flex flex-col gap-4">
                <StateMatrix
                  rows={["input"] as const}
                  states={["default", "focus", "invalid"]}
                  render={(_, state) => (
                    <Input
                      aria-label={`Campo en estado ${state}`}
                      placeholder="33 1677 2210"
                      aria-invalid={state === "invalid" || undefined}
                      {...previewState(state)}
                    />
                  )}
                />
                <Field>
                  <FieldLabel htmlFor="s-note">Nota escrita (opcional)</FieldLabel>
                  <Textarea
                    id="s-note"
                    placeholder="Ej. El cliente es Roberto, su cel es 33 1677 2210 y quiere que sea para el viernes."
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="s-unit">Unidad (NativeSelect)</FieldLabel>
                  <NativeSelect id="s-unit" defaultValue="m2">
                    <option value="m2">m²</option>
                    <option value="ml">metro lineal</option>
                    <option value="pieza">pieza</option>
                  </NativeSelect>
                </Field>
                <div className="flex items-center gap-3">
                  <Label htmlFor="s-label">Etiqueta suelta</Label>
                  <span className="type-caption text-muted-foreground">para casos fuera de un Field</span>
                </div>
              </CardContent>
            </Card>
          </div>
        </Section>

        <Section id="avisos" title="Avisos y carga" lead="Los errores dicen qué pasó y qué hacer. Lo que tarda se ve mientras carga.">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="flex flex-col gap-3">
              <Alert variant="destructive">
                <TriangleAlertIcon />
                <AlertTitle>No se pudo guardar el cambio</AlertTitle>
                <AlertDescription>Revisa tu internet e inténtalo otra vez.</AlertDescription>
              </Alert>
              <Alert variant="success">
                <CheckIcon />
                <AlertTitle>Anticipo recibido</AlertTitle>
                <AlertDescription>El trabajo quedó apartado.</AlertDescription>
              </Alert>
              <Alert variant="warning">
                <InfoIcon />
                <AlertTitle>Falta el teléfono del cliente</AlertTitle>
                <AlertDescription>Agrégalo para poder mandar la cotización por WhatsApp.</AlertDescription>
              </Alert>
              <Alert variant="muted" role="note">
                <InfoIcon />
                <AlertDescription>El costo y la ganancia solo los ves tú.</AlertDescription>
              </Alert>
            </div>
            <div className="flex flex-col gap-4">
              <Demo title="Avisos flotantes (sonner)" note="Abajo al centro, donde está el pulgar.">
                <ToastDemo />
              </Demo>
              <Demo title="Nombre de un ícono (Tooltip)" note="Solo donde un ícono va sin texto, como la barra lateral angosta. Nunca con algo que no esté en otro lado.">
                <TooltipDemo />
              </Demo>
              <Demo title="Cargando" note="Skeleton con la forma real del contenido; Spinner dentro del botón.">
                <div className="flex w-full flex-col gap-3">
                  <div className="flex items-center justify-between gap-3">
                    <Skeleton className="h-5 w-40" />
                    <Skeleton className="h-5 w-20" />
                  </div>
                  <Skeleton className="h-4 w-3/4" />
                  <Skeleton className="h-7 w-24 rounded-4xl" />
                  <div className="flex items-center gap-2 type-caption text-muted-foreground">
                    <Spinner /> Armando tu cotización…
                  </div>
                </div>
              </Demo>
            </div>
          </div>
        </Section>

        <Section id="superficies" title="Superficies" lead="Tarjeta, estado vacío, diálogo de confirmación, desplegable y avatar.">
          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <CardHeader className="border-b">
                <CardTitle>Cotizaciones</CardTitle>
                <CardDescription>Toca una para verla, mandarla o cobrarla.</CardDescription>
              </CardHeader>
              <CardContent className="type-body-sm text-muted-foreground">
                Contenido de la tarjeta. El borde separa, la sombra eleva.
              </CardContent>
              <CardFooter className="border-t">
                <Button variant="outline" className="w-full">Ver todas</Button>
              </CardFooter>
            </Card>
            <Card>
              <Empty className="py-8">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <ReceiptTextIcon />
                  </EmptyMedia>
                  <EmptyTitle>Todavía no tienes cotizaciones</EmptyTitle>
                  <EmptyDescription>
                    Toma una foto del trabajo y graba una nota de voz. Coti arma la primera en unos segundos.
                  </EmptyDescription>
                </EmptyHeader>
                <EmptyContent>
                  <Button>
                    <PlusIcon data-icon="inline-start" />
                    Hacer mi primera cotización
                  </Button>
                </EmptyContent>
              </Empty>
            </Card>
            <Demo title="Confirmación (AlertDialog)" note="Para lo que no se deshace solo. Reemplaza a window.confirm.">
              <ConfirmDemo />
            </Demo>
            <Demo title="Hoja (Sheet)" note="Una tarea corta sobre la pantalla: abajo en el celular, al centro en computadora.">
              <SheetDemo />
            </Demo>
            <Demo title="Desplegable (Collapsible) y avatar" note="El detalle va escondido; lo importante, afuera.">
              <div className="flex w-full flex-col gap-4">
                <CollapsibleDemo />
                <div className="flex items-center gap-3">
                  <Avatar>
                    <AvatarFallback>SV</AvatarFallback>
                  </Avatar>
                  <span className="type-caption text-muted-foreground">Impermeabilizaciones Valenzuela</span>
                </div>
              </div>
            </Demo>
          </div>
        </Section>

        <Section id="reglas" title="Reglas" lead="Las que más fácil se rompen.">
          <div className="grid gap-4 md:grid-cols-2">
            <DoDont kind="do" rule="Un solo botón azul: el siguiente paso.">
              <div className="flex w-full flex-col gap-2">
                <Button className="w-full">El cliente aceptó</Button>
                <Button variant="outline" className="w-full">Reenviar por WhatsApp</Button>
              </div>
            </DoDont>
            <DoDont kind="dont" rule="Dos botones azules compiten y el usuario duda.">
              <div className="flex w-full flex-col gap-2">
                <Button className="w-full">El cliente aceptó</Button>
                <Button className="w-full">Reenviar por WhatsApp</Button>
              </div>
            </DoDont>
            <DoDont kind="do" rule="El estado siempre con su nombre.">
              <StatusBadge status="accepted" />
            </DoDont>
            <DoDont kind="dont" rule="Un punto de color solo no dice nada a quien no distingue colores.">
              <span aria-hidden className="size-3 rounded-full bg-info" />
            </DoDont>
            <DoDont kind="do" rule="Errores que dicen qué hacer.">
              <p className="type-body-sm text-destructive">Sin conexión. Revisa tu internet e inténtalo otra vez.</p>
            </DoDont>
            <DoDont kind="dont" rule="Errores técnicos que no ayudan.">
              <p className="type-body-sm text-destructive">Error 500: PATCH /api/quotes failed.</p>
            </DoDont>
          </div>
        </Section>

        <Section id="recetas" title="Recetas" lead="Piezas de Coti armadas solo con tokens y componentes.">
          <div className="grid gap-4 md:grid-cols-[1fr_360px]">
            <Card className="py-0">
              <div className="flex flex-col divide-y">
                {[
                  { n: "Constructora y Desarrolladora Inmobiliaria de Occidente del Valle de Atemajac S.A. de C.V.", d: "Impermeabilización · Azotea de 1,200 m² con sistema prefabricado", t: 1234567.89, s: "sent" as const },
                  { n: "Roberto Salas", d: "Impermeabilización · Azotea de 80 m²", t: 18420, s: "accepted" as const },
                ].map((q) => (
                  <div key={q.n} className="flex flex-col gap-2 px-5 py-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 flex-col">
                        <span className="type-heading truncate">{q.n}</span>
                        <span className="type-caption line-clamp-2 text-muted-foreground">{q.d}</span>
                      </div>
                      <span className="type-heading tnum shrink-0">{money2(q.t)}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      <StatusBadge status={q.s} />
                      <span className="type-caption tnum text-muted-foreground">anticipo {money2(q.t / 2)}</span>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
            <Card>
              <CardContent className="flex flex-col gap-3">
                <p className="type-label text-muted-foreground">Total con IVA</p>
                <p className="type-amount-xl break-words">{money2(1234567.89)}</p>
                <div className="flex flex-wrap items-baseline justify-between gap-2 rounded-xl bg-primary-soft px-4 py-3 text-primary-soft-foreground">
                  <span className="type-label">Anticipo para arrancar (50%)</span>
                  <span className="type-amount">{money2(617283.95)}</span>
                </div>
                <Button size="lg" className="w-full">Acepto la cotización</Button>
              </CardContent>
            </Card>
          </div>
        </Section>
      </Container>
    </div>
  );
}

function Section({
  id,
  title,
  lead,
  children,
}: {
  id: string;
  title: string;
  lead: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-t`} className="flex scroll-mt-6 flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h2 id={`${id}-t`} className="type-title-lg">
          {title}
        </h2>
        <p className="type-body text-muted-foreground">{lead}</p>
      </div>
      <Separator />
      {children}
    </section>
  );
}

function SubTitle({ children }: { children: React.ReactNode }) {
  return <h3 className="type-heading mt-2">{children}</h3>;
}

function Demo({
  title,
  note,
  children,
}: {
  title: string;
  note: string;
  children: React.ReactNode;
}) {
  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{note}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center gap-3">{children}</CardContent>
    </Card>
  );
}

function DoDont({
  kind,
  rule,
  children,
}: {
  kind: "do" | "dont";
  rule: string;
  children: React.ReactNode;
}) {
  return (
    <Card size="sm">
      <CardContent className="flex min-h-28 items-center justify-center rounded-xl">{children}</CardContent>
      <CardFooter className="flex-col items-start gap-0.5 border-t">
        <span className={kind === "do" ? "type-label text-success" : "type-label text-destructive"}>
          {kind === "do" ? "Así sí" : "Así no"}
        </span>
        <span className="type-caption text-muted-foreground">{rule}</span>
      </CardFooter>
    </Card>
  );
}
