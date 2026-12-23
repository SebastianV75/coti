import { MicIcon } from "lucide-react";
import StatusBadge from "@/components/StatusBadge";
import SampleMessage from "./SampleMessage";
import { CLIENT_GREETING } from "./sample";

const STEPS = [
  {
    title: "Le cuentas el trabajo",
    text:
      "Toma hasta 6 fotos y graba una nota de voz, como se lo dirías a tu ayudante. Si no quieres hablar, lo escribes. Coti arma la cotización con tus precios y tú la revisas.",
    sample: <Input />,
  },
  {
    title: "La mandas por WhatsApp",
    text:
      "Se abre tu WhatsApp con el mensaje escrito, el total y el link. Tu cliente ve la cotización, baja el PDF y la acepta desde su celular.",
    sample: <SampleMessage className="w-full max-w-[290px] shadow-md" />,
  },
  {
    title: "Cobras el anticipo y das seguimiento",
    text:
      "Al aceptar, tu cliente ve a qué cuenta depositarte. Si alguien no contesta en 3 días, Coti te avisa al abrirla, con el recordatorio ya escrito.",
    sample: <FollowUp />,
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
          <div aria-hidden className="flex min-h-56 items-center justify-center bg-muted px-5 py-4 inset-shadow-well">
            {p.sample}
          </div>
          <div className="flex flex-1 gap-3 border-t px-5 pb-6 pt-5">
            <span aria-hidden className="type-title tnum text-primary-text">
              {i + 1}.
            </span>
            <div className="flex flex-col gap-2">
              <h3 className="type-title text-foreground">{p.title}</h3>
              <p className="type-body-sm text-muted-foreground">{p.text}</p>
            </div>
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
        <img src="/ejemplo/azotea-mini.jpg" alt="" width={72} height={72} loading="lazy" decoding="async" className="size-18 rounded-lg object-cover" />
        <div className="flex size-18 items-center justify-center rounded-lg border-[1.5px] border-dashed border-input">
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

function FollowUp() {
  return (
    <ul className="flex w-full max-w-[290px] flex-col rounded-xl bg-card shadow-md">
      {(
        [
          [CLIENT_GREETING, "Azotea", "deposit_paid"],
          ["Sra. Medina", "Hoy toca escribirle", "sent"],
        ] as const
      ).map(([client, detail, status]) => (
        <li key={client} className="flex flex-col items-start gap-2 px-4 py-3 not-first:border-t">
          <span className="type-caption flex w-full items-baseline justify-between gap-3">
            <b className="font-semibold text-foreground">{client}</b>
            <span className="text-muted-foreground">{detail}</span>
          </span>
          <StatusBadge status={status} />
        </li>
      ))}
    </ul>
  );
}
