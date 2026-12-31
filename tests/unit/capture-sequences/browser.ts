import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import vm from "node:vm";
import { GlobalWindow as Window } from "happy-dom";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { Clock, rngOf, settle, type Rng } from "./clock";
import { FakeForm, Network, Server } from "./network";
import { Frame, type Route, type Shown, type start } from "./page";
import { Disk, FakeBlob, FakeFile, type Client, type Watch } from "./storage";

/**
 * The edges of the browser: tabs, pages, microphone and photos. Each page is a new document that runs Coti's bundle
 * with these in place of the browser's own.
 */

const ROOT = path.resolve(import.meta.dirname, "../../..");

/** What the page has just been given is only in React until it paints it. */
const PAINT_MS = 100;

type Started = ReturnType<typeof start>;
type Load = (globals: Record<string, unknown>) => { start: typeof start };

/** The part of the bundler that is used: it is not a dependency of Coti, Vitest brings it. */
type Bundler = { build(options: object): Promise<{ output: { type: string; code?: string }[] } | { output: { type: string; code?: string }[] }[]> };

/** Coti's screens, bundled once for every sequence. */
async function bundle(): Promise<Load> {
  const ofVitest = createRequire(createRequire(path.join(ROOT, "package.json")).resolve("vitest/package.json"));
  const { build } = (await import(ofVitest.resolve("vite"))) as Bundler;
  const built = await build({
    configFile: false,
    logLevel: "error",
    root: ROOT,
    publicDir: false,
    resolve: { alias: { "@": ROOT } },
    define: { "process.env.NODE_ENV": '"production"', "process.env": "{}" },
    oxc: { jsx: { runtime: "automatic", development: false } },
    build: {
      write: false,
      minify: false,
      target: "es2022",
      rolldownOptions: { output: { codeSplitting: false } },
      lib: { entry: path.join(import.meta.dirname, "page.tsx"), formats: ["iife"], name: "page" },
    },
  });
  const outputs = [built].flat().flatMap((o) => o.output);
  const chunk = outputs.find((o) => o.type === "chunk");
  if (!chunk?.code) throw new Error("The screens could not be bundled");
  const run = vm.runInThisContext(`(function(${GLOBALS.join(",")}){${chunk.code}\nreturn page;})`) as (...values: unknown[]) => { start: typeof start };
  return (globals) => run(...GLOBALS.map((name) => globals[name]));
}

