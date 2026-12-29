import {
  PDFDocument,
  PDFName,
  PDFString,
  StandardFonts,
  rgb,
  type PDFFont,
  type PDFPage,
} from "pdf-lib";
import type { Quote } from "./types";
import { tradeLabel } from "./catalog";
import { EMOJI, calculationText, dayText, longDate, money2, number, mxPhone, TEXT } from "./format";
import { clientMissing } from "./client-details";
import { depositPct } from "./deposit";
import { alreadyExpired } from "./follow-up";
import { acceptedExtras, acceptedTotal, type ClientExtra } from "./extras";
import { balanceOf, depositIn, jobTotal } from "./job-progress";
import { termsOf, publicUrl, type BusinessProfile } from "./business";
import { totalInWords } from "./number-to-words";

// Brand palette: blue only for accents.
const hex = (h: string) => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);
const ACCENT = hex("#2b3df0");
const INK = hex("#111111");
const MUTED = hex("#5d594f");
const LINE = hex("#dfdad0");
const PAPER = hex("#f4f1ea");
const ACCENT_TINT = hex("#eceefe");

// A4 sheet and margins.
const W = 595.28;
const H = 841.89;
const M = 44;
const R = W - M;
const CW = W - M * 2;
/** Below this height only the footer lives. */
const BOTTOM = 66;

// Table columns (numbers are aligned to their right edge).
const COL_CONCEPT_X = M + 8;
const COL_CONCEPT_W = 246;
const COL_QTY_R = 338;
const COL_UNIT_X = 348;
const COL_PRICE_R = 466;
const COL_TOTAL_R = R - 8;

export type PdfOptions = {
  /** Business that issues the quote. */
  business: BusinessProfile;
  /** Public URL of the app for the client link; by default the configured one. */
  baseUrl?: string;
  /** The extras of the quote (getClientQuote). Only the accepted ones are printed. */
  extras?: readonly ClientExtra[];
};

/** Lost, or expired without being accepted: same rule as the client link (ClientView, acceptByClient). */
export function noLongerValid(quote: Quote, business: BusinessProfile): boolean {
  if (quote.status === "accepted" || depositIn(quote.status)) return false;
  return quote.status === "lost" || alreadyExpired(quote.createdAt, termsOf(quote, business).validityDays);
}

function validDate(iso: string): Date {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? new Date() : d;
}

// ── Text safe for standard fonts ────────────────────────────────────────────

const charSets = new WeakMap<PDFFont, Set<number>>();
function charSet(font: PDFFont): Set<number> {
  let set = charSets.get(font);
  if (!set) {
    set = new Set(font.getCharacterSet());
    charSets.set(font, set);
  }
  return set;
}

/** WinAnsi equivalents of common symbols the font does not have. */
const SWAPS: Record<string, string> = {
  "→": "->",
  "←": "<-",
  "⇒": "=>",
  "−": "-",
  "‐": "-",
  "‑": "-",
  "≥": ">=",
  "≤": "<=",
  "×": "x",
  " ": " ",
  " ": " ",
  " ": " ",
};

const SYMBOLS = /[✓✔✗✘✕]/gu;

/**
 * Helvetica only encodes WinAnsi: an emoji or a line break would make pdf-lib
 * throw and the whole PDF fail. Emojis are removed, some symbols are replaced by
 * their equivalent and anything else that does not fit becomes "?".
 */
