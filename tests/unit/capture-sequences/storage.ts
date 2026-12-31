import { OPEN_TIMEOUT_MS } from "@/lib/client/local-db";
import type { Clock, Rng } from "./clock";

/**
 * What the phone keeps when a page closes, shared by every tab: IndexedDB and localStorage. Also `Blob` and `File`,
 * whose content is a text that says what was captured, with the weight of a real one.
 */

const encoder = new TextEncoder();

export class FakeBlob {
  readonly content: string;
  readonly size: number;
  readonly type: string;
  constructor(parts: readonly (FakeBlob | string)[] = [], { type = "", weight }: { type?: string; weight?: number } = {}) {
    this.content = parts.map((p) => (typeof p === "string" ? p : p.content)).join("");
    this.size = weight ?? parts.reduce((sum, p) => sum + (typeof p === "string" ? p.length : p.size), 0);
    this.type = type;
  }
  async arrayBuffer(): Promise<ArrayBufferLike> {
    return encoder.encode(this.content).buffer;
  }
}

export class FakeFile extends FakeBlob {
  readonly name: string;
  readonly lastModified: number;
  constructor(parts: readonly (FakeBlob | string)[], name: string, options: { type?: string; weight?: number; lastModified?: number } = {}) {
    super(parts, options);
    this.name = name;
    this.lastModified = options.lastModified ?? 0;
  }
}

/** A copy, like the one of the browser: what was saved does not change with the original, and its files are others. */
function copy(value: unknown): unknown {
  if (value instanceof FakeFile) return new FakeFile([value.content], value.name, { type: value.type, weight: value.size, lastModified: value.lastModified });
  if (value instanceof FakeBlob) return new FakeBlob([value.content], { type: value.type, weight: value.size });
  if (Array.isArray(value)) return value.map(copy);
  if (typeof value === "function") throw new DOMException("It cannot be cloned", "DataCloneError");
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, copy(v)]));
  return value;
}

function weigh(value: unknown): number {
  if (value instanceof FakeBlob) return value.size;
  if (typeof value === "string") return value.length * 2;
  if (Array.isArray(value)) return value.reduce<number>((sum, v) => sum + weigh(v), 8);
  if (value && typeof value === "object") return Object.entries(value).reduce((sum, [k, v]) => sum + k.length + weigh(v), 8);
  return 8;
}

type Handler = ((event: unknown) => void) | null;
class FakeRequest {
  result: unknown = undefined;
  error: DOMException | null = null;
  onsuccess: Handler = null;
  onerror: Handler = null;
  onupgradeneeded: Handler = null;
}

type Range = { lower: string; upper: string };
const KeyRange = { bound: (lower: string, upper: string): Range => ({ lower, upper }) };
const within = (key: string, range: string | Range) => (typeof range === "string" ? key === range : key >= range.lower && key <= range.upper);

/** Who uses the phone's storage: a page, which may be gone by the time it answers. */
export type Client = { alive: boolean };
/** What the test wants to know about the phone. Without a client, it was not a page. */
export type Watch = {
  /** `client` finished deleting something or saving `values`. */
  changed: (client: Client, values: unknown[]) => void;
  /** The phone did not let `client` save this. */
  refused: (client: Client, values: unknown[]) => void;
};

/**
 * One transaction. It ends by itself when nothing is left to do in it, and what it changed is on the phone from the
 * moment it ends: a page that closes before that leaves nothing of it.
 */
class Transaction {
  error: DOMException | null = null;
  onabort: Handler = null;
  onerror: Handler = null;
  oncomplete: Handler = null;
  state: "waiting" | "running" | "done" = "waiting";
  readonly changes = new Map<string, unknown>();
  /** Where the lists it asked for start. */
  private readonly read: string[] = [];
  private work: (() => void)[] = [];

  constructor(readonly disk: Disk, readonly client: Client, readonly mode: "readonly" | "readwrite") {}

  objectStore() {
    const values = (range: string | Range) => {
      const all = new Map([...this.disk.records, ...this.changes]);
      return [...all].filter(([key, value]) => value !== undefined && within(key, range)).sort(([a], [b]) => (a < b ? -1 : 1));
    };
    return {
      transaction: this,
      get: (key: string) => this.ask(() => copy(this.changes.has(key) ? this.changes.get(key) : this.disk.records.get(key))),
      getAll: (range: Range) => {
        this.read.push(range.lower);
        return this.ask(() => values(range).map(([, value]) => copy(value)));
      },
      getAllKeys: (range: Range) => this.ask(() => values(range).map(([key]) => key)),
      put: (value: unknown, key: string) => {
        const saved = copy(value);
        return this.ask(() => void this.changes.set(key, saved));
      },
      delete: (range: string | Range) => this.ask(() => values(range).forEach(([key]) => this.changes.set(key, undefined))),
    };
  }

