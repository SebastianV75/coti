/**
 * Data of the sample quote on the landing page. They are the same calculations Coti would make
 * with the example note in /nueva: a rooftop of 8 × 12 = 96 m², IVA and 50 % deposit.
 * The business and the client are made up.
 */
export const BUSINESS = "Azoteas del Valle";
export const FOLIO = "COT-2026-0042";
export const CLIENT = "Ricardo Ortega";
export const JOB = "Impermeabilización de azotea";

export const NOTE =
  "Es para Ricardo Ortega, en Zapopan. La azotea mide como 8 por 12, tiene grietas y se filtra junto al tinaco.";

export const LINE_ITEMS = [
  { concept: "Limpieza de superficie", quantity: "96 m² × $35", total: 3360 },
  { concept: "Impermeabilizante acrílico", quantity: "96 m² × $210", total: 20160 },
  { concept: "Refuerzo junto al tinaco", quantity: "1 servicio", total: 1450 },
];

/** What Coti could not quote with the list: it is noted, without a price. */
export const TO_CONFIRM = "Revisar la bajante junto al tinaco";

const SUBTOTAL = LINE_ITEMS.reduce((s, p) => s + p.total, 0);
export const TOTAL = Math.round(SUBTOTAL * 1.16 * 100) / 100;
export const DEPOSIT = Math.round(TOTAL * 50) / 100;
