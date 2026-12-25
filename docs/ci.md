# CI workflows

What runs, when, and why. Timings are on GitHub's `ubuntu-latest`; the before/after measurement of the
PR that introduced this layout is attached to that PR (#60).

| Workflow | Runs on | What |
|---|---|---|
| [`ci.yml`](../.github/workflows/ci.yml) | PR to `dev` or `main`; called by `image.yml` when what it publishes or what reached `dev` did not pass it yet | Typecheck and lint, unit tests and build, in parallel. Next's `.next/cache` is cached |
| [`e2e-smoke.yml`](../.github/workflows/e2e-smoke.yml) | PR to `dev` that touches something the app loads; by hand | The tests tagged `@smoke`, only the `mobile` project |
| [`e2e.yml`](../.github/workflows/e2e.yml) | PR to `main`; called by `image.yml` on push to `main`, unless already passed; by hand | One build, then every test of both projects in 6 shards |
| [`image.yml`](../.github/workflows/image.yml) | Push to `main`; PR from `dev` to `main`; by hand on `dev` | CI (+ E2E on `main`), unless already passed → image → Coolify |
| `image.yml` | Push to `dev` | CI, unless already passed. No image |

## Required checks of `main` (do not rename without updating the branch protection)

- `Typecheck, lint, unit tests y build` → job `checks` of `ci.yml`.
- `Pruebas E2E (Playwright)` → job `e2e` of `e2e.yml`. It is the **last** job: it needs every shard and fails if any of them did not succeed.
  Shard jobs are called `E2E <project> <n>` and the build `E2E build`; none of them is required on its own.

## Smoke tests

Add `{ tag: "@smoke" }` to a test (`test("title", { tag: "@smoke" }, async ...)`) or to a `describe`. Run them with `pnpm test:e2e:smoke`.
Keep them to the paths whose breakage blocks someone: sign-up, creating, sending and accepting a quote, prices, the client link,
and the no-console-errors walk. The whole smoke run must stay under ~4 minutes in CI.

A PR that only touches the `paths-ignore` of `e2e-smoke.yml` skips them. Before adding a path there, check that the app, its build and
`e2e/` do not use it. The build still type-checks `evals/` and `tests/unit/`; the `Build` job of `ci.yml` covers that on every PR.

## Full E2E

- `build` makes `.next` once (with the same `NEXT_PUBLIC_*` as the suite's `webServer`) and uploads it with `public/` in a tar; each shard downloads it
  and runs with `E2E_PREBUILT=1`, so `playwright.config.ts` skips the build.
- Each shard is its own runner with its own Postgres service, so shards never share data. Inside a shard there are two
  workers, each with its own account and business. More shards = more speed; change `shard: [...]` and `SHARDS` in `e2e.yml`.
- In CI a failed test is retried once: if it passes the second time it is reported as flaky and the trace of the first attempt is
  kept in the shard's `playwright-<project>-<n>` artifact. Locally there are no retries.

### Full E2E by hand

[AGENTS.md](../AGENTS.md#tests) says which changes need it. Every change goes through the whole suite anyway, on the PR from `dev` to
`main`. Between December 19 and 24, 2026 it was started by hand 80 times, 36% of all the machine minutes, and 26 of those runs were canceled.

- Start it when the PR is finished and its checks are green: `gh workflow run e2e.yml --ref <branch>`. It takes about 4 minutes.
- If it fails, fix it and run that spec on its own until it passes. Only then start the suite again.
- "Build config" is what decides how the app is built: `next.config.ts`, `Dockerfile`, `package.json`, `pnpm-lock.yaml`,
  `tsconfig.json`, `postcss.config.mjs`.

## What already passed is not repeated

When they pass, `ci.yml` and `e2e.yml` upload an artifact, `ci-passed-<git tree>` or `e2e-passed-<git tree>`. The `tested` job of
`image.yml` looks for them for the tree it is about to publish, or that just reached `dev`. The tree is the content of the files, and
a PR tests the result of its merge, so it matches when nothing else was merged since the PR ran. If something was, the tree is
different and the suite runs. If the lookup fails, it also runs.

For production only the markers of runs on `dev` (the PR from `dev` to `main`) or on `main` count, so a run on a feature branch never
skips a check there. For `dev` any run of this repository counts, never one from a fork.

## When the testing image is built

On the PR from `dev` to `main`, next to the full E2E, and by hand: Actions > Docker image > Run workflow, on `dev`, or
`gh workflow run image.yml --ref dev`. Merging into `dev` does not update coti-pruebas.
