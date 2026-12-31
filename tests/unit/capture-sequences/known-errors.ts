import type { Browser } from "./browser";
import type { Thing } from "./rule";
import type { Sequence } from "./sequence";

/**
 * Open errors that this test finds. Each one leaves out only its exact situation, and `capture-sequences.test.ts`
 * fails when it no longer happens: then its entry is deleted from here.
 */
export type KnownError = {
  issue: number;
  /** Whether this thing was lost because of it. */
  loses: (thing: Thing, browser: Browser) => boolean;
};

const isExtra = ({ token }: Thing) => token.startsWith("extra");
/** The phone refused it or did not answer a page that had it in its form. */
const notKept = ({ facts, writtenIn, at }: Thing, { disk }: Browser) => facts.has("refused") || [...writtenIn].some((page) => (disk.failed.get(page) ?? 0) >= at);

export const KNOWN_ERRORS: readonly KnownError[] = [
  // The form of an extra does not say that the phone is not keeping what is written.
  { issue: 183, loses: (thing, browser) => isExtra(thing) && !thing.stored && (thing.facts.has("unread") || notKept(thing, browser)) },
  // The phone does not save the draft and no screen says so: while recording, after leaving or on opening.
  {
    issue: 184,
    loses: (thing, browser) => {
      const { facts } = thing;
      if (isExtra(thing) || thing.stored) return false;
      return (facts.has("left") && facts.has("unread")) || (notKept(thing, browser) && (facts.has("recording") || facts.has("left") || facts.has("early")));
    },
  },
  // A photo that finishes after leaving the screen, and no longer fits, disappears without a notice.
  { issue: 185, loses: ({ token, facts }) => token.startsWith("foto") && facts.has("left") && facts.has("six photos") },
  // The phone could not save a quote already sent, and no screen says that closing loses it: neither while it is on its
  // way nor when the server refuses it.
  { issue: 186, loses: (thing, browser) => thing.facts.has("only in a sent quote") && notKept(thing, browser) },
  // After "Borrar y cerrar sesión", while the server does not answer, the phone does not keep an extra that is written.
  { issue: 188, loses: (thing) => isExtra(thing) && !thing.stored && thing.facts.has("signing out") },
  // A sent quote that goes back to the form: the phone deletes it before it saves its photos and its voice as a draft.
  { issue: 189, loses: ({ facts }) => facts.has("between two copies") },
];

/** The shortest sequence found for each one, by issue. */
export const EXAMPLES: Record<number, Sequence> = {
  183: {
    number: 24, phone: false, slowStorage: false, slowSignal: false,
    steps: [
      { tab: 0, wait: 500, seed: 1878910254, answer: "works", kind: "database" },
      { tab: 0, wait: 500, seed: 1674025441, answer: "works", kind: "extra" },
    ],
  },
  184: {
    number: 24, phone: false, slowStorage: false, slowSignal: false,
    steps: [
      { tab: 0, wait: 500, seed: 1878910254, answer: "works", kind: "database" },
      { tab: 0, wait: 0, seed: 1957440364, answer: "works", kind: "record" },
    ],
  },
  185: {
    number: 53, phone: true, slowStorage: false, slowSignal: false,
    steps: [
      { tab: 0, wait: 0, seed: 121940902, answer: "works", kind: "photos" },
      { tab: 0, wait: 500, seed: 1337281767, answer: "works", kind: "go" },
    ],
  },
  186: {
    number: 5241, phone: true, slowStorage: false, slowSignal: false,
    steps: [
      { tab: 0, wait: 500, seed: 2053256855, answer: "works", kind: "record" },
      { tab: 0, wait: 500, seed: 630606072, answer: "works", kind: "write" },
      { tab: 0, wait: 500, seed: 1044993073, answer: "works", kind: "reload" },
      { tab: 0, wait: 500, seed: 458638055, answer: "works", kind: "database" },
      { tab: 0, wait: 500, seed: 650923279, answer: "works", kind: "signal" },
      { tab: 0, wait: 500, seed: 1488883337, answer: "works", kind: "generate" },
      { tab: 0, wait: 500, seed: 1393064811, answer: "works", kind: "write" },
      { tab: 0, wait: 500, seed: 1496986187, answer: "works", kind: "reload" },
    ],
  },
  188: {
    number: 2773, phone: false, slowStorage: false, slowSignal: false,
    steps: [
      { tab: 0, wait: 500, seed: 772160016, answer: "works", kind: "write" },
      { tab: 0, wait: 500, seed: 1586659174, answer: "never arrives", kind: "signOut" },
      { tab: 0, wait: 500, seed: 2031760921, answer: "works", kind: "extra" },
    ],
  },
  189: {
    number: 840, phone: true, slowStorage: true, slowSignal: false,
    steps: [
      { tab: 0, wait: 12000, seed: 1443238897, answer: "works", kind: "photos" },
      { tab: 0, wait: 1352, seed: 319858353, answer: 400, kind: "generate" },
      { tab: 0, wait: 500, seed: 1287316024, answer: "works", kind: "reload" },
    ],
  },
};