export function sanitize(font: PDFFont, value: string): string {
  const set = charSet(font);
  const cleaned = String(value ?? "")
    .normalize("NFC")
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(EMOJI, "")
    .replace(SYMBOLS, "")
    .replace(/\(\s+/g, "(");
  return Array.from(cleaned)
    .map((ch) => (set.has(ch.codePointAt(0)!) ? ch : (SWAPS[ch] ?? "?")))
    .join("")
    .replace(/ {2,}/g, " ")
    .trim();
}

/** Splits a text into lines that fit in `maxW` points; a line break in the original is a new paragraph. */
function wrapText(font: PDFFont, size: number, value: string, maxW: number): string[] {
  const lines: string[] = [];
  const paragraphs = String(value ?? "").split(/\r?\n/);
  for (const paragraph of paragraphs) {
    const clean = sanitize(font, paragraph);
    if (!clean) {
      if (paragraphs.length > 1) lines.push("");
      continue;
    }
    let line = "";
    const push = () => {
      if (line) lines.push(line);
      line = "";
    };
    for (const word of clean.split(" ")) {
      let w = word;
      // Word wider than the column (an email, a URL): cut by characters.
      while (font.widthOfTextAtSize(w, size) > maxW) {
        push();
        let cut = w.length - 1;
        while (cut > 1 && font.widthOfTextAtSize(w.slice(0, cut), size) > maxW) cut--;
        lines.push(w.slice(0, cut));
        w = w.slice(cut);
      }
      const candidate = line ? `${line} ${w}` : w;
      if (line && font.widthOfTextAtSize(candidate, size) > maxW) {
        push();
        line = w;
      } else {
        line = candidate;
      }
    }
    push();
  }
  while (lines.length && lines[lines.length - 1] === "") lines.pop();
  return lines;
}

// ── Document ────────────────────────────────────────────────────────────────

type Fonts = { regular: PDFFont; bold: PDFFont; italic: PDFFont };

export async function buildQuotePdf(quote: Quote, options: PdfOptions): Promise<Uint8Array> {
  const biz = options.business;
  const extras = acceptedExtras(options.extras ?? []);
  // The balance counts them: without listing them the sums on the paper would not add up.
  if (acceptedTotal(extras) !== quote.extrasTotal) throw new Error(`The extras given do not add up to those of ${quote.id}`);
  const doc = await PDFDocument.create();
  const fonts: Fonts = {
    regular: await doc.embedFont(StandardFonts.Helvetica),
    bold: await doc.embedFont(StandardFonts.HelveticaBold),
    italic: await doc.embedFont(StandardFonts.HelveticaOblique),
  };
  const { regular, bold, italic } = fonts;

  const created = validDate(quote.createdAt);
  const { validityDays, paymentTerms, warranty } = termsOf(quote, biz);
  const expires = new Date(created.getTime() + validityDays * 86_400_000);
  const closed = noLongerValid(quote, biz);
  const clientName = sanitize(regular, quote.client?.name ?? "") || "Cliente";
  const trade = tradeLabel(quote.job?.trade ?? "") || "Trabajo";
  const base = (options.baseUrl ?? publicUrl()).replace(/\/+$/, "");
  const payUrl = base && /^[\x21-\x7e]+$/.test(quote.id) ? `${base}/pagar/${quote.id}` : "";

  doc.setTitle(sanitize(regular, `Cotización ${quote.folio} - ${biz.name}`));
  doc.setAuthor(sanitize(regular, biz.name));
  doc.setSubject(sanitize(regular, `Cotización de ${trade.toLowerCase()} para ${clientName}`));
  doc.setKeywords(["cotización", quote.folio, trade].map((k) => sanitize(regular, k)));
  doc.setCreator("Coti");
  doc.setProducer("Coti (pdf-lib)");
  doc.setCreationDate(created);
  doc.setModificationDate(created);
  doc.catalog.set(PDFName.of("Lang"), PDFString.of("es-MX"));

  const pages: PDFPage[] = [];
  let page!: PDFPage;
  let y = 0;

  // Drawing primitives
  const width = (font: PDFFont, size: number, value: string) => font.widthOfTextAtSize(sanitize(font, value), size);
  const put = (font: PDFFont, value: string, x: number, yy: number, size: number, color = INK) => {
    const t = sanitize(font, value);
    if (t) page.drawText(t, { x, y: yy, size, font, color });
  };
  const putRight = (font: PDFFont, value: string, right: number, yy: number, size: number, color = INK) => {
    put(font, value, right - width(font, size, value), yy, size, color);
  };
  const rule = (yy: number, thickness = 0.6, color = LINE, x1 = M, x2 = R) =>
    page.drawLine({ start: { x: x1, y: yy }, end: { x: x2, y: yy }, thickness, color });
  const rect = (x: number, yy: number, w: number, h: number, color: ReturnType<typeof rgb>) =>
    page.drawRectangle({ x, y: yy, width: w, height: h, color });

  function link(text: string, url: string, x: number, yy: number, size: number) {
    put(regular, text, x, yy, size, ACCENT);
    const w = width(regular, size, text);
    const annot = doc.context.register(
      doc.context.obj({
        Type: "Annot",
        Subtype: "Link",
        Rect: [x, yy - 2, x + w, yy + size],
        Border: [0, 0, 0],
        A: { Type: "Action", S: "URI", URI: PDFString.of(url) },
      })
    );
    page.node.addAnnot(annot);
  }

  // Pages
  function drawTableHeader() {
    rect(M, y - 20, CW, 20, PAPER);
    rule(y - 20, 0.8, INK);
    const ty = y - 13;
    put(bold, "CONCEPTO", COL_CONCEPT_X, ty, 7.5, MUTED);
    putRight(bold, "CANT.", COL_QTY_R, ty, 7.5, MUTED);
    put(bold, "UNIDAD", COL_UNIT_X, ty, 7.5, MUTED);
    putRight(bold, "PRECIO UNIT.", COL_PRICE_R, ty, 7.5, MUTED);
    putRight(bold, "IMPORTE", COL_TOTAL_R, ty, 7.5, MUTED);
    y -= 20;
  }

  function newPage(opts: { tableHeader?: boolean } = {}) {
    page = doc.addPage([W, H]);
    pages.push(page);
    rect(0, H - 6, W, 6, ACCENT);
    if (pages.length === 1) {
      y = H - 46;
      return;
    }
    // Following pages: compact header with folio so the thread is not lost.
    put(bold, biz.name, M, H - 34, 10, INK);
    putRight(regular, `Cotización ${quote.folio} · ${clientName}`, R, H - 34, 9, MUTED);
    rule(H - 44);
    y = H - 64;
    if (opts.tableHeader) drawTableHeader();
  }

  /** If `h` more points do not fit, opens another page (with the table header if we are still in it). */
  function ensure(h: number, tableHeader = false) {
    if (y - h < BOTTOM) newPage({ tableHeader });
  }

  // ── Page 1: header ────────────────────────────────────────────────────────
  newPage();

  const idLines = [
    [biz.contactName, biz.city].filter(Boolean).join(" · "),
    [biz.phone && `Tel. ${mxPhone(biz.phone)}`, biz.email].filter(Boolean).join(" · "),
    biz.rfc && `RFC ${biz.rfc}`,
  ].filter(Boolean) as string[];

  const nameLines = wrapText(bold, 18, biz.name, 300);
  let ly = y;
  for (const l of nameLines) {
    put(bold, l, M, ly, 18, INK);
    ly -= 21;
  }
  ly += 21 - 14;
  for (const l of idLines.flatMap((s) => wrapText(regular, 9, s, 300))) {
    put(regular, l, M, ly, 9, MUTED);
    ly -= 12.5;
  }

  putRight(bold, "COTIZACIÓN", R, y, 9, ACCENT);
  putRight(bold, quote.folio, R, y - 20, 17, INK);
  putRight(regular, `Emitida el ${longDate(created.toISOString())}`, R, y - 35, 9, MUTED);
  putRight(regular, closed ? "Ya no está vigente" : `Válida hasta el ${longDate(expires.toISOString())}`, R, y - 48, 9, MUTED);

  y = Math.min(ly, y - 60) - 8;
  rule(y, 1, INK);

  // Client and job
  y -= 22;
  const colB = M + 280;
  put(bold, "PREPARADA PARA", M, y, 7.5, ACCENT);
  put(bold, "TRABAJO", colB, y, 7.5, ACCENT);

  type Line = { font: PDFFont; text: string; size: number; color: ReturnType<typeof rgb> };
  // A long name is split into lines: on a single line it would cover the "Trabajo" column.
  const left: Line[] = wrapText(bold, 12, clientName, 250).map((text) => ({ font: bold, text, size: 12, color: INK }));
  if (quote.client?.phone) left.push({ font: regular, text: `Tel. ${mxPhone(quote.client.phone)}`, size: 9.5, color: MUTED });
  for (const l of wrapText(regular, 9.5, quote.client?.address || TEXT.noAddress, 250)) {
    left.push({ font: regular, text: l, size: 9.5, color: MUTED });
  }
  const right: Line[] = [{ font: bold, text: trade, size: 12, color: INK }];
  for (const l of wrapText(regular, 9.5, quote.job?.description || "Trabajo descrito con el cliente", R - colB)) {
    right.push({ font: regular, text: l, size: 9.5, color: INK });
  }
  const start = quote.startsOn && depositIn(quote.status) ? dayText(quote.startsOn) : quote.job?.timing || TEXT.noDate;
  for (const l of wrapText(regular, 9.5, `Inicio: ${start}`, R - colB)) {
    right.push({ font: regular, text: l, size: 9.5, color: MUTED });
  }

  // The 12 pt lines (name, trade) go down 15; the 9.5 pt ones, 12.5.
  const lower = (l: Line, next: Line | undefined) => (l.size === 12 && next?.size === 12 ? 14 : l.size === 12 ? 15 : 12.5);
  let ay = y - 17;
  let by = y - 17;
  left.forEach((l, i) => {
    put(l.font, l.text, M, ay, l.size, l.color);
    ay -= lower(l, left[i + 1]);
  });
  right.forEach((l, i) => {
    put(l.font, l.text, colB, by, l.size, l.color);
    by -= lower(l, right[i + 1]);
  });
  y = Math.min(ay, by) - 10;

  // ── Line items table ──────────────────────────────────────────────────────
  ensure(20 + 40, false);
  drawTableHeader();

  const LINE_H = 11.5;
  const items = quote.items ?? [];
  if (!items.length) {
    put(italic, "Sin conceptos registrados todavía.", COL_CONCEPT_X, y - 17, 9, MUTED);
    y -= 28;
    rule(y, 0.5);
  }
  for (const item of items) {
    const lines = wrapText(regular, 9, item.description || "Concepto", COL_CONCEPT_W);
    // Second gray line with the quantity calculation, if there is one.
    const calc = calculationText(item);
    const calcLines = calc ? wrapText(regular, 7.5, calc, COL_CONCEPT_W) : [];
    const CALC_H = 9.5;
    const rowH = Math.max(1, lines.length) * LINE_H + calcLines.length * CALC_H + 11;
    ensure(rowH, true);
    const top = y;
    const base1 = top - 15;
    lines.forEach((l, i) => put(regular, l, COL_CONCEPT_X, base1 - i * LINE_H, 9, INK));
    calcLines.forEach((l, i) =>
      put(regular, l, COL_CONCEPT_X, base1 - Math.max(1, lines.length) * LINE_H - 1 - i * CALC_H, 7.5, MUTED)
    );
    putRight(regular, number(item.quantity), COL_QTY_R, base1, 9, INK);
    put(regular, item.unit || "", COL_UNIT_X, base1, 9, MUTED);
    putRight(regular, money2(item.unitPrice), COL_PRICE_R, base1, 9, INK);
    putRight(bold, money2(item.total), COL_TOTAL_R, base1, 9, INK);
    y -= rowH;
    rule(y, 0.5);
  }

  // ── Totals ────────────────────────────────────────────────────────────────
  const inWords = totalInWords(quote.total);
  const wordsLines = wrapText(italic, 9, inWords, 270);
  // The discount has its own row and pushes down the rest.
  const shift = quote.discount ? 16 : 0;
  const totalsH = Math.max(86 + shift, 30 + wordsLines.length * 12.5);
  y -= 16;
  ensure(totalsH + 4);

  const tLeft = R - 218;
  const trow = (label: string, value: string, yy: number) => {
    put(regular, label, tLeft, yy, 9.5, MUTED);
    putRight(regular, value, R, yy, 9.5, INK);
  };
  trow("Subtotal", money2(quote.subtotal), y - 9);
  if (quote.discount) trow("Descuento", `-${money2(quote.discount)}`, y - 25);
  trow("IVA 16%", money2(quote.iva), y - 25 - shift);
  rule(y - 36 - shift, 0.8, INK, tLeft, R);
  put(bold, "Total", tLeft, y - 55 - shift, 12, INK);
  putRight(bold, money2(quote.total), R, y - 55 - shift, 15, INK);

  if (inWords) {
    put(bold, "TOTAL CON LETRA", M, y - 9, 7.5, MUTED);
    wordsLines.forEach((l, i) => put(italic, l, M, y - 24 - i * 12.5, 9, INK));
  }
  y -= totalsH;

  // ── Accepted extras ───────────────────────────────────────────────────────
  // After the original totals, which stay as they were accepted, and before the balance, which counts them.
  if (extras.length) {
    const HEAD_H = 21;
    const SUM_H = 32;
    const AMOUNT_W = 100;
    const heading = (text: string) => {
      put(bold, text, M, y - 9, 7.5, MUTED);
      putRight(regular, "Montos con IVA incluido", R, y - 9, 7.5, MUTED);
      rule(y - 16, 0.8, INK);
      y -= HEAD_H - 5;
    };
    const rows = extras.map((e) => {
      const lines = wrapText(regular, 9, `Extra ${e.number}. ${e.concept}`, CW - AMOUNT_W);
      const who = e.state === "client" ? `Lo aceptó el cliente el ${e.date}` : `Aceptado de palabra el ${e.date}, lo marcó ${biz.name}`;
      const whoLines = wrapText(regular, 7.5, who, CW - AMOUNT_W);
      return { total: e.total, lines, whoLines, h: lines.length * LINE_H + whoLines.length * 9.5 + 11 };
    });
    // The title is not left alone at the foot of a page, nor the sum on top of the next one.
    ensure(HEAD_H + rows[0].h + (rows.length === 1 ? SUM_H : 0));
    heading("EXTRAS ACEPTADOS");
    rows.forEach((row, i) => {
      if (y - row.h - (i === rows.length - 1 ? SUM_H : 0) < BOTTOM) {
        newPage();
        heading("EXTRAS ACEPTADOS (CONTINÚA)");
      }
      const base1 = y - 15;
      row.lines.forEach((l, j) => put(regular, l, M, base1 - j * LINE_H, 9, INK));
      row.whoLines.forEach((l, j) => put(regular, l, M, base1 - row.lines.length * LINE_H - j * 9.5, 7.5, MUTED));
      putRight(bold, money2(row.total), R, base1, 9, INK);
      y -= row.h;
      rule(y, 0.5);
    });
    put(bold, "Total con extras", tLeft, y - 20, 12, INK);
    putRight(bold, money2(jobTotal(quote)), R, y - 20, 15, INK);
    y -= SUM_H;
  }

  // Highlighted deposit
  const balance = balanceOf(quote);
  const pct = depositPct(quote);
  const boxH = 74;
  ensure(boxH + 8);
  y -= 6;
  rect(M, y - boxH, CW, boxH, ACCENT_TINT);
  rect(M, y - boxH, 4, boxH, ACCENT);
  put(bold, pct === null ? "ANTICIPO PARA ARRANCAR" : `ANTICIPO PARA ARRANCAR · ${pct}%`, M + 18, y - 17, 7.5, ACCENT);
  put(bold, money2(quote.deposit), M + 18, y - 40, 20, INK);
  putRight(regular, quote.status === "closed" ? "Saldo pagado" : quote.status === "finished" ? "Saldo por pagar" : TEXT.balance, R - 14, y - 17, 8.5, MUTED);
  putRight(bold, money2(balance), R - 14, y - 32, 12, INK);
  if (quote.status === "finished" && payUrl) {
    const lead = "Anticipo pagado. Cómo dar el saldo:";
    put(regular, lead, M + 18, y - 60, 8.5, MUTED);
    link(payUrl, payUrl, M + 18 + width(regular, 8.5, lead) + 5, y - 60, 8.5);
  } else if (depositIn(quote.status)) {
    // Already paid: the link would only confuse whoever opens it again.
    put(bold, quote.status === "closed" ? "Pagada por completo" : "Anticipo pagado", M + 18, y - 60, 8.5, ACCENT);
  } else if (closed) {
    // No link: it would only tell them the same.
    const lead = "Esta cotización ya no está vigente.";
    put(bold, lead, M + 18, y - 60, 8.5, INK);
    put(regular, "Si todavía quiere el trabajo, pídanos una nueva.", M + 18 + width(bold, 8.5, lead) + 5, y - 60, 8.5, MUTED);
  } else if (payUrl) {
    const lead = quote.status === "accepted" ? "Aceptada. Cómo dar el anticipo:" : "Acepte la cotización aquí:";
    put(regular, lead, M + 18, y - 60, 8.5, MUTED);
    link(payUrl, payUrl, M + 18 + width(regular, 8.5, lead) + 5, y - 60, 8.5);
  } else {
    put(regular, "Le enviamos el link para aceptarla por WhatsApp junto con esta cotización.", M + 18, y - 60, 8.5, MUTED);
  }
  y -= boxH + 22;

  // ── To confirm at the visit ───────────────────────────────────────────────
  // The PDF is for the client: no name or phone (they are asked for in the app) and no demo notice.
  const missing = clientMissing((quote.missing ?? []).map((f) => String(f ?? ""))).filter((f) =>
    sanitize(regular, f)
  );
  if (missing.length) {
    const textW = CW - 44;
    const wrapped = missing.map((f) => wrapText(regular, 9.5, f, textW));
    const itemH = (i: number) => wrapped[i].length * 12.5 + 4;
    let i = 0;
    let first = true;
    while (i < wrapped.length) {
      const headH = 40;
      ensure(headH + itemH(i) + 12);
      const avail = y - BOTTOM - 12;
      let h = headH;
      const from = i;
      while (i < wrapped.length && (i === from || h + itemH(i) <= avail)) {
        h += itemH(i);
        i++;
      }
      const boxTop = y;
      rect(M, boxTop - h - 8, CW, h + 8, ACCENT_TINT);
      rect(M, boxTop - h - 8, 4, h + 8, ACCENT);
      put(bold, first ? "POR CONFIRMAR EN LA VISITA" : "POR CONFIRMAR EN LA VISITA (CONTINÚA)", M + 18, boxTop - 16, 8, ACCENT);
      if (first) {
        put(regular, "El monto puede ajustarse una vez que revisemos estos puntos en sitio.", M + 18, boxTop - 29, 8.5, MUTED);
      }
      let fy = boxTop - headH - 4;
      for (let k = from; k < i; k++) {
        put(bold, "•", M + 20, fy, 9.5, ACCENT);
        wrapped[k].forEach((l, j) => put(regular, l, M + 34, fy - j * 12.5, 9.5, INK));
        fy -= itemH(k);
      }
      y = boxTop - h - 8 - 18;
      first = false;
    }
  }

  // ── Notes ─────────────────────────────────────────────────────────────────
  const notes = quote.job?.notes?.trim();
  if (notes) {
    const lines = wrapText(regular, 9.5, notes, CW);
    ensure(14 + 12.5 * Math.min(lines.length, 3) + 6);
    put(bold, "NOTAS DEL TRABAJO", M, y, 7.5, MUTED);
    y -= 15;
    for (const l of lines) {
      ensure(12.5);
      if (l) put(regular, l, M, y, 9.5, INK);
      y -= 12.5;
    }
    y -= 12;
  }

  // ── Terms ─────────────────────────────────────────────────────────────────
  const LABEL_W = 92;
  const terms: [string, string][] = [
    [
      "Vigencia",
      closed
        ? "Esta cotización ya no está vigente."
        : `Esta cotización es válida por ${validityDays} días naturales, hasta el ${longDate(expires.toISOString())}.`,
    ],
    ["Forma de pago", paymentTerms],
    ["Garantía", warranty],
    [
      "Precios",
      "Importes en pesos mexicanos (MXN). Los precios de cada concepto son antes de IVA; el total ya incluye el IVA del 16%.",
    ],
  ];
  const wrappedTerms = terms.map(([, text]) => wrapText(regular, 9, text, CW - LABEL_W));
  // The whole section is kept together: if it does not fit, it moves whole to the next page.
  ensure(20 + wrappedTerms.reduce((sum, lines) => sum + lines.length * 12.5 + 7, 0));
  put(bold, "CONDICIONES", M, y, 7.5, MUTED);
  y -= 7;
  rule(y, 0.8, INK);
  y -= 6;
  terms.forEach(([label], idx) => {
    const lines = wrappedTerms[idx];
    put(bold, label, M, y - 9, 9, INK);
    lines.forEach((l) => {
      put(regular, l, M + LABEL_W, y - 9, 9, INK);
      y -= 12.5;
    });
    y -= 4;
    rule(y + 1, 0.5);
    y -= 3;
  });

  // ── Footer of each page ───────────────────────────────────────────────────
  const total = pages.length;
  pages.forEach((p, i) => {
    page = p;
    rule(46, 0.6);
    put(regular, `${biz.name} · ${quote.folio}`, M, 33, 7.5, MUTED);
    const mid = "Generada con Coti";
    put(bold, mid, W / 2 - width(bold, 7.5, mid) / 2, 33, 7.5, ACCENT);
    putRight(regular, `Página ${i + 1} de ${total}`, R, 33, 7.5, MUTED);
  });

  return doc.save();
}
