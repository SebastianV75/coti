import { CheckIcon } from "lucide-react";

const ROWS = [
  {
    task: "Hacer la cuenta",
    before: "Mides, multiplicas y sacas el IVA y el anticipo tú, o cuidas que no se rompa la fórmula.",
    coti: "Cantidad por tu precio, IVA de 16 % y anticipo salen sumados.",
  },
  {
    task: "Pasarla en limpio",
    before: "En la noche, cuando ya llegaste cansado.",
    coti: "Sale con PDF, folio, fecha y vigencia. La mandas ahí mismo.",
  },
  {
    task: "Trabajar sin señal",
    before: "Apuntas y luego buscas dónde quedó el papel.",
    coti: "Capturas y tocas Generar cotización. Se queda en tu celular y se manda sola cuando vuelve la señal.",
  },
  {
    task: "Acordarte de cobrar",
    before: "Depende de tu memoria.",
    coti: "Te dice quién no ha contestado y quién aceptó pero no ha dado el anticipo.",
  },
];

/**
 * The same job in a notebook or Excel and in Coti. One grid with three columns on wide screens; on phones
 * each task stacks its two answers, so every answer keeps its own label.
 */
export default function Comparison() {
  return (
    <div className="overflow-hidden rounded-2xl bg-card shadow-md">
      <div
        aria-hidden
        className="type-label hidden border-b bg-muted px-8 py-4 text-muted-foreground lg:grid lg:grid-cols-[200px_1fr_1fr] lg:gap-8"
      >
        <span />
        <span>En libreta o Excel</span>
        <span className="text-foreground">Con Coti</span>
      </div>
      <ul>
        {ROWS.map(({ task, before, coti }) => (
          <li
            key={task}
            className="flex flex-col gap-3 px-5 py-5 not-first:border-t sm:px-8 lg:grid lg:grid-cols-[200px_1fr_1fr] lg:items-start lg:gap-8"
          >
            <h3 className="type-heading text-foreground">{task}</h3>
            <p className="type-body-sm text-muted-foreground">
              <span className="font-semibold lg:sr-only">En libreta o Excel: </span>
              {before}
            </p>
            <p className="type-body-sm flex gap-2.5 text-foreground">
              <CheckIcon aria-hidden className="mt-[0.2em] size-4 shrink-0 text-success" strokeWidth={2.5} />
              <span>
                <span className="font-semibold lg:sr-only">Con Coti: </span>
                {coti}
              </span>
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}
