/** Estados de una cotización: la única lista; lib/schemas.ts valida contra ella. */
export const STATUSES = ["borrador", "enviada", "aceptada", "anticipo_pagado", "perdida"] as const;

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
  descripcion: string;
  cantidad: number;
  unidad: string;
  precioUnitario: number;
  total: number;
  /** Cómo se obtuvo la cantidad, por ejemplo "8 × 12 = 96 m²". Solo informa: no cambia montos. */
  calculo?: string;
  /** De dónde salió la cantidad: lo dicho en la nota, lo medido en la foto o una estimación. */
  fuente?: "nota" | "foto" | "estimado";
  /** Conversión de unidad aplicada a lo que dijo la nota, por ejemplo "350 cm → 3.5 ml". */
  conversion?: string;
  /**
   * Copia del costo del concepto al momento de cotizar. Solo para el dueño (ganancia estimada):
   * nunca sale en el PDF, el WhatsApp ni la página de pago del cliente.
   */
  costoUnitario?: number;
};

/** De dónde sale el anticipo: un porcentaje del total o un monto fijo en pesos. */
export type AnticipoRegla = { tipo: "porcentaje" | "monto"; valor: number };

/** Lo que el negocio le promete al cliente en una cotización. */
export type Condiciones = { vigenciaDias: number; condicionesPago: string; garantia: string };

export type Quote = {
  id: string;
  folio: string;
  createdAt: string;
  status: QuoteStatus;
  cliente: {
    nombre: string;
    telefono: string;
    direccion: string;
  };
  trabajo: {
    oficio: string;
    descripcion: string;
    areaM2: number | null;
    notas: string;
    cuando: string;
  };
  items: LineItem[];
  subtotal: number;
  iva: number;
  total: number;
  anticipo: number;
  anticipoRegla: AnticipoRegla;
  /**
   * Copia de las condiciones de Mi negocio al mandarla o aceptarla: cambiarlas después no toca lo
   * que ya vio el cliente. Falta en los borradores, que usan las vigentes (ver lib/business.ts).
   */
  condiciones?: Condiciones;
  transcripcion: string;
  mensaje: string;
  steps: AgentStep[];
  /** Datos dudosos y conceptos fuera del catálogo que hay que confirmar en la visita. */
  faltantes?: string[];
  /** Día en que toca dar seguimiento (3 días después de enviada; 2 después de aceptada). */
  followUpAt: string;
  /** Cuándo se mandó al cliente. Falta en cotizaciones anteriores: se usa `createdAt`. */
  enviadaAt?: string;
  /** Cuándo se aceptó, y si la aceptó el cliente desde su link. */
  aceptadaAt?: string;
  aceptadaPorCliente?: boolean;
  pagadoAt?: string;
  fotos: number;
  origen: "agente" | "manual";
};

export type PriceEntry = {
  /** Clave estable del concepto; la IA elige conceptos por esta clave, nunca por texto libre. */
  id: string;
  concepto: string;
  unidad: string;
  /** Precio de venta por unidad, sin IVA. */
  precio: number;
  /** Categoría libre que escribe el negocio ("Climas", "Carpintería"…). */
  categoria: string;
  /** Lo que le cuesta al negocio cada unidad. Opcional; solo lo ve el dueño. */
  costo?: number;
};

export const STATUS_LABEL: Record<QuoteStatus, string> = {
  borrador: "Borrador",
  enviada: "Enviada",
  aceptada: "Aceptada",
  anticipo_pagado: "Anticipo pagado",
  perdida: "Perdida",
};

/** A dónde vuelve una cotización perdida al reabrirla: enviada si ya se mandó, si no borrador. */
export const estadoAlReabrir = (q: Pick<Quote, "enviadaAt">): QuoteStatus => (q.enviadaAt ? "enviada" : "borrador");