/** Errors already fixed that chance hardly ever finds, because they need two tabs with the same draft. */
export const FIXED: Record<string, Sequence> = {
  // Both tabs send the same text; the recording of the first one waits without being sent.
  "discarding the text of one tab deleted the recording of the other": {
    number: 5, phone: true, slowStorage: false, slowSignal: false,
    steps: [
      { tab: 0, wait: 500, seed: 39595, answer: "works", kind: "write" },
      { tab: 1, wait: 500, seed: 144324, answer: "works", kind: "go" },
      { tab: 0, wait: 4000, seed: 249053, answer: "works", kind: "record" },
      { tab: 0, wait: 500, seed: 353782, answer: "works", kind: "stop" },
      { tab: 0, wait: 12000, seed: 458511, answer: "voice", kind: "generate" },
      { tab: 0, wait: 500, seed: 563240, answer: "works", kind: "signal" },
      { tab: 0, wait: 500, seed: 667969, answer: "works", kind: "withoutVoice" },
      { tab: 1, wait: 500, seed: 877427, answer: "works", kind: "generate" },
      { tab: 1, wait: 500, seed: 982156, answer: "works", kind: "discard" },
    ],
  },
  // The first one goes on without its voice, and the second one waits with it.
  "recording over the same text in two tabs kept only the last recording": {
    number: 8, phone: true, slowStorage: false, slowSignal: false,
    steps: [
      { tab: 0, wait: 500, seed: 63352, answer: "works", kind: "write" },
      { tab: 1, wait: 500, seed: 168081, answer: "works", kind: "go" },
      { tab: 0, wait: 500, seed: 272810, answer: "works", kind: "record" },
      { tab: 0, wait: 500, seed: 377539, answer: "works", kind: "stop" },
      { tab: 1, wait: 4000, seed: 482268, answer: "works", kind: "record" },
      { tab: 1, wait: 500, seed: 586997, answer: "works", kind: "stop" },
      { tab: 0, wait: 500, seed: 691726, answer: "voice", kind: "generate" },
      { tab: 1, wait: 12000, seed: 796455, answer: "voice", kind: "generate" },
      { tab: 0, wait: 500, seed: 901184, answer: "works", kind: "signal" },
      { tab: 0, wait: 500, seed: 1005913, answer: "works", kind: "withoutVoice" },
      { tab: 0, wait: 500, seed: 1110642, answer: "works", kind: "close" },
      { tab: 1, wait: 500, seed: 1215371, answer: "works", kind: "generate" },
    ],
  },
  // The text was a draft before the voice was recorded, so there were two keys.
  "going on without the voice in the notice of one tab, and retrying with it in the other, made two quotes": {
    number: 9, phone: true, slowStorage: false, slowSignal: false,
    steps: [
      { tab: 0, wait: 4000, seed: 105729, answer: "works", kind: "write" },
      { tab: 0, wait: 4000, seed: 249053, answer: "works", kind: "record" },
      { tab: 0, wait: 4000, seed: 315187, answer: "works", kind: "stop" },
      { tab: 0, wait: 500, seed: 419916, answer: "works", kind: "signal" },
      { tab: 0, wait: 12000, seed: 524645, answer: "voice", kind: "generate" },
      { tab: 0, wait: 50000, seed: 629374, answer: "voice", kind: "signal" },
      { tab: 1, wait: 12000, seed: 2, answer: "works", kind: "go" },
      { tab: 0, wait: 12000, seed: 838832, answer: "works", kind: "withoutVoice" },
      { tab: 1, wait: 12000, seed: 943561, answer: "works", kind: "retry" },
    ],
  },
  "going on without the voice in the form of one tab, when the other one was heard, made two quotes": {
    number: 10, phone: true, slowStorage: false, slowSignal: false,
    steps: [
      { tab: 0, wait: 4000, seed: 105729, answer: "works", kind: "write" },
      { tab: 0, wait: 4000, seed: 249053, answer: "works", kind: "record" },
      { tab: 0, wait: 4000, seed: 315187, answer: "works", kind: "stop" },
      { tab: 1, wait: 12000, seed: 2, answer: "works", kind: "go" },
      { tab: 0, wait: 12000, seed: 524645, answer: "voice", kind: "generate" },
      { tab: 1, wait: 12000, seed: 629374, answer: "works", kind: "generate" },
      { tab: 0, wait: 12000, seed: 734103, answer: "works", kind: "withoutVoice" },
    ],
  },  "going on without the voice in the form of one tab, while the other one was still uploading it, made two quotes": {
    number: 77, phone: true, slowStorage: false, slowSignal: true,
    steps: [
      { tab: 0, wait: 4000, seed: 8064133, answer: "works", kind: "write" },
      { tab: 0, wait: 4000, seed: 8072052, answer: "works", kind: "record" },
      { tab: 0, wait: 4000, seed: 8079971, answer: "works", kind: "stop" },
      { tab: 1, wait: 12000, seed: 8087890, answer: "works", kind: "go" },
      { tab: 0, wait: 40, seed: 8095809, answer: "works", kind: "generate" },
      { tab: 1, wait: 60000, seed: 8103728, answer: "voice", kind: "generate" },
      { tab: 1, wait: 60000, seed: 8111647, answer: "works", kind: "withoutVoice" },
    ],
  },
};
