import { Browser, loadScreens, tokensIn } from "./browser";
import { rngOf, type Rng } from "./clock";
import { KNOWN_ERRORS, type KnownError } from "./known-errors";
import { ANSWERS, type Answer } from "./network";
import { act, ACTIONS, pendingOf, type Kind, type Step } from "./person";
import { extraFieldOf, formOf, Ledger, type Broken } from "./rule";

/** A sequence is only data: what the phone is like and what is done, each step with its own chance. */
export type Sequence = { number: number; phone: boolean; slowStorage: boolean; slowSignal: boolean; steps: Step[] };
export type Result = {
  /** `during`: doing the last step told, in the time that goes by after it or, at the end, before or after opening Coti once more. */
  broken: (Broken & { during: "step" | "wait" | "end" | "reopened" }) | null;
  /** What happened in each step, in the order it was done. The ones that changed nothing have no text. */
  told: (string | null)[];
  /** How many times each thing happened. */
  seen: Map<string, number>;
  /** Everything that happened, with its time: two runs of the same sequence have to be equal here. */
  log: string[];
};

const WEIGHTS: Record<Kind, number> = {
  write: 14,
  rewrite: 3,
  record: 7,
  stop: 6,
  photos: 6,
  removePhoto: 8,
  generate: 16,
  retry: 10,
  edit: 10,
  discard: 4,
  withoutVoice: 8,
  startOver: 8,
  another: 6,
  recheck: 5,
  signal: 7,
  space: 3,
  database: 2,
  hide: 3,
  close: 6,
  reload: 5,
  go: 5,
  extra: 5,
  submitExtra: 4,
  closeExtra: 4,
  signOut: 3,
};
const KINDS = Object.keys(WEIGHTS) as Kind[];
const WAITS = [0, 0, 0, 8, 8, 40, 40, 150, 150, 500, 500, 1500, 1500, 4000, 4000, 12_000, 50_000, 330_000];

type Part = Pick<Step, "kind"> & Partial<Pick<Step, "tab" | "wait" | "answer">>;
/** What only happens after something else, which pure chance would hardly ever put together. */
const CHAINS: ((rng: Rng) => Part[])[] = [
  () => [{ kind: "record", wait: 8000 }, { kind: "stop" }],
  () => [{ kind: "record", wait: 4000 }, { kind: "stop", wait: 500 }, { kind: "generate", answer: "voice", wait: 12_000 }, { kind: "withoutVoice" }],
  () => [{ kind: "write" }, { kind: "generate", answer: "works", wait: 12_000 }, { kind: "another" }],
  // The answer finds the person on another screen, and the quote waits in its notice.
  (rng) => [{ kind: "write", wait: 500 }, { kind: "generate", answer: rng.pick(["400", "500"]) as Answer, wait: 40 }, { kind: "go", wait: 12_000 }, { kind: "edit" }],
  (rng) => [{ kind: "write", wait: 500 }, { kind: "generate", answer: rng.pick(["400", "500", "voice", "503"]) as Answer, wait: 40 }, { kind: "go", wait: 12_000 }, { kind: rng.pick(["edit", "edit", "retry", "discard"]) }],
  // The phone cannot give back the draft.
  () => [{ kind: "write", wait: 500 }, { kind: "database" }, { kind: "reload", wait: 4000 }, { kind: "recheck" }, { kind: "database" }],
  () => [{ kind: "record", wait: 4000 }, { kind: "space", wait: 4000 }, { kind: "stop" }, { kind: "space" }],
  () => [{ kind: "extra" }, { kind: "submitExtra" }, { kind: "closeExtra" }],
  () => [{ kind: "write", tab: 1, wait: 500 }, { kind: "signOut", tab: 0 }],
];

export function sequenceOf(number: number): Sequence {
  const rng = rngOf(Math.imul(number, 0x9e3779b1) ^ 0x2545f491);
  const phone = rng.chance(0.7);
  // Each sequence has its own trouble: with everything at once, nothing gets to finish.
  const trouble = { signal: rng.chance(0.6), storage: rng.chance(0.35), tabs: rng.chance(0.35), extras: rng.chance(0.3) };
  const skip = new Set<Kind>([...(trouble.signal ? [] : (["signal"] as const)), ...(trouble.storage ? [] : (["space", "database"] as const)), ...(trouble.extras ? [] : (["extra", "submitExtra", "closeExtra"] as const))]);
  const kinds = KINDS.filter((k) => !skip.has(k)).flatMap((k) => Array.from({ length: trouble.extras && k.toLowerCase().includes("extra") ? WEIGHTS[k] * 3 : WEIGHTS[k] }, () => k));
  const answer = (): Answer => (rng.chance(trouble.signal ? 0.45 : 0.75) ? rng.pick(["works", "streams"]) : rng.pick(Object.keys(ANSWERS) as Answer[]));
  const steps: Step[] = [];
  const length = rng.int(10, 26);
  while (steps.length < length) {
    const tab = trouble.tabs && rng.chance(0.4) ? 1 : 0;
    const parts: Part[] = rng.chance(0.15) ? rng.pick(CHAINS)(rng) : [{ kind: rng.pick(kinds) }];
    for (const part of parts) steps.push({ tab, wait: rng.pick(WAITS), seed: rng.int(0, 2 ** 31), answer: answer(), ...part });
  }
  return { number, phone, slowStorage: rng.chance(0.25), slowSignal: rng.chance(0.25), steps };
}

