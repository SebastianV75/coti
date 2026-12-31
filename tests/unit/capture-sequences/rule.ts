import { SLOW_READ_MS } from "@/components/new-quote/capture";
import { tokensIn, type Browser, type Page, type Tab } from "./browser";
import type { KnownError } from "./known-errors";
import type { Client } from "./storage";

/*
 * THE RULE
 *
 * Everything the person captured (each word, each photo, each piece of voice, each extra) is, after every step:
 *   1. on the server, or
 *   2. on the phone, or on the screen of a tab that is still open; and in the end, with signal and a phone that works,
 *      it reaches the server or can be seen again on opening Coti, or
 *   3. gone, but the app had said so: "no cierres Coti", "se pierde al cerrar sesión", "solo caben 6 fotos".
 * And no quote is made twice: no two quotes have exactly the same photos, voice and note, unless the person had seen the
 * first one made and tapped "Generar" again; and each capture is in no more quotes than times they tapped it. A voice
 * they went on without is not in one quote while another one has the rest of it alone, unless they also sent that alone.
 *
 * And no extra comes back: with only one tab, what the person cancelled, replaced or deleted, or an older version of an
 * extra that was on the server when the page opened, is not in the form at the end. One that the server saves later is
 * offered with the same id, and sending it again does not charge it twice. A phone whose localStorage was full is left
 * out: if its database does not answer either, there is nowhere to note that it is gone.
 *
 * What does NOT count as lost:
 *   - What the person deleted or replaced themselves, where they could see it: erasing the text, taking a photo out,
 *     "Borrar y grabar otra vez", "Empezar de cero", "Descartar", "Cancelar" on an extra, "Borrar y cerrar sesión".
 *     Only while it was a draft. If it was also in a quote on its way, taking it out of the form does not excuse the
 *     quote for losing it. "Seguir sin la nota de voz" excuses the voice only if the rest of that quote arrives.
 *   - What was captured less than `SAVING_MS` before closing the page and was still being saved for the first time. No
 *     app can hold on to it. It never applies to something that was already on the phone.
 *     A phone that does not answer when it is asked to open its database counts as saving, for photos and voice only,
 *     until the app gives up on it (`OPEN_TIMEOUT_MS`, 3 s): before that the app cannot tell it from a slow one, and
 *     photos and voice fit nowhere else. It does not count once the app gave up, nor if the phone refused to save it.
 *     Text does not have this excuse: it fits in localStorage, which answers at once.
 *   - The text of a new quote written while `/nueva` reads the draft of the phone, if the page closes less than
 *     `SLOW_READ_MS` (1 s) after that read began, there or on the next screen. Until it answers, that text is saved
 *     nowhere: noted in localStorage, another tab would take it for a draft left halfway. It does not count from that
 *     second on, when the app says that it is not saved, nor once the read answered or failed.
 */
const SAVING_MS = 5000;
/** A photo is also made smaller before it is saved. */
const PHOTO_MS = 12_000;

export type Broken = { what: "lost" | "not recovered" | "duplicated" | "came back" | "the app failed"; token: string; detail: string };

type Fact =
  /** The phone did not let its page save it, or did not answer. */
  | "refused"
  /** The page showed another screen before it was on the phone. */
  | "left"
  /** The page closed while recording it. */
  | "recording"
  /** The person began to write it before the page heard from the phone what it had before. */
  | "early"
  /** The page showed another screen, or closed, without having heard it either. */
  | "unread"
  /** When its page left that screen or closed, it was in a quote already sent that the phone had not saved as such. */
  | "only in a sent quote"
  /** Its page closed after deleting the sent copy that it brought back to the form, and before saving it as a draft. */
  | "between two copies"
  /** It was ready, the draft already had 6 photos and it was not one of them. */
  | "six photos";

