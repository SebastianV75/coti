import { extrasForClient, newExtra, type ClientExtra } from "@/lib/extras";
import { PROGRESS_TYPE } from "@/lib/progress-stream";
import type { Quote, QuoteExtra } from "@/lib/types";
import type { Clock, Rng } from "./clock";
import { FakeBlob, type Client } from "./storage";

/**
 * The network and what is at the other end. The server keeps the contract that `tests/unit/idempotency.test.ts` and
 * `extras-at-once.test.ts` check in the real one: a single quote per key, a single extra per id, and what already
 * arrived is finished even if the phone is gone.
 */

/** What happens to the requests that start during a step. */
export const ANSWERS = {
  works: "the server answers",
  streams: "the server tells its progress and answers",
  "never arrives": "the request gets lost on the way",
  "lost after saving": "the server saves it and the answer gets lost",
  late: "the server takes minutes to answer",
  429: "the server answers 429",
  503: "the server answers 503",
  "not coti": "a page that is not Coti's answers",
  500: "the server answers 500",
  400: "the server answers 400",
  voice: "the server cannot hear the voice note",
  401: "the server answers 401",
} as const;
export type Answer = keyof typeof ANSWERS;

const ERRORS: Partial<Record<Answer, { status: number; error: string; voice?: true }>> = {
  429: { status: 429, error: "Hay muchas cotizaciones en fila." },
  503: { status: 503, error: "Coti está lleno." },
  500: { status: 500, error: "Algo falló de nuestro lado." },
  400: { status: 400, error: "Revisa lo que mandaste." },
  voice: { status: 422, error: "No se pudo escuchar tu nota de voz.", voice: true },
  401: { status: 401, error: "Vuelve a entrar con tu cuenta." },
};

export class FakeForm {
  readonly entries: [name: string, value: string | FakeBlob][] = [];
  append(name: string, value: string | FakeBlob) {
    this.entries.push([name, value]);
  }
}

type Reply = { status: number; type?: string; body: string };
type Body = { photos: string[]; voice: string; note: string };
export type SavedQuote = Body & { key: string };

const json = (status: number, body: unknown): Reply => ({ status, body: JSON.stringify(body) });

export class Server {
  readonly quotes: SavedQuote[] = [];
  readonly extras: QuoteExtra[] = [];
  /** Signed in. Another tab may have signed out. */
  session = true;
  /** What it is working on. The same key at the same time waits for the first one, like in the real server. */
  readonly building = new Map<string, { body: Body; replies: ((reply: Reply) => void)[] }>();

  constructor(private readonly clock: Clock, readonly seen: (what: string) => void) {}

  clientExtras = (): ClientExtra[] => extrasForClient(this.extras);

  handle(url: string, init: RequestInit, answer: Answer, takes: number, reply: (reply: Reply) => void) {
    if (url === "/api/health") return reply(json(200, { ok: true }));
    if (!this.session) return reply(json(401, ERRORS[401]));
    if (url === "/api/acceso/salir") {
      if (ERRORS[answer]) return reply(json(ERRORS[answer].status, ERRORS[answer]));
      this.session = false;
      return reply(json(200, {}));
    }
    if (url === "/api/quotes") this.seen(ANSWERS[answer]);
    if (url === "/api/quotes") return this.quote(init, answer, takes, reply);
    if (url === "/api/quotes/q1/extras") return this.clock.after(takes, () => reply(this.extra(JSON.parse(String(init.body)), answer)));
    throw new Error(`The screens under test do not ask for ${url}`);
  }

  private quote(init: RequestInit, answer: Answer, takes: number, reply: (reply: Reply) => void) {
    const key = (init.headers as Record<string, string>)["Idempotency-Key"];
    const saved = () => json(200, { quote: quoteOf(key), demo: false });
    if (this.quotes.some((q) => q.key === key)) {
      this.seen("a retry of something already saved");
      return this.clock.after(200, () => reply(saved()));
    }
    const waiting = this.building.get(key);
    if (waiting) return waiting.replies.push(reply);
    const { entries } = init.body as unknown as FakeForm;
    const text = (name: string) => entries.filter(([n]) => n === name).map(([, v]) => (typeof v === "string" ? v : v.content));
    const body: Body = { photos: text("photos"), voice: text("audio").join(""), note: text("note").join("") };
    this.building.set(key, { body, replies: [reply] });
    this.clock.after(takes, () => {
      const error = body.note.length > 2000 ? ERRORS[400] : answer === "voice" && !body.voice ? undefined : ERRORS[answer];
      if (!error) {
        this.quotes.push({ key, ...body });
      }
      const { replies } = this.building.get(key)!;
      this.building.delete(key);
      replies.forEach((r) => r(error ? json(error.status, error) : saved()));
    });
  }

  private extra(input: { id: string; concept: string; total: number }, answer: Answer): Reply {
    const before = this.extras.find((e) => e.id === input.id);
    const wanted = newExtra(input);
    if (before && (before.concept !== wanted.concept || before.total !== wanted.total)) return json(409, { error: "Este extra ya se había guardado antes con otros datos." });
    const error = !before && ERRORS[answer];
    if (error) return json(error.status, error);
    const extra = before ?? ({ ...wanted, id: input.id, number: this.extras.length + 1, createdAt: new Date(this.clock.now).toISOString() } as QuoteExtra);
    if (!before) this.extras.push(extra);
    return json(200, { extra: extrasForClient([extra])[0], status: "accepted" });
  }
}

