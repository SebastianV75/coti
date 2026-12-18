/**
 * Datos de la cotización de muestra de la portada. Son las mismas cuentas que haría Coti
 * con la nota del ejemplo de /nueva: una azotea de 8 × 12 = 96 m², IVA y 50 % de anticipo.
 * El negocio y el cliente son inventados.
 */
export const NEGOCIO = "Azoteas del Valle";
export const FOLIO = "COT-2026-0042";
export const CLIENTE = "Ricardo Ortega";
export const TRABAJO = "Impermeabilización de azotea";

export const NOTA =
  "Es para Ricardo Ortega, en Zapopan. La azotea mide como 8 por 12, tiene grietas y se filtra junto al tinaco.";

export const PARTIDAS = [
  { concepto: "Limpieza de superficie", cantidad: "96 m² × $35", total: 3360 },
  { concepto: "Impermeabilizante acrílico", cantidad: "96 m² × $210", total: 20160 },
  { concepto: "Refuerzo junto al tinaco", cantidad: "1 servicio", total: 1450 },
];

/** Lo que Coti no pudo cotizar con la lista: queda anotado, sin precio. */
export const POR_CONFIRMAR = "Revisar la bajante junto al tinaco";

const SUBTOTAL = PARTIDAS.reduce((s, p) => s + p.total, 0);
export const TOTAL = Math.round(SUBTOTAL * 1.16 * 100) / 100;
export const ANTICIPO = Math.round(TOTAL * 50) / 100;