export type Thing = {
  token: string;
  at: number;
  /** The page where it was captured. */
  page: Page;
  /** When it was first in the phone's database. In localStorage it is only while the database answers. */
  stored: number | null;
  /** The app is saying, or said and nothing changed since, that closing loses it. */
  warned: boolean;
  /** The person took it out on purpose. */
  removed: boolean;
  /** It was in a quote that they brought back to the form: it is a draft again. */
  returned: boolean;
  /** When the phone deleted the sent copy of what its page has in the form again. Null while the phone has it. */
  back: number | null;
  /** They chose to go on without this voice: what the quote has to carry for that to be fine. */
  without: string[] | null;
  /** Its page closed while it was being saved for the first time. */
  unfinished: boolean;
  /** Its page closed in the first second of reading the draft of the phone. */
  unread: boolean;
  /** How many times they tapped "Generar" with it. */
  taps: number;
  /** A screen that has it in the form also showed its quote already made. */
  seenMade: boolean;
  /** How many of those taps were after seeing it. */
  tapsAgain: number;
  /** The pages that have had it. */
  heldBy: Set<Client>;
  /** The pages that have had it in the form. */
  writtenIn: Set<Client>;
  /** When each tab last saved it on the phone. */
  savedIn: Map<Tab, number>;
  /**
   * Its last copy on the phone was replaced by the work of a page that did not have it and was already open when
   * another tab saved it. It says what kind of copy: the draft or a form.
   */
  replaced: "draft" | "unsaved" | null;
  /** What else happened to it, for `known-errors.ts`. */
  facts: Set<Fact>;
  gone: string | null;
};

const CLOSING_LOSES_DRAFT = /No cierres Coti hasta generar|no se guarda si cierras Coti/;
const CLOSING_LOSES_PENDING = /no cierres Coti\./;
const CLOSING_LOSES_EXTRA = /No salgas de aquí hasta (mandar|guardar) el extra/;

const isShown = (page: Page, element: Element) => !(page.browser.phone && element.closest('[class~="max-lg:hidden"]'));

/** What the capture screen has: the text, the photos and the voice. */
export function formOf(page: Page): Set<string> {
  const found = tokensIn((page.document.querySelector("#written-note") as HTMLTextAreaElement | null)?.value);
  for (const media of page.document.querySelectorAll("li img, audio")) tokensIn(page.blobs.get(media.getAttribute("src") ?? ""), found);
  return found;
}
export const extraFieldOf = (page: Page) => page.document.querySelector<HTMLTextAreaElement>('form[aria-label="Cobrar un extra"] textarea');

const kind = (token: string) => token.split("-")[0];

export class Ledger {
  readonly things = new Map<string, Thing>();
  /** What is left in the closed sheet of an extra: it is there when the sheet opens again. */
  readonly closedSheets = new Map<Page, Set<string>>();
  /** Voice notes being recorded while the app says that closing loses them: also what is still to be recorded. */
  private readonly warnedVoices = new Set<Page["recorder"]>();
  /** Tabs where the person emptied the form and the phone has not heard yet, and since when that page was open. */
  private readonly emptied = new Map<Tab, number>();
  private readonly made = new Map<string, number>();
  /** What was sent from a form that had no voice, each time. */
  private readonly sentWithoutVoice = new Set<string>();

  /** `known`: the errors that do not break a sequence, because they have an issue. */
  constructor(private readonly browser: () => Browser, private readonly note: (what: string) => void, private readonly known: readonly KnownError[]) {}

  /** A name for something new, which will be looked for everywhere. It counts from `captured`. */
  name(kind: string): string {
    const made = (this.made.get(kind) ?? 0) + 1;
    this.made.set(kind, made);
    // With two figures none is the beginning of another: Coti joins two notes when one begins with the other.
    return `${kind}-${String(made).padStart(2, "0")}`;
  }
  captured(token: string, page: Page, early = !this.hasRead(page)) {
    const facts = new Set<Fact>(early ? ["early"] : []);
    this.things.set(token, { token, at: this.browser().clock.now, page, stored: null, warned: kind(token) === "voz" && this.warnedVoices.has(page.recorder), removed: false, returned: false, back: null, without: null, unfinished: false, unread: false, taps: 0, seenMade: false, tapsAgain: 0, heldBy: new Set([page]), writtenIn: new Set([page]), savedIn: new Map(), replaced: null, facts, gone: null });
  }

  private each(tokens: Iterable<string>, change: (thing: Thing) => void) {
    for (const token of tokens) {
      const thing = this.things.get(token);
      if (thing) change(thing);
    }
  }

