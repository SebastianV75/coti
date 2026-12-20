const UNITS = [
  "cero", "uno", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve",
  "diez", "once", "doce", "trece", "catorce", "quince", "dieciséis", "diecisiete", "dieciocho", "diecinueve",
  "veinte", "veintiuno", "veintidós", "veintitrés", "veinticuatro", "veinticinco", "veintiséis", "veintisiete", "veintiocho", "veintinueve",
];
const TENS = ["", "", "", "treinta", "cuarenta", "cincuenta", "sesenta", "setenta", "ochenta", "noventa"];
const HUNDREDS = [
  "", "ciento", "doscientos", "trescientos", "cuatrocientos", "quinientos",
  "seiscientos", "setecientos", "ochocientos", "novecientos",
];

/** "uno" at the end of a group becomes "un" before "mil", "millones" or "pesos". */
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
  if (c) parts.push(HUNDREDS[c]);
  if (r) {
    if (r < 30) parts.push(UNITS[r]);
    else {
      const d = Math.floor(r / 10);
      const u = r % 10;
      parts.push(u ? `${TENS[d]} y ${UNITS[u]}` : TENS[d]);
    }
  }
  return parts.join(" ");
}

function below1e6(n: number): string {
  const thousands = Math.floor(n / 1000);
  const rest = n % 1000;
  const parts: string[] = [];
  if (thousands === 1) parts.push("mil");
  else if (thousands > 1) parts.push(`${apocope(below1000(thousands))} mil`);
  if (rest) parts.push(below1000(rest));
  return parts.join(" ");
}

/** Integer from 0 to 999 999 999 999 in words, without the final apocope. */
export function integerToWords(n: number): string {
  if (n === 0) return "cero";
  const millions = Math.floor(n / 1e6);
  const rest = n % 1e6;
  const parts: string[] = [];
  if (millions === 1) parts.push("un millón");
  else if (millions > 1) parts.push(`${apocope(below1e6(millions))} millones`);
  if (rest) parts.push(below1e6(rest));
  return parts.join(" ");
}

/** "Dieciocho mil quinientos sesenta pesos 50/100 M.N." */
export function totalInWords(amount: number): string {
  if (!Number.isFinite(amount)) return "";
  const negative = amount < 0;
  const totalCents = Math.round(Math.abs(amount) * 100);
  const pesos = Math.floor(totalCents / 100);
  const cents = String(totalCents % 100).padStart(2, "0");
  if (pesos > 999_999_999_999) return "";

  let words = apocope(integerToWords(pesos));
  // "un millón de pesos", "dos millones de pesos": "de" is added when no thousands or units are left over.
  const ofMillions = pesos >= 1e6 && pesos % 1e6 === 0;
  const currency = pesos === 1 ? "peso" : ofMillions ? "de pesos" : "pesos";
  if (negative && pesos > 0) words = `menos ${words}`;
  const text = `${words} ${currency} ${cents}/100 M.N.`;
  return text.charAt(0).toUpperCase() + text.slice(1);
}
