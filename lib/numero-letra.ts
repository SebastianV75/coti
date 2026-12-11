const UNIDADES = [
  "cero", "uno", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve",
  "diez", "once", "doce", "trece", "catorce", "quince", "dieciséis", "diecisiete", "dieciocho", "diecinueve",
  "veinte", "veintiuno", "veintidós", "veintitrés", "veinticuatro", "veinticinco", "veintiséis", "veintisiete", "veintiocho", "veintinueve",
];
const DECENAS = ["", "", "", "treinta", "cuarenta", "cincuenta", "sesenta", "setenta", "ochenta", "noventa"];
const CENTENAS = [
  "", "ciento", "doscientos", "trescientos", "cuatrocientos", "quinientos",
  "seiscientos", "setecientos", "ochocientos", "novecientos",
];

/** "uno" al final de un grupo se vuelve "un" ante "mil", "millones" o "pesos". */
function apocope(words: string): string {
  if (words.endsWith("veintiuno")) return words.slice(0, -9) + "veintiún";
  if (words.endsWith("uno")) return words.slice(0, -3) + "un";
  return words;
}

function below1000(n: number): string {
  if (n === 0) return "";
  if (n === 100) return "cien";
  const c = Math.floor(n / 100);
  const r = n % 100;
  const parts: string[] = [];
  if (c) parts.push(CENTENAS[c]);
  if (r) {
    if (r < 30) parts.push(UNIDADES[r]);
    else {
      const d = Math.floor(r / 10);
      const u = r % 10;
      parts.push(u ? `${DECENAS[d]} y ${UNIDADES[u]}` : DECENAS[d]);
    }
  }
  return parts.join(" ");
}

function below1e6(n: number): string {
  const miles = Math.floor(n / 1000);
  const resto = n % 1000;
  const parts: string[] = [];
  if (miles === 1) parts.push("mil");
  else if (miles > 1) parts.push(`${apocope(below1000(miles))} mil`);
  if (resto) parts.push(below1000(resto));
  return parts.join(" ");
}

/** Entero de 0 a 999 999 999 999 en palabras, sin apócope final. */
export function enteroEnLetra(n: number): string {
  if (n === 0) return "cero";
  const millones = Math.floor(n / 1e6);
  const resto = n % 1e6;
  const parts: string[] = [];
  if (millones === 1) parts.push("un millón");
  else if (millones > 1) parts.push(`${apocope(below1e6(millones))} millones`);
  if (resto) parts.push(below1e6(resto));
  return parts.join(" ");
}

/** "Dieciocho mil quinientos sesenta pesos 50/100 M.N." */
export function totalConLetra(monto: number): string {
  if (!Number.isFinite(monto)) return "";
  const negativo = monto < 0;
  const centavosTotales = Math.round(Math.abs(monto) * 100);
  const pesos = Math.floor(centavosTotales / 100);
  const centavos = String(centavosTotales % 100).padStart(2, "0");
  if (pesos > 999_999_999_999) return "";

  let palabras = apocope(enteroEnLetra(pesos));
  // "un millón de pesos", "dos millones de pesos": se agrega "de" cuando no sobran miles ni unidades.
  const deMillones = pesos >= 1e6 && pesos % 1e6 === 0;
  const moneda = pesos === 1 ? "peso" : deMillones ? "de pesos" : "pesos";
  if (negativo && pesos > 0) palabras = `menos ${palabras}`;
  const texto = `${palabras} ${moneda} ${centavos}/100 M.N.`;
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}
