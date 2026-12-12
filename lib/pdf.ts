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
import { OFICIO_LABEL } from "./catalog";
import { calculoTexto, telefonoMx, TEXTO } from "./format";
import { quitarFaltantes } from "./cliente";
import { getBusiness, type BusinessProfile } from "./business";
import { totalConLetra } from "./numero-letra";

// Paleta de la marca: el azul solo para acentos.
const hex = (h: string) => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);
const ACCENT = hex("#2b3df0");
const INK = hex("#111111");
const MUTED = hex("#5d594f");
const LINE = hex("#dfdad0");
const PAPER = hex("#f4f1ea");
const ACCENT_TINT = hex("#eceefe");

// Hoja A4 y márgenes.
const W = 595.28;
const H = 841.89;
const M = 44;
const R = W - M;
const CW = W - M * 2;
/** Por debajo de esta altura solo vive el pie de página. */
const BOTTOM = 66;

// Columnas de la tabla (los números se alinean a su borde derecho).
const COL_CONCEPT_X = M + 8;
const COL_CONCEPT_W = 246;
const COL_QTY_R = 338;
const COL_UNIT_X = 348;
const COL_PRICE_R = 466;
const COL_TOTAL_R = R - 8;

export type PdfOptions = {
  /** Perfil del negocio; por defecto el de lib/business.ts. */
  business?: BusinessProfile;
  /** URL pública de la app para el link de pago; por defecto la del perfil. */
  baseUrl?: string;
};

const MX_TZ = "America/Mexico_City";

function money(n: number): string {
  if (!Number.isFinite(n)) return "—";
  return new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
    minimumFractionDigits: 2,
  }).format(n);
}

function qty(n: number): string {
  if (!Number.isFinite(n)) return "—";
  return new Intl.NumberFormat("es-MX", { maximumFractionDigits: 2 }).format(n);
}

function validDate(iso: string): Date {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? new Date() : d;
}

function longDate(d: Date): string {
  return new Intl.DateTimeFormat("es-MX", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: MX_TZ,
  }).format(d);
}

// ── Texto seguro para fuentes estándar ──────────────────────────────────────

const charSets = new WeakMap<PDFFont, Set<number>>();
function charSet(font: PDFFont): Set<number> {
  let set = charSets.get(font);
  if (!set) {
    set = new Set(font.getCharacterSet());
    charSets.set(font, set);
  }
  return set;
}

/** Equivalentes en WinAnsi de símbolos comunes que la fuente no trae. */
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

// Emojis y sus modificadores: se quitan, no se dibujan como "?".
const EMOJI = /[\p{Extended_Pictographic}\p{Emoji_Modifier}‍︎️⃣]|[\u{1f1e6}-\u{1f1ff}]/gu;
const SYMBOLS = /[✓✔✗✘✕]/gu;

