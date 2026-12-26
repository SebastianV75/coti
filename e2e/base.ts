import { test as base, expect, type APIRequestContext, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { resetData } from "./data";
import { createWorkerAccount } from "./worker-account";
import type { Quote } from "../lib/types";
import type { QuoteSummary } from "../lib/quote-summary";

export { PORT } from "./env";
export { expireFollowUp } from "./data";

type WorkerFixtures = {
  /** The worker's own account and business with the seed data; its session is what `page` and `request` use. */
  account: Awaited<ReturnType<typeof createWorkerAccount>>;
};

type Fixtures = {
  /** Puts the worker's business back to the seed before each test. */
  freshData: void;
  /** Patterns of console messages that this test explicitly allows. */
  allowConsole: RegExp[];
  /** External URLs the page tried to open (answered with an empty page). */
  externalHits: string[];
  /** Fails the test if there are console errors, page errors or hydration errors. */
  consoleGuard: (context: BrowserContext) => Promise<void>;
  /** Page of someone without a session: the client who opens their link or who visits Coti for the first time. */
  client: Page;
};

export const test = base.extend<Fixtures, WorkerFixtures>({
  // Each worker has its own account, so tests in different workers never share quotes or state.
  // `auto`: tests that only use the data helpers (e2e/data.ts) also need the business to exist.
  account: [
    async ({}, use) => {
      await use(await createWorkerAccount());
    },
    { scope: "worker", auto: true },
  ],
  // Tests of one worker share its business and the file order is not kept (fullyParallel): every test starts from the seed.
  freshData: [
    async ({ account }, use) => {
      void account;
      await resetData();
      await use();
    },
    { auto: true },
  ],
  storageState: async ({ account }, use) => {
    await use(account);
  },
  allowConsole: async ({}, use) => {
    await use([]);
  },
  externalHits: async ({}, use) => {
    await use([]);
  },
  consoleGuard: [
    async ({ context, allowConsole, externalHits }, use) => {
      const problems: string[] = [];

      const watch = (page: Page) => {
        page.on("console", (msg) => {
          const text = msg.text();
          const isError = msg.type() === "error";
          const isHydration = /hydrat|did not match|#418|#423|#425/i.test(text);
          if ((isError || isHydration) && !allowConsole.some((re) => re.test(text))) {
            problems.push(`[console.${msg.type()}] ${text}`);
          }
        });
        page.on("pageerror", (err) => problems.push(`[pageerror] ${err.message}`));
      };

      const watchContext = async (ctx: BrowserContext) => {
        // No external network: everything that is not localhost is answered locally.
        await ctx.route(
          (url) => /^https?:$/.test(url.protocol) && url.hostname !== "localhost",
          async (route) => {
            externalHits.push(route.request().url());
            await route.fulfill({
              status: 200,
              contentType: "text/html",
              body: "<!doctype html><title>externo</title><p>Bloqueado en pruebas</p>",
            });
          }
        );
        ctx.on("page", watch);
        for (const p of ctx.pages()) watch(p);
      };
      await watchContext(context);

      await use(watchContext);

      expect(problems, "The browser console must have no errors").toEqual([]);
    },
    { auto: true },
  ],
  client: async ({ browser, consoleGuard }, use) => {
    // newContext inherits the project options (phone or desktop) and the session: the session is emptied.
    const ctx = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    await consoleGuard(ctx);
    await use(await ctx.newPage());
    await ctx.close();
  },
});

export { expect };

/** Same as lib/format.ts money2, but written separately so it does not depend on the code under test. */
export function mx2(n: number): string {
  return new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", minimumFractionDigits: 2 }).format(n);
}

export function mx0(n: number): string {
  return new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(n);
}

/** Creates a quote through the API (demo mode) for tests that change state. */
export async function createQuote(request: APIRequestContext, note = "Impermeabilizar azotea de la señora Laura"): Promise<Quote> {
  const res = await request.post("/api/quotes", { multipart: { note } });
  expect(res.status()).toBe(200);
  const body = (await res.json()) as { quote: Quote; demo: boolean };
  expect(body.demo).toBe(true);
  return body.quote;
}

export async function listQuotes(request: APIRequestContext): Promise<(Quote & Pick<QuoteSummary, "overdue">)[]> {
  const res = await request.get("/api/quotes");
  expect(res.ok()).toBe(true);
  return ((await res.json()) as { quotes: (Quote & Pick<QuoteSummary, "overdue">)[] }).quotes;
}

export async function getQuote(request: APIRequestContext, id: string): Promise<Quote> {
  const res = await request.get(`/api/quotes/${id}`);
  expect(res.ok()).toBe(true);
  return ((await res.json()) as { quote: Quote }).quote;
}

/**
 * Saved state after a click. The screen shows it before the server responds,
 * so reading the API just once may still return the previous state.
 */
export async function expectStatus(request: APIRequestContext, id: string, status: Quote["status"]) {
  await expect.poll(async () => (await getQuote(request, id)).status).toBe(status);
}

/** No horizontal overflow: on a phone it is the most common defect. */
export async function expectNoHorizontalOverflow(page: Page) {
  const size = page.viewportSize()!;
  // On a phone the browser widens clientWidth along with the content, so subtracting it hides the overflow:
  // the reference is the width of the screen. Phones are also checked at 320 px, the narrowest one supported.
  const widths = size.width < 640 ? [320, size.width] : [size.width];
  for (const width of widths) {
    if (page.viewportSize()!.width !== width) await page.setViewportSize({ width, height: size.height });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth), `The page must not overflow horizontally at ${width} px`)
      .toBeLessThanOrEqual(width + 1);
  }
}

