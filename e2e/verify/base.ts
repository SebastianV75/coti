import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { settled, test as suite } from "../base";
import { createWorkerAccount } from "../worker-account";

export * from "../base";

/** Folder of this verification, outside the repo. scripts/verify.sh sets it. */
export const EVIDENCE = process.env.COTI_VERIFY_DIR ?? "";
if (!EVIDENCE) throw new Error("Run it with `scripts/verify.sh walk`: it sets the ports, the database and the evidence folder.");

export const test = suite.extend({
  // The app allows 6 access codes per hour for one email: the session is reused while the app is up.
  account: [
    async ({}, use) => {
      const file = path.join(EVIDENCE, "run", `session-${process.env.TEST_WORKER_INDEX}.json`);
      if (!existsSync(file)) writeFileSync(file, JSON.stringify(await createWorkerAccount()), { mode: 0o600 });
      await use(JSON.parse(readFileSync(file, "utf8")));
    },
    // Playwright wants `auto` repeated when overriding; its types do not know it.
    { scope: "worker", auto: true } as { scope: "worker" },
  ],
});

/** Saves `captures/<name>.png`. By default what the phone shows; `fullPage` for the whole document. */
export async function capture(page: Page, name: string, { fullPage = false } = {}) {
  await settled(page);
  await page.screenshot({ path: path.join(EVIDENCE, "captures", `${name}.png`), fullPage });
}
