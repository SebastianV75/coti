# AGENTS.md

Guide for coding agents working on Coti (Next.js 16, Drizzle, Postgres). For what the product does and how to run it, see [README.md](README.md); for deployment, [docs/deploy.md](docs/deploy.md); for design rules, [DESIGN.md](DESIGN.md); for plans, [docs/roadmap.md](docs/roadmap.md). Do not duplicate them here.

## Map of `lib/`

- **Pure domain** (no DB, no `next/*`, no stores; enforced by `no-restricted-imports` in `eslint.config.mjs`): `pricing`, `follow-up`, `job-progress`, `quote-views`, `owner-email`, `deposit`, `discount`, `extras`, `edit-line-items`, `edit-details`, `duplicate-quote`, `previous-clients`, `client-details`, `pdf`, `agent`, `format`, `profit`, `folio`, `catalog`, `types`. Add new business rules here, as functions that take data and return data.
- **Persistence**: `*-store.ts` (`quote-store`, `extras-store`, `business-store`, `catalog-store`, `notifications-store`). Every function takes a `businessId` and a quote of another business behaves as if it did not exist. The only exception is `getPublicQuote` (the client link).
- **Boundaries**: `schemas.ts` and `*-input.ts` validate what comes from the browser (zod, messages in Spanish). Routes in `app/api/**` parse, call a store or domain function and map the result to HTTP; they hold no business rules.
- **Search engines**: `seo.ts`. A new public page needs `pageMetadata` and its path in `PUBLIC_PATHS` (sitemap).
- **Infra**: `db/` (client and schema), `ai.ts`, `stt/groq.ts` and `transcribe.ts` (voice notes), `email.ts`, `notifications.ts` (push), `owner-notices.ts` (push and email to the owner), `security/` (rate limits, agent guard, body limits, sanitizing).

## Commands

- `pnpm typecheck` (about 7 s) and `pnpm lint`.
- `pnpm test:unit` (about 33 to 38 s when the PC is idle, longer under load): Vitest with PGlite and the real route handlers. No Postgres needed.
- E2E needs Postgres from `docker compose up -d`. Run one spec on its own port: `E2E_PORT=<port> pnpm exec playwright test e2e/quote.spec.ts`.
- `pnpm build` before pushing anything that touches routes or config.
- To check a change or reproduce a report in the real app, follow the skill [verify-coti](.claude/skills/verify-coti/SKILL.md) (`scripts/verify.sh`).

## Tests

A new business rule is tested in `tests/unit`. `capture-sequences.test.ts` runs random sequences of steps on the capture screens: how to repeat one is at its top, and what it leaves out is in `capture-sequences/known-errors.ts`. E2E is only for a UI flow the user can see; do not add E2E for logic.

On your machine, run only the unit tests (`scripts/verify.sh test tests/unit/<file>.test.ts`) and the E2E specs of what you changed. The PR runs types, lint, all the unit tests, the build and the `@smoke` E2E: don't repeat them locally, and don't merge until they are green. Start the full E2E by hand only if the change touches accounts, the client link, the PDF, photos, phone notifications or the build config, and only once, at the end. How: [docs/ci.md](docs/ci.md#full-e2e-by-hand).

## Database

Edit `lib/db/schema.ts`, run `pnpm db:generate` and commit the migration in `drizzle/`. Migrations are applied on startup. Never edit an existing migration.

## Git and PRs

Branch from `dev` and open PRs to `dev`. Commits are conventional (`feat:`, `fix:`, `refactor:`, `chore:`, `test:`, `docs:`), in English, one per logical change. PR titles and descriptions are in English: what changes, why, how it was tested, what is missing. User-facing text in the app stays in Spanish.

A change to a business rule updates [human/](human/README.md), which the owner reads in Spanish, in the same PR: a phrase per visible PR in `estado.json`, product numbers in `numeros.ts`. Status page: `node scripts/human-status.mjs --out <file.html>`.
