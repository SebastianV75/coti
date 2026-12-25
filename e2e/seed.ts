import type { LineItem, Quote, QuoteStatus } from "../lib/types";

const round2 = (n: number) => Math.round(n * 100) / 100;

function item(description: string, quantity: number, unit: string, unitPrice: number): LineItem {
  return { description, quantity, unit, unitPrice, total: round2(quantity * unitPrice) };
}

function quote(
  id: string,
  folio: string,
  status: QuoteStatus,
  client: Quote["client"],
  trade: string,
  description: string,
  items: LineItem[],
  daysAgo: number,
  over: Partial<Quote> = {}
): Quote {
  const subtotal = round2(items.reduce((s, i) => s + i.total, 0));
  const iva = round2(subtotal * 0.16);
  const total = round2(subtotal + iva);
  const createdAt = new Date(Date.now() - daysAgo * 86_400_000).toISOString();
  return {
    id,
    folio,
    createdAt,
    status,
    client,
    job: { trade, description, areaM2: null, notes: `Notas de ${id}.`, timing: "Esta semana" },
    items,
    subtotal,
    iva,
    total,
    extrasTotal: 0,
    deposit: round2(total * 0.5),
    depositRule: { type: "percent", value: 50 },
    transcript: `Transcripción de ${id}.`,
    message: `Hola ${client.name.split(" ")[0]}, le comparto la cotización.`,
    steps: [],
    followUpAt: new Date(Date.now() + 2 * 86_400_000).toISOString(),
    ...(status === "deposit_paid" ? { paidAt: createdAt } : {}),
    photos: 1,
    origin: "agent",
    ...over,
  };
}

// Quote ids are the table's global primary key, so each worker (its own business) gets its own ids.
// The suffix comes from the worker process; the process that only lists the tests uses 0.
const W = process.env.TEST_WORKER_INDEX ?? "0";
export const ID = {
  pagada: `e2e${W}-pagada`,
  enviada: `e2e${W}-enviada`,
  aceptada: `e2e${W}-aceptada`,
  perdida: `e2e${W}-perdida`,
  borrador: `e2e${W}-borrador`,
};

const days = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();

/** Known data: one record per status, with phones of 10 and 13 digits. */
export const SEED: Quote[] = [
  quote(
    ID.pagada,
    "COT-2026-0101",
    "deposit_paid",
    { name: "Laura Mendoza", phone: "5213318425590", address: "Av. Guadalupe 1420, Chapalita" },
    "impermeabilizacion",
    "Impermeabilización de azotea de 78 m²",
    [item("Limpieza y preparación de superficie", 78, "m²", 35), item("Impermeabilizante acrílico 5 años (3 capas)", 78, "m²", 210)],
    20
  ),
  quote(
    ID.enviada,
    "COT-2026-0102",
    "sent",
    { name: "Roberto Salas", phone: "5213316772210", address: "Calle Volcán Vesubio 88" },
    "pintura",
    "Pintura de casa completa por dentro",
    [
      { ...item("Resane y plastecido de muros", 48, "m²", 120), source: "estimate" },
      { ...item("Pintura vinílica interior (2 manos)", 210, "m²", 95), calculation: "14 × 15 = 210 m²", source: "photo" },
    ],
    10,
    // Sent 4 days ago and with follow-up already overdue: it shows up in "Seguimiento de hoy".
    { sentAt: days(-4), followUpAt: days(-1) }
  ),
  quote(
    ID.aceptada,
    "COT-2026-0103",
    "accepted",
    { name: "Casa Ferretera del Sur", phone: "5213330109988", address: "Av. Colón 640, Centro" },
    "electricidad",
    "Cambio de centro de carga y 6 contactos",
    [item("Cambio de centro de carga", 1, "servicio", 2800), item("Salida nueva de contacto", 6, "punto", 780)],
    8,
    // Accepted and without deposit, with follow-up due today.
    { sentAt: days(-7), followUpAt: days(0) }
  ),
  quote(
    ID.perdida,
    "COT-2026-0104",
    "lost",
    { name: "Ana Karen Ríos", phone: "5213315550012", address: "Paseo de los Virreyes 231" },
    "plomeria",
    "Reparación de fuga en baño principal",
    [item("Visita y diagnóstico", 1, "servicio", 450), item("Reparación de fuga en muro", 1, "servicio", 1650)],
    3
  ),
  quote(
    ID.borrador,
    "COT-2026-0105",
    "draft",
    // 10-digit phone: the WhatsApp link must prepend 52.
    { name: "Mario Pérez", phone: "33 1234 5678", address: "Calle Hidalgo 12, Zapopan" },
    "albanileria",
    "Muro de block de 12 cm en patio",
    [item("Muro de block (12 cm)", 10, "m²", 620)],
    1
  ),
];

/** A route as a test title: titles must be the same in every process, so the worker number is left out. */
export const label = (route: string) => route.replace(/e2e\d+-/, "");
