import Folio from "@/components/Folio";
import Ruler from "@/components/Ruler";
import { money2, unitPlural } from "@/lib/format";
import { calculateTotals, lineTotal } from "@/lib/pricing";

export type SampleItem = { concept: string; quantity: number; unit: string; price: number };

/**
 * Filled-in quote of a guide, with the app's own totals calculation. Everything is made up and the
 * ticket says so. It is a table: the guide's PROSE styles restyle any list inside it.
 */
export default function SampleQuote({
  folio,
  business,
  client,
  job,
  dates,
  items,
  depositPct,
  toConfirm,
  terms,
}: {
  folio: string;
  business: string;
  client: string;
  job: string;
  dates?: string;
  items: SampleItem[];
  depositPct: number;
  toConfirm?: string;
  terms: readonly (readonly [label: string, text: string])[];
}) {
  const lines = items.map((it) => ({ ...it, total: lineTotal(it.quantity, it.price) }));
  const { subtotal, iva, total, deposit } = calculateTotals(lines, { type: "percent", value: depositPct });
  const sums = [
    ["Subtotal", subtotal],
    ["IVA 16%", iva],
  ] as const;

  return (
    <div className="ticket-shadow my-2">
      <div className="edge-perforated flex flex-col gap-4 rounded-md bg-card px-5 pb-8 pt-8 sm:px-8">
        <p className="type-label text-primary-text">Ejemplo inventado: cambia los precios por los tuyos</p>
        <div className="flex flex-col gap-0.5">
          <Folio>{folio}</Folio>
          <p className="type-heading mt-1 text-foreground">{business}</p>
          <p className="type-body-sm">Para {client}</p>
          <p className="type-body-sm">{job}</p>
          {dates && <p className="type-body-sm">{dates}</p>}
        </div>
        <Ruler />
        <table className="type-body-sm w-full text-foreground">
          <thead className="type-eyebrow text-muted-foreground">
            <tr>
              <th scope="col" className="pb-2 text-left font-medium">
                Concepto
              </th>
              <th scope="col" className="pb-2 text-right font-medium">
                Importe
              </th>
            </tr>
          </thead>
          <tbody className="divide-y-[1.5px] divide-dashed divide-cut border-y-[1.5px] border-dashed border-cut">
            {lines.map((it) => (
              <tr key={it.concept}>
                <td className="py-3 pr-3 align-top">
                  {it.concept}
                  <span className="type-code tnum block text-muted-foreground">
                    {it.quantity} {unitPlural(it.quantity, it.unit)} × {money2(it.price)}
                  </span>
                </td>
                <td className="tnum py-3 text-right align-top font-semibold">{money2(it.total)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            {sums.map(([label, amount], i) => (
              <tr key={label} className="text-muted-foreground">
                <th scope="row" className={`text-left font-normal ${i ? "pb-3" : "pt-3"}`}>
                  {label}
                </th>
                <td className={`tnum text-right ${i ? "pb-3" : "pt-3"}`}>{money2(amount)}</td>
              </tr>
            ))}
            <tr className="border-t-[1.5px] border-dashed border-cut">
              <th scope="row" className="type-heading pt-3 text-left">
                Total
              </th>
              <td className="type-title tnum pt-3 text-right">{money2(total)}</td>
            </tr>
            <tr>
              <th scope="row" className="text-left font-normal text-muted-foreground">
                Anticipo del {depositPct}%
              </th>
              <td className="tnum text-right font-semibold">{money2(deposit)}</td>
            </tr>
          </tfoot>
        </table>
        {toConfirm && (
          <div className="rounded-lg bg-warning-soft px-3 py-2">
            <p className="type-eyebrow text-warning">Por confirmar en la visita</p>
            <p className="type-body-sm text-foreground">{toConfirm}</p>
          </div>
        )}
        <div className="type-body-sm flex flex-col gap-2">
          {terms.map(([label, text]) => (
            <p key={label}>
              <b>{label}:</b> {text}
            </p>
          ))}
        </div>
      </div>
    </div>
  );
}