/** The scripts that `app/layout.tsx` puts in the HTML, which run before React. */
function layoutScripts(): ((window: unknown, localStorage: unknown, document: unknown) => void)[] {
  const scripts = [...readFileSync(path.join(ROOT, "app/layout.tsx"), "utf8").matchAll(/__html: `([^`]*)`/g)];
  if (!scripts.some(([, code]) => code.includes("earlyNote"))) throw new Error("The scripts of app/layout.tsx were not found: update layoutScripts()");
  return scripts.map(([, code]) => vm.runInThisContext(`(function(window,localStorage,document){var addEventListener=window.addEventListener.bind(window);${code}})`) as never);
}

let loaded: Promise<{ load: Load; scripts: ReturnType<typeof layoutScripts> }> | undefined;
export const loadScreens = () => (loaded ??= bundle().then((load) => ({ load, scripts: layoutScripts() })));
type Screens = Awaited<ReturnType<typeof loadScreens>>;

/** Names of the browser the bundle uses. The ones without a value do not exist for it, like `setImmediate`. */
const GLOBALS = [
  ...["window", "self", "globalThis", "document", "navigator", "location", "history", "localStorage", "sessionStorage", "indexedDB", "IDBKeyRange"],
  ...["fetch", "FormData", "Blob", "File", "FileReader", "URL", "AbortSignal", "BroadcastChannel", "MediaRecorder", "createImageBitmap", "OffscreenCanvas", "Image"],
  ...["Date", "Math", "performance", "crypto", "setTimeout", "clearTimeout", "setInterval", "clearInterval", "requestAnimationFrame", "cancelAnimationFrame"],
  ...["matchMedia", "getComputedStyle", "reportError", "ResizeObserver", "IntersectionObserver", "MutationObserver", "setImmediate", "MessageChannel", "scheduler"],
  ...["Node", "Element", "HTMLElement", "HTMLInputElement", "HTMLTextAreaElement", "HTMLSelectElement", "HTMLIFrameElement", "SVGElement", "DocumentFragment", "ShadowRoot"],
  ...["Event", "CustomEvent", "MouseEvent", "PointerEvent", "KeyboardEvent", "FocusEvent", "InputEvent", "NodeFilter", "CSS"],
];

const html = new Map<Route, string>();
const NO_ROUTER = { push() {}, replace() {}, refresh() {}, prefetch() {}, back() {}, forward() {} } as never;
/** What the server sends for a screen. Neither the extras nor the clock change it: the sheet is closed. */
function htmlOf(shown: Shown): string {
  let text = html.get(shown.route);
  if (text === undefined) html.set(shown.route, (text = renderToString(createElement(Frame, { shown, router: NO_ROUTER }))));
  return text;
}

/** What was captured, inside anything: a text, a file, a saved record, a request. */
export function tokensIn(value: unknown, found = new Set<string>()): Set<string> {
  if (value instanceof FakeBlob) tokensIn(value.content, found);
  else if (typeof value === "string") for (const token of value.match(/\b(?:muro|foto|voz|extra)-\d+\b/g) ?? []) found.add(token);
  else if (Array.isArray(value)) value.forEach((v) => tokensIn(v, found));
  else if (value && typeof value === "object") Object.values(value).forEach((v) => tokensIn(v, found));
  return found;
}

/** One load of the app in a tab. Its memory, its clocks and what it asked for go away with it. */
export class Page implements Client {
  alive = true;
  visible = true;
  /** React is ready. Until then there is only the HTML. */
  ready = false;
  readonly window: Window;
  readonly document: Document;
  readonly blobs = new Map<string, FakeBlob>();
  /** Photos being decoded or encoded. */
  images = 0;
  /** The same, until the page has had time to show them or save them. */
  settling = 0;
  recorder: Recorder | null = null;
  started: Started | null = null;
  shown: Shown;
  /** When `/nueva` first ran in this page, and with it began to read the draft of the phone. Coming back does not begin again. */
  readingSince = -Infinity;
  private readonly cancels = new Map<number, () => void>();
  private timers = 0;
  private readonly rng: Rng;
  readonly opened: number;

  constructor(readonly browser: Browser, readonly tab: Tab, route: Route) {
    this.opened = browser.clock.now;
    this.rng = rngOf(browser.rng.int(0, 2 ** 31));
    this.shown = { route, extras: browser.server.clientExtras() };
    const window = new Window({ url: `https://coti.test${route}`, width: browser.phone ? 390 : 1280, height: 800, settings: { disableCSSFileLoading: true, disableJavaScriptFileLoading: true, disableIframePageLoading: true } });
    this.window = window;
    browser.windows.push(window);
    this.document = window.document as unknown as Document;
    const globals = this.globals();
    for (const [name, value] of Object.entries(globals)) if (name !== "document" && value !== window && value !== undefined) Object.defineProperty(window, name, { value, configurable: true, writable: true });
    for (const [name, get] of [["hidden", () => !this.visible], ["visibilityState", () => (this.visible ? "visible" : "hidden")]] as const) Object.defineProperty(window.document, name, { get, configurable: true });
    const { prototype } = window.Element;
    Object.assign(prototype, { scrollIntoView() {}, scrollTo() {} });
    for (const script of browser.screens.scripts) script(window, globals.localStorage, window.document);
    const root = this.document.createElement("div");
    this.document.body.appendChild(root);
    root.innerHTML = htmlOf(this.shown);
    // The code takes a moment to arrive and to run: meanwhile the person may already be writing.
    this.after(browser.rng.chance(0.3) ? browser.rng.int(300, 3000) : browser.rng.int(20, 200), () => {
      this.ready = true;
      const { start } = browser.screens.load(globals);
      if (this.shown.route === "/nueva") this.readingSince = browser.clock.now;
      this.started = start(root, this.shown, this.router());
    });
  }

  /** `run` in `ms`, only if this page is still open. */
  after(ms: number, run: () => void) {
    return this.browser.clock.after(ms, () => {
      if (this.alive) run();
    });
  }

  dispatch(target: "window" | "document", type: string, more: object = {}) {
    if (!this.alive) return;
    const event = Object.assign(new this.window.Event(type, { bubbles: false }), more);
    (target === "window" ? this.window : this.window.document).dispatchEvent(event);
  }

  show(visible: boolean) {
    if (this.visible === visible) return;
    this.visible = visible;
    this.dispatch("document", "visibilitychange");
  }

  /** Client navigation: with no signal, Next loads the address from the browser, which can only show its error page. */
  private router() {
    const read = (then: () => void) => {
      const { network, rng } = this.browser;
      this.after(rng.int(20, 400), () => (network.online ? then() : this.navigate(null)));
    };
    const go = (route: Route) =>
      read(() => {
        if (route !== this.shown.route) {
          this.browser.onLeave(this);
          // The next screen asks for them again.
          this.browser.disk.answered.delete(this);
          if (route === "/nueva" && this.readingSince === -Infinity) this.readingSince = this.browser.clock.now;
        }
        this.started!.show((this.shown = { route, extras: this.browser.server.clientExtras() }));
      });
    return { ...(NO_ROUTER as object), push: go, replace: go, refresh: () => go(this.shown.route) } as never;
  }
  push(route: Route) {
    (this.router() as { push: (route: Route) => void }).push(route);
  }

  /** The phone's back button. */
  back() {
    (this.window as unknown as { history: History }).history.go(-1);
  }

  /** Leaves the page for another load. `null`: the browser's error page. */
  navigate(route: Route | null) {
    this.after(0, () => {
      const { tab, browser } = this;
      browser.note("the app reloads the page");
      this.close();
      if (route && browser.network.online) tab.open(route);
    });
  }

  close() {
    if (!this.alive) return;
    this.browser.onClose(this);
    this.alive = false;
    this.browser.disk.close(this);
    this.browser.network.close(this);
    if (this.tab.page === this) this.tab.page = null;
  }

  private timer(ms: number, run: () => void): number {
    const id = ++this.timers;
    // A browser takes about a millisecond for the ones that are due right away.
    this.cancels.set(id, this.after(Math.max(1, ms || 0), run));
    return id;
  }
  private clear = (id: number | undefined) => {
    if (id === undefined) return;
    this.cancels.get(id)?.();
    this.cancels.delete(id);
  };

  private globals(): Record<string, unknown> {
    const { browser, window } = this;
    const { clock, disk, network } = browser;
    const bind = (name: string) => (window as unknown as Record<string, unknown>)[name];
    const setTimeout = (run: (...args: unknown[]) => void, ms = 0, ...args: unknown[]) => {
      const id = this.timer(ms, () => {
        this.cancels.delete(id);
        run(...args);
      });
      return id;
    };
    const setInterval = (run: () => void, ms: number) => {
      const id = this.timer(ms, function again() {
        page.cancels.set(id, page.after(Math.max(1, ms), again));
        run();
      });
      return id;
    };
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const page = this;
    let blobs = 0;
    class PageDate extends Date {
      constructor(...args: unknown[]) {
        super(...((args.length ? args : [clock.now]) as [number]));
      }
      static now = () => clock.now;
    }
    class PageURL extends URL {}
    Object.assign(PageURL, {
      createObjectURL(blob: FakeBlob) {
        const url = `blob:${++blobs}`;
        page.blobs.set(url, blob);
        return url;
      },
      revokeObjectURL: (url: string) => void page.blobs.delete(url),
    });
    const matchMedia = (query: string) => ({
      matches: query.includes("max-width") || query.includes("coarse") ? browser.phone : query.includes("width >=") ? !browser.phone : false,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
    });
    const observer = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
    const image = (ms: [number, number]) => {
      page.images++;
      page.settling++;
      return new Promise<void>((resolve) => {
        const [min, max] = ms;
        page.after(browser.rng.int(min, max), () => {
          page.images--;
          resolve();
          page.after(PAINT_MS, () => page.settling--);
        });
      });
    };
    const location = {
      href: `https://coti.test${this.shown.route}`,
      origin: "https://coti.test",
      pathname: this.shown.route,
      search: "",
      hash: "",
      reload: () => this.navigate(this.shown.route),
      assign: (route: Route) => this.navigate(route),
    };
    const steps: unknown[] = [null];
    let at = 0;
    const history = {
      get state() {
        return steps[at];
      },
      get length() {
        return steps.length;
      },
      pushState: (state: unknown) => {
        steps.splice(++at, Infinity, structuredClone(state));
      },
      replaceState: (state: unknown) => void (steps[at] = structuredClone(state)),
      go: (by: number) =>
        void page.after(5, () => {
          at = Math.min(Math.max(0, at + by), steps.length - 1);
          page.dispatch("window", "popstate", { state: steps[at] });
        }),
    };
    const local = disk.localStorage(this, (key, newValue, oldValue) => {
      for (const other of browser.pages()) if (other !== this) other.after(browser.rng.int(0, 5), () => other.dispatch("window", "storage", { key, newValue, oldValue }));
    });
    const session = new Map<string, string>();
    const own: Record<string, unknown> = {
      window,
      self: window,
      globalThis: window,
      document: window.document,
      location,
      history,
      localStorage: local,
      sessionStorage: { getItem: (k: string) => session.get(k) ?? null, setItem: (k: string, v: string) => void session.set(k, v), removeItem: (k: string) => void session.delete(k) },
      ...disk.database(this),
      navigator: {
        get onLine() {
          return network.online;
        },
        userAgent: "Chrome",
        platform: browser.phone ? "Android" : "Linux",
        language: "es-MX",
        maxTouchPoints: browser.phone ? 5 : 0,
        storage: { persist: async () => true },
        mediaDevices: { getUserMedia: () => browser.microphone(this) },
      },
      fetch: (url: string, init?: RequestInit) => network.fetch(this, url, init),
      FormData: FakeForm,
      Blob: FakeBlob,
      File: FakeFile,
      URL: PageURL,
      AbortSignal: {
        timeout: (ms: number) => {
          const control = new AbortController();
          this.after(ms, () => control.abort());
          return control.signal;
        },
        prototype: AbortSignal.prototype,
      },
      BroadcastChannel: browser.channel(this),
      MediaRecorder: class extends Recorder {
        constructor() {
          super(page);
        }
        static isTypeSupported = (type: string) => type === "audio/webm";
      },
      createImageBitmap: async (file: FakeFile) => {
        await image([30, 500]);
        return { width: 4000, height: 3000, content: file.content, close() {} };
      },
      OffscreenCanvas: class {
        private content = "";
        getContext = () => ({ fillRect() {}, drawImage: (bitmap: { content: string }) => void (this.content = bitmap.content) });
        convertToBlob = async () => {
          await image([50, 900]);
          return new FakeBlob([this.content], { type: "image/jpeg", weight: 240_000 });
        };
      },
      Date: PageDate,
      Math: Object.create(Math, { random: { value: () => this.rng.next() } }),
      performance: { now: () => clock.now - this.opened, timeOrigin: this.opened, mark() {}, measure() {} },
      crypto: { randomUUID: () => uuid(this.rng), getRandomValues: (bytes: Uint8Array) => bytes.map(() => this.rng.int(0, 255)) },
      setTimeout,
      clearTimeout: this.clear,
      setInterval,
      clearInterval: this.clear,
      requestAnimationFrame: (run: (at: number) => void) => setTimeout(() => run(clock.now - this.opened), 16),
      cancelAnimationFrame: this.clear,
      matchMedia,
      getComputedStyle: () => ({ animationName: "none", display: "block", visibility: "visible", getPropertyValue: () => "" }),
      reportError: (error: unknown) => browser.errors.push(error),
      ResizeObserver: observer,
      IntersectionObserver: observer,
    };
    // WhatsApp opens in another tab; half of the times the browser does not allow it after waiting for the server.
    Object.assign(window, { open: () => (browser.rng.chance(0.5) ? {} : null), scrollTo() {} });
    return Object.fromEntries(GLOBALS.map((name) => [name, name in own ? own[name] : ["setImmediate", "MessageChannel", "scheduler", "FileReader", "Image"].includes(name) ? undefined : bind(name)]));
  }
}