/** `known`: the errors that do not stop it. */
export async function run(sequence: Sequence, known: readonly KnownError[] = KNOWN_ERRORS): Promise<Result> {
  const screens = await loadScreens();
  const seen = new Map<string, number>();
  const log: string[] = [];
  const told: (string | null)[] = [];
  const note = (what: string) => {
    seen.set(what, (seen.get(what) ?? 0) + 1);
    log.push(`${browser.clock.now} ${what}`);
  };
  const ledger: Ledger = new Ledger(() => browser, note, known);
  const browser: Browser = new Browser(screens, sequence.phone, sequence.number, {
    changed: (client, values) => ledger.phoneChanged(client, values),
    refused: (_, values) => {
      note("the phone refused to save something: it is full");
      ledger.phoneRefused(values);
    },
    leaving: (page) => ledger.leaving(page),
    closing: (page) => ledger.closing(page),
    captured: (kind, page) => {
      const token = ledger.name(kind);
      ledger.captured(token, page);
      return token;
    },
    note,
  });
  browser.disk.slow = sequence.slowStorage;
  browser.network.slow = sequence.slowSignal;
  let during: "step" | "wait" | "end" | "reopened" = "step";
  const finish = (broken: Broken | null): Result => {
    if (broken) log.push(`${broken.what} ${broken.token}`);
    return { broken: broken && { ...broken, during }, told, seen, log };
  };

  try {
    return finish(await play());
  } finally {
    await browser.end();
  }

  async function play(): Promise<Broken | null> {
    for (const step of sequence.steps) {
      during = "step";
      const tab = browser.tabs[step.tab];
      const [page, route] = [tab.page, tab.page?.shown.route];
      const did = await act(step, { browser, ledger, note });
      // Whoever looks for a button that is not there may have opened Coti or changed the screen.
      const moved = tab.page && (tab.page !== page || tab.page.shown.route !== route);
      told.push(did ?? (moved ? `opens ${tab.page!.shown.route}` : null));
      if (did) note(step.kind);
      log.push(`${browser.clock.now} ${step.tab} ${did}`);
      let broken = ledger.check();
      if (broken) return broken;
      if (browser.pages().filter((p) => formOf(p).size > 0).length > 1) note("both tabs had something captured");
      if (!told.at(-1)) continue;
      during = "wait";
      await browser.wait(step.wait);
      broken = ledger.check();
      if (broken) return broken;
    }
    during = "end";
    return comeBack(browser, ledger, log, () => (during = "reopened"), sequence.steps.every((step) => step.tab === 0));
  }
}

/** Everything works again and the person opens Coti once more: whatever was left has to be sent or be there. */
async function comeBack(browser: Browser, ledger: Ledger, log: string[], reopened: () => void, alone: boolean): Promise<Broken | null> {
  browser.rng = rngOf(7);
  browser.network.answer = "works";
  browser.network.slow = false;
  browser.disk.free();
  browser.disk.answers = true;
  browser.setOnline(true);
  await browser.wait(30_000);
  let broken = ledger.check();
  if (broken) return broken;
  for (const page of browser.pages()) page.close();
  await browser.wait(1000);
  broken = ledger.check();
  if (broken) return broken;

  const [tab] = browser.tabs;
  tab.open("/nueva");
  reopened();
  await browser.wait(8000);
  // Something the server refused, or a tab that closed while it was being sent, may take minutes to go out.
  for (let i = 0; i < 50 && tab.page?.started?.memory()[1].length; i++) await browser.wait(8000);
  broken = ledger.check();
  if (broken || !tab.page) return broken;
  const seen = formOf(tab.page);
  tokensIn(tab.page.started!.memory()[1], seen);
  tokensIn(pendingOf(tab.page, true).map(({ item }) => item), seen);
  if (![...ledger.things.keys()].some((t) => t.startsWith("extra"))) return ledger.recovered(seen);
  const saved = browser.server.extras.map((e) => e.concept);
  tab.open("/cotizacion/q1");
  await browser.wait(5000);
  // The form shows one at a time, and says when there is another one: each one has to be seen in it.
  const extras: string[] = [];
  for (let more = true; more; ) {
    const { document } = tab.page;
    const tap = (name: string) => [...document.querySelectorAll("button")].find((b) => b.textContent?.includes(name))?.click();
    tap("Cobrar un extra");
    await browser.wait(5000);
    extras.push(extraFieldOf(tab.page)?.value ?? "");
    tokensIn(extras.at(-1), seen);
    more = [...document.querySelectorAll('[role="status"]')].some((s) => s.textContent?.includes("Tienes otro extra sin guardar"));
    if (more) tap("Cancelar");
    await browser.wait(1000);
  }
  log.push(`${browser.clock.now} ${browser.server.quotes.length} quotes, ${[...seen].join()}`);
  return ledger.recovered(seen) ?? (alone && !browser.disk.localWasFull ? ledger.cameBack(extras, saved) : null);
}

