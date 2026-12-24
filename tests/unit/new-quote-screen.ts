import { createContext, createElement, cloneElement, useContext, useState, type ReactElement, type ReactNode } from "react";
import { vi } from "vitest";
import type { Quote } from "@/lib/types";
import type { NewQuoteExample } from "@/lib/templates";
import { MiniDocument, MiniElement } from "./mini-dom";

/**
 * "Nueva cotización" used as the contractor does: what they tap, write, photograph and record, and what they then see.
 * Only the edges are fake: the phone's database, the camera, the microphone and the server.
 */

// ---------- The phone's database. It outlives a reload and is shared by the tabs. ----------

export const phone = {
  disk: new Map<string, unknown>(),
  /** What it refuses to save, as when there is no space left. */
  refuses: (() => false) as (key: string) => boolean,
  /** While it is set, nothing is read or written: a slow phone. */
  busy: null as Promise<void> | null,
};
/** What comes back from the database is a copy: never the same object that was saved. */
const copy = (value: unknown): unknown => {
  if (value instanceof File) return new File([value], value.name, { type: value.type });
  if (value instanceof Blob) return new Blob([value], { type: value.type });
  if (Array.isArray(value)) return value.map(copy);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, copy(v)]));
  return value;
};
vi.mock("@/lib/client/local-db", () => ({
  whenErased: () => {},
  erase: async (prefixes: string[]) => {
    await phone.busy;
    for (const k of [...phone.disk.keys()]) if (prefixes.some((p) => k.startsWith(p))) phone.disk.delete(k);
  },
  write: async (entries: [string, unknown][]) => {
    const saved = entries.map(([k, v]): [string, unknown] => [k, copy(v)]);
    await phone.busy;
    if (saved.some(([k, v]) => v !== undefined && phone.refuses(k))) throw new DOMException("No space", "QuotaExceededError");
    for (const [k, v] of saved) if (v === undefined) phone.disk.delete(k);
    else phone.disk.set(k, v);
  },
  readAll: async (prefix: string) => {
    await phone.busy;
    return [...phone.disk].filter(([k]) => k.startsWith(prefix)).map(([k, v]) => [k.slice(prefix.length), copy(v)]);
  },
}));

// ---------- The camera: a photo is ready when the test lets it through. ----------

export const camera = { reducing: null as Promise<void> | null };
vi.mock("@/lib/client/compress-image", () => ({
  compressImages: async (files: File[]) => {
    await camera.reducing;
    return files.map((f) => (f.name.startsWith("broken") ? null : f));
  },
}));

// ---------- The microphone. ----------

const mic = { permission: null as Promise<void> | null, current: null as FakeRecorder | null };
class FakeRecorder {
  static isTypeSupported = () => true;
  mimeType = "audio/webm";
  state = "inactive";
  ondataavailable: (e: { data: Blob }) => void = () => {};
  onstop: () => void = () => {};
  start() {
    this.state = "recording";
    mic.current = this;
  }
  hear(words: string) {
    this.ondataavailable({ data: new Blob([words]) });
  }
  requestData() {}
  stop() {
    if (this.state === "inactive") return;
    this.state = "inactive";
    queueMicrotask(() => this.onstop());
  }
}

// ---------- The server. ----------

export type Sent = { key: string; photos: string[]; voice: string | null; note: string };
type Reply = "ready" | "no signal" | { status: number; error: string };
export const server = { sent: [] as Sent[], reply: async (): Promise<Reply> => "ready" };
async function receive(_: string, { headers, body }: RequestInit): Promise<Response> {
  const form = body as FormData;
  const key = new Headers(headers).get("idempotency-key")!;
  const voice = form.get("audio") as File | null;
  server.sent.push({
    key,
    photos: (form.getAll("photos") as File[]).map((f) => f.name),
    voice: voice && (await voice.text()),
    note: (form.get("note") as string | null) ?? "",
  });
  const reply = await server.reply();
  if (reply === "no signal") throw new TypeError("Failed to fetch");
  if (reply !== "ready") return new Response(JSON.stringify({ error: reply.error }), { status: reply.status });
  const quote = { id: key, folio: "COT-1", client: { name: "" }, items: [], steps: [] } as unknown as Quote;
  return new Response(JSON.stringify({ quote, demo: false }));
}

