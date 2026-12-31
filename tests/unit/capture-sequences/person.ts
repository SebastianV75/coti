import { tokensIn, type Browser, type Page, type Tab } from "./browser";
import { rngOf, type Rng } from "./clock";
import { ANSWERS, type Answer } from "./network";
import type { Route } from "./page";
import { extraFieldOf, formOf, type Ledger } from "./rule";
import { FakeFile } from "./storage";

/** What a contractor does with Coti, one thing at a time, with the same buttons and fields they have. */

export type Step = { kind: Kind; tab: 0 | 1; wait: number; seed: number; answer: Answer };
export type Hand = { browser: Browser; ledger: Ledger; note: (what: string) => void; answer: Answer };
type Doing = Hand & { rng: Rng; tab: Tab };
/** What was done, to tell it. Null if it was not possible: that button is not there now. */
type Action = (doing: Doing) => Promise<string | null>;

const NOTE_MAX = 2000;

/** The tab on this screen and in front, as whoever is going to use it would leave it. */
async function on({ browser, tab, note }: Doing, route: Route): Promise<Page | null> {
  if (!tab.page) {
    if (!browser.network.online) return null;
    tab.open(route);
    await browser.wait(browser.rng.pick([5, 60, 1500]));
  }
  for (const other of browser.pages()) other.show(other === tab.page);
  const page = tab.page;
  if (page && page.shown.route !== route) {
    if (!(await ready(browser, page))) return null;
    if (page.recorder) note("left the screen while recording");
    if (page.images > 0) note("left the screen with photos being reduced");
    if (browser.network.flights.some((f) => f.page === page && f.url === "/api/quotes")) note("left the screen with a quote on its way");
    page.push(route);
    await browser.wait(600);
  }
  return tab.page?.shown.route === route ? tab.page : null;
}

async function ready(browser: Browser, page: Page): Promise<boolean> {
  for (let i = 0; i < 40 && page.alive && !page.ready; i++) await browser.wait(100);
  await browser.wait(5);
  return page.alive;
}

const nameOf = (button: Element) => button.getAttribute("aria-label") ?? button.textContent ?? "";
/** A button that is on screen and can be tapped. With a question open, only the ones of the question. */
function button(page: Page, name: string, within: ParentNode = page.document): HTMLButtonElement | null {
  const top = [...page.document.querySelectorAll('[role="alertdialog"], [role="dialog"]')].at(-1);
  const place = top && within === page.document ? top : within;
  const found = [...place.querySelectorAll("button")].find((b) => nameOf(b).includes(name));
  const hidden = page.browser.phone && found?.closest('[class~="max-lg:hidden"]');
  return !found || hidden || found.disabled || found.getAttribute("aria-disabled") === "true" ? null : found;
}

async function tap({ browser, ledger }: Doing, page: Page, target: HTMLElement) {
  ledger.look(page);
  target.click();
  await browser.settle();
}

const event = (page: Page, type: string) => new page.window.Event(type, { bubbles: true }) as unknown as Event;
const isHidden = (page: Page, element: Element) => page.browser.phone && element.closest('[class~="max-lg:hidden"]') !== null;

type Field = HTMLTextAreaElement | HTMLInputElement;
/** Leaves `value` in the field like the keyboard does: React hears of it by the event. */
function put(page: Page, field: Field, value: string | ((before: string) => string), captured?: () => void) {
  const { HTMLTextAreaElement: area, HTMLInputElement: input } = page.window;
  field.dispatchEvent(event(page, "beforeinput"));
  const next = typeof value === "string" ? value : value(field.value);
  Object.getOwnPropertyDescriptor((field.tagName === "TEXTAREA" ? area : input).prototype, "value")!.set!.call(field, next);
  captured?.();
  field.dispatchEvent(event(page, "input"));
}

