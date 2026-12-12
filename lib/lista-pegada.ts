import { categoriaKey } from "./catalog";
import {
  CATALOG_LIMITS,
  CATEGORIA_POR_DEFECTO,
  conceptoInputSchema,
  parseMonto,
  type ConceptoInput,
} from "./catalog-input";

/**
 * Lee una tabla pegada desde Excel o Google Sheets (TSV) o un CSV (coma o punto y coma).
 * Columnas: concepto, unidad, precio y, opcionales, categoría y costo. Si la primera fila
 * trae nombres de columna se usan para ubicar cada dato; si no, va en ese orden.
 * Sin dependencias de Node: corre en el navegador para la vista previa y en el servidor al importar.
 */

export type Separador = "tab" | "coma" | "punto y coma";

export type FilaLista =
  | { fila: number; ok: true; datos: ConceptoInput }
  | { fila: number; ok: false; motivo: string; texto: string };

export type ListaPegada = {
  filas: FilaLista[];
  validas: ConceptoInput[];
  encabezado: boolean;
  separador: Separador;
};

type Campo = "concepto" | "unidad" | "precio" | "categoria" | "costo";

const ORDEN: Campo[] = ["concepto", "unidad", "precio", "categoria", "costo"];

const plano = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Nombre de columna → campo. El costo se revisa antes que el precio ("precio de costo" es costo). */
function campoDeEncabezado(celda: string): Campo | null {
  const t = plano(celda);
  if (!t) return null;
  if (/\bcosto\b|\bcompra\b/.test(t)) return "costo";
  if (/\bprecio\b|\bventa\b|\bimporte\b|\btarifa\b|^p ?u$|\bmonto\b/.test(t)) return "precio";
  if (/\bunidad\b|^u ?m$|^um$|^u$|\bmedida\b/.test(t)) return "unidad";
  if (/\bcategoria\b|\boficio\b|\brubro\b|\btipo\b|\bfamilia\b|\bgrupo\b/.test(t)) return "categoria";
  if (/\bconcepto\b|\bdescripcion\b|\bnombre\b|\bservicio\b|\bproducto\b|\btrabajo\b|\bpartida\b/.test(t)) return "concepto";
  return null;
}

function detectarSeparador(lineas: string[]): Separador {
  if (lineas.some((l) => l.includes("\t"))) return "tab";
  const muestra = lineas.slice(0, 10).join("\n");
  const fuera = muestra.replace(/"[^"]*"/g, "");
  const pc = (fuera.match(/;/g) ?? []).length;
  const c = (fuera.match(/,/g) ?? []).length;
  return pc > 0 && pc >= c / 2 ? "punto y coma" : "coma";
}

/** Separa una línea respetando comillas dobles ("Tubo 1/2"", con coma"). */
function celdas(linea: string, sep: Separador): string[] {
  if (sep === "tab") return linea.split("\t").map((c) => c.trim().replace(/^"(.*)"$/s, "$1").replace(/""/g, '"'));
  const delim = sep === "coma" ? "," : ";";
  const out: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < linea.length; i++) {
    const ch = linea[i];
    if (quoted) {
      if (ch === '"' && linea[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        quoted = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"' && cur.trim() === "") {
      quoted = true;
      cur = "";
    } else if (ch === delim) {
      out.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

export function parseListaPegada(
  texto: string,
  opts: { existentes?: readonly { concepto: string; categoria: string }[] } = {}
): ListaPegada {
  const lineas = (texto ?? "")
    .slice(0, CATALOG_LIMITS.maxTextoImportacion)
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((l, i) => ({ l, n: i + 1 }))
    .filter(({ l }) => l.trim() !== "");
  const separador = detectarSeparador(lineas.map(({ l }) => l));
  const tabla = lineas.map(({ l, n }) => ({ n, c: celdas(l, separador), l }));

  // Encabezado: la primera fila nombra al menos dos columnas conocidas y no trae montos.
  let columnas: Partial<Record<Campo, number>> = {};
  let encabezado = false;
  if (tabla.length) {
    const primera = tabla[0].c;
    const campos = primera.map(campoDeEncabezado);
    const conocidos = campos.filter(Boolean).length;
    const traeMonto = primera.some((c) => /\d/.test(c) && parseMonto(c) !== null);
    if (conocidos >= 2 && !traeMonto && campos.includes("concepto")) {
      encabezado = true;
      campos.forEach((campo, i) => {
        if (campo && columnas[campo] === undefined) columnas[campo] = i;
      });
    }
  }
  if (!encabezado) columnas = Object.fromEntries(ORDEN.map((c, i) => [c, i]));

  const existentes = new Set(
    (opts.existentes ?? []).map((e) => `${categoriaKey(e.categoria)}|${plano(e.concepto)}`)
  );
  const vistos = new Set<string>();
  const filas: FilaLista[] = [];
  const validas: ConceptoInput[] = [];
  const cuerpo = encabezado ? tabla.slice(1) : tabla;

  for (const [i, { n, c, l }] of cuerpo.entries()) {
    const texto = l.trim().slice(0, 200);
    if (i >= CATALOG_LIMITS.maxFilasImportacion) {
      filas.push({ fila: n, ok: false, motivo: `Pasa del máximo de ${CATALOG_LIMITS.maxFilasImportacion} filas por importación.`, texto });
      continue;
    }
    const get = (campo: Campo) => {
      const idx = columnas[campo];
      return idx === undefined ? "" : (c[idx] ?? "").trim();
    };
    const crudo = {
      concepto: get("concepto"),
      unidad: get("unidad"),
      precio: get("precio"),
      categoria: get("categoria") || CATEGORIA_POR_DEFECTO,
      costo: get("costo") || undefined,
    };
    if (!crudo.precio) {
      filas.push({ fila: n, ok: false, motivo: crudo.concepto ? "Falta el precio." : "Faltan columnas: concepto, unidad y precio.", texto });
      continue;
    }
    const r = conceptoInputSchema.safeParse(crudo);
    if (!r.success) {
      filas.push({ fila: n, ok: false, motivo: r.error.issues[0]?.message ?? "Fila inválida.", texto });
      continue;
    }
    const clave = `${categoriaKey(r.data.categoria)}|${plano(r.data.concepto)}`;
    if (existentes.has(clave)) {
      filas.push({ fila: n, ok: false, motivo: `Ya está en tu lista: «${r.data.concepto}» en ${r.data.categoria}.`, texto });
      continue;
    }
    if (vistos.has(clave)) {
      filas.push({ fila: n, ok: false, motivo: "Repetido: ya viene más arriba en lo que pegaste.", texto });
      continue;
    }
    vistos.add(clave);
    filas.push({ fila: n, ok: true, datos: r.data });
    validas.push(r.data);
  }

  return { filas, validas, encabezado, separador };
}