  private onServer(): Set<string> {
    const { quotes, extras } = this.browser().server;
    return tokensIn([quotes, extras.map((e) => e.concept)]);
  }
  private onPhone(): Map<string, "draft" | "unsaved" | "other"> {
    const { records, local } = this.browser().disk;
    const found = new Map<string, "draft" | "unsaved" | "other">();
    for (const [key, value] of local) for (const token of tokensIn(value)) found.set(token, key.startsWith("coti:unsaved/") ? "unsaved" : "draft");
    for (const [key, value] of records) {
      const kind = key.startsWith("draft/") ? "draft" : key.startsWith("unsaved/") ? "unsaved" : "other";
      for (const token of tokensIn(value)) if (kind === "other" || !found.has(token)) found.set(token, kind);
    }
    return found;
  }
  private inOutbox = () => tokensIn([...this.browser().disk.records].filter(([key]) => key.startsWith("outbox/")).map(([, value]) => value));
  /** Quotes that already left the form: on the phone, on their way or waiting in the tab that sent them. */
  private inShipments(): Set<string> {
    const found = this.inOutbox();
    // What another tab lists, and sends, it read from the phone. If it is no longer there, it went back to a form.
    const own = (page: Client, waiting: unknown) => this.each(tokensIn(waiting), (t) => void (t.writtenIn.has(page) && found.add(t.token)));
    for (const { page, url, carries } of this.browser().network.flights) if (url === "/api/quotes") own(page, carries);
    for (const page of this.browser().pages()) own(page, page.started?.memory()[1]);
    return found;
  }
  /** What `page` would save as its own work, unlike the quotes waiting to be sent, which every tab lists. */
  private work(page: Page): Set<string> {
    const found = formOf(page);
    tokensIn(extraFieldOf(page)?.value, found);
    tokensIn(page.started?.memory()[0], found);
    tokensIn(page.recorder?.heard, found);
    return found;
  }
  /** Everything an open page holds, whether or not its current screen shows it. */
  private held(page: Page, reducing = true): Set<string> {
    const found = this.work(page);
    tokensIn(page.started?.memory()[1], found);
    for (const { page: of, carries } of this.browser().network.flights) if (of === page) tokensIn(carries, found);
    for (const token of this.closedSheets.get(page) ?? []) if (page.shown.route === "/cotizacion/q1") found.add(token);
    if (reducing) for (const token of this.beingReduced(page)) found.add(token);
    return found;
  }
  /** Photos chosen in `page` that it is still making smaller: no screen shows them yet. */
  private beingReduced(page: Page): string[] {
    if (page.settling === 0) return [];
    return [...this.things.values()].filter((t) => t.page === page && t.token.startsWith("foto") && !t.stored).map((t) => t.token);
  }

  /** The person took this out of a draft. */
  removed(tokens: Iterable<string>) {
    const shipped = this.inShipments();
    this.each(tokens, (t) => void (t.removed ||= t.returned || !shipped.has(t.token)));
  }
  /** The person emptied the form of `page`. If it closes before the phone hears of it, the next page of the tab tells it. */
  startedOver(page: Page) {
    this.removed([...formOf(page), ...this.beingReduced(page)]);
    this.emptied.set(page.tab, page.opened);
  }
  /** The person brought a quote that was waiting back to the form. */
  returned = (tokens: Iterable<string>) => this.each(tokens, (t) => void (t.returned = true));
  /** The person threw away a quote that was waiting. */
  discarded = (tokens: Iterable<string>) => this.each(tokens, (t) => void (t.removed = true));
  /** The person deleted everything they had on this phone. */
  erasedAll() {
    const saved = this.onServer();
    for (const t of this.things.values()) t.removed ||= !saved.has(t.token);
  }
  /** The voice of a quote the person chose to send without it. `null`: it goes again. */
  without(voice: Iterable<string>, rest: string[] | null) {
    this.each(voice, (t) => void (t.without = rest));
  }
  tapped(tokens: string[]) {
    if (!tokens.some((t) => kind(t) === "voz")) this.sentWithoutVoice.add([...tokens].sort().join());
    this.each(tokens, (t) => {
      t.taps++;
      if (t.seenMade) t.tapsAgain++;
      t.returned = false;
    });
  }
  /** Signing out was accepted knowing that what is only on screen is lost. */
  acceptedLoss = (page: Page) => this.each(this.held(page), (t) => void (t.warned ||= !this.onPhone().has(t.token)));