/** Types these words in a field, after what it has. Null if the field did not take them all. */
async function type({ browser, ledger, rng, note }: Doing, page: Page, find: () => Field | null, words: string[], replace = false): Promise<string | null> {
  const early = !page.ready;
  const unread = !ledger.hasRead(page);
  const composing = browser.phone && rng.chance(0.4);
  ledger.look(page);
  for (const word of words) {
    // Its number is typed at once: half of it would be the name of something else.
    const pieces = /^\w+-\d+$/.test(word) ? [word.slice(0, 2), word.slice(2)] : [word];
    for (const [i, piece] of pieces.entries()) {
      const field = find();
      if (!page.alive || !field || field.readOnly || isHidden(page, field)) return null;
      if ((replace ? 0 : field.value.length) + piece.length + 1 > (field.maxLength > 0 ? field.maxLength : NOTE_MAX)) return null;
      const last = i === pieces.length - 1;
      const over = replace;
      replace = false;
      if (over) ledger.removed(tokensIn(field.value), page);
      if (composing && i === 0) field.dispatchEvent(event(page, "compositionstart"));
      put(
        page,
        field,
        (before) => (over ? piece : i === 0 && before ? `${before} ${piece}` : before + piece),
        () => last && pieces.length > 1 && ledger.captured(word, page, unread)
      );
      if (composing && last) field.dispatchEvent(event(page, "compositionend"));
      await browser.wait(rng.int(15, 160));
    }
  }
  if (early) note("wrote before the app was ready");
  if (composing) note("wrote with a predictive keyboard");
  if (!browser.network.online) note("wrote without signal");
  if (!browser.disk.answers) note("wrote while the phone's database did not answer");
  return words.join(" ");
}

const noteField = (page: Page) => () => page.document.querySelector<HTMLTextAreaElement>("#written-note");

const write: Action = async (d) => {
  const page = await on(d, "/nueva");
  if (!page) return null;
  const words = d.rng.chance(0.08) ? [d.ledger.name("muro"), "impermeabilizar ".repeat(d.rng.int(20, 100)).trim()] : [d.ledger.name("muro"), ...(d.rng.chance(0.3) ? [d.ledger.name("muro")] : [])];
  const typed = await type(d, page, noteField(page), words);
  return typed && `writes “${typed.slice(0, 60)}” in the note`;
};

const rewrite: Action = async (d) => {
  const page = await on(d, "/nueva");
  const field = page && noteField(page)();
  if (!page || !field?.value || !page.ready || isHidden(page, field)) return null;
  if (d.rng.chance(0.4)) {
    d.ledger.removed(tokensIn(field.value), page);
    put(page, field, "");
    await d.browser.settle();
    return "erases the whole note";
  }
  const typed = await type(d, page, noteField(page), [d.ledger.name("muro")], true);
  return typed && `replaces the whole note with “${typed}”`;
};

/** The big button: it asks for the microphone, cancels asking or, with a voice note, deletes it and records again. */
const record: Action = async (d) => {
  const page = await on(d, "/nueva");
  if (!page || !(await ready(d.browser, page))) return null;
  d.browser.permission = d.rng.chance(0.85) ? "allowed" : d.rng.pick(["refused", "unanswered"]);
  d.browser.mute = d.rng.chance(0.05);
  const again = button(page, "Borrar y grabar otra vez");
  const target = again ?? button(page, "Grabar nota de voz") ?? button(page, "Cancelar la grabación");
  if (!target) return null;
  const did = nameOf(target);
  if (again) d.ledger.removed(tokensIn(page.blobs.get(page.document.querySelector("audio")?.getAttribute("src") ?? "")), page);
  await tap(d, page, target);
  return `taps “${did}” (the microphone is ${d.browser.mute ? "allowed, but records nothing" : d.browser.permission})`;
};

const stop: Action = async (d) => {
  const page = d.tab.page && (await on(d, "/nueva"));
  const target = page && button(page, "Terminar grabación");
  if (!page || !target) return null;
  await tap(d, page, target);
  return "stops recording";
};

const photos: Action = async (d) => {
  const page = await on(d, "/nueva");
  if (!page || !(await ready(d.browser, page))) return null;
  const input = page.document.querySelector<HTMLInputElement>('input[type="file"][multiple]');
  if (!input || isHidden(page, input)) return null;
  const files = Array.from({ length: d.rng.pick([1, 1, 2, 3, 7]) }, () => {
    const token = d.ledger.name("foto");
    // A light one stays as it is; a heavy one is made smaller.
    return { token, file: new FakeFile([token], `IMG_${token.slice(5)}.jpg`, { type: "image/jpeg", weight: d.rng.chance(0.3) ? 90_000 : 3_000_000, lastModified: 1 }) };
  });
  d.ledger.look(page);
  files.forEach(({ token }) => d.ledger.captured(token, page));
  const wrong = d.rng.chance(0.1) ? [new FakeFile(["%PDF"], "plano.pdf", { type: "application/pdf" })] : [];
  Object.defineProperty(input, "files", { value: [...files.map((f) => f.file), ...wrong], configurable: true });
  input.dispatchEvent(event(page, "change"));
  Reflect.deleteProperty(input, "files");
  await d.browser.settle();
  return `adds ${files.map((f) => f.token).join(", ")}${wrong.length ? " and a PDF" : ""}`;
};

