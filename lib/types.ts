/** Statuses of a quote: the only list; lib/schemas.ts validates against it. */
export const STATUSES = ["draft", "sent", "accepted", "deposit_paid", "lost"] as const;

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
  /** What the client pays: subtotal - discount + iva. */
  total: number;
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
  /** Missing in drafts and in quotes sent before visits were recorded: there it is not known, which is not "not opened". */
  views?: QuoteViews;
  photos: number;
  origin: "agent" | "manual";
};

/** Freshly built quote: the folio is assigned by the database when saving it. */
export type NewQuoteInput = Omit<Quote, "folio">;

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
  lost: "Perdida",
};

/** Where a lost quote goes back to when reopened: sent if it was already sent, otherwise draft. */
export const statusOnReopen = (q: Pick<Quote, "sentAt">): QuoteStatus => (q.sentAt ? "sent" : "draft");
