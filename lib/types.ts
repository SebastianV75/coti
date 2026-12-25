/** Statuses of a quote: the only list; lib/schemas.ts validates against it. */
export const STATUSES = ["draft", "sent", "accepted", "deposit_paid", "finished", "closed", "lost"] as const;

export type QuoteStatus = (typeof STATUSES)[number];

export type StepStatus = "ok" | "warn" | "error";

export type AgentStep = {
  id: string;
  tool: string;
  label: string;
  detail: string;
  /** Duration measured in milliseconds (may have decimals). */
  ms: number;
  /** Tool in whose call this step was already done; its time is included there. */
  sharedWith?: string;
  /** Demo mode: the audio was not listened to, `detail` is an example. */
  sample?: true;
  status: StepStatus;
};

/** What the agent reports while it works: what it is `doing`, only for what takes time, and each step it has `done`. */
export type AgentProgress = { doing: "listen" | "look" } | { done: AgentStep };

export type LineItem = {
  description: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  total: number;
  /** How the quantity was obtained, for example "8 × 12 = 96 m²". It only informs: it does not change amounts. */
  calculation?: string;
  /** Where the quantity came from: what was said in the note, what was measured in the photo or an estimate. */
  source?: "note" | "photo" | "estimate";
  /** Unit conversion applied to what the note said, for example "350 cm → 3.5 ml". */
  conversion?: string;
  /**
   * Copy of the concept's cost at the time of quoting. Owner only (estimated profit):
   * it never appears in the PDF, the WhatsApp message or the client's payment page.
   */
  unitCost?: number;
};

/**
 * What the owner took off the price, negotiating. `percent` of the line items; `amount`, pesos less in what the client
 * pays; `total`, the figure the client ends up paying. The last two include IVA.
 */
export type DiscountRule = { type: "percent" | "amount" | "total"; value: number };

/** Where the deposit comes from: a percentage of the total or a fixed amount in pesos. */
export type DepositRule = { type: "percent" | "amount"; value: number };

/** What the business promises the client in a quote. */
export type Terms = { validityDays: number; paymentTerms: string; warranty: string };

/** The client's visits to their link. `count` is 0 and there are no dates until they open it. */
export type QuoteViews = { count: number; firstAt?: string; lastAt?: string };

/**
 * A status change, with where it came from, or a change of the start date. `undo`: the owner corrected a step.
 * `extraCancelled`: it closed because cancelling an extra left nothing to pay.
 */
export type QuoteEvent =
  | { at: string; status: QuoteStatus; from?: QuoteStatus; undo?: true; byClient?: true; extraCancelled?: true }
  | { at: string; startsOn: string | null };

/** Work charged on top of an accepted quote (lib/extras.ts). Once created only its dates change. */
export type QuoteExtra = {
  id: string;
  /** "Extra 1", "Extra 2"… in the order they were created. */
  number: number;
  concept: string;
  base: number;
  iva: number;
  /** What the client pays for it: base + iva. */
  total: number;
  createdAt: string;
  /** The client accepted it in their link. */
  clientAcceptedAt?: string;
  /** The owner marked that the client accepted it in person: only the owner's word. */
  verballyAcceptedAt?: string;
  /** Cancelled or, if nobody had accepted it, removed. */
  cancelledAt?: string;
};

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
  /** Sum of the line items, before the discount and IVA. */
  subtotal: number;
  /** Pesos the discount takes off the subtotal, before IVA. Missing without a discount. */
  discount?: number;
  discountRule?: DiscountRule;
  iva: number;
  /** What the client accepted to pay: subtotal - discount + iva. Without the extras (see jobTotal). */
  total: number;
  /** Sum of the accepted extras, with IVA. Never optional: a balance worked out without it does not compile. */
  extrasTotal: number;
  deposit: number;
  depositRule: DepositRule;
  /**
   * Copy of the "Mi negocio" terms when it is sent or accepted: changing them later does not touch what
   * the client already saw. Missing in drafts, which use the current ones (see lib/business.ts).
   */
  terms?: Terms;
  transcript: string;
  message: string;
  steps: AgentStep[];
  /** Doubtful data and concepts outside the catalog to confirm at the visit. */
  missing?: string[];
  /** Day the follow-up is due (3 days after sending; 2 after acceptance). */
  followUpAt: string;
  /** When it was sent to the client. Missing in earlier quotes: `createdAt` is used. */
  sentAt?: string;
  /** When it was accepted, and whether the client accepted it from their link. */
  acceptedAt?: string;
  acceptedByClient?: boolean;
  paidAt?: string;
  /** Day the job starts, "AAAA-MM-DD" in Mexico. The client sees it once the deposit is in. */
  startsOn?: string;
  /** When the job was finished and when the balance arrived. */
  finishedAt?: string;
  closedAt?: string;
  /** What happened, oldest first. Missing in quotes that have not moved since it is kept (see historyOf). */
  history?: QuoteEvent[];
  /** Missing in drafts and in quotes sent before visits were recorded: there it is not known, which is not "not opened". */
  views?: QuoteViews;
  photos: number;
  origin: "agent" | "manual";
};

/** Freshly built quote: the folio is assigned by the database when saving it, and it has no extras yet. */
export type NewQuoteInput = Omit<Quote, "folio" | "extrasTotal">;

export type PriceEntry = {
  /** Stable key of the concept; the AI chooses concepts by this key, never by free text. */
  id: string;
  concept: string;
  unit: string;
  /** Sale price per unit, without IVA. */
  price: number;
  /** Free category the business writes ("Climas", "Carpintería"…). */
  category: string;
  /** What each unit costs the business. Optional; only the owner sees it. */
  cost?: number;
};

export const STATUS_LABEL: Record<QuoteStatus, string> = {
  draft: "Borrador",
  sent: "Enviada",
  accepted: "Aceptada",
  deposit_paid: "Anticipo confirmado",
  finished: "Falta el saldo",
  closed: "Pagada",
  lost: "Perdida",
};

/** Where a lost quote goes back to when reopened: sent if it was already sent, otherwise draft. */
export const statusOnReopen = (q: Pick<Quote, "sentAt">): QuoteStatus => (q.sentAt ? "sent" : "draft");