/** Contiguous text regardless of the breaks between elements (textContent has no spaces between blocks). */
export function together(...parts: string[]): RegExp {
  return new RegExp(parts.map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s*"));
}

/** In sight for real: `toBeInViewport` also passes for something left behind a bar pinned to the bottom. */
export async function expectInSight(target: Locator) {
  await expect
    .poll(() =>
      target.evaluate((e) => {
        const { left, top, width, height } = e.getBoundingClientRect();
        return [top + 2, top + height - 2].every((y) => e.contains(document.elementFromPoint(left + width / 2, y)));
      })
    )
    .toBe(true);
}

/**
 * The message a WhatsApp link carries, without opening WhatsApp. It waits for the link: until the page hydrates it has
 * no address.
 */
export async function whatsAppText(page: Page, link: string | RegExp): Promise<string> {
  const target = page.getByRole("link", { name: link });
  await expect(target).toHaveAttribute("href", /^https:\/\/wa\.me\/\d+\?text=/);
  return new URL((await target.getAttribute("href"))!).searchParams.get("text")!;
}

/** On phones, whatever is not the next step of a quote is in the "Más acciones" sheet; on desktop it is all in view. */
export async function openMoreActions(page: Page) {
  if (page.viewportSize()!.width >= 1024) return;
  await page.getByRole("button", { name: "Más acciones" }).click();
  await expect(page.getByRole("dialog", { name: "Más acciones" })).toBeVisible();
}

/** Lines taken by the first word of a text: more than one means it was cut in two. */
export const linesOfFirstWord = (text: Locator) =>
  text.evaluate((e) => {
    const word = document.createRange();
    word.setStart(e.firstChild!, 0);
    word.setEnd(e.firstChild!, e.textContent!.indexOf(" "));
    return word.getClientRects().length;
  });

/** Mid-animation, the measured contrast is not what is seen at the end. */
export async function settled(page: Page) {
  // The ones driven by scroll do not finish on their own (and do not touch opacity): only the timed ones are awaited.
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.timeline === document.timeline && a.effect?.getTiming().iterations !== Infinity)
        .map((a) => a.finished.catch(() => {}))
    )
  );
}

/** In "Mis precios" the ways to add are behind "Agregar". */
export async function openAddPrices(page: Page, way: string | RegExp) {
  await page.getByRole("button", { name: "Agregar", exact: true }).click();
  await page.getByRole("group", { name: "Agregar precios" }).getByRole("button", { name: way }).click();
}

/** Swipes floating toasts down to dismiss them, as a person would when one covers a control below. */
export async function dismissToasts(page: Page) {
  const toasts = page.locator("[data-sonner-toast]");
  const active = page.locator('[data-sonner-toast][data-front="true"]:not([data-removed="true"])').first();
  for (let i = 0; i < 10; i++) {
    await settled(page);
    const before = await toasts.count();
    if (before === 0) return;
    if ((await active.count()) === 0) {
      await expect.poll(() => toasts.count()).toBeLessThan(before);
      continue;
    }
    const box = await active.boundingBox().catch(() => null);
    if (!box) continue;
    // Start in the bottom padding so dragging downward cannot select text (which cancels Sonner's swipe on desktop).
    const x = box.x + box.width / 2;
    const y = box.y + box.height - 6;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + 70, { steps: 6 });
    await page.mouse.up();
    await expect.poll(() => toasts.count()).toBeLessThan(before);
  }
  await expect(toasts).toHaveCount(0);
}