  /** What the phone had before the last change. */
  private before: ReturnType<Ledger["onPhone"]> = new Map();
  /** `by` finished saving or deleting something on the phone. */
  phoneChanged(by: Client, values: unknown[]) {
    const now = this.onPhone();
    const { clock } = this.browser();
    const saved = tokensIn(values);
    // The work that takes its place may come from a page that already closed, and be saved by the next one.
    const authors = new Set([...saved].flatMap((token) => this.things.get(token)?.page ?? []));
    const { tab } = by as Page;
    const since = (p: Page) => Math.min(p.opened, this.emptied.get(p.tab) ?? Infinity);
    this.each(now.keys(), (t) => {
      t.replaced = null;
      t.back = null;
    });
    this.each(tokensIn([...this.browser().disk.records.values()]), (t) => {
      t.stored ??= this.browser().clock.now;
      t.warned = false;
    });
    const page = this.browser().pages().find((p) => p === by);
    const its = page ? this.work(page) : new Set<string>();
    for (const [token, kind] of this.before) {
      if (now.has(token)) continue;
      this.each([token], (t) => {
        if (kind === "other") {
          if (page && its.has(token)) t.back = clock.now;
          return;
        }
        const unseen = [...(page && !its.has(token) ? [page] : []), ...[...authors].filter((author) => !t.writtenIn.has(author))];
        if (unseen.some((p) => [...t.savedIn].some(([other, at]) => other !== p.tab && since(p) <= at))) t.replaced = kind;
      });
    }
    this.each(saved, (t) => void t.savedIn.set(tab, clock.now));
    this.emptied.delete(tab);
    this.before = now;
  }
  phoneRefused = (values: unknown[]) => this.each(tokensIn(values), (t) => void t.facts.add("refused"));

  /** What the screen of `page` says right now. */
  look(page: Page) {
    const { document } = page;
    const alerts = [...document.querySelectorAll('[role="alert"], [role="status"]')].filter((a) => isShown(page, a));
    const phone = this.onPhone();
    const warn = (tokens: Iterable<string>) =>
      this.each(tokens, (t) => {
        if (phone.has(t.token)) return;
        t.warned = true;
        this.note("the app warned that closing loses it");
      });
    if (alerts.some((a) => CLOSING_LOSES_DRAFT.test(a.textContent ?? ""))) {
      warn([...formOf(page), ...tokensIn(page.recorder?.heard)]);
      this.warnedVoices.add(page.recorder);
    } else this.warnedVoices.delete(page.recorder);
    // The strip of every screen, which tells about what the capture screen is not showing.
    const strips = alerts.filter((a) => a.getAttribute("role") === "status" && !a.closest('[aria-label="Datos del trabajo"]')).map((a) => a.textContent ?? "");
    if (page.started && page.shown.route !== "/nueva" && strips.some((text) => CLOSING_LOSES_DRAFT.test(text))) warn(tokensIn(page.started.memory()[0]));
    if (page.started && strips.some((text) => CLOSING_LOSES_PENDING.test(text))) warn(tokensIn(page.started.memory()[3]));
    const extra = tokensIn(extraFieldOf(page)?.value);
    if (alerts.some((a) => CLOSING_LOSES_EXTRA.test(a.textContent ?? ""))) warn(extra);
    // Without the notice in front of them, the one of before no longer counts.
    else this.each(extra, (t) => void (t.warned = false));
    if (page.started && document.querySelector('[aria-label="Cotizaciones por mandar"]')) {
      const items = page.started.memory()[1] as unknown[];
      [...document.querySelectorAll('[aria-label="Cotizaciones por mandar"] > *')].forEach((item, i) => {
        if (isShown(page, item) && CLOSING_LOSES_PENDING.test(item.textContent ?? "")) warn(tokensIn(items[i]));
      });
    }
    if ([...document.querySelectorAll("button")].some((b) => b.textContent?.includes("Hacer otra cotización"))) {
      const server = this.onServer();
      this.each(formOf(page), (t) => void (t.seenMade ||= server.has(t.token)));
    }
    if (page.images > 0) return;
    const said = alerts.some((a) => a.textContent?.includes("Solo caben 6 fotos"));
    const full = page.started?.memory()[0].photos.length === 6;
    if (!said && !full) return;
    const held = this.held(page, false);
    for (const t of this.things.values()) {
      if (t.gone || t.page !== page || !t.token.startsWith("foto") || held.has(t.token) || t.stored) continue;
      if (full) t.facts.add("six photos");
      if (!said) continue;
      t.gone = "the app said it does not fit";
      this.note("the app warned that a photo does not fit");
    }
  }

