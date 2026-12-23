import { PlusIcon, RotateCcwIcon, SendIcon } from "lucide-react";
import AppLink from "@/components/AppLink";
import WhatsAppIcon from "@/components/icons/WhatsAppIcon";
import { ReminderButton } from "@/components/QuoteShortcuts";
import { Button } from "@/components/ui/button";
import { dayText } from "@/lib/format";
import { howLongAgo, mxDay, type NextStep } from "@/lib/follow-up";
import type { QuoteSummary } from "@/lib/quote-summary";
import { openedSinceSent, whenOpened } from "@/lib/quote-views";
import { normalizePhone } from "@/lib/client-details";

/** What waits for the contractor goes in TodayList. */
type QuietStep = Exclude<NextStep<QuoteSummary>, { kind: "deposit" | "balance" | "follow-up" }>;

/**
 * "Qué sigue" on the dashboard when "Hoy" is empty: what can be done now, from the quotes' real statuses
 * (lib/follow-up.ts → nextStep). A single blue button and at most one quiet one, so it never
 * leaves the contractor without a way forward.
 */
export default function NextStepCard({ step }: { step: QuietStep }) {
  const { title, detail, actions } = content(step);
  return (
    <section
      aria-labelledby="next-step"
      data-testid="next-step"
      data-kind={step.kind}
      // wrap-anywhere is inherited: a long client name without spaces breaks instead of widening the page.
      className="flex flex-col gap-4 rounded-2xl bg-card p-5 shadow-lg wrap-anywhere sm:p-6"
    >
      <div className="flex flex-col gap-1.5">
        <p className="type-label text-muted-foreground">Qué sigue</p>
        <h2 id="next-step" className="type-title text-foreground">
          <span className="mark-highlight">{title}</span>
        </h2>
        <p className="type-body-sm max-w-[60ch] text-muted-foreground">{detail}</p>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">{actions}</div>
    </section>
  );
}

const PRIMARY = "w-full sm:w-auto";

function newQuote(primary: boolean) {
  return (
    <Button key="new" asChild size={primary ? "lg" : "default"} variant={primary ? "default" : "outline"} className={PRIMARY}>
      <AppLink href="/nueva">
        <PlusIcon data-icon="inline-start" />
        Hacer otra cotización
      </AppLink>
    </Button>
  );
}

function viewQuote(q: QuoteSummary, text = "Ver cotización") {
  return (
    <Button key="open" asChild variant="ghost-muted" className={PRIMARY}>
      <AppLink href={`/cotizacion/${q.id}`}>{text}</AppLink>
    </Button>
  );
}

function content(step: QuietStep): { title: string; detail: string; actions: React.ReactNode[] } {
  if (step.kind === "new") {
    return {
      title: "Haz tu siguiente cotización",
      detail: "No tienes nada pendiente: ningún cliente espera tu mensaje.",
      actions: [newQuote(true)],
    };
  }
  const q = step.quote;
  const name = q.client.name || "tu cliente";
  // A number WhatsApp can reach, not just any digits.
  const phone = normalizePhone(q.client.phone) !== null;
  const reminder = (text: string, primary: boolean) => (
    <ReminderButton
      key="wa"
      quote={q}
      size={primary ? "lg" : "default"}
      variant={primary ? "default" : "outline"}
      className={PRIMARY}
      icon={<WhatsAppIcon data-icon="inline-start" />}
    >
      {text}
    </ReminderButton>
  );

  switch (step.kind) {
    case "draft":
      return {
        title: `Termina y manda la cotización de ${name}`,
        detail: `${step.detail}.`,
        actions: [primaryOpen(q, "Terminar y mandar", <SendIcon data-icon="inline-start" />)],
      };
    case "expired":
      return {
        title: `Renueva la cotización de ${name}`,
        detail: "Ya venció y tu cliente no la puede aceptar. Renuévala y mándale el seguimiento.",
        actions: [primaryOpen(q, "Renovar cotización", <RotateCcwIcon data-icon="inline-start" />), newQuote(false)],
      };
    case "waiting": {
      const seen = openedSinceSent(q);
      const opened = seen === null ? "" : seen ? ` y la abrió ${whenOpened(q.views!.lastAt!)}` : " y todavía no la abre";
      return {
        title: `${name} ya tiene tu cotización`,
        detail: `Se la mandaste ${howLongAgo(step.daysSinceSent)}${opened}. Si no responde, aquí te avisamos cuándo darle seguimiento.`,
        actions: [newQuote(true), phone ? reminder("Escribirle por WhatsApp", false) : viewQuote(q)],
      };
    }
    case "paid": {
      if (!q.startsOn) {
        return {
          title: `Anticipo confirmado de ${name}`,
          detail: "Ponle fecha de inicio para que tu cliente la vea en su link. ¿Tienes otro trabajo por cotizar?",
          actions: [newQuote(true), viewQuote(q, "Poner fecha")],
        };
      }
      const day = dayText(q.startsOn);
      return q.startsOn > (mxDay(new Date()) ?? "")
        ? {
            title: `Empiezas con ${name} el ${day}`,
            detail: "Es tu siguiente trabajo. ¿Tienes otro por cotizar?",
            actions: [newQuote(true), viewQuote(q)],
          }
        : {
            title: `El trabajo de ${name} está en marcha`,
            detail: `Empezó el ${day}. Cuando termines, márcalo en la cotización para cobrar el saldo.`,
            actions: [newQuote(true), viewQuote(q)],
          };
    }
  }
}

function primaryOpen(q: QuoteSummary, text: string, icon?: React.ReactNode) {
  return (
    <Button key="open" asChild size="lg" className={PRIMARY}>
      <AppLink href={`/cotizacion/${q.id}`}>
        {icon}
        {text}
      </AppLink>
    </Button>
  );
}