/** The shortest sequence found that breaks the same rule. Taking a step out does not change the chance of the others. */
export async function shrink(sequence: Sequence, known: readonly KnownError[] = KNOWN_ERRORS, attempts = 400): Promise<{ sequence: Sequence; result: Result }> {
  let best = sequence;
  let result = await run(sequence, known);
  const { broken } = result;
  if (!broken) return { sequence, result };
  const better = async (candidate: Sequence): Promise<boolean> => {
    if (attempts-- <= 0) return false;
    const tried = await run(candidate, known);
    if (tried.broken?.what !== broken.what || tried.broken.token.split("-")[0] !== broken.token.split("-")[0]) return false;
    best = candidate;
    result = tried;
    return true;
  };
  await better({ ...best, steps: best.steps.slice(0, result.told.length).filter((_, i) => result.told[i] !== null) });
  for (let changed = true; changed && attempts > 0; ) {
    changed = false;
    for (let size = Math.max(1, best.steps.length >> 1); size >= 1; size >>= 1) {
      for (let from = best.steps.length - size; from >= 0; from -= size) {
        if (await better({ ...best, steps: best.steps.filter((_, i) => i < from || i >= from + size) })) changed = true;
      }
    }
    for (const simpler of [{ slowStorage: false }, { slowSignal: false }]) {
      if (Object.entries(simpler).some(([k, v]) => best[k as "slowStorage"] !== v)) changed = (await better({ ...best, ...simpler })) || changed;
    }
    for (let i = 0; i < best.steps.length; i++) {
      const step = best.steps[i];
      for (const simpler of [{ answer: "works" as const }, { tab: 0 as const }, { wait: 0 }, { wait: 500 }]) {
        const [[key, value]] = Object.entries(simpler);
        if (step[key as keyof Step] === value || (key === "wait" && (step.wait === 0 || step.wait === 500))) continue;
        const steps = best.steps.map((s, j) => (j === i ? { ...best.steps[i], ...simpler } : s));
        changed = (await better({ ...best, steps })) || changed;
      }
    }
  }
  return { sequence: best, result };
}

const seconds = (ms: number) => (ms < 1000 ? `${ms} ms` : `${ms / 1000} s`);

/** The number and the steps, for whoever has to repeat it by hand. */
export function tell({ number, phone, slowStorage, slowSignal, steps }: Sequence, { broken, told }: Result): string {
  const lines = steps.slice(0, told.length).flatMap((step, i) => (told[i] ? [`${step.tab ? "In tab 2, " : ""}${told[i]}${broken?.during === "step" && i === told.length - 1 ? "" : `; ${seconds(step.wait)} go by`}`] : []));
  if (broken?.during === "end") lines.push("at the end: everything works again and Coti is closed");
  if (broken?.during === "reopened") lines.push("at the end: everything works again, and Coti is closed and opened once more");
  return [
    broken ? `Sequence ${number}: ${broken.token || "Coti"} ${broken.what}. ${broken.detail}` : `Sequence ${number}: nothing is lost.`,
    `On a ${phone ? "phone" : "computer"}${slowStorage ? ", slow to save" : ""}${slowSignal ? ", with a slow signal" : ""}:`,
    ...lines.map((line, i) => `  ${i + 1}. ${line}`),
    `Repeat it with: ${process.env.COTI_ISSUE ? `COTI_ISSUE=${process.env.COTI_ISSUE} ` : ""}COTI_SEQUENCE=${number} pnpm exec vitest run tests/unit/capture-sequences.test.ts`,
  ].join("\n");
}

export type { Rng };
export { ACTIONS };
