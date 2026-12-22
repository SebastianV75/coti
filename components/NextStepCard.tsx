import { BanknoteIcon, PhoneIcon, PlusIcon, RotateCcwIcon, SendIcon } from "lucide-react";
import AppLink from "@/components/AppLink";
import WhatsAppIcon from "@/components/icons/WhatsAppIcon";
import { MarkPaidButton, ReminderButton } from "@/components/QuoteShortcuts";
import { Button } from "@/components/ui/button";
import { dayText, money2 } from "@/lib/format";
import { balanceOf } from "@/lib/job-progress";
import { followUpStatus, howLongAgo, mxDay, type NextStep } from "@/lib/follow-up";
import type { QuoteSummary } from "@/lib/quote-summary";
import { adviceFor, adviceText, openedSinceSent, whenOpened } from "@/lib/quote-views";
import { telLink } from "@/lib/whatsapp";
import { normalizePhone } from "@/lib/client-details";

/**
 * "Qué sigue" on the dashboard: the one thing to do now, from the quotes' real statuses
 * (lib/follow-up.ts → nextStep). A single blue button and at most two quiet ones, so it never
 * leaves the contractor without a way forward.
 */
export default function NextStepCard({ step }: { step: NextStep<QuoteSummary> }) {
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

function content(step: NextStep<QuoteSummary>): { title: string; detail: string; actions: React.ReactNode[] } {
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
    case "deposit":
      return {
        title: `Confirma el anticipo de ${name}`,
        detail: `Aceptó la cotización ${q.folio}. Cuando veas ${money2(q.deposit)} en tu cuenta, márcalo para apartar la fecha.`,
        actions: [
          // Keyed by quote: if another one takes this place, an open confirmation closes instead of moving to it.
          <MarkPaidButton key={`deposit-${q.id}`} quote={q} size="lg" className={PRIMARY}>
            <BanknoteIcon data-icon="inline-start" />
            Ya recibí el anticipo
          </MarkPaidButton>,
          phone ? reminder("Pedir el anticipo", false) : null,
          viewQuote(q),
        ],
      };
    case "balance":
      return {
        title: `Cobra el saldo de ${name}`,
        detail: `Ya terminaste el trabajo de la ${q.folio}. Faltan ${money2(balanceOf(q))} de un total de ${money2(q.total)}.`,
        actions: [
          phone ? reminder("Cobrar el saldo", true) : primaryOpen(q, "Agregar su teléfono"),
          <MarkPaidButton key={`balance-${q.id}`} quote={q} variant="outline" className={PRIMARY}>
            <BanknoteIcon data-icon="inline-start" />
            Ya recibí el saldo
          </MarkPaidButton>,
          viewQuote(q),
        ],
      };
    case "follow-up": {
      const advice = adviceFor(q);
      // Without a phone there is nowhere to call or send it: it falls to the general case, which asks for it.
      if (phone && advice === "call") {
        return {
          title: `Llámale a ${name}`,
          detail: `Abrió tu cotización ${q.views!.count} veces, la última ${whenOpened(q.views!.lastAt!)}, y no la ha aceptado. En una llamada le resuelves la duda.`,
          actions: [
            <Button key="call" asChild size="lg" className={PRIMARY}>
              <a href={telLink(q.client.phone)}>
                <PhoneIcon data-icon="inline-start" />
                Llamarle
              </a>
            </Button>,
            reminder("Mandar recordatorio", false),
            viewQuote(q),
          ],
        };
      }
      if (phone && advice === "resend") {
        return {
          title: `Reenvíale el link a ${name}`,
          detail: `Se la mandaste ${howLongAgo(step.daysSinceSent)} y no la ha abierto. Puede que no le haya llegado.`,
          actions: [reminder("Reenviar link", true), viewQuote(q)],
        };
      }
      return {
        title: `Dale seguimiento a ${name}`,
        detail: `${followUpStatus("sent", step.daysSinceSent)}. ${adviceText(q) ?? "No ha respondido."} Un recordatorio ayuda a cerrar el trabajo.`,
        // Without a phone, WhatsApp would open a chat with no one: the quote is where it is added.
        actions: phone ? [reminder("Mandar recordatorio", true), viewQuote(q)] : [primaryOpen(q, "Agregar su teléfono")],
      };
    }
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