/** Something that waits until the test says so. */
export function gate() {
  let open: () => void = () => {};
  const wait = new Promise<void>((resolve) => (open = resolve));
  return { wait, open };
}
/** The server takes its time: the answer is given with the returned function. */
export function serverWaits(): (reply: Reply) => void {
  let answer: (reply: Reply) => void = () => {};
  const waiting = new Promise<Reply>((resolve) => (answer = resolve));
  server.reply = () => waiting;
  return (reply) => {
    server.reply = async () => reply;
    answer(reply);
  };
}

// ---------- What surrounds the screen and does not matter here. ----------

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh() {}, push() {} }) }));
vi.mock("sonner", () => ({ toast: { error() {}, success() {} } }));
vi.mock("@/components/AppLink", () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => createElement("a", { href }, children),
}));
vi.mock("@/lib/client/notifications", () => ({ disableNotifications: async () => {} }));
vi.mock("@/components/ui/alert-dialog", () => {
  const Dialog = createContext<{ open: boolean; set: (open: boolean) => void }>({ open: false, set: () => {} });
  const Part = ({ children }: { children?: ReactNode }) => children;
  const Choice = ({ children, onClick }: { children: ReactNode; onClick?: () => void }) => {
    const { set } = useContext(Dialog);
    return createElement("button", { onClick: () => (onClick?.(), set(false)) }, children);
  };
  return {
    AlertDialog: ({ children, open, onOpenChange }: { children: ReactNode; open?: boolean; onOpenChange?: (open: boolean) => void }) => {
      const [own, setOwn] = useState(false);
      return createElement(Dialog.Provider, { value: { open: open ?? own, set: onOpenChange ?? setOwn } }, children);
    },
    AlertDialogTrigger: ({ children }: { children: ReactElement<{ onClick: () => void }> }) => {
      const { set } = useContext(Dialog);
      return cloneElement(children, { onClick: () => set(true) });
    },
    AlertDialogContent: ({ children }: { children: ReactNode }) =>
      useContext(Dialog).open ? createElement("div", { role: "alertdialog" }, children) : null,
    AlertDialogAction: Choice,
    AlertDialogCancel: Choice,
    AlertDialogHeader: Part,
    AlertDialogFooter: Part,
    AlertDialogTitle: Part,
    AlertDialogDescription: Part,
  };
});

// ---------- The browser. ----------

/** What each preview address shows. A released one shows nothing. */
const previews = new Map<string, Blob>();
let previewCount = 0;

/** Call it before each test. */
export function newPhone() {
  phone.disk.clear();
  phone.refuses = () => false;
  phone.busy = null;
  camera.reducing = null;
  mic.permission = null;
  mic.current = null;
  server.sent = [];
  server.reply = async () => "ready";
  previews.clear();
  // The rest of the clock is real, so that promises and React move on their own.
  vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("BroadcastChannel", undefined);
  vi.stubGlobal("MediaRecorder", FakeRecorder);
  vi.stubGlobal("fetch", receive);
  vi.stubGlobal("requestAnimationFrame", (fn: () => void) => setTimeout(fn, 0));
  vi.stubGlobal("navigator", {
    onLine: true,
    userAgent: "",
    mediaDevices: {
      getUserMedia: async () => {
        await mic.permission;
        return { getTracks: () => [] };
      },
    },
  });
  vi.spyOn(URL, "createObjectURL").mockImplementation((blob) => {
    const url = `blob:${++previewCount}`;
    previews.set(url, blob as Blob);
    return url;
  });
  vi.spyOn(URL, "revokeObjectURL").mockImplementation((url) => void previews.delete(url));
}

export function putAwayPhone() {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
}

export const photo = (name: string) => new File([name], name, { type: "image/jpeg" });

export type Page = Awaited<ReturnType<typeof openPage>>;

