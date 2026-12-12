import type { LineItem, Quote, QuoteStatus } from "../lib/types";

const round2 = (n: number) => Math.round(n * 100) / 100;

function item(descripcion: string, cantidad: number, unidad: string, precioUnitario: number): LineItem {
  return { descripcion, cantidad, unidad, precioUnitario, total: round2(cantidad * precioUnitario) };
}

function quote(
  id: string,
  folio: string,
  status: QuoteStatus,
  cliente: Quote["cliente"],
  oficio: string,
  descripcion: string,
  items: LineItem[],
  diasAtras: number,
  over: Partial<Quote> = {}
): Quote {
  const subtotal = round2(items.reduce((s, i) => s + i.total, 0));
  const iva = round2(subtotal * 0.16);
  const total = round2(subtotal + iva);
  const createdAt = new Date(Date.now() - diasAtras * 86_400_000).toISOString();
  return {
    id,
    folio,
    createdAt,
    status,
    cliente,
    trabajo: { oficio, descripcion, areaM2: null, notas: `Notas de ${id}.`, cuando: "Esta semana" },
    items,
    subtotal,
    iva,
    total,
    anticipo: round2(total * 0.5),
    transcripcion: `Transcripción de ${id}.`,
    mensaje: `Hola ${cliente.nombre.split(" ")[0]}, te comparto la cotización.`,
    steps: [],
    followUpAt: new Date(Date.now() + 2 * 86_400_000).toISOString(),
    ...(status === "anticipo_pagado" ? { pagadoAt: createdAt } : {}),
    fotos: 1,
    origen: "agente",
    ...over,
  };
}

const dias = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();

/** Datos conocidos: un registro por estado, con teléfonos de 10 y 13 dígitos. */
export const SEED: Quote[] = [
  quote(
    "e2e-pagada",
    "COT-2026-0101",
    "anticipo_pagado",
    { nombre: "Laura Mendoza", telefono: "5213318425590", direccion: "Av. Guadalupe 1420, Chapalita" },
    "impermeabilizacion",
    "Impermeabilización de azotea de 78 m²",
    [item("Limpieza y preparación de superficie", 78, "m²", 35), item("Impermeabilizante acrílico 5 años (3 capas)", 78, "m²", 210)],
    20
  ),
  quote(
    "e2e-enviada",
    "COT-2026-0102",
    "enviada",
    { nombre: "Roberto Salas", telefono: "5213316772210", direccion: "Calle Volcán Vesubio 88" },
    "pintura",
    "Pintura de casa completa por dentro",
    [
      { ...item("Resane y plastecido de muros", 48, "m²", 120), fuente: "estimado" },
      { ...item("Pintura vinílica interior (2 manos)", 210, "m²", 95), calculo: "14 × 15 = 210 m²", fuente: "foto" },
    ],
    10,
    // Enviada hace 4 días y con el seguimiento ya vencido: sale en "Seguimiento de hoy".
    { enviadaAt: dias(-4), followUpAt: dias(-1) }
  ),
  quote(
    "e2e-aceptada",
    "COT-2026-0103",
    "aceptada",
    { nombre: "Casa Ferretera del Sur", telefono: "5213330109988", direccion: "Av. Colón 640, Centro" },
    "electricidad",
    "Cambio de centro de carga y 6 contactos",
    [item("Cambio de centro de carga", 1, "servicio", 2800), item("Salida nueva de contacto", 6, "punto", 780)],
    8,
    // Aceptada y sin anticipo, con el seguimiento de hoy.
    { enviadaAt: dias(-7), followUpAt: dias(0) }
  ),
  quote(
    "e2e-perdida",
    "COT-2026-0104",
    "perdida",
    { nombre: "Ana Karen Ríos", telefono: "5213315550012", direccion: "Paseo de los Virreyes 231" },
    "plomeria",
    "Reparación de fuga en baño principal",
    [item("Visita y diagnóstico", 1, "servicio", 450), item("Reparación de fuga en muro", 1, "servicio", 1650)],
    3
  ),
  quote(
    "e2e-borrador",
    "COT-2026-0105",
    "borrador",
    // Teléfono de 10 dígitos: el link de WhatsApp debe anteponer el 52.
    { nombre: "Mario Pérez", telefono: "33 1234 5678", direccion: "Calle Hidalgo 12, Zapopan" },
    "albanileria",
    "Muro de block de 12 cm en patio",
    [item("Muro de block (12 cm)", 10, "m²", 620)],
    1
  ),
  quote(
    // Id "seed-*": cotización de ejemplo protegida, como las que ve el jurado en la demo.
    "seed-e2e-ejemplo",
    "COT-2026-0106",
    "aceptada",
    { nombre: "Ejemplo Demo", telefono: "5213312340000", direccion: "Av. Vallarta 3000" },
    "pintura",
    "Pintura de fachada",
    [item("Pintura vinílica interior (2 manos)", 40, "m²", 95)],
    2,
    { enviadaAt: dias(-2) }
  ),
];
