import type { Email } from "./email";
import { money2 } from "./format";
import { balanceOf } from "./job-progress";
import { cleanText } from "./security/sanitize-read";
import { EXTRA_CONCEPT_MAX } from "./extras";
import type { Quote, QuoteExtra } from "./types";

/**
 * Emails to the owner about what their client did. Pure: `origin` is the public address of the app, without a
 * trailing slash; without it there is no button. Only what the client already sees: never costs or profit.
 */

export type OwnerEmail = Omit<Email, "to">;
type Quoted = Pick<Quote, "id" | "folio" | "total" | "deposit" | "client">;

const NAME_MAX = 60;
const ENTITIES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ENTITIES[c]);

/** On a single line and short: it goes in the subject, where a line break could add a header. */
const clientName = (q: Quoted) => cleanText(q.client.name, NAME_MAX);

export function acceptedEmail(q: Quoted, origin: string): OwnerEmail {
  const name = clientName(q);
  return build(q, origin, {
    title: `${name || "Tu cliente"} aceptó tu cotización`,
    detail: "La aceptó desde su link. Cuando te llegue el anticipo, confírmalo en Coti.",
    action: "Ver la cotización",
  });
}

/** The deposit does not change with an extra: what it moves is the balance. */
export function extraAcceptedEmail(
  q: Quoted & Pick<Quote, "extrasTotal">,
  extra: Pick<QuoteExtra, "concept" | "total">,
  origin: string
): OwnerEmail {
  return build(q, origin, {
    title: `${clientName(q) || "Tu cliente"} aceptó un extra`,
    detail: "Lo aceptó desde su link. Ya está sumado al saldo.",
    action: "Ver la cotización",
    amounts: [
      ["Extra", cleanText(extra.concept, EXTRA_CONCEPT_MAX)],
      ["Monto con IVA", money2(extra.total)],
      ["Saldo", money2(balanceOf(q))],
    ],
  });
}

/** Coti only knows that they tapped "Mandar mi comprobante": not that the message went out, nor that the money arrived. */
export function depositReportedEmail(q: Quoted, origin: string): OwnerEmail {
  const name = clientName(q);
  return build(q, origin, {
    title: `${name || "Tu cliente"} dice que ya depositó`,
    detail:
      "Tocó «Mandar mi comprobante» en su link. Coti no ve tu banco: revisa que el depósito haya llegado y después confírmalo en Coti.",
    action: "Abrir la cotización",
  });
}

function build(
  q: Quoted,
  origin: string,
  {
    title,
    detail,
    action,
    amounts = [
      ["Total", money2(q.total)],
      ["Anticipo", money2(q.deposit)],
    ],
  }: { title: string; detail: string; action: string; amounts?: [string, string][] }
): OwnerEmail {
  const rows: [string, string][] = [
    ["Cliente", clientName(q) || "Sin nombre"],
    ["Folio", q.folio],
    ...amounts,
  ];
  const quoteUrl = origin && `${origin}/cotizacion/${encodeURIComponent(q.id)}`;
  const settingsUrl = origin && `${origin}/negocio#correos`;
  const why = "Te llega porque tienes activados los avisos por correo de Coti.";

  return {
    subject: `${title} · ${q.folio}`,
    text: [
      title,
      detail,
      rows.map(([label, value]) => `${label}: ${value}`).join("\n"),
      quoteUrl && `${action}: ${quoteUrl}`,
      settingsUrl ? `${why} Apágalos en ${settingsUrl}` : why,
    ]
      .filter(Boolean)
      .join("\n\n"),
    html: page({
      title: escapeHtml(title),
      detail: escapeHtml(detail),
      rows: rows.map(([label, value]) => [label, escapeHtml(value)]),
      button: quoteUrl && { href: escapeHtml(quoteUrl), label: action },
      footer: settingsUrl
        ? `${why} <a href="${escapeHtml(settingsUrl)}" class="soft" style="color:#5d594f">Apagarlos en Mi negocio</a>`
        : why,
    }),
  };
}

/** Everything arrives escaped. Light by default; the styles in the head only change the colors in dark mode. */
function page(p: { title: string; detail: string; rows: string[][]; button: "" | { href: string; label: string }; footer: string }) {
  const rows = p.rows
    .map(
      ([label, value]) => `<tr>
<td class="soft line" style="padding:10px 16px 10px 0;border-top:1px solid #dfdad0;font-size:15px;line-height:22px;color:#5d594f;vertical-align:top">${label}</td>
<td class="ink line" align="right" style="padding:10px 0;border-top:1px solid #dfdad0;font-size:15px;line-height:22px;font-weight:700;color:#111111;vertical-align:top;word-break:break-word">${value}</td>
</tr>`
    )
    .join("\n");
  const button = p.button
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:24px"><tr>
<td align="center" bgcolor="#2b3df0" style="border-radius:10px"><a href="${p.button.href}" style="display:block;padding:14px 20px;border-radius:10px;font-size:16px;line-height:20px;font-weight:700;color:#ffffff;text-decoration:none">${p.button.label}</a></td>
</tr></table>`
    : "";
  return `<!doctype html>
<html lang="es"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${p.title}</title>
<style>
:root{color-scheme:light dark}
@media (prefers-color-scheme:dark){
.page{background:#111111!important}
.card{background:#1f1e1b!important}
.ink{color:#f3f1eb!important}
.soft{color:#b8b2a3!important}
.line{border-color:#3a3832!important}
}
</style>
</head>
<body class="page" style="margin:0;padding:0;background:#f3f1eb">
<table role="presentation" class="page" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f3f1eb"><tr>
<td align="center" style="padding:24px 16px;font-family:Arial,Helvetica,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:440px;table-layout:fixed;text-align:left">
<tr><td class="ink" style="padding:0 4px 16px;font-size:18px;line-height:24px;font-weight:700;color:#111111">Coti</td></tr>
<tr><td class="card" style="padding:24px;border-radius:14px;background:#ffffff">
<h1 class="ink" style="margin:0 0 8px;font-size:22px;line-height:28px;font-weight:700;color:#111111;word-break:break-word">${p.title}</h1>
<p class="ink" style="margin:0 0 20px;font-size:16px;line-height:24px;color:#111111">${p.detail}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
${rows}
</table>
${button}
</td></tr>
<tr><td class="soft" style="padding:16px 4px 0;font-size:13px;line-height:20px;color:#5d594f">${p.footer}</td></tr>
</table>
</td></tr></table>
</body></html>`;
}
