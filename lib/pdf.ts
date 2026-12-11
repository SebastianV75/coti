import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import type { Quote } from "./types";
import { OFICIO_LABEL } from "./catalog";

const INK = rgb(0.09, 0.09, 0.08);
const MUTED = rgb(0.42, 0.41, 0.38);
const ACCENT = rgb(0.78, 0.31, 0.16);
const LINE = rgb(0.87, 0.85, 0.8);

function money(n: number): string {
  return new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
    minimumFractionDigits: 2,
  }).format(n);
}

function date(iso: string): string {
  return new Intl.DateTimeFormat("es-MX", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(iso));
}

/**
 * Helvetica solo codifica WinAnsi: un emoji o un salto de línea hace que pdf-lib
 * lance y se caiga todo el PDF. Se cambia lo que no cabe por "?" o por un espacio.
 */
function sanitize(font: PDFFont, value: string): string {
  return Array.from(value.replace(/[\r\n\t]+/g, " "))
    .map((ch) => {
      try {
        font.encodeText(ch);
        return ch;
      } catch {
        return "?";
      }
    })
    .join("");
}

function text(
  page: PDFPage,
  font: PDFFont,
  value: string,
  x: number,
  y: number,
  size = 10,
  color = INK
) {
  page.drawText(sanitize(font, value), { x, y, size, font, color });
}

function wrap(value: string, max: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const w of value.split(/\s+/).filter(Boolean)) {
    if (line && (line + " " + w).length > max) {
      lines.push(line);
      line = "";
    }
    line = line ? `${line} ${w}` : w;
  }
  if (line) lines.push(line);
  return lines;
}

// Las fuentes estándar del PDF solo traen WinAnsi: cambia lo que no puedan dibujar.
function printable(font: PDFFont, value: string): string {
  const set = new Set(font.getCharacterSet());
  return Array.from(value)
    .map((ch) => (set.has(ch.codePointAt(0)!) ? ch : "?"))
    .join("");
}

