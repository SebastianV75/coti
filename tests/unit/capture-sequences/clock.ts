/**
 * Time and chance of a sequence. Nothing in it looks at the real clock or at the real `Math.random`: with the same
 * number, the same things happen in the same order.
 */

export type Rng = {
  /** From 0 up to 1, without it. */
  next(): number;
  /** Both included. */
  int(min: number, max: number): number;
  chance(p: number): boolean;
  pick<T>(list: readonly T[]): T;
};

/** mulberry32. */
export function rngOf(seed: number): Rng {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (min, max) => min + Math.floor(next() * (max - min + 1)),
    chance: (p) => next() < p,
    pick: (list) => list[Math.floor(next() * list.length)],
  };
}

const realTurn = setImmediate;
/** Lets every promise that is ready run. It waits for no time: what takes time is in the `Clock`. */
export const settle = () => new Promise<void>((resolve) => void realTurn(resolve));

type Event = { at: number; order: number; run: (() => void) | null };

/** Runs what was left for later, one thing at a time and in order of its time. */
export class Clock {
  /** A Tuesday at noon in Mexico, so that no sequence depends on the day it runs. */
  now = Date.UTC(2027, 0, 12, 18);
  private order = 0;
  private events: Event[] = [];

  /** Runs `run` in `ms`. Returns how to cancel it. */
  after(ms: number, run: () => void): () => void {
    const event: Event = { at: this.now + Math.max(0, ms), order: this.order++, run };
    let i = this.events.length;
    this.events.push(event);
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (!before(event, this.events[parent])) break;
      this.events[i] = this.events[parent];
      i = parent;
    }
    this.events[i] = event;
    return () => void (event.run = null);
  }

  /** Lets `ms` go by. */
  async wait(ms: number): Promise<void> {
    const until = this.now + ms;
    await settle();
    while (this.events.length > 0 && this.events[0].at <= until) {
      const { at, run } = this.take();
      if (!run) continue;
      this.now = at;
      run();
      await settle();
    }
    this.now = until;
  }

  private take(): Event {
    const [first] = this.events;
    const last = this.events.pop()!;
    const size = this.events.length;
    if (size === 0) return first;
    let i = 0;
    for (;;) {
      let child = 2 * i + 1;
      if (child >= size) break;
      if (child + 1 < size && before(this.events[child + 1], this.events[child])) child++;
      if (!before(this.events[child], last)) break;
      this.events[i] = this.events[child];
      i = child;
    }
    this.events[i] = last;
    return first;
  }
}

const before = (a: Event, b: Event) => a.at < b.at || (a.at === b.at && a.order < b.order);
