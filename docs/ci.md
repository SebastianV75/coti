# CI workflows

What runs, when, and why. Timings are on GitHub's `ubuntu-latest`; the before/after measurement of the
PR that introduced this layout is attached to that PR (#60).

| Workflow | Runs on | What |
|---|---|---|
| [`ci.yml`](../.github/workflows/ci.yml) | PR to `dev` or `main`; called by `image.yml` when what it publishes or what reached `dev` did not pass it yet | Typecheck and lint, unit tests, build, and money mutation tests (when watched files change), in parallel. Next's `.next/cache` is cached |
| [`e2e-smoke.yml`](../.github/workflows/e2e-smoke.yml) | PR to `dev`; by hand | The tests tagged `@smoke`, only the `mobile` project. Skipped when the PR changes nothing the app loads |
| [`e2e.yml`](../.github/workflows/e2e.yml) | PR to `main`; called by `image.yml` on push to `main`, unless already passed; by hand | One build, then every test of both projects in 6 shards |
| [`image.yml`](../.github/workflows/image.yml) | Push to `main`; PR from `dev` to `main`; by hand on `dev` | CI (+ E2E on `main`), unless already passed → image → Coolify |
| `image.yml` | Push to `dev` | CI, unless already passed. No image |

## Required checks of `main` (do not rename without updating the branch protection)

- `Typecheck, lint, unit tests y build` → job `checks` of `ci.yml`.
- `Pruebas E2E (Playwright)` → job `e2e` of `e2e.yml`. It is the **last** job: it needs every shard and fails if any of them did not succeed.
  Shard jobs are called `E2E <project> <n>` and the build `E2E build`; none of them is required on its own.

## `dev`: required checks and merging

These are repository settings, not something a workflow does. The protection of `dev` and the automatic merge have been on
since 2026-12-30.

- Required checks, also for admins. Do not rename them without updating the protection:
  - `Typecheck, lint, unit tests y build` → job `checks` of `ci.yml`.
  - `Humo E2E requerido` → job `gate` of `e2e-smoke.yml`. It passes when the smoke tests passed, or when the PR did not need
    them. `Humo E2E (Playwright)`, the job that runs them, is not required on its own.
- The branch must be up to date with `dev`: two PRs that pass separately can break together. Automatic merge does not update
  it, so whoever opened the PR runs `gh pr update-branch <n>` until it is merged. A workflow does not do it: the runs
  started by a push made with `GITHUB_TOKEN` wait for someone to approve them.
- Review conversations must be resolved.
- This also rejects a direct push to `dev` of a commit without the two checks.

### Automatic merge

The author turns it on, after reading the full diff and CodeRabbit's comments. CodeRabbit is not a required check, so wait
for its review first: the merge does not. Changes to money, stored data or permissions also wait for the review of another
agent. Never on a PR to `main`.

```sh
gh pr merge <n> --auto --merge --match-head-commit <sha>
```

`<sha>` is the last commit you read. If everything is already met, this merges right away. `--match-head-commit` is only
checked at that moment: what someone with write access pushes later is merged too once it is green. Before pushing a change
you have not read through, turn it off with `gh pr merge <n> --disable-auto`.

### Undoing these settings

Before them, `dev` had no protection and the repository had `allow_auto_merge` off. First turn automatic merge off on every
open PR that has it, so none merges while the protection is being removed:

```sh
gh pr list --base dev --limit 1000 --json number,autoMergeRequest --jq '.[] | select(.autoMergeRequest) | .number'
gh pr merge <n> --disable-auto   # for each number listed
gh api -X PATCH repos/SebastianV75/coti -F allow_auto_merge=false
gh api -X DELETE repos/SebastianV75/coti/branches/dev/protection
```

## Smoke tests

Add `{ tag: "@smoke" }` to a test (`test("title", { tag: "@smoke" }, async ...)`) or to a `describe`. Run them with `pnpm test:e2e:smoke`.
Keep them to the paths whose breakage blocks someone: sign-up, creating, sending and accepting a quote, prices, the client link,
and the no-console-errors walk. The whole smoke run must stay under ~4 minutes in CI.

A PR that only touches what [`smoke-needed.mjs`](../.github/scripts/smoke-needed.mjs) ignores skips them. Before adding a path there,
check that the app, its build and `e2e/` do not use it. The build still type-checks `evals/` and `tests/unit/`; the `Build` job of `ci.yml` covers that on every PR.

## Money mutation tests

`ci.yml` checks that the unit tests catch known faults in the seven money and quantity modules (`lib/{deposit,discount,edit-line-items,extras,format,pricing,profit}.ts`). The fault list lives in [`scripts/mutation/faults.mjs`](../scripts/mutation/faults.mjs) and the runner in [`scripts/mutation/run.mjs`](../scripts/mutation/run.mjs). It injects each fault in memory through Vitest's module loader without editing files in `lib/`.

- **When CI runs it**: on PRs to `dev` or `main` that touch those seven files, their unit tests, `human/numeros.ts`, `package.json`, `scripts/mutation/`, `.github/scripts/mutation-needed.mjs`, or `.github/workflows/ci.yml` (decided by [`mutation-needed.mjs`](../.github/scripts/mutation-needed.mjs), running in parallel so other PRs add no waiting time). If the changed files cannot be read, or when `ci.yml` runs outside a PR, it runs.
- **Run locally**: `pnpm test:mutation` (runs the baseline and all faults in parallel). Pass `--only <id>` to run one fault, e.g. `node scripts/mutation/run.mjs --only pricing-cm2-to-m2-factor`.
- **When a fault can no longer be applied**: the runner exits 1 whenever a fault's `find` text appears zero times or more than once (it never skips). If you refactored one of those seven files, update `find` and `replace` in `scripts/mutation/faults.mjs` so the fault still represents the same money bug on the new code, or remove the entry if that rule no longer exists, and re-run `pnpm test:mutation`.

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