/** A load of the page: the code starts from scratch and only what the phone saved remains. Another call is another tab. */
export async function openPage(business = "b1", example: NewQuoteExample | null = null) {
  const document = new MiniDocument();
  const window = Object.assign(new EventTarget(), {
    document,
    HTMLIFrameElement: class {},
    navigator,
    matchMedia: () => ({ matches: false }),
    scrollTo() {},
    location: { reload() {}, assign() {} },
  });
  document.defaultView = window;
  /** The tab in front. */
  const lookAt = () => {
    vi.stubGlobal("window", window);
    vi.stubGlobal("document", document);
  };
  lookAt();
  vi.resetModules();
  const { act } = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { default: NewQuote } = await import("@/components/new-quote/NewQuote");
  const { default: SignOutButton } = await import("@/components/SignOutButton");
  const outbox = await import("@/lib/client/outbox");

  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container as unknown as Element);
  const announced: string[] = [];
  /** Does something and waits for all it sets off that is not being held. */
  const settle = async (action: () => void = () => {}) => {
    lookAt();
    await act(async () => {
      action();
      for (let i = 0; i < 12; i++) await new Promise((resolve) => setTimeout(resolve, 0));
    });
  };
  const show = (screen: ReactElement, account: string) =>
    settle(() => {
      root.render(screen);
      // components/Offline.tsx does it on every screen.
      void outbox.openOutbox(account, (quote) => announced.push(quote.id));
    });
  await show(createElement(NewQuote, { key: business, business, initialExample: example }), business);

  const all = (tag: string) => container.all().filter((e) => e.tagName === tag.toUpperCase());
  const button = (name: string) => {
    const found = all("button").find((b) => (b.getAttribute("aria-label") ?? b.read()) === name);
    if (!found) throw new Error(`There is no "${name}" button: ${all("button").map((b) => b.getAttribute("aria-label") ?? b.read()).join(" | ")}`);
    return found;
  };
  const tap = (name: string) => settle(() => button(name).fire("click"));

  return {
    announced,
    settle,
    tap,
    doubleTap: (name: string) =>
      settle(() => {
        const target = button(name);
        target.fire("click");
        target.fire("click");
      }),
    write: (note: string) =>
      settle(() => {
        const field = all("textarea")[0];
        // Past the setter that React puts on the element, as the browser does when someone types.
        Object.getOwnPropertyDescriptor(MiniElement.prototype, "value")!.set!.call(field, note);
        field.fire("input");
      }),
    addPhotos: (...names: string[]) =>
      settle(() => {
        const input = all("input").find((i) => i.type === "file")!;
        input.files = names.map(photo);
        input.fire("change");
      }),
    startRecording: () => {
      vi.advanceTimersByTime(1000);
      return tap("Grabar nota de voz");
    },
    /** What the microphone has heard so far, after some seconds. */
    say: (words: string, seconds = 3) =>
      settle(() => {
        vi.advanceTimersByTime(seconds * 1000);
        mic.current!.hear(words);
      }),
    async record(words: string, seconds = 3) {
      await this.startRecording();
      await this.say(words, seconds);
      await tap("Terminar grabación");
    },
    /** To another section of Coti and back, without reloading. */
    leave: () => show(createElement("p", null, "Mis precios"), business),
    comeBack: (account = business) => show(createElement(NewQuote, { key: account, business: account, initialExample: example }), account),
    async signOutErasing() {
      await show(createElement(SignOutButton), business);
      await tap("Cerrar sesión");
      await tap("Borrar y cerrar sesión");
    },

    can: (name: string) => !button(name).hasAttribute("disabled"),
    /** What the form holds. A photo whose preview was released shows as "?". */
    async form() {
      const voice = all("audio")[0]?.getAttribute("src");
      return {
        photos: all("img")
          .filter((i) => i.getAttribute("alt")?.startsWith("Foto "))
          .map((i) => (previews.get(i.getAttribute("src")!) as File | undefined)?.name ?? "?"),
        voice: voice ? ((await previews.get(voice)?.text()) ?? "?") : null,
        note: all("textarea")[0].value,
      };
    },
    /** Each quote left to send, as its notice tells it. */
    waiting: () => {
      const section = all("section").find((s) => s.getAttribute("aria-label") === "Cotizaciones por mandar");
      return section ? section.childNodes.map((n) => (n as MiniElement).read()) : [];
    },
    text: () => container.read(),
  };
}

export const letPermission = (permission: Promise<void> | null) => void (mic.permission = permission);