export async function buildQuotePdf(quote: Quote): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595.28, 841.89]);
  const { width, height } = page.getSize();

  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  const M = 48;
  let y = height - 64;

  // Barra de acento
  page.drawRectangle({ x: 0, y: height - 8, width, height: 8, color: ACCENT });

  // Marca
  text(page, bold, "coti", M, y, 28, INK);
  text(page, regular, "cotizaciones que se cobran solas", M, y - 14, 8.5, MUTED);

  text(page, bold, "COTIZACIÓN", width - M - 92, y + 2, 12, INK);
  text(page, regular, quote.folio, width - M - 92, y - 12, 10, MUTED);

  y -= 46;
  page.drawLine({ start: { x: M, y }, end: { x: width - M, y }, thickness: 1, color: LINE });

  // Cliente / trabajo
  y -= 24;
  text(page, bold, "PARA", M, y, 8, MUTED);
  text(page, bold, "TRABAJO", width / 2 + 10, y, 8, MUTED);

  y -= 16;
  text(page, bold, quote.cliente.nombre || "Cliente", M, y, 11.5, INK);
  text(page, bold, OFICIO_LABEL[quote.trabajo.oficio] || quote.trabajo.oficio, width / 2 + 10, y, 11.5, INK);

  y -= 14;
  const dir = quote.cliente.direccion || "Sin dirección";
  text(page, regular, dir.length > 46 ? dir.slice(0, 44) + "…" : dir, M, y, 9, MUTED);

  const cuando = quote.trabajo.cuando || "Por definir";
  text(page, regular, `Inicio: ${cuando}`, width / 2 + 10, y, 9, MUTED);

  y -= 12;
  text(page, regular, quote.cliente.telefono ? `Tel. ${quote.cliente.telefono}` : "", M, y, 9, MUTED);
  text(
    page,
    regular,
    `Emitida: ${date(quote.createdAt)}`,
    width / 2 + 10,
    y,
    9,
    MUTED
  );

  // Descripción
  y -= 30;
  text(page, bold, "DESCRIPCIÓN", M, y, 8, MUTED);
  y -= 15;
  const desc = quote.trabajo.descripcion || "Trabajo descrito con el cliente";
  text(page, regular, desc.length > 92 ? desc.slice(0, 90) + "…" : desc, M, y, 10, INK);

  // Tabla
  y -= 30;
  const colQty = width - M - 190;
  const colUnit = width - M - 130;
  const colTotal = width - M - 70;

  page.drawRectangle({ x: M, y: y - 6, width: width - M * 2, height: 22, color: rgb(0.96, 0.94, 0.9) });
  text(page, bold, "CONCEPTO", M + 8, y, 8, MUTED);
  text(page, bold, "CANT.", colQty, y, 8, MUTED);
  text(page, bold, "P. UNIT.", colUnit, y, 8, MUTED);
  text(page, bold, "TOTAL", colTotal, y, 8, MUTED);

  y -= 24;
  for (const item of quote.items) {
    const label =
      item.descripcion.length > 52 ? item.descripcion.slice(0, 50) + "…" : item.descripcion;
    text(page, regular, label, M + 8, y, 9.5, INK);
    text(page, regular, `${item.cantidad} ${item.unidad}`, colQty, y, 9.5, MUTED);
    text(page, regular, money(item.precioUnitario), colUnit, y, 9.5, MUTED);
    text(page, bold, money(item.total), colTotal, y, 9.5, INK);
    y -= 19;
    page.drawLine({ start: { x: M, y: y + 6 }, end: { x: width - M, y: y + 6 }, thickness: 0.5, color: LINE });
  }

  // Totales
  y -= 10;
  const tx = width - M - 170;
  const rows: [string, string, boolean][] = [
    ["Subtotal", money(quote.subtotal), false],
    ["IVA 16%", money(quote.iva), false],
    ["Total", money(quote.total), true],
  ];
  for (const [label, value, strong] of rows) {
    text(page, strong ? bold : regular, label, tx, y, strong ? 11 : 9.5, strong ? INK : MUTED);
    text(page, strong ? bold : regular, value, width - M - 60, y, strong ? 11 : 9.5, strong ? INK : MUTED);
    y -= strong ? 22 : 16;
  }

  // Anticipo
  y -= 6;
  const boxH = 46;
  page.drawRectangle({
    x: M,
    y: y - boxH,
    width: width - M * 2,
    height: boxH,
    color: rgb(0.96, 0.94, 0.9),
  });
  text(page, bold, "PARA ARRANCAR", M + 12, y - 16, 8, MUTED);
  text(page, bold, `Anticipo del 50%: ${money(quote.anticipo)}`, M + 12, y - 34, 12, INK);
  text(
    page,
    regular,
    "El resto se paga contra entrega.",
    width - M - 170,
    y - 30,
    8.5,
    MUTED
  );

  y -= boxH + 26;

  // Por confirmar en la visita
  const faltantes = quote.faltantes ?? [];
  if (faltantes.length) {
    text(page, bold, "POR CONFIRMAR EN LA VISITA", M, y, 8, MUTED);
    y -= 14;
    for (const f of faltantes) {
      wrap(printable(regular, f), 86).forEach((line, i) => {
        if (y < 96) return;
        text(page, regular, i === 0 ? `•  ${line}` : `   ${line}`, M, y, 9, INK);
        y -= 13;
      });
    }
    y -= 13;
  }

  // Notas
  if (quote.trabajo.notas) {
    text(page, bold, "NOTAS", M, y, 8, MUTED);
    y -= 14;
    const notas = quote.trabajo.notas;
    const words = notas.split(" ");
    let line = "";
    for (const w of words) {
      if ((line + w).length > 82) {
        text(page, regular, line, M, y, 9, MUTED);
        y -= 13;
        line = "";
      }
      line += w + " ";
    }
    if (line.trim()) text(page, regular, line.trim(), M, y, 9, MUTED);
  }

  // Footer
  text(
    page,
    regular,
    "Cotización válida por 15 días naturales. Precios en pesos mexicanos.",
    M,
    64,
    8,
    MUTED
  );
  text(page, bold, "coti.mx", width - M - 40, 64, 9, ACCENT);

  return doc.save();
}