const uuid = (rng: Rng) => {
  const hex = Array.from({ length: 32 }, () => rng.int(0, 15).toString(16)).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20)}`;
};

/** What is said in this time is one piece of voice, with its own name. */
const PHRASE_MS = 3000;

/** `MediaRecorder`: hands over what it has every so often if asked to, when it is asked for it and at the end. */
class Recorder {
  state = "inactive";
  mimeType = "audio/webm";
  stream = { getTracks: () => [{ stop() {} }] };
  ondataavailable: ((event: { data: FakeBlob }) => void) | null = null;
  onstop: (() => void) | null = null;
  onerror: (() => void) | null = null;
  /** Everything said so far: until the page hands it to the phone, it is only in its memory. */
  heard = "";
  /** What it has not handed over yet. */
  private kept = "";
  private since = 0;
  private readonly cancels: (() => void)[] = [];

  constructor(private readonly page: Page) {}

  start(ms?: number) {
    this.state = "recording";
    this.page.recorder = this;
    this.since = this.page.browser.clock.now;
    this.every(PHRASE_MS, () => this.hear());
    if (ms) this.every(ms, () => this.give());
  }
  private every(ms: number, run: () => void) {
    const i = this.cancels.length;
    const again = () => {
      this.cancels[i] = this.page.after(ms, () => {
        run();
        if (this.state === "recording") again();
      });
    };
    again();
  }
  requestData() {
    this.page.after(5, () => this.state === "recording" && this.give());
  }
  stop() {
    if (this.state === "inactive") throw new DOMException("It is not recording", "InvalidStateError");
    this.state = "inactive";
    for (const cancel of this.cancels) cancel();
    this.page.after(this.page.browser.rng.int(2, 60), () => {
      this.give();
      this.onstop?.();
      this.page.after(PAINT_MS, () => this.page.recorder === this && (this.page.recorder = null));
    });
  }
  private hear() {
    const { clock } = this.page.browser;
    const said = clock.now - this.since >= 100 && !this.page.browser.mute;
    this.since = clock.now;
    if (!said) return;
    const token = `${this.page.browser.capture("voz", this.page)} `;
    this.heard += token;
    this.kept += token;
  }
  private give() {
    this.hear();
    const [data, weight] = [this.kept, this.kept ? 30_000 : 0];
    this.kept = "";
    this.ondataavailable?.({ data: new FakeBlob(data ? [data] : [], { type: this.mimeType, weight }) });
  }
}

export class Tab {
  page: Page | null = null;
  constructor(readonly browser: Browser, readonly name: string) {}
  open(route: Route) {
    this.page?.close();
    // Whoever comes back after signing out signs in with the same account.
    this.browser.server.session = true;
    this.page = new Page(this.browser, this, route);
  }
}

/** A phone or a computer with Coti open in one or two tabs, its storage, its signal and its microphone. */
export class Browser {
  readonly clock = new Clock();
  readonly disk: Disk;
  readonly server: Server;
  readonly network: Network;
  readonly tabs: Tab[];
  readonly errors: unknown[] = [];
  /** What the microphone does when asked for: it is allowed, refused, or the question stays without an answer. */
  permission: "allowed" | "refused" | "unanswered" = "allowed";
  /** Another app has the microphone: it records nothing. */
  mute = false;
  /** Where the chance of the step under way comes from. */
  rng: Rng;
  private channels: { page: Page; onmessage: ((event: { data: unknown }) => void) | null }[] = [];

  constructor(
    readonly screens: Screens,
    readonly phone: boolean,
    seed: number,
    private readonly hooks: Watch & { closing: (page: Page) => void; leaving: (page: Page) => void; captured: (kind: string, page: Page) => string; note: (what: string) => void }
  ) {
    this.rng = rngOf(seed);
    this.disk = new Disk(this.clock, () => this.rng, hooks);
    this.server = new Server(this.clock, hooks.note);
    this.network = new Network(this.clock, () => this.rng, this.server);
    this.tabs = [new Tab(this, "tab 1"), new Tab(this, "tab 2")];
  }

  note = (what: string) => this.hooks.note(what);
  onClose = (page: Page) => this.hooks.closing(page);
  onLeave = (page: Page) => this.hooks.leaving(page);
  capture = (kind: string, page: Page) => this.hooks.captured(kind, page);
  pages = () => this.tabs.flatMap((t) => (t.page ? [t.page] : []));

  setOnline(online: boolean) {
    if (this.network.online === online) return;
    if (online) this.network.online = true;
    else this.network.cut();
    for (const page of this.pages()) page.after(0, () => page.dispatch("window", online ? "online" : "offline"));
  }

  microphone(page: Page): Promise<unknown> {
    return new Promise((resolve, reject) => {
      if (this.permission === "unanswered") return;
      page.after(this.rng.int(20, 2500), () => (this.permission === "refused" ? reject(new DOMException("No", "NotAllowedError")) : resolve({ getTracks: () => [{ stop() {} }] })));
    });
  }

  channel(page: Page) {
    const { channels, rng } = this;
    return class {
      private readonly end = { page, onmessage: null as ((event: { data: unknown }) => void) | null };
      constructor() {
        channels.push(this.end);
      }
      set onmessage(react: (event: { data: unknown }) => void) {
        this.end.onmessage = react;
      }
      postMessage(data: unknown) {
        for (const other of channels) if (other.page !== page) other.page.after(rng.int(0, 10), () => other.onmessage?.({ data }));
      }
    };
  }

  readonly windows: Window[] = [];
  /** The sequence is over. happy-dom holds on to every window until it is told. */
  async end() {
    for (const page of this.pages()) page.close();
    await Promise.all(this.windows.map((w) => w.happyDOM.close()));
  }

  /** Lets time go by. */
  async wait(ms: number) {
    await this.clock.wait(ms);
  }
  settle = settle;
}