  private ask(run: () => unknown): FakeRequest {
    if (this.state === "done") throw new DOMException("It already ended", "TransactionInactiveError");
    const request = new FakeRequest();
    this.work.push(() => {
      request.result = run();
      request.onsuccess?.({ target: request });
    });
    return request;
  }

  start() {
    this.state = "running";
    this.disk.after(this.disk.delay(), () => this.advance());
  }

  private advance() {
    if (this.state === "done") return;
    const next = this.work.shift();
    if (next) {
      next();
      // The rest of what was asked comes out almost together; what its answer asks for is asked before this.
      this.disk.after(0, () => this.advance());
    } else this.disk.after(this.disk.delay(), () => this.commit());
  }

  private commit() {
    if (this.state === "done") return;
    if (!this.disk.fits(this.changes)) return this.end(new DOMException("There is no space left", "QuotaExceededError"));
    for (const [key, value] of this.changes) {
      if (value === undefined) this.disk.records.delete(key);
      else this.disk.records.set(key, value);
    }
    if (this.changes.size > 0) this.disk.watch.changed(this.client, [...this.changes.values()]);
    this.finish();

    // The page hears about it a moment after.
    this.disk.clock.after(this.disk.delay() / 4, () => {
      if (!this.client.alive) return;
      for (const from of this.read) this.disk.answered.set(this.client, new Set(this.disk.answered.get(this.client)).add(from));
      this.oncomplete?.({});
    });
  }

  abort() {
    this.end(null);
  }

  end(error: DOMException | null) {
    if (this.state === "done") return;
    if (this.mode === "readwrite" && this.client.alive) {
      this.disk.failed.set(this.client, this.disk.clock.now);
      this.disk.watch.refused(this.client, [...this.changes.values()]);
    }
    this.error = error;
    this.finish();
    this.disk.clock.after(0, () => this.client.alive && this.onabort?.({}));
  }

  private finish() {
    this.state = "done";
    this.disk.next(this);
  }
}

export class Disk {
  readonly records = new Map<string, unknown>();
  readonly local = new Map<string, string>();
  /** How much fits, once it is full. */
  private room = Infinity;
  private localFull = false;
  /** Whether localStorage was full at some moment. */
  localWasFull = false;
  /** Safari sometimes never answers when opening the database, nor in the connections it already had. */
  answers = true;
  /** What is waiting while the database opens but answers nothing that is asked of it. The random sequences do not do it. */
  private held: (() => void)[] | null = null;
  /** How slow this phone is to save. */
  slow = false;
  /** The lists each page has read. */
  readonly answered = new Map<Client, Set<string>>();
  /** When the phone last did not save something of each page. `Infinity` while it has not even answered it. */
  readonly failed = new Map<Client, number>();
  private readonly lastDone = new Map<Client, number>();
  /** Since when each page waits for the phone to open. It is the first time it asked, until it opens. */
  private readonly waiting = new Map<Client, number>();
  private created = false;
  private readonly opening = new Set<Client>();
  private connections: { open: boolean }[] = [];
  private transactions: Transaction[] = [];

  constructor(readonly clock: Clock, private readonly rng: () => Rng, readonly watch: Watch) {}

  delay = () => (this.slow ? this.rng().int(20, 250) : this.rng().int(1, 12));

  get full() {
    return this.room !== Infinity;
  }
  fill(slack: number, localToo: boolean) {
    this.room = this.used() + slack;
    this.localFull = localToo;
    this.localWasFull ||= localToo;
  }
  free() {
    this.room = Infinity;
    this.localFull = false;
  }
  private used = () => [...this.records.values()].reduce<number>((sum, value) => sum + weigh(value), 0);

  /** What is deleted gives its space back when the transaction ends, not to that same transaction. */
  fits(changes: Map<string, unknown>): boolean {
    const added = [...changes.values()].filter((v) => v !== undefined).reduce<number>((sum, value) => sum + weigh(value), 0);
    return added === 0 || this.used() + added <= this.room;
  }

