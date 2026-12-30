import type { Browser } from "./browser";
import type { Thing } from "./rule";

/**
 * Open errors that this test finds. Each one leaves out only its exact situation, and `capture-sequences.test.ts`
 * fails when it no longer happens: then its entry is deleted from here.
 */
export type KnownError = {
  issue: number;
  /** Whether this thing was lost because of it. */
  loses: (thing: Thing, browser: Browser) => boolean;
  /** Whether the quote with this thing was made twice because of it. */
  copies?: (thing: Thing) => boolean;
};

const isExtra = ({ token }: Thing) => token.startsWith("extra");
/** The phone refused it or did not answer a page that had it in its form. */
const notKept = ({ facts, writtenIn, at }: Thing, { disk }: Browser) => facts.has("refused") || [...writtenIn].some((page) => (disk.failed.get(page) ?? 0) >= at);

export const KNOWN_ERRORS: readonly KnownError[] = [
  // Two tabs with the form of an extra of the same quote: one deletes what the other wrote.
  { issue: 172, loses: (thing) => isExtra(thing) && thing.replaced === "unsaved" },
  // Two tabs in "Nueva cotización" share one draft: what one saves or sends deletes what only the other has. It also
  // deletes the key saved with it, and then the same quote can be made twice.
  { issue: 1, loses: (thing) => thing.replaced === "draft", copies: ({ facts }) => facts.has("lost its key") },
  // The form of an extra does not say that the phone is not keeping what is written.
  { issue: 2, loses: (thing, browser) => isExtra(thing) && !thing.stored && (thing.facts.has("unread") || notKept(thing, browser)) },
  // The phone does not save the draft and no screen says so: while recording, after leaving or on opening.
  {
    issue: 3,
    loses: (thing, browser) => {
      const { facts } = thing;
      if (isExtra(thing)) return false;
      return (facts.has("left") && facts.has("unread")) || (notKept(thing, browser) && (facts.has("recording") || facts.has("left") || facts.has("early")));
    },
  },
  // A photo that finishes after leaving the screen, and no longer fits, disappears without a notice.
  { issue: 4, loses: ({ token, facts }) => token.startsWith("foto") && facts.has("left") && facts.has("six photos") },
  // The phone could not save a quote already sent, and no screen says that closing loses it: neither while it is on its
  // way nor when the server refuses it.
  { issue: 5, loses: (thing, browser) => thing.facts.has("only in a sent quote") && notKept(thing, browser) },
  // Writing an extra before the phone brings back the one left halfway saves the new one over it.
  { issue: 6, loses: ({ facts }) => facts.has("written over") },
  // After "Borrar y cerrar sesión", while the server does not answer, the phone does not keep an extra that is written.
  { issue: 7, loses: (thing) => isExtra(thing) && !thing.stored && thing.facts.has("signing out") },
  // A sent quote that goes back to the form: the phone deletes it before it saves its photos and its voice as a draft.
  { issue: 8, loses: ({ facts }) => facts.has("between two copies") },
];

export const EXAMPLES: Record<number, never> = {};