const removePhoto: Action = async (d) => {
  const page = d.tab.page && (await on(d, "/nueva"));
  const options = page ? [...page.document.querySelectorAll("li")].filter((li) => li.querySelector("img") && button(page, "Quitar foto", li)) : [];
  if (!page || options.length === 0) return null;
  const chosen = d.rng.pick(options);
  const which = tokensIn(page.blobs.get(chosen.querySelector("img")!.getAttribute("src")!));
  d.ledger.removed(which, page);
  await tap(d, page, button(page, "Quitar foto", chosen)!);
  return `takes out ${[...which].join()}`;
};

const SKIPS_VOICE = "Se arma sin esta nota de voz";
const generate: Action = async (d) => {
  const page = await on(d, "/nueva");
  const target = page && button(page, "Generar cotización");
  if (!page || !target) return null;
  const all = [...formOf(page)];
  const voice = all.filter((t) => t.startsWith("voz"));
  d.ledger.tapped(all, page);
  // The screen says when the voice does not go; otherwise it goes again, whatever they chose before.
  d.ledger.without(voice, page.document.body.textContent!.includes(SKIPS_VOICE) ? all.filter((t) => !voice.includes(t)) : null);
  await tap(d, page, target);
  return `taps “Generar cotización” with ${all.join(", ")} (${ANSWERS[d.answer]})`;
};

/** The quotes waiting, with their notice on the screen. */
export function pendingOf(page: Page, drafts = false): { item: Record<string, unknown>; notice: Element }[] {
  const items = (page.started?.memory()[drafts ? 2 : 1] ?? []) as unknown as Record<string, unknown>[];
  const notices = [...page.document.querySelectorAll(`[aria-label="${drafts ? "Otros borradores" : "Cotizaciones por mandar"}"] > *`)];
  return items.length === notices.length ? items.map((item, i) => ({ item, notice: notices[i] })) : [];
}
async function onPending(d: Doing, name: string) {
  const page = await on(d, "/nueva");
  if (!page || !(await ready(d.browser, page))) return null;
  const options = [...pendingOf(page), ...pendingOf(page, true)].flatMap(({ item, notice }) => {
    const target = button(page, name, notice);
    return target ? [{ page, item, target }] : [];
  });
  return options.length ? d.rng.pick(options) : null;
}

const retry: Action = async (d) => {
  const found = await onPending(d, "Reintentar ahora");
  if (!found) return null;
  await tap(d, found.page, found.target);
  return `taps “Reintentar ahora” (${ANSWERS[d.answer]})`;
};

const edit: Action = async (d) => {
  const found = await onPending(d, "Volver a editar");
  if (!found) return null;
  // Another draft was never sent: it only changes place.
  if ("key" in found.item) d.ledger.returned(tokensIn(found.item));
  await tap(d, found.page, found.target);
  return "taps “Volver a editar”";
};

const discard: Action = async (d) => {
  const found = await onPending(d, "Descartar");
  if (!found) return null;
  await tap(d, found.page, found.target);
  await d.browser.wait(d.rng.int(100, 1500));
  const confirm = found.page.alive && button(found.page, "Descartar");
  if (!confirm) return null;
  d.ledger.discarded(tokensIn(found.item));
  await tap(d, found.page, confirm);
  return `discards the ${"key" in found.item ? "quote" : "draft"} with ${[...tokensIn(found.item)].join(", ")}`;
};

const withoutVoice: Action = async (d) => {
  const inForm = d.tab.page && (await on(d, "/nueva"));
  const target = inForm && [...inForm.document.querySelectorAll('[role="alert"]')].filter((a) => !a.closest('[aria-label="Cotizaciones por mandar"]')).map((a) => button(inForm, "Seguir sin la nota de voz", a)).find(Boolean);
  if (inForm && target) {
    const all = [...formOf(inForm)];
    d.ledger.tapped(all, inForm);
    d.ledger.without(all.filter((t) => t.startsWith("voz")), all.filter((t) => !t.startsWith("voz")));
    await tap(d, inForm, target);
    return `goes on without the voice note (${ANSWERS[d.answer]})`;
  }
  const found = await onPending(d, "Seguir sin la nota de voz");
  if (!found) return null;
  d.ledger.without(tokensIn(found.item.audio), [...tokensIn([found.item.photos, found.item.note])]);
  await tap(d, found.page, found.target);
  return `goes on without the voice note of the waiting quote (${ANSWERS[d.answer]})`;
};

