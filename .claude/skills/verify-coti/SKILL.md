---
name: verify-coti
description: Check that a change in Coti works in the real app, not only in the tests. Use it before opening a PR that touches a screen or a flow, to reproduce a bug report, and to confirm a fix, as the contractor and as their client, on a phone.
---

# Verify Coti

`scripts/verify.sh` starts Coti isolated (own port, own Postgres, sample data) and walks it in a real browser. Run it from the root of your worktree. It needs no `.env` and never reaches production: emails stay in a local server, there are no AI keys (demo mode) and the browser of the walkthroughs blocks every external site.

## Steps

```bash
scripts/verify.sh doctor   # what is missing, and the command that fixes it
scripts/verify.sh check    # typecheck and lint
scripts/verify.sh test     # unit tests; or only some: test tests/unit/discount.test.ts
scripts/verify.sh up       # build and start; prints the URL and how to sign in
scripts/verify.sh walk     # main flows on a phone, with captures
scripts/verify.sh down     # always, also when something failed
```

1. **Look up the flow you touched** in the map: [contractor](features/contractor.md) or [client](features/client.md). It says how to get there, what must be seen and which test covers it.
2. **Walk it.** If `walk` does not go through your change, write your own walkthrough (below).
3. **Open the captures and look at them.** A passing walkthrough says that the texts were there, not that the screen looks right. Look for cut or covered text, wrong amounts and leftovers of the previous state. The design rules are in [DESIGN.md](../../../DESIGN.md).
4. **Run the specs of the flow**: `scripts/verify.sh e2e e2e/client.spec.ts --project=mobile`. That project only runs the tests tagged `@mobile` or `@smoke`; without `--project` everything runs.
5. **`down`**, and report what you walked, what you saw and what you did not check.

`up` takes about a minute, but `check`, `test`, `up`, `walk` and `e2e` may first wait for their turn, sometimes more than 30 minutes: run them in the background, and do not wrap them in `timeout`, because the wait would count.

If the code changes after `up`, `walk` and `e2e` refuse to run: `up` again rebuilds and restarts with fresh data.

## Many quotes, shaped like production

`scripts/verify.sh up --data 300` starts the app with a copy of the database shaped like production (its amounts, statuses and dates; no personal data) plus 300 made-up quotes, from 0 to 5000. Use it for lists, search, statuses and speed. It prints how to sign in as the owner of those quotes. It needs `coti-datos` (`coti-datos --help`), which Instabox does not have.

`down` deletes the copy. `walk` also works there: it signs in with its own account and business, not with that owner. `e2e` always uses its own empty database.

## Reproduce a report or check a fix

Write the steps of the report as a walkthrough in `e2e/verify/scratch-<name>.spec.ts` (git ignores them) and run it with `scripts/verify.sh walk scratch-<name>`:

```ts
import { ID } from "../seed";
import { capture, createQuote, expect, test } from "./base";

test("the client sees the total", async ({ page, client, request }) => {
  const quote = await createQuote(request); // or a known one: ID.enviada, ID.aceptada, ID.pagada…
  await page.goto(`/cotizacion/${quote.id}`); // `page` is the contractor, signed in
  await client.goto(`/pagar/${ID.enviada}`); // `client` has no session
  await expect(client.getByRole("button", { name: "Acepto la cotización" })).toBeVisible();
  await capture(client, "client-total"); // captures/client-total.png; { fullPage: true } for the whole page
});
```

See it fail before the fix, keep that capture (`mv captures before` in the evidence folder), apply the fix, `up`, and see it pass. Then turn it into a permanent test: a rule goes to `tests/unit`, a UI flow to `e2e/`. Helpers to reach other states (expired, visited, overdue) are in `e2e/data.ts`.

To check what a WhatsApp message says, read it from its link with `whatsAppText`; nothing is opened or sent, and the quote keeps its status. This one is the message for a deposit received, whose button only appears once the job has a start date:

```ts
import { dayFromNow } from "../../lib/job-progress";
import { createQuote, expect, test, whatsAppText } from "./base";

test("the message for a deposit received", async ({ page, request }) => {
  const { id } = await createQuote(request);
  for (const data of [{ status: "sent" }, { status: "accepted" }, { status: "deposit_paid" }, { startsOn: dayFromNow(7) }])
    expect((await request.patch(`/api/quotes/${id}`, { data })).ok()).toBe(true);
  await page.goto(`/cotizacion/${id}`);
  expect(await whatsAppText(page, "Avisarle la fecha por WhatsApp")).toMatch(/^Hola Laura\. Ya recibí su anticipo/);
});
```

To drive it by hand with a browser tool, use the URL and the account that `up` prints. `walk` puts the sample data back, so do not run it halfway through.

## Evidence

`~/.cache/agent-scratch/coti-verify-<task>/`, where the task is the branch or `COTI_VERIFY_TASK`: `captures/`, `logs/` (build, app, unit…) and `failures/` with the Playwright trace. `walk` without arguments empties `captures/` first. Sample data only, so captures can go in the PR. `clean` deletes the folder of this task once the evidence is no longer needed.

## Good to know

- The app runs on the same server as production (the standalone build of the Dockerfile, `e2e/serve.mjs`), not `next start`. After a change to `proxy.ts`, uploads or the version of Next, run `scripts/verify.sh e2e e2e/errors.spec.ts -g "large photos" --project=mobile`: `walk` only uploads small files.
- Where `pesado` is installed, it starts each heavy job when the machine has room for it (`pesado --ver` says what is running), so several worktrees can build at once. Inside one worktree, `check`, `up`, `walk` and `e2e` take turns, because they share `.next`; `test` does not wait for them. Do not put `verify.sh` inside `pesado`: it already uses it.
- Without `pesado` (Instabox), the heavy jobs of Coti go one at a time through `~/.cache/agent-scratch/heavy-build-coti.lock`. "waiting" is normal in both cases; do not delete the locks.
- Do not run `pnpm dev` or `pnpm build` in the same worktree while the app is up: they write to the same `.next`. If it happens, `up` builds again.
- There is one app per worktree. If you change branch or `COTI_VERIFY_TASK` while it is up, the commands keep using the task that started it until `down`.
- What this does not check: the real AI, transcription, email delivery, push notifications and WhatsApp itself. Say so if your change depends on them.
- In full-page captures the bar pinned to the bottom appears in the middle of the page. It is an effect of the capture.
- A bug in the app that is not yours is reported, not fixed on the way.

## Keep it working

- **A flow changes** (text, step, route): in the same PR, update its row in `features/` and its step in `e2e/verify/walk.spec.ts`. A new main flow gets a row and a step.
- **The walkthrough and the app disagree**: decide which one is wrong. If the app changed on purpose, fix the walkthrough; if not, it is a regression. Never loosen a check to make it pass.
- **The app needs a new variable** or talks to a new service: add it to `e2e/server-env.mjs`, empty if it could reach the real one.
- **The same mistake happens twice**: make it impossible to repeat, with the first that fits: a lint rule, a unit test, a check in `verify.sh`, a step in `walk.spec.ts`. Only if none does, a line in "Good to know".