  /** Whether `page` has heard from the phone what its screen had left halfway. */
  hasRead = (page: Page) => this.browser().disk.answered.get(page)?.has(page.shown.route === "/nueva" ? "draft/" : "unsaved/") ?? false;

  /** `page` is about to show another screen. */
  leaving(page: Page) {
    this.look(page);
    const phone = this.onPhone();
    const sent = tokensIn(page.started?.memory()[1]);
    for (const { page: of, url, carries } of this.browser().network.flights) if (of === page && url === "/api/quotes") tokensIn(carries, sent);
    const recorded = tokensIn(page.recorder?.heard);
    const written = this.work(page);
    const shipped = this.inOutbox();
    this.each(this.held(page), ({ token, stored, facts, page: of }) => {
      // The draft it was made from may still be there, but the next one takes its place.
      if (sent.has(token) && !shipped.has(token) && !(phone.has(token) && written.has(token))) facts.add("only in a sent quote");
      else if (phone.has(token)) facts.delete("only in a sent quote");
      if (of !== page) return;
      if (recorded.has(token)) facts.add("recording");
      if (stored === null && page.alive) facts.add("left");
      if (!this.hasRead(page)) facts.add("unread");
    });
  }

  /** `page` is about to close. */
  closing(page: Page) {
    this.leaving(page);
    const { clock, disk } = this.browser();
    const busy = !page.ready || page.settling > 0 || disk.isBusy(page);
    const unanswered = disk.isUnanswered(page);
    const held = this.held(page);
    for (const t of this.things.values()) {
      const media = ["foto", "voz"].includes(kind(t.token));
      const recent = clock.now - t.at < (t.token.startsWith("foto") ? PHOTO_MS : SAVING_MS);
      // From a screen that is gone, only what it had time to ask the phone to save.
      const saving = held.has(t.token) || (t.page === page && !t.facts.has("unread"));
      // Also from the next screen: the read goes on.
      const reading = t.facts.has("unread") && !(page.shown.route === "/nueva" && this.hasRead(page)) && clock.now - page.readingSince < SLOW_READ_MS;
      if (reading && t.page === page && kind(t.token) === "muro" && held.has(t.token) && !t.stored) t.unread = true;
      if ((busy || (unanswered && media && !t.facts.has("refused"))) && recent && saving && !t.stored) t.unfinished = true;
      if (busy && held.has(t.token) && t.back !== null && clock.now - t.back < SAVING_MS) t.facts.add("between two copies");
    }
    this.closedSheets.delete(page);
  }

  /** Looks at everything. The first thing that breaks the rule, or null. */
  check(): Broken | null {
    const browser = this.browser();
    const [error] = browser.errors;
    if (error) return { what: "the app failed", token: "", detail: error instanceof Error ? (error.stack ?? error.message) : String(error) };
    for (const page of browser.pages()) this.look(page);
    const server = this.onServer();
    // What it already received is finished even if the page is gone.
    const building = tokensIn([...browser.server.building.values()].map((b) => b.body));
    const alive = new Set([...server, ...this.onPhone().keys()]);
    for (const page of browser.pages()) {
      for (const token of this.held(page)) {
        alive.add(token);
        this.things.get(token)?.heldBy.add(page);
      }
      this.each(this.work(page), (t) => void t.writtenIn.add(page));
    }
    for (const thing of this.things.values()) {
      if (thing.gone) continue;
      if (alive.has(thing.token)) {
        thing.unfinished = false;
        thing.unread = false;
        continue;
      }
      if (building.has(thing.token)) continue;
      // Whoever had it is still saving it.
      if ([...thing.heldBy].some((page) => page.alive && browser.disk.isBusy(page))) continue;
      thing.gone = this.excuse(thing, server) ?? this.knownError(thing);
      if (!thing.gone) return { what: "lost", token: thing.token, detail: "It is not on the server, nor on the phone, nor on any screen, and the app never said it was lost." };
      this.note(`gone: ${thing.gone}`);
    }
    return this.duplicated();
  }

