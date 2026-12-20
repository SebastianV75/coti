import { CheckIcon, MicIcon } from "lucide-react";
import { money2 } from "@/lib/format";
import { CLIENT, FOLIO, TOTAL } from "./sample";

const STEPS = [
  {
    title: "Le cuentas el trabajo",
    text:
      "Hasta 6 fotos y una nota de voz, como se lo dirías a tu ayudante: para quién es, qué se hace y cuánto mide. Si no quieres hablar, lo escribes.",
    sample: <Input />,
  },
  {
    title: "Coti arma la cotización",
    text:
      "Escucha el audio, revisa las fotos y cotiza con tus precios. Ves cada paso mientras trabaja y corriges lo que haga falta antes de mandarla.",
    sample: <Console />,
  },
  {
    title: "Tu cliente la acepta",
    text:
      "Se la mandas por WhatsApp con un link. Tu cliente la abre sin crear cuenta, baja el PDF, la acepta y ve a qué cuenta depositar el anticipo.",
    sample: <Message />,
  },
];

/** The three steps, each with a piece of the real screen that belongs to it. */
export default function Steps() {
  return (
    <ol className="grid gap-5 lg:grid-cols-3">
      {STEPS.map((p, i) => (
        <li
          key={p.title}
          // With the scroll they rise one after another, from left to right.
          style={{ "--delay": i * 12 } as React.CSSProperties}
          className="scroll-rise flex flex-col overflow-hidden rounded-2xl bg-card shadow-md"
        >
          <div aria-hidden className="flex h-44 items-center justify-center bg-muted px-5 inset-shadow-well">
            {p.sample}
          </div>
          <div className="ticket-cut flex flex-1 flex-col gap-1.5 px-5 pb-6 pt-5 [--notch:var(--background)]">
            <span className="type-code text-primary-text">{String(i + 1).padStart(2, "0")}</span>
            <h3 className="type-title text-foreground">{p.title}</h3>
            <p className="type-body-sm text-muted-foreground">{p.text}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

function Input() {
  return (
    <div className="flex w-full max-w-[260px] flex-col gap-2.5">
      <div className="flex gap-2">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/ejemplo/azotea-mini.jpg" alt="" width={56} height={56} loading="lazy" decoding="async" className="size-14 rounded-lg object-cover" />
        <div className="flex size-14 items-center justify-center rounded-lg border-[1.5px] border-dashed border-input">
          <span className="type-code text-muted-foreground">+5</span>
        </div>
      </div>
      <div className="flex items-center gap-2.5 rounded-full bg-inverse py-2 pl-2.5 pr-4 text-inverse-foreground">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
          <MicIcon className="size-4" />
        </span>
        <span className="flex h-4 flex-1 items-center gap-[3px]">
          {[50, 80, 40, 100, 60, 85, 45, 70, 35, 90, 55, 65].map((h, i) => (
            <span key={i} className="w-[3px] rounded-full bg-console-active" style={{ height: `${h}%` }} />
          ))}
        </span>
        <span className="type-code tnum text-console-muted">0:17</span>
      </div>
    </div>
  );
}

function Console() {
  const facts = ["Escuchar la nota de voz", "Leer las fotos del trabajo", "Buscar en tus precios"];
  return (
    <div className="w-full max-w-[260px] rounded-xl bg-console p-4 text-console-foreground shadow-lg">
      <ol className="flex flex-col gap-2.5">
        {facts.map((h) => (
          <li key={h} className="type-caption flex items-center gap-2.5">
            <span className="flex size-4 shrink-0 items-center justify-center rounded-[3px] bg-console-success/15 text-console-success">
              <CheckIcon className="size-3" strokeWidth={3} />
            </span>
            {h}
          </li>
        ))}
        <li className="type-caption flex items-center gap-2.5 text-console-muted">
          <span className="flex size-4 shrink-0 items-center justify-center">
            <span className="animate-pulse-dot size-1.5 rounded-[1px] bg-console-active" />
          </span>
          Armar el PDF
        </li>
      </ol>
    </div>
  );
}

function Message() {
  return (
    <div className="relative flex w-full max-w-[260px] flex-col items-end">
      <div className="rounded-xl rounded-br-sm bg-card px-3.5 py-2.5 shadow-md">
        <p className="type-caption text-foreground">
          Buen día, Sr. {CLIENT.split(" ")[1]}. Le comparto la cotización {FOLIO} por {money2(TOTAL)}. Puede aceptarla
          desde este link.
        </p>
      </div>
      <span data-stamp="Aceptada" className="stamp -mt-3 mr-6 bg-muted/80 text-info" />
    </div>
  );
}