  /** The database stops answering: what was halfway is undone and nobody can open it. */
  stop() {
    this.answers = false;
    this.drop();
  }
  /** iOS drops the connections of an app that spent a while in the background; they can be opened again. */
  drop() {
    this.connections.forEach((c) => (c.open = false));
    this.connections = [];
    for (const tx of [...this.transactions]) tx.end(new DOMException("The connection was lost", "AbortError"));
  }

  /** From here on the database opens, and what is asked of it, or was halfway, waits until `resume`. */
  hang() {
    this.held ??= [];
  }
  resume() {
    const held = this.held ?? [];
    this.held = null;
    held.forEach((go) => go());
  }
  after(ms: number, go: () => void) {
    this.clock.after(ms, () => void (this.held ? this.held.push(go) : go()));
  }

  /** The page of `client` is gone: what it had not finished saving is undone. */
  close(client: Client) {
    for (const tx of this.transactions.filter((t) => t.client === client)) tx.end(null);
  }

  /** Whether `client` is still waiting for the phone to open, read or save, or has just heard and is about to go on. */
  isBusy = (client: Client) =>
    this.opening.has(client) || this.transactions.some((t) => t.client === client) || this.clock.now - (this.lastDone.get(client) ?? -Infinity) < 100;

  /** Whether `client` asked the phone to open, had no answer and has not given up yet. After the first time it knows. */
  isUnanswered = (client: Client) => this.clock.now - (this.waiting.get(client) ?? -Infinity) < OPEN_TIMEOUT_MS;

  /** The ones that write wait for their turn, also those of other tabs. */
  next(done?: Transaction) {
    if (done) {
      this.transactions = this.transactions.filter((t) => t !== done);
      this.lastDone.set(done.client, this.clock.now);
    }
    for (const [i, tx] of this.transactions.entries()) {
      const earlier = this.transactions.slice(0, i);
      if (tx.state === "waiting" && (tx.mode === "readonly" ? earlier.every((t) => t.mode === "readonly") : i === 0)) tx.start();
    }
  }

  /** `indexedDB` of a page. */
  database(client: Client) {
    return {
      indexedDB: {
        open: () => {
          const request = new FakeRequest();
          const hangs = !this.answers;
          this.opening.add(client);
          if (!this.waiting.has(client)) this.waiting.set(client, this.clock.now);
          this.clock.after(this.delay(), () => {
            this.opening.delete(client);
            if (hangs || !this.answers) return void this.failed.set(client, Infinity);
            this.waiting.delete(client);
            if (!client.alive) return;
            if (this.failed.get(client) === Infinity) this.failed.set(client, this.clock.now);
            const connection = { open: true };
            this.connections.push(connection);
            request.result = {
              createObjectStore: () => {},
              close: () => void (connection.open = false),
              transaction: (_store: string, mode: "readonly" | "readwrite") => {
                if (!connection.open) throw new DOMException("The connection is closed", "InvalidStateError");
                const tx = new Transaction(this, client, mode);
                this.transactions.push(tx);
                // It starts after what is asked in this same turn.
                this.clock.after(0, () => this.next());
                return tx;
              },
            };
            if (!this.created) request.onupgradeneeded?.({});
            this.created = true;
            request.onsuccess?.({});
          });
          return request;
        },
      },
      IDBKeyRange: KeyRange,
    };
  }

  /** `localStorage` of a page. `tell` lets the other tabs know, never the one that wrote. */
  localStorage(client: Client, tell: (key: string, newValue: string | null, oldValue: string | null) => void) {
    const { local } = this;
    return {
      get length() {
        return local.size;
      },
      key: (i: number) => [...local.keys()][i] ?? null,
      getItem: (key: string) => this.local.get(key) ?? null,
      setItem: (key: string, value: string) => {
        const old = this.local.get(key) ?? null;
        if (this.localFull && value.length > (old?.length ?? 0)) throw new DOMException("There is no space left", "QuotaExceededError");
        this.local.set(key, value);
        this.watch.changed(client, [value]);
        if (old !== value) tell(key, value, old);
      },
      removeItem: (key: string) => {
        const old = this.local.get(key) ?? null;
        this.local.delete(key);
        this.watch.changed(client, []);
        if (old !== null) tell(key, null, old);
      },
    };
  }
}