const startOver: Action = async (d) => {
  const page = d.tab.page && (await on(d, "/nueva"));
  const target = page && button(page, "Empezar de cero");
  if (!page || !target) return null;
  await tap(d, page, target);
  await d.browser.wait(d.rng.int(100, 1500));
  const confirm = page.alive && button(page, "Empezar de cero");
  if (!confirm) return null;
  d.ledger.startedOver(page);
  await tap(d, page, confirm);
  return "starts over";
};

const another: Action = async (d) => {
  const page = d.tab.page && (await on(d, "/nueva"));
  const target = page && button(page, "Hacer otra cotización");
  if (!page || !target) return null;
  await tap(d, page, target);
  return "taps “Hacer otra cotización”";
};

const recheck: Action = async (d) => {
  const page = d.tab.page && (await on(d, "/nueva"));
  const target = page && button(page, "Volver a revisar");
  if (!page || !target) return null;
  await tap(d, page, target);
  return "taps “Volver a revisar”";
};

const signal: Action = async ({ browser, note }) => {
  if (browser.network.online && browser.network.flights.some((f) => f.url === "/api/quotes")) note("lost the signal with a quote on its way");
  browser.setOnline(!browser.network.online);
  return browser.network.online ? "the signal comes back" : "the signal is lost";
};

const space: Action = async ({ browser, note, rng }) => {
  if (browser.disk.full) {
    browser.disk.free();
    return "there is space on the phone again";
  }
  if (browser.pages().some((p) => p.recorder)) note("the storage got full while recording");
  const localToo = rng.chance(0.3);
  browser.disk.fill(rng.pick([0, 300, 60_000]), localToo);
  return `the phone runs out of space${localToo ? ", also for localStorage" : ""}`;
};

const database: Action = async ({ browser, rng }) => {
  if (!browser.disk.answers) {
    browser.disk.answers = true;
    return "the phone's database answers again";
  }
  if (rng.chance(0.5)) {
    browser.disk.drop();
    return "the phone drops its connections to the database";
  }
  browser.disk.stop();
  return "the phone's database stops answering";
};

const hide: Action = async ({ tab }) => {
  if (!tab.page?.visible) return null;
  tab.page.show(false);
  return "leaves Coti in the background";
};

function closing({ browser, note }: Doing, page: Page) {
  const mine = browser.network.flights.filter((f) => f.page === page && f.url === "/api/quotes");
  if (mine.some((f) => f.arrived)) note("closed with the server working on a quote");
  if (mine.some((f) => !f.arrived)) note("closed with a quote going up");
  if (page.recorder) note("closed while recording");
  if (page.images > 0) note("closed with photos being reduced");
  if (browser.disk.isBusy(page)) note("closed while the phone was saving");
}

const close: Action = async (d) => {
  const { page } = d.tab;
  if (!page) return null;
  closing(d, page);
  if (d.rng.chance(0.35)) {
    page.close();
    return "the phone kills Coti without notice";
  }
  page.show(false);
  await d.browser.wait(d.rng.pick([0, 20, 300]));
  page.close();
  return "closes Coti";
};

const reload: Action = async (d) => {
  const { page } = d.tab;
  if (!page) return null;
  closing(d, page);
  const { route } = page.shown;
  page.show(false);
  page.close();
  if (!d.browser.network.online) return "reloads without signal and gets the browser's error";
  d.tab.open(route);
  return "reloads";
};

const go: Action = async (d) => {
  const route = d.rng.pick<Route>(["/", "/nueva", "/nueva", "/cotizacion/q1", "/negocio"]);
  if (d.tab.page?.shown.route === route) return null;
  return (await on(d, route)) ? `goes to ${route}` : null;
};

const sheetOf = (page: Page) => page.document.querySelector('[role="dialog"]');
async function openSheet(d: Doing): Promise<Page | null> {
  const page = await on(d, "/cotizacion/q1");
  if (!page || !(await ready(d.browser, page))) return null;
  if (sheetOf(page)) return page;
  const target = button(page, "Cobrar un extra");
  if (!target) return null;
  await tap(d, page, target);
  d.ledger.closedSheets.delete(page);
  await d.browser.wait(d.rng.int(100, 1000));
  return page.alive && sheetOf(page) ? page : null;
}