/**
 * Helvetica solo codifica WinAnsi: un emoji o un salto de línea haría que pdf-lib
 * lance y se caiga todo el PDF. Se quitan los emojis, se cambian algunos símbolos por
 * su equivalente y lo demás que no quepa pasa a "?".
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

/** Parte un texto en líneas que caben en `maxW` puntos; un salto de línea del original es un párrafo nuevo. */
function wrapText(font: PDFFont, size: number, value: string, maxW: number): string[] {
  const lines: string[] = [];
  const paragraphs = String(value ?? "").split(/\r?\n/);
  for (const para of paragraphs) {
    const clean = sanitize(font, para);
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
      // Palabra más ancha que la columna (un correo, una URL): se corta por caracteres.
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

// ── Documento ───────────────────────────────────────────────────────────────

type Fonts = { regular: PDFFont; bold: PDFFont; italic: PDFFont };

export async function buildQuotePdf(quote: Quote, options: PdfOptions = {}): Promise<Uint8Array> {
  const biz = options.business ?? getBusiness();
  const doc = await PDFDocument.create();
  const fonts: Fonts = {
    regular: await doc.embedFont(StandardFonts.Helvetica),
    bold: await doc.embedFont(StandardFonts.HelveticaBold),
    italic: await doc.embedFont(StandardFonts.HelveticaOblique),
  };
  const { regular, bold, italic } = fonts;

  const created = validDate(quote.createdAt);
  const expires = new Date(created.getTime() + biz.vigenciaDias * 86_400_000);
  const clienteNombre = sanitize(regular, quote.cliente?.nombre ?? "") || "Cliente";
  const oficio = OFICIO_LABEL[quote.trabajo?.oficio] || quote.trabajo?.oficio || "Trabajo";
  const base = (options.baseUrl ?? biz.urlPublica).replace(/\/+$/, "");
  const payUrl = base && /^[\x21-\x7e]+$/.test(quote.id) ? `${base}/pagar/${quote.id}` : "";

  doc.setTitle(sanitize(regular, `Cotización ${quote.folio} - ${biz.nombre}`));
  doc.setAuthor(sanitize(regular, biz.nombre));
  doc.setSubject(sanitize(regular, `Cotización de ${oficio.toLowerCase()} para ${clienteNombre}`));
  doc.setKeywords(["cotización", quote.folio, oficio].map((k) => sanitize(regular, k)));
  doc.setCreator("Coti");
  doc.setProducer("Coti (pdf-lib)");
  doc.setCreationDate(created);
  doc.setModificationDate(created);
  doc.catalog.set(PDFName.of("Lang"), PDFString.of("es-MX"));

  const pages: PDFPage[] = [];
  let page!: PDFPage;
  let y = 0;

  // Primitivas de dibujo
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

  // Páginas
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
    // Páginas siguientes: encabezado compacto con folio para no perder el hilo.
    put(bold, biz.nombre, M, H - 34, 10, INK);
    putRight(regular, `Cotización ${quote.folio} · ${clienteNombre}`, R, H - 34, 9, MUTED);
    rule(H - 44);
    y = H - 64;
    if (opts.tableHeader) drawTableHeader();
  }

  /** Si no caben `h` puntos más, abre otra página (con el encabezado de la tabla si seguimos en ella). */
  function ensure(h: number, tableHeader = false) {
    if (y - h < BOTTOM) newPage({ tableHeader });
  }

  // ── Página 1: encabezado ──────────────────────────────────────────────────
  newPage();

  const idLines = [
    [biz.responsable, biz.ciudad].filter(Boolean).join(" · "),
    [biz.telefono && `Tel. ${biz.telefono}`, biz.correo].filter(Boolean).join(" · "),
    biz.rfc && `RFC ${biz.rfc}`,
  ].filter(Boolean) as string[];

  const nameLines = wrapText(bold, 18, biz.nombre, 300);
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
  putRight(regular, `Emitida el ${longDate(created)}`, R, y - 35, 9, MUTED);
  putRight(regular, `Válida hasta el ${longDate(expires)}`, R, y - 48, 9, MUTED);

  y = Math.min(ly, y - 60) - 8;
  rule(y, 1, INK);

  // Cliente y trabajo
  y -= 22;
  const colB = M + 280;
  put(bold, "PREPARADA PARA", M, y, 7.5, ACCENT);
  put(bold, "TRABAJO", colB, y, 7.5, ACCENT);

  type Linea = { font: PDFFont; text: string; size: number; color: ReturnType<typeof rgb> };
  // Un nombre largo se parte en renglones: en una sola línea taparía la columna "Trabajo".
  const left: Linea[] = wrapText(bold, 12, clienteNombre, 250).map((text) => ({ font: bold, text, size: 12, color: INK }));
  if (quote.cliente?.telefono) left.push({ font: regular, text: `Tel. ${telefonoMx(quote.cliente.telefono)}`, size: 9.5, color: MUTED });
  for (const l of wrapText(regular, 9.5, quote.cliente?.direccion || TEXTO.sinDireccion, 250)) {
    left.push({ font: regular, text: l, size: 9.5, color: MUTED });
  }
  const right: Linea[] = [{ font: bold, text: oficio, size: 12, color: INK }];
  for (const l of wrapText(regular, 9.5, quote.trabajo?.descripcion || "Trabajo descrito con el cliente", R - colB)) {
    right.push({ font: regular, text: l, size: 9.5, color: INK });
  }
  right.push({ font: regular, text: `Inicio: ${quote.trabajo?.cuando || TEXTO.sinFecha}`, size: 9.5, color: MUTED });

  // Los renglones de 12 pt (nombre, oficio) bajan 15; los de 9.5 pt, 12.5.
  const bajar = (l: Linea, next: Linea | undefined) => (l.size === 12 && next?.size === 12 ? 14 : l.size === 12 ? 15 : 12.5);
  let ay = y - 17;
  let by = y - 17;
  left.forEach((l, i) => {
    put(l.font, l.text, M, ay, l.size, l.color);
    ay -= bajar(l, left[i + 1]);
  });
  right.forEach((l, i) => {
    put(l.font, l.text, colB, by, l.size, l.color);
    by -= bajar(l, right[i + 1]);
  });
  y = Math.min(ay, by) - 10;

  // ── Tabla de partidas ─────────────────────────────────────────────────────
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
    const lines = wrapText(regular, 9, item.descripcion || "Concepto", COL_CONCEPT_W);
    // Segunda línea gris con el cálculo de la cantidad, si lo hay.
    const calc = calculoTexto(item);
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
    putRight(regular, qty(item.cantidad), COL_QTY_R, base1, 9, INK);
    put(regular, item.unidad || "", COL_UNIT_X, base1, 9, MUTED);
    putRight(regular, money(item.precioUnitario), COL_PRICE_R, base1, 9, INK);
    putRight(bold, money(item.total), COL_TOTAL_R, base1, 9, INK);
    y -= rowH;
    rule(y, 0.5);
  }

  // ── Totales ───────────────────────────────────────────────────────────────
  const letra = totalConLetra(quote.total);
  const letraLines = wrapText(italic, 9, letra, 270);
  const totalsH = Math.max(86, 30 + letraLines.length * 12.5);
  y -= 16;
  ensure(totalsH + 4);

  const tLeft = R - 218;
  const trow = (label: string, value: string, yy: number) => {
    put(regular, label, tLeft, yy, 9.5, MUTED);
    putRight(regular, value, R, yy, 9.5, INK);
  };
  trow("Subtotal", money(quote.subtotal), y - 9);
  trow("IVA 16%", money(quote.iva), y - 25);
  rule(y - 36, 0.8, INK, tLeft, R);
  put(bold, "Total", tLeft, y - 55, 12, INK);
  putRight(bold, money(quote.total), R, y - 55, 15, INK);

  if (letra) {
    put(bold, "TOTAL CON LETRA", M, y - 9, 7.5, MUTED);
    letraLines.forEach((l, i) => put(italic, l, M, y - 24 - i * 12.5, 9, INK));
  }
  y -= totalsH;

  // Anticipo destacado
  const saldo = Math.max(0, quote.total - quote.anticipo);
  const boxH = 74;
  ensure(boxH + 8);
  y -= 6;
  rect(M, y - boxH, CW, boxH, ACCENT_TINT);
  rect(M, y - boxH, 4, boxH, ACCENT);
  put(bold, "ANTICIPO PARA ARRANCAR · 50%", M + 18, y - 17, 7.5, ACCENT);
  put(bold, money(quote.anticipo), M + 18, y - 40, 20, INK);
  putRight(regular, TEXTO.saldo, R - 14, y - 17, 8.5, MUTED);
  putRight(bold, money(saldo), R - 14, y - 32, 12, INK);
  if (quote.status === "anticipo_pagado") {
    // Ya pagada: el link de cobro solo confundiría a quien la vuelva a abrir.
    put(bold, "Anticipo pagado", M + 18, y - 60, 8.5, ACCENT);
  } else if (payUrl) {
    put(regular, "Paga tu anticipo en línea:", M + 18, y - 60, 8.5, MUTED);
    link(payUrl, payUrl, M + 18 + width(regular, 8.5, "Paga tu anticipo en línea:") + 5, y - 60, 8.5);
  } else {
    put(regular, "Te enviamos el link de pago por WhatsApp junto con esta cotización.", M + 18, y - 60, 8.5, MUTED);
  }
  y -= boxH + 22;

  // ── Por confirmar en la visita ────────────────────────────────────────────
  // Nombre y teléfono del cliente se piden en la app, no en la visita: no salen aquí.
  const faltantes = quitarFaltantes(
    (quote.faltantes ?? []).map((f) => String(f ?? "")),
    { nombre: true, telefono: true }
  ).filter((f) => sanitize(regular, f));
  if (faltantes.length) {
    const textW = CW - 44;
    const wrapped = faltantes.map((f) => wrapText(regular, 9.5, f, textW));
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

  // ── Notas ─────────────────────────────────────────────────────────────────
  const notas = quote.trabajo?.notas?.trim();
  if (notas) {
    const lines = wrapText(regular, 9.5, notas, CW);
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

  // ── Condiciones ───────────────────────────────────────────────────────────
  const LABEL_W = 92;
  const condiciones: [string, string][] = [
    ["Vigencia", `Esta cotización es válida por ${biz.vigenciaDias} días naturales, hasta el ${longDate(expires)}.`],
    ["Forma de pago", biz.condicionesPago],
    ["Garantía", biz.garantia],
    [
      "Precios",
      "Importes en pesos mexicanos (MXN). Los precios de cada concepto son antes de IVA; el total ya incluye el IVA del 16%.",
    ],
  ];
  const wrappedCond = condiciones.map(([, text]) => wrapText(regular, 9, text, CW - LABEL_W));
  // La sección entera se mantiene junta: si no cabe, pasa completa a la página siguiente.
  ensure(20 + wrappedCond.reduce((sum, lines) => sum + lines.length * 12.5 + 7, 0));
  put(bold, "CONDICIONES", M, y, 7.5, MUTED);
  y -= 7;
  rule(y, 0.8, INK);
  y -= 6;
  condiciones.forEach(([label], idx) => {
    const lines = wrappedCond[idx];
    put(bold, label, M, y - 9, 9, INK);
    lines.forEach((l) => {
      put(regular, l, M + LABEL_W, y - 9, 9, INK);
      y -= 12.5;
    });
    y -= 4;
    rule(y + 1, 0.5);
    y -= 3;
  });

  // ── Pie de cada página ────────────────────────────────────────────────────
  const total = pages.length;
  pages.forEach((p, i) => {
    page = p;
    rule(46, 0.6);
    put(regular, `${biz.nombre} · ${quote.folio}`, M, 33, 7.5, MUTED);
    const mid = "Generada con Coti";
    put(bold, mid, W / 2 - width(bold, 7.5, mid) / 2, 33, 7.5, ACCENT);
    putRight(regular, `Página ${i + 1} de ${total}`, R, 33, 7.5, MUTED);
  });

  return doc.save();
}