  private excuse(thing: Thing, server: Set<string>): string | null {
    if (thing.removed) return "the person removed it";
    if (thing.without?.every((token) => server.has(token))) return "the person went on without the voice";
    if (thing.warned) return "the app had warned about it";
    if (thing.unfinished) return "it was closed while it was being saved";
    if (thing.unread) return "it was closed in the first second of reading the draft";
    return null;
  }

  private knownError(thing: Thing): string | null {
    const found = this.known.find((e) => e.loses(thing, this.browser()));
    return found ? `known error #${found.issue}` : null;
  }

  private duplicated(): Broken | null {
    const { quotes } = this.browser().server;
    const same = (a: (typeof quotes)[number], b: typeof a) => a.photos.join() === b.photos.join() && a.voice === b.voice && a.note === b.note;
    const wanted = (quote: unknown) => 1 + Math.min(...[...tokensIn(quote)].map((token) => this.things.get(token)?.tapsAgain ?? 0));
    const twice = quotes.find((quote, i) => quotes.slice(0, i + 1).filter((q) => same(q, quote)).length > wanted(quote));
    if (twice) return { what: "duplicated", token: [...tokensIn(twice)][0] ?? "", detail: "Two quotes have exactly the same photos, voice and note." };
    const skipped = (voice: string) => [...tokensIn(voice)].some((token) => this.things.get(token)?.without);
    for (const alone of quotes) {
      if (alone.voice || this.sentWithoutVoice.has([...tokensIn(alone)].sort().join())) continue;
      const whole = quotes.find((q) => q.voice && skipped(q.voice) && same({ ...q, voice: "" }, alone));
      if (whole) return { what: "duplicated", token: [...tokensIn(whole.voice)][0], detail: "One quote has this voice, and another one is the same without it." };
    }
    for (const [i, quote] of quotes.entries()) {
      for (const token of tokensIn(quote)) {
        const copies = quotes.slice(0, i + 1).filter((q) => tokensIn(q).has(token)).length;
        const taps = this.things.get(token)?.taps ?? 0;
        if (copies > taps) return { what: "duplicated", token, detail: `It is in ${copies} quotes, and "Generar" was tapped ${taps} times with it.` };
      }
    }
    for (const token of tokensIn(this.browser().server.extras.map((e) => e.concept))) {
      const copies = this.browser().server.extras.filter((e) => tokensIn(e.concept).has(token)).length;
      if (copies > 1) return { what: "duplicated", token, detail: `It is in ${copies} extras.` };
    }
    return null;
  }

  /** At the end: an extra in the form that should not be there. `texts`: what the form had each time it was opened. `saved`: the extras of the server when the page opened. */
  cameBack(texts: string[], saved: string[]): Broken | null {
    const server = saved.map((concept) => tokensIn(concept));
    for (const text of texts) {
      const tokens = [...tokensIn(text)];
      const removed = tokens.find((token) => this.things.get(token)?.removed);
      const older = tokens.length > 0 && server.some((sent) => tokens.every((token) => sent.has(token)));
      if (removed || older) return { what: "came back", token: removed ?? tokens[0], detail: removed ? "The person had taken it out, and the form offers it again." : "It is on the server, and the form offers an older version of it." };
    }
    return null;
  }

  /** At the end, with everything working again: what is not on the server has to be on the screens just opened. */
  recovered(seen: Set<string>): Broken | null {
    const server = this.onServer();
    for (const thing of this.things.values()) {
      if (thing.gone || server.has(thing.token) || seen.has(thing.token) || this.excuse(thing, server) || this.knownError(thing)) continue;
      return { what: "not recovered", token: thing.token, detail: "With signal and a phone that works, opening Coti again neither sends it nor shows it." };
    }
    return null;
  }
}