const extra: Action = async (d) => {
  const page = await openSheet(d);
  if (!page) return null;
  const replace = Boolean(extraFieldOf(page)?.value) && d.rng.chance(0.3);
  if (replace && extraFieldOf(page)?.readOnly) return null;
  if (replace) d.ledger.removed(tokensIn(extraFieldOf(page)!.value), page);
  const typed = await type(d, page, () => extraFieldOf(page), [d.ledger.name("extra")], replace);
  if (!typed) return null;
  const amount = () => page.document.querySelector<HTMLInputElement>('form[aria-label="Cobrar un extra"] input');
  if (amount()?.value === "") await type(d, page, amount, ["1250"]);
  return `writes “${typed}” in “Cobrar un extra”${replace ? ", instead of what it had" : ""}`;
};

const submitExtra: Action = async (d) => {
  const page = d.tab.page && d.tab.page.shown.route === "/cotizacion/q1" ? await openSheet(d) : null;
  const target = page && extraFieldOf(page)?.value && button(page, "Mandar por WhatsApp");
  if (!page || !target) return null;
  await tap(d, page, target);
  return `sends the extra (${ANSWERS[d.answer]})`;
};

const closeExtra: Action = async (d) => {
  const { page } = d.tab;
  if (!page || !sheetOf(page)) return null;
  const written = tokensIn(extraFieldOf(page)?.value);
  const cancel = button(page, "Cancelar");
  if (cancel && d.rng.chance(0.5)) {
    d.ledger.removed(written, page);
    await tap(d, page, cancel);
    return "cancels the extra";
  }
  d.ledger.closedSheets.set(page, written);
  const target = button(page, "Cerrar", sheetOf(page)!.querySelector("form") ?? page.document);
  if (target && d.rng.chance(0.5)) {
    await tap(d, page, target);
    return "closes the sheet of the extra";
  }
  d.ledger.look(page);
  page.back();
  await d.browser.wait(20);
  return "goes back from the sheet of the extra";
};

const signOut: Action = async (d) => {
  const page = await on(d, "/negocio");
  if (!page || !(await ready(d.browser, page))) return null;
  const target = button(page, "Cerrar sesión");
  if (!target) return null;
  await tap(d, page, target);
  await d.browser.wait(4500);
  const question = page.alive ? page.document.querySelector('[role="alertdialog"]') : null;
  if (!question) return `signs out (${ANSWERS[d.answer]})`;
  const choice = d.rng.pick(["Guardar y cerrar sesión", "Guardar y cerrar sesión", "Borrar y cerrar sesión", "Cancelar"]);
  if (choice.startsWith("Guardar") && question.textContent?.includes("se pierde al cerrar sesión")) {
    d.ledger.acceptedLoss(page);
    d.note("the app warned that signing out loses it");
  }
  if (choice.startsWith("Borrar") && d.browser.pages().length > 1) d.note("erased everything with another tab open");
  await tap(d, page, button(page, choice)!);
  // Deleting may fail: then the app says so and nothing was deleted.
  for (let i = 0; i < 300 && page.alive && page.document.querySelector('[aria-busy="true"]'); i++) await d.browser.wait(100);
  await d.browser.wait(50);
  if (choice.startsWith("Borrar") && !(page.alive && page.document.body.textContent!.includes("No se pudo borrar lo guardado"))) d.ledger.erasedAll();
  return `signs out and answers “${choice}” (${ANSWERS[d.answer]})`;
};

export const ACTIONS = {
  write,
  rewrite,
  record,
  stop,
  photos,
  removePhoto,
  generate,
  retry,
  edit,
  discard,
  withoutVoice,
  startOver,
  another,
  recheck,
  signal,
  space,
  database,
  hide,
  close,
  reload,
  go,
  extra,
  submitExtra,
  closeExtra,
  signOut,
} satisfies Record<string, Action>;
export type Kind = keyof typeof ACTIONS;

/** What happens to the phone or to the page by itself, at any moment. */
const SUDDEN = new Set<Kind>(["signal", "space", "database", "hide", "close", "reload"]);

export async function act(step: Step, hand: Omit<Hand, "answer">): Promise<string | null> {
  const { browser } = hand;
  browser.rng = rngOf(step.seed);
  browser.network.answer = step.answer;
  const rng = rngOf(step.seed ^ 0x5bd1e995);
  // From one tap to the next nobody takes less.
  if (!SUDDEN.has(step.kind)) await browser.wait(rng.int(60, 300));
  return ACTIONS[step.kind]({ ...hand, answer: step.answer, rng, tab: browser.tabs[step.tab] });
}