const quoteOf = (key: string) =>
  ({
    id: key,
    folio: "COT-7",
    status: "draft",
    client: { name: "Rosa", phone: "", address: "" },
    job: { trade: "", description: "Impermeabilizar", areaM2: null, notes: "", timing: "" },
    items: [{ description: "Impermeabilizar", unit: "m2", quantity: 1, unitPrice: 1000, total: 1000 }],
    subtotal: 1000,
    iva: 160,
    total: 1160,
    extrasTotal: 0,
    deposit: 580,
    steps: [],
    message: "",
  }) as unknown as Quote;

/** What a request carries, for the rule: while it is on its way, that is still held by its page. */
export type Flight = { page: Client; url: string; carries: unknown; arrived: boolean; signal?: AbortSignal | null; fail: (now?: boolean) => void };

export class Network {
  online = true;
  /** Slow signal: uploading takes seconds instead of a moment. */
  slow = false;
  /** What happens to the requests that start now. */
  answer: Answer = "works";
  flights: Flight[] = [];

  constructor(readonly clock: Clock, private readonly rng: () => Rng, readonly server: Server) {}

  /** What was on its way is cut. Sometimes the phone notices at once and sometimes nobody tells it. */
  cut() {
    this.online = false;
    for (const flight of [...this.flights]) flight.fail();
  }

  /** The page of `client` is gone: nobody waits for its answers, and what did not get to leave does not leave. */
  close(client: Client) {
    this.flights = this.flights.filter((f) => f.page !== client);
  }

  /** `fetch` of a page. */
  fetch(page: Client, url: string, init: RequestInit = {}): Promise<unknown> {
    const { clock, server } = this;
    const rng = this.rng();
    const answer = url === "/api/health" && this.answer !== "never arrives" ? "works" : this.answer;
    return new Promise((resolve, reject) => {
      const { signal } = init;
      let ended = false;
      let body: ReturnType<typeof bodyOf> | null = null;
      const end = () => {
        ended = true;
        this.flights = this.flights.filter((f) => f !== flight);
      };
      const refuse = (error: Error) => {
        if (ended) return;
        end();
        if (!page.alive) return;
        if (body) body.fail(error);
        else reject(error);
      };
      // Half of the times the connection just goes silent: the app only finds out by its own clock.
      const silent = rng.chance(0.4);
      const fail = () => {
        lost = true;
        if (!silent) clock.after(rng.int(5, 3000), () => refuse(new TypeError("Failed to fetch")));
      };
      let lost = false;
      const flight: Flight = { page, url, carries: init.body instanceof FakeForm ? init.body.entries : init.body, arrived: false, signal, fail };
      this.flights.push(flight);
      signal?.addEventListener("abort", () => refuse(new DOMException("It was aborted", "AbortError")));
      if (!this.online) return void clock.after(20, () => refuse(new TypeError("Failed to fetch")));

      const upload = this.slow ? rng.int(1000, 30_000) : rng.int(30, 700);
      const takes = answer === "late" ? rng.int(40_000, 400_000) : rng.int(300, 9000);
      const download = rng.int(10, this.slow ? 2000 : 150);
      clock.after(upload, () => {
        // Cut, aborted, or its page closed: the server never had all of it.
        if (ended || lost || !page.alive) return;
        if (answer === "never arrives") {
          if (url === "/api/quotes") server.seen(ANSWERS[answer]);
          return fail();
        }
        flight.arrived = true;
        const streams = url === "/api/quotes" && (answer === "streams" || answer === "late") && rng.chance(answer === "late" ? 0.5 : 1);
        if (streams && server.session) {
          clock.after(download, () => {
            if (ended || lost || !page.alive) return;
            body = bodyOf();
            body.add('{"progress":{"doing":"look"}}\n');
            resolve(responseOf(200, PROGRESS_TYPE, body));
            const pulse = () => {
              if (ended || lost) return;
              body!.add('{"progress":{"doing":"look"}}\n');
              clock.after(10_000, pulse);
            };
            clock.after(10_000, pulse);
          });
        }
        server.handle(url, init, answer, takes, (reply) => {
          if (answer === "lost after saving") {
            server.seen("the answer got lost after the server saved it");
            return fail();
          }
          clock.after(download + 1, () => {
            if (ended || lost || !page.alive) return;
            const text = answer === "not coti" ? "<html>Inicia sesión en el Wi-Fi</html>" : reply.body;
            const status = answer === "not coti" ? 502 : reply.status;
            if (body) {
              body.add(`${JSON.stringify({ status, ...JSON.parse(reply.body) })}\n`);
              end();
              return body.close();
            }
            end();
            const whole = bodyOf();
            whole.add(text);
            whole.close();
            resolve(responseOf(status, "application/json", whole, text));
          });
        });
      });
    });
  }
}

type Piece = { done: boolean; value?: Uint8Array };
/** The body of an answer, as it arrives. */
function bodyOf() {
  const pieces: Piece[] = [];
  let waiting: { resolve: (piece: Piece) => void; reject: (error: Error) => void } | null = null;
  let error: Error | null = null;
  const put = (piece: Piece) => {
    if (!waiting) return void pieces.push(piece);
    waiting.resolve(piece);
    waiting = null;
  };
  const close = () => put({ done: true });
  return {
    add: (text: string) => put({ done: false, value: new TextEncoder().encode(text) }),
    close,
    fail(reason: Error) {
      error = reason;
      waiting?.reject(reason);
      waiting = null;
    },
    getReader: () => ({
      read: () =>
        new Promise<Piece>((resolve, reject) => {
          if (error) reject(error);
          else if (pieces.length > 0) resolve(pieces.shift()!);
          else waiting = { resolve, reject };
        }),
      cancel: async () => close(),
    }),
  };
}

const responseOf = (status: number, type: string, body: ReturnType<typeof bodyOf>, text = "") => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: (name: string) => (name.toLowerCase() === "content-type" ? type : null) },
  body,
  json: async () => JSON.parse(text) as unknown,
});
