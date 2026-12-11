export type QuoteStatus =
  | "borrador"
  | "enviada"
  | "aceptada"
  | "anticipo_pagado"
  | "perdida";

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
};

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
  transcripcion: string;
  mensaje: string;
  steps: AgentStep[];
  /** Datos dudosos y conceptos fuera del catálogo que hay que confirmar en la visita. */
  faltantes?: string[];
  followUpAt: string;
  pagadoAt?: string;
  fotos: number;
  origen: "agente" | "manual";
};

export type PriceEntry = {
  /** Clave estable del concepto; la IA elige conceptos por esta clave, nunca por texto libre. */
  id: string;
  concepto: string;
  unidad: string;
  precio: number;
  oficio: string;
};

export type JobDraft = {
  cliente: { nombre: string; telefono: string; direccion: string };
  trabajo: { oficio: string; descripcion: string; areaM2: number | null; notas: string; cuando: string };
  items: LineItem[];
};

export const STATUS_LABEL: Record<QuoteStatus, string> = {
  borrador: "Borrador",
  enviada: "Enviada",
  aceptada: "Aceptada",
  anticipo_pagado: "Anticipo pagado",
  perdida: "Perdida",
};
