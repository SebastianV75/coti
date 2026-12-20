# CI workflows

What runs, when, and why. Timings are on GitHub's `ubuntu-latest`; the before/after measurement of the
PR that introduced this layout is attached to that PR (#60).

| Workflow | Runs on | What |
|---|---|---|
| [`ci.yml`](../.github/workflows/ci.yml) | PR to `dev` or `main`; called by `image.yml` on push to `dev` and `main` | Typecheck, then lint + unit tests + build in parallel. Next's `.next/cache` is cached |
| [`e2e-smoke.yml`](../.github/workflows/e2e-smoke.yml) | PR to `dev`; by hand | The tests tagged `@smoke`, only the `mobile` project |
| [`e2e.yml`](../.github/workflows/e2e.yml) | PR to `main`; called by `image.yml` on push to `main`; by hand | One build, then every test of both projects in 6 shards |
| [`image.yml`](../.github/workflows/image.yml) | Push to `dev` and `main` | CI (+ E2E on `main`, unless already passed) → image → Coolify |

## Runners

The jobs that install, build or test run on [Instabox](https://instabox.sh/docs/ci.md) (`runs-on: instabox-medium`: a fresh
Ubuntu 24.04 box per job, deleted when it ends). The two gate jobs (`checks`, `e2e`), `image.yml`'s own jobs and `monitor.yml` stay on `ubuntu-latest`.

- The Free plan allows one box in the whole workspace, and a CI box counts toward it. Any other box there, even paused, gets the
  jobs refused (`sandbox limit reached`): they stay queued on GitHub until the box is deleted and the job is re-run.
- CI jobs wait for each other instead of running in parallel. Measured once: the checks of a PR to `dev` take about 6 min
  (3 on GitHub's runners) and the full E2E about 17 (5 on GitHub's).
- Each job is one box start, and Free allows 100 a day. A job over the daily limit stays queued on GitHub and never starts:
  re-run it the next day, or set that job back to `ubuntu-latest`. `image.yml` calls `ci.yml`, so this also holds back a deploy.
- `instabox ci` says why a job waits or was refused.

## Required checks of `main` (do not rename without updating the branch protection)

- `Typecheck, lint, unit tests y build` → job `checks` of `ci.yml`.
- `Pruebas E2E (Playwright)` → job `e2e` of `e2e.yml`. It is the **last** job: it needs every shard and fails if any of them did not succeed.
  Shard jobs are called `E2E <project> <n>` and the build `E2E build`; none of them is required on its own.

## Smoke tests

Add `{ tag: "@smoke" }` to a test (`test("title", { tag: "@smoke" }, async ...)`) or to a `describe`. Run them with `pnpm test:e2e:smoke`.
Keep them to the paths whose breakage blocks someone: sign-up, creating, sending and accepting a quote, prices, the client link,
and the no-console-errors walk. The whole smoke run must stay under ~4 minutes in CI.

## Full E2E

- `build` makes `.next` once (with the same `NEXT_PUBLIC_*` as the suite's `webServer`) and uploads it; each shard downloads it
  and runs with `E2E_PREBUILT=1`, so `playwright.config.ts` skips the build.
- Each shard is its own runner with its own Postgres service, so shards never share data. Inside a shard there is still one
  worker (the tests share one account and database). More shards = more speed; change `shard: [...]` and `SHARDS` in `e2e.yml`.
- In CI a failed test is retried once: if it passes the second time it is reported as flaky and the trace of the first attempt is
  kept in the shard's `playwright-<project>-<n>` artifact. Locally there are no retries.

## E2E is not repeated on `main` when it already passed

When all shards pass, `e2e.yml` uploads an `e2e-passed-<git tree>` artifact. On a push to `main`, `image.yml` (`check-e2e`) looks for
that artifact for the pushed commit's tree. The tree is the content of the files, so it only matches when what reaches `main` is
exactly what the PR tested. Only markers made by runs on `dev` (the PR from `dev` to `main`) or on `main` are accepted, so a manual run on a feature branch never skips the suite (a merge or squash of `dev` when `main` had nothing else). If `main` moved in between, the tree is
different and the whole suite runs. If the lookup fails, the suite also runs. CI is not skipped this way: it always runs.
