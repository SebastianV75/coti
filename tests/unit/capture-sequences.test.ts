import { describe, expect, it } from "vitest";
import { EXAMPLES, FIXED, KNOWN_ERRORS } from "./capture-sequences/known-errors";
import { ANSWERS } from "./capture-sequences/network";
import { ACTIONS, run, sequenceOf, shrink, tell } from "./capture-sequences/sequence";

/*
 * What a contractor captures for a quote is never lost without a warning. Hundreds of sequences of what they do, each
 * one made from its number, run on Coti's real screens over a simulated browser, server and clock.
 *
 * The rule is at the top of capture-sequences/rule.ts, and what is left out, with its issue, in known-errors.ts.
 *
 *   COTI_SEQUENCE=<number>   only that one, and tells its steps
 *   COTI_SEQUENCES=<count>   from 1 to that many, about 70 ms each
 *   COTI_FROM=<number>       with COTI_SEQUENCES: starts at that number instead of 1
 *   COTI_ISSUE=<number>      with COTI_SEQUENCE or COTI_SEQUENCES: does not leave out that known error, to see it or to fix it
 *
 * One process uses one core. For 8,000 sequences, 8 processes with 1,000 each; it fails if any of them does:
 *
 *   seq 1 1000 7001 | xargs -P 8 -I '{}' env COTI_FROM='{}' COTI_SEQUENCES=1000 pnpm exec vitest run tests/unit/capture-sequences.test.ts
 */
/** A number that is not one would leave the test without anything to check. */
function given(name: string): number | null {
  const text = process.env[name];
  if (text === undefined) return null;
  if (!/^[1-9]\d*$/.test(text)) throw new Error(`${name} has to be a whole number from 1, not "${text}"`);
  return Number(text);
}
const ONLY = given("COTI_SEQUENCE") ?? 0;
const LEFT_OUT = KNOWN_ERRORS.filter((e) => e.issue !== given("COTI_ISSUE"));
const DEFAULT_COUNT = 200;
const COUNT = given("COTI_SEQUENCES") ?? DEFAULT_COUNT;
const FROM = given("COTI_FROM") ?? 1;

/** Every one of these has to happen in the default sequences, or they no longer test what they say. */
const SITUATIONS = [
  ...Object.keys(ACTIONS),
  ...Object.values(ANSWERS),
  "the answer got lost after the server saved it",
  "a retry of something already saved",
  "lost the signal with a quote on its way",
  "closed with a quote going up",
  "closed with the server working on a quote",
  "closed while recording",
  "closed with photos being reduced",
  "closed while the phone was saving",
  "left the screen while recording",
  "left the screen with photos being reduced",
  "left the screen with a quote on its way",
  "the storage got full while recording",
  "wrote before the app was ready",
  "wrote with a predictive keyboard",
  "wrote without signal",
  "wrote while the phone's database did not answer",
  "the phone refused to save something: it is full",
  "both tabs had something captured",
  "erased everything with another tab open",
  "the app reloads the page",
  "the app warned that closing loses it",
  "the app warned that signing out loses it",
  "the app warned that a photo does not fit",
];

describe("what is captured is not lost without a warning", () => {
  it.runIf(ONLY)(`sequence ${ONLY}`, async () => {
    const { sequence, result } = await shrink(sequenceOf(ONLY), LEFT_OUT);
    if (result.broken) throw new Error(tell(sequence, result));
    console.log(tell(sequence, result));
  }, 120_000);

  it.runIf(!ONLY)(`${COUNT} sequences${FROM > 1 ? ` from ${FROM}` : ""}`, async () => {
    const seen = new Map<string, number>();
    for (let number = FROM; number < FROM + COUNT; number++) {
      const result = await run(sequenceOf(number), LEFT_OUT);
      if (result.broken) {
        const shortest = await shrink(sequenceOf(number), LEFT_OUT);
        throw new Error(tell(shortest.sequence, shortest.result));
      }
      for (const [what, times] of result.seen) seen.set(what, (seen.get(what) ?? 0) + times);
    }
    if (FROM === 1 && COUNT >= DEFAULT_COUNT) expect(SITUATIONS.filter((what) => !seen.has(what)), "Never happened: change the chances in sequence.ts").toEqual([]);
    if (process.env.COTI_SEQUENCES) console.log([...seen].sort(([, a], [, b]) => a - b).map(([what, times]) => `${times} × ${what}`).join("\n"));
  }, Math.max(120_000, COUNT * 1000));

  // It takes thousands of random sequences to tap in the few milliseconds between the draft arriving and being painted.
  it.runIf(!ONLY)("tapping to record as the voice note of the draft arrives does not record over it", async () => {
    const step = { tab: 0, wait: 500, answer: "works" } as const;
    const { broken, told } = await run({
      number: 6786, phone: true, slowStorage: false, slowSignal: false,
      steps: [{ ...step, wait: 8000, seed: 499943304, kind: "record" }, { ...step, seed: 1174676752, kind: "close" }, { ...step, seed: 197963229, kind: "record" }],
    }, []);
    expect(told.at(-1)).toContain("Grabar nota de voz");
    expect(broken).toBeNull();
  });

  it.runIf(!ONLY)("the same number does the same things in the same order", async () => {
    for (const number of [3, 24, 33]) {
      const [once, again] = [await run(sequenceOf(number)), await run(sequenceOf(number))];
      expect(once.log.length).toBeGreaterThan(10);
      expect(again.log).toEqual(once.log);
    }
  });

  it.runIf(!ONLY).each(Object.entries(FIXED))("does not happen again: %s", async (_, sequence) => {
    const result = await run(sequence, LEFT_OUT);
    if (result.broken) throw new Error(tell(sequence, result));
    // Every step has to be possible, or it no longer tests what it says.
    expect(result.told).not.toContain(null);
  });

  // Nobody has to remember to remove an exclusion: when its error is fixed, this fails.
  it.runIf(!ONLY).each(KNOWN_ERRORS.map((e) => e.issue))("the error of issue #%i still happens", async (issue) => {
    expect((await run(EXAMPLES[issue])).broken, `The example of #${issue} also loses something for another reason.`).toBeNull();
    const { broken } = await run(EXAMPLES[issue], KNOWN_ERRORS.filter((e) => e.issue !== issue));
    expect(
      broken,
      `Nothing is lost any more in the example of #${issue}. If that error was fixed, delete its entry and its example from known-errors.ts. If you changed the screens or this test, put another example there.`
    ).toMatchObject({ what: "lost" });
  });
});
