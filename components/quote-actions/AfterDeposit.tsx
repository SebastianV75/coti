import { BanknoteIcon, CalendarDaysIcon, HammerIcon, Undo2Icon } from "lucide-react";
import Action from "@/components/quote-actions/Action";
import Confirm from "@/components/quote-actions/Confirm";
import StartDate from "@/components/StartDate";
import { Button } from "@/components/ui/button";
import { beforeClosing, unansweredText } from "@/lib/extras";
import { money2 } from "@/lib/format";
import { mxDay } from "@/lib/follow-up";
import { balanceOf, statusBefore } from "@/lib/job-progress";
import type { Quote, QuoteStatus } from "@/lib/types";

/**
 * What is left once the deposit is in: put a date on the job and tell the client, mark it finished, ask for the balance
 * and mark it received. The blue button is always the next step.
 */
export default function AfterDeposit({
  quote,
  status,
  started,
  waiting,
  noPhone,
  busy,
  onChange,
  whatsApp,
}: {
  quote: Quote;
  status: QuoteStatus;
  /** The start day has arrived: what follows is finishing it. */
  started: boolean;
  /** Numbers of the extras without an answer: the balance does not count them. */
  waiting: readonly number[];
  /** Without a phone there is nobody to write to; finished, the button stays and says what is missing. */
  noPhone: boolean;
  busy: boolean;
  onChange: (next: QuoteStatus) => void;
  /** The WhatsApp button with the message of this status. */
  whatsApp: (label: string, primary: boolean) => React.ReactNode;
}) {
  const balance = balanceOf(quote);
  const unanswered = unansweredText(waiting);

  if (status === "deposit_paid") {
    const finish = (
      <Confirm
        title="¿Ya terminaste el trabajo?"
        text={
          balance > 0
            ? `Sigue cobrar el saldo de ${money2(balance)}.${unanswered ? ` ${unanswered}` : ""} Tu cliente lo ve en su link. Si te equivocas, lo puedes corregir.`
            : `Tu cliente ya pagó todo, así que la cotización queda cerrada.${beforeClosing(waiting)} Si te equivocas, lo puedes corregir.`
        }
        cancel="Todavía no"
        action="Sí, ya terminé"
        onConfirm={() => onChange("finished")}
      >
        <Button variant={started ? "default" : "outline"} size="lg" className="w-full" disabled={busy} aria-busy={busy}>
          <HammerIcon data-icon="inline-start" />
          Ya terminé el trabajo
        </Button>
      </Confirm>
    );
    const tell = quote.startsOn !== undefined && quote.startsOn >= (mxDay(new Date()) ?? "") && !noPhone;
    return (
      <>
        {started && <Action bar>{finish}</Action>}
        {tell && <Action bar={!started}>{whatsApp("Avisarle la fecha", !started)}</Action>}
        <Action bar={!started && !tell}>
          <StartDate quote={quote} variant={quote.startsOn ? "outline" : "default"} size="lg" className="w-full" disabled={busy}>
            <CalendarDaysIcon data-icon="inline-start" />
            {quote.startsOn ? "Cambiar fecha de inicio" : "Poner fecha de inicio"}
          </StartDate>
        </Action>
        {!started && <Action>{finish}</Action>}
      </>
    );
  }

  if (status === "finished") {
    return (
      <>
        <Action bar>{whatsApp("Cobrar el saldo", true)}</Action>
        <Action bar>
          <Confirm
            title={`¿Ya recibiste ${money2(balance)}?`}
            text={`Revisa el depósito en tu banco, o cuenta el efectivo, antes de marcarlo.${beforeClosing(waiting)} Si te equivocas, lo puedes corregir.`}
            cancel="Todavía no"
            action="Sí, ya lo recibí"
            onConfirm={() => onChange("closed")}
          >
            <Button variant="outline" size="lg" className="w-full" disabled={busy} aria-busy={busy}>
              <BanknoteIcon data-icon="inline-start" />
              Ya recibí el saldo
            </Button>
          </Confirm>
        </Action>
      </>
    );
  }

  return noPhone ? null : <Action bar>{whatsApp("Agradecerle", false)}</Action>;
}

const UNDO: Partial<Record<QuoteStatus, { button: string; title: string; text: string }>> = {
  accepted: {
    button: "Todavía no me dice que sí",
    title: "¿Todavía no te dice que sí?",
    text: "La cotización vuelve a quedar enviada: la puedes editar y tu cliente ya no la ve como aceptada en su link.",
  },
  deposit_paid: {
    button: "No he recibido el anticipo",
    title: "¿Quitar el anticipo?",
    text: "La cotización vuelve a esperar el anticipo y tu cliente lo ve así en su link.",
  },
  finished: {
    button: "Todavía no termino",
    title: "¿El trabajo no está terminado?",
    text: "Deja de contar el saldo como pendiente y vuelve a quedar en marcha.",
  },
  closed: {
    button: "No he recibido el saldo",
    title: "¿Quitar el saldo?",
    text: "La cotización vuelve a tener el saldo pendiente y tu cliente lo ve así en su link.",
  },
};

/** The deposit can be marked without the client having accepted: then undoing it goes back further. */
const BACK_TO: Partial<Record<QuoteStatus, string>> = {
  sent: "La cotización vuelve a quedar enviada y tu cliente la puede aceptar en su link.",
  draft: "La cotización vuelve a ser un borrador.",
};

/** Corrects a step marked by mistake. The history keeps both. Nothing if there is no step the owner can correct. */
export function UndoStep({ quote, status, busy, onUndo }: { quote: Quote; status: QuoteStatus; busy: boolean; onUndo: () => void }) {
  // Paid in full with the deposit: closing it was finishing the job.
  const undo = UNDO[status === "closed" && balanceOf(quote) === 0 ? "finished" : status];
  const before = statusBefore({ ...quote, status });
  if (!undo || !before) return null;
  const back = status === "deposit_paid" || before === "draft" ? BACK_TO[before] : undefined;
  const text = `${back ?? undo.text}${status === "deposit_paid" && quote.startsOn ? " Se quita la fecha de inicio." : ""}`;
  return (
    <Confirm title={undo.title} text={`${text} Queda en el historial.`} cancel="No, dejarlo así" action="Sí, corregir" onConfirm={onUndo}>
      <Button variant="ghost-muted" size="sm" className="h-11" disabled={busy}>
        <Undo2Icon data-icon="inline-start" />
        {undo.button}
      </Button>
    </Confirm>
  );
}
