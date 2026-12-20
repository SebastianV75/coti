export function folioOf(number: number, date = new Date()): string {
  return `COT-${date.getFullYear()}-${String(number).padStart(4, "0")}`;
}
