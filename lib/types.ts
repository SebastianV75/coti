/** Estados de una cotización: la única lista; lib/schemas.ts valida contra ella. */
export const STATUSES = ["draft", "sent", "accepted", "deposit_paid", "lost"] as const;

export type QuoteStatus = (typeof STATUSES)[number];

export type StepStatus = "ok" | "warn" | "error";

export type AgentStep = {
  id: string;
  tool: string;
  label: string;
  detail: string;
  /** Duración medida en milisegundos (puede tener decimales). */
  ms: number;
  /** Herramienta en cuya llamada ya se hizo este paso; su tiempo va incluido ahí. */
  sharedWith?: string;
  status: StepStatus;
};

export type LineItem = {
  description: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  total: number;
  /** Cómo se obtuvo la cantidad, por ejemplo "8 × 12 = 96 m²". Solo informa: no cambia montos. */
  calculation?: string;
  /** De dónde salió la cantidad: lo dicho en la nota, lo medido en la foto o una estimación. */
  source?: "note" | "photo" | "estimate";
  /** Conversión de unidad aplicada a lo que dijo la nota, por ejemplo "350 cm → 3.5 ml". */
  conversion?: string;
  /**
   * Copia del costo del concepto al momento de cotizar. Solo para el dueño (ganancia estimada):
   * nunca sale en el PDF, el WhatsApp ni la página de pago del cliente.
   */
  unitCost?: number;
};

/** De dónde sale el anticipo: un porcentaje del total o un monto fijo en pesos. */
export type DepositRule = { type: "percent" | "amount"; value: number };

/** Lo que el negocio le promete al cliente en una cotización. */
export type Terms = { validityDays: number; paymentTerms: string; warranty: string };

export type Quote = {
  id: string;
  folio: string;
  createdAt: string;
  status: QuoteStatus;
  client: {
    name: string;
    phone: string;
    address: string;
  };
  job: {
    trade: string;
    description: string;
    areaM2: number | null;
    notes: string;
    timing: string;
  };
  items: LineItem[];
  subtotal: number;
  iva: number;
  total: number;
  deposit: number;
  depositRule: DepositRule;
  /**
   * Copia de las condiciones de Mi negocio al mandarla o aceptarla: cambiarlas después no toca lo
   * que ya vio el cliente. Falta en los borradores, que usan las vigentes (ver lib/business.ts).
   */
  terms?: Terms;
  transcript: string;
  message: string;
  steps: AgentStep[];
  /** Datos dudosos y conceptos fuera del catálogo que hay que confirmar en la visita. */
  missing?: string[];
  /** Día en que toca dar seguimiento (3 días después de enviada; 2 después de aceptada). */
  followUpAt: string;
  /** Cuándo se mandó al cliente. Falta en cotizaciones anteriores: se usa `createdAt`. */
  sentAt?: string;
  /** Cuándo se aceptó, y si la aceptó el cliente desde su link. */
  acceptedAt?: string;
  acceptedByClient?: boolean;
  paidAt?: string;
  photos: number;
  origin: "agent" | "manual";
};

export type PriceEntry = {
  /** Clave estable del concepto; la IA elige conceptos por esta clave, nunca por texto libre. */
  id: string;
  concept: string;
  unit: string;
  /** Precio de venta por unidad, sin IVA. */
  price: number;
  /** Categoría libre que escribe el negocio ("Climas", "Carpintería"…). */
  category: string;
  /** Lo que le cuesta al negocio cada unidad. Opcional; solo lo ve el dueño. */
  cost?: number;
};

export const STATUS_LABEL: Record<QuoteStatus, string> = {
  draft: "Borrador",
  sent: "Enviada",
  accepted: "Aceptada",
  deposit_paid: "Anticipo pagado",
  lost: "Perdida",
};

/** A dónde vuelve una cotización perdida al reabrirla: enviada si ya se mandó, si no borrador. */
export const statusOnReopen = (q: Pick<Quote, "sentAt">): QuoteStatus => (q.sentAt ? "sent" : "draft");
