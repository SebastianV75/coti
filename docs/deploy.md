# Deployment

Coti is a container (Next.js) and a Postgres database. The image stores nothing on disk:
any hosting that runs containers and provides a Postgres will do, and moving from one to another is
copying the database and the variables.

The image already includes everything: the [`Dockerfile`](../Dockerfile), database migrations (applied
automatically on startup) and the `GET /api/health` endpoint.

## Environments

| Environment | Branch | Image | Database |
|---|---|---|---|
| Testing | `dev` | `ghcr.io/sebastianv75/coti:dev` | its own |
| Production | `main` | `ghcr.io/sebastianv75/coti:main` | its own |

GitHub Actions builds the production image on every push to `main`, and the testing one on the PR from `dev` to `main` or by hand
([`image.yml`](../.github/workflows/image.yml)). The server only pulls it.

### From a branch to production

| Moment | What is checked |
|---|---|
| On the branch, before merging it into `dev` | `pnpm typecheck`, `pnpm lint`, `pnpm test` and the E2E tests for what changed: `E2E_PORT=<free port> pnpm test:e2e e2e/<file>.spec.ts` |
| PR to `dev` | Automatic, ~3 min: [`ci.yml`](../.github/workflows/ci.yml) (types, lint, unit tests and build) and [`e2e-smoke.yml`](../.github/workflows/e2e-smoke.yml) (the `@smoke` E2E tests, phone project). The full E2E is started by hand only in the cases of [AGENTS.md](../AGENTS.md#tests) |
| Push to `dev` | `ci.yml` again only if the merged files are not the ones the PR tested, because something else was merged in between. No image is built |
| PR from `dev` to `main` | The same CI, plus all the E2E tests ([`e2e.yml`](../.github/workflows/e2e.yml), in shards) and the testing image, deployed to `coti-pruebas` |
| Push to `main` | CI and E2E are repeated only if that exact tree did not already pass them in the PR. If either fails, nothing is published or deployed |

`main` is protected on GitHub: it only accepts PRs, with both checks green, and the rule also applies to the
repo owner. The PR is merged with "Create a merge commit": with squash, `dev` and `main` would stop sharing history.

If two branches are merged into `dev` almost at the same time, the first one's check is cancelled; the last one includes both.

## Variables

Required:

| Name | Value |
|---|---|
| `DATABASE_URL` | `postgres://user:password@server:5432/database` |
| `BETTER_AUTH_SECRET` | `openssl rand -base64 32`. Signs the sessions: changing it signs everyone out. Different in each environment. |
| `COTI_URL_PUBLICA` | The address used to reach the app, with `https://`. Session cookies, the PDF link, canonicals, `robots.txt` and `sitemap.xml` use it. |
| `RESEND_API_KEY` or `SMTP_URL` | Email for the access codes. Without one of the two nobody can sign in. See [Email](#email). |
| `ANTHROPIC_API_KEY` | `sk-ant-…`. Without it quoting is not possible. |

Optional:

| Name | Note |
|---|---|
| `COTI_CORREO_DE` | Sender: `Coti <hola@ejemplo.mx>`. Required with Resend. |
| `COTI_RESPONSABLE`, `COTI_RESPONSABLE_DOMICILIO` and `COTI_RESPONSABLE_CORREO` | Who appears in the privacy notice and the terms. Required before opening Coti to others: if one is missing, both pages come out as a draft. |
| `GROQ_API_KEY` | `gsk_…`. Transcribes the voice notes. Without it, quoting only works with text and photos. See [Voice note transcription](#voice-note-transcription). |
| `ANTHROPIC_MODEL` | Defaults to `claude-haiku-5-5`. `claude-sonnet-5-5` also works, but costs about 20 times more per token. |
| `COTI_MODO_DEMO=true` | Allows quoting without an Anthropic key, with simple rules. For testing only. |
| `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` | Enable [push notifications](#push-notifications). |
| `VAPID_SUBJECT` | Contact for the push service (`mailto:…` or `https://…`). If missing, `COTI_URL_PUBLICA` is used. |

Spending and abuse limits (the value shown is the one used if they are not defined). Reading a price list from a photo or
a dictation counts as one AI quote in all of them:

| Variable | Default | Purpose |
|---|---|---|
| `COTI_MAX_AGENT_RUNS_PER_BUSINESS_DAY` | `30` | AI quotes per business in 24 hours. |
| `COTI_MAX_AGENT_RUNS_PER_BUSINESS_HOUR` | `10` | AI quotes per business in one hour. |
| `COTI_MAX_AGENT_RUNS_PER_NEW_BUSINESS_DAY` | `10` | 24-hour cap for a business less than 7 days old. |
| `COTI_AGENT_NEW_BUSINESS_PCT` | `50` | Percentage of the app's hourly and daily caps that new businesses can use, all together. |
| `COTI_AGENT_PER_BUSINESS` | `2` | Quotes from the same business running or queued at once. |
| `COTI_MAX_AGENT_RUNS_PER_HOUR` | `40` | AI quotes per hour, all businesses combined. |
| `COTI_MAX_AGENT_RUNS_PER_DAY` | `300` | The same, per day. |
| `COTI_AGENT_CONCURRENCY` | `2` | Quotes at the same time; `COTI_AGENT_QUEUE` (4) wait their turn. |
| `COTI_RATE_ACCESS` | `20/600` | Codes and sign-in attempts per IP: `limit/seconds`. |
| `COTI_RATE_CREATE` | `8/600` | New quotes and price-list readings per IP. Also `COTI_RATE_WRITE` (data changes, `120/600`), `COTI_RATE_READ` and `COTI_RATE_PAGE`. |
| `COTI_TRUST_PROXY` | `true` in production | Takes the client IP from `X-Real-IP` / `X-Forwarded-For`. |
| `COTI_CABECERA_IP` | empty | Takes the IP only from this header. Behind Cloudflare it is required: `cf-connecting-ip`, because the other two can be written by the visitor. |
| `COTI_ALLOWED_ORIGINS` | empty | Extra origins, comma-separated, that can write to the API. |
| `COTI_FRAME_ANCESTORS` | empty | Sites that can show Coti in an iframe. Read when the image is built. |

All of them are counted in Postgres, so a restart or a deploy does not reset them; only `COTI_AGENT_CONCURRENCY`, its queue
and `COTI_AGENT_PER_BUSINESS` are per process. If the database does not answer, the per-IP, access code and notice email
limits are counted in the memory of the process until it does (the log says `the database cannot count the limits`), and
the AI is not used.

Also, set a monthly cap in the Anthropic console and in the Groq console.

### PostHog

Analytics, session recording and errors, **production only**: the `dev` image is built without a key and sends
nothing.

| Name | Where | Value |
|---|---|---|
| `POSTHOG_KEY` | GitHub, repo variable | Key (`phc_…`) of the PostHog project. The `main` image uses it. |
| `POSTHOG_IA_CONTENIDO` | Coolify, optional | Off if not defined: model, tokens, cost, latency and errors are sent. With `1`, the AI prompt and response are sent too, with client data. Production does not have it. |

The key is baked in at build time (`NEXT_PUBLIC_POSTHOG_KEY`): after creating or changing the variable in GitHub you have to
run [`image.yml`](../.github/workflows/image.yml) again on `main`. Setting it in Coolify does not work.

The browser talks to `/ingest`, which [`next.config.ts`](../next.config.ts) forwards to PostHog without the session
cookie. Recordings hide the fields and everything marked with the `ph-mask` class: a new screen with data
about quotes, clients or the business has to carry it. In the PostHog panel you have to enable
*Session replay* on the project.

### Email

**Resend** (recommended; works even if the hosting blocks SMTP):

1. Verify your own domain at <https://resend.com/domains> with the DNS records it gives. Without a domain,
   Resend only sends email to the address of the account itself.
2. Create a key with send permission.
3. `RESEND_API_KEY=re_…` and `COTI_CORREO_DE=Coti <hola@yourdomain.mx>`.

**Gmail over SMTP**, to get started without a domain where SMTP is allowed, such as your own server (Google limits
it to about 500 emails per day):

1. Turn on two-step verification for the account.
2. Create an app password at <https://myaccount.google.com/apppasswords>.
3. `SMTP_URL=smtps://account%40gmail.com:apppassword@smtp.gmail.com:465` (the at sign goes as `%40` and the password without spaces).

**What it sends.** The access codes and, to the owner's account email, a notice when a client accepts from their link
or taps "Mandar mi comprobante". The owner turns the notices off in **Mi negocio**. The button in them uses
`COTI_URL_PUBLICA`. If one does not go out, the client is not affected and the reason is left in the logs as
`[coti] could not send the email: …`; it is not retried. At most 300 notices go out per day (40 per
business), so that they do not use up the quota of the access codes.

## Push notifications

When a client accepts from their link, Coti sends the owner a push notification. The owner turns it on on each device,
in **Mi negocio**; on iPhone and iPad they first have to add Coti to the home screen.

1. Generate the keys once per environment: `pnpm exec web-push generate-vapid-keys`.
2. Put them in `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` and redeploy. They are read at startup, not when the image is built.
3. Store them together with `BETTER_AUTH_SECRET`: if they change, everyone has to turn notifications on again.

Without the keys the button does not appear and everything else works the same. The server needs outbound HTTPS to the push
services (`fcm.googleapis.com`, `jmt17.google.com`, `*.push.apple.com`, `*.push.services.mozilla.com`, `*.notify.windows.com`). If a notification does not
go out, the reason is left in the logs as `[coti] no se pudo mandar un aviso push: …`.

## Coolify

1. One Postgres 18 database per environment, with no public port.
2. One application per environment, of type **Docker Image**, with the tag of its branch and the variables above.
   `DATABASE_URL` uses the internal address that Coolify gives.
3. Healthcheck at `/api/health`.

### Publishing with Cloudflare Tunnel

Production is at <https://coti.sebasval.dev>. The tunnel (`cloudflared`, a systemd service) goes out from the server
to Cloudflare: no ports are opened and the IP is not exposed. Cloudflare provides the certificate.

1. `cloudflared tunnel login` and `cloudflared tunnel create rem-sebas`.
2. In `/etc/cloudflared/config.yml`, one block per project before the final `http_status:404`:

   ```yaml
   ingress:
     - hostname: coti.sebasval.dev
       service: http://127.0.0.1:3000
     - service: http_status:404
   ```

3. `cloudflared tunnel route dns rem-sebas coti.sebasval.dev` creates the DNS record, and
   `sudo systemctl restart cloudflared` applies the configuration.
4. In Coti, `COTI_URL_PUBLICA=https://coti.sebasval.dev` and `COTI_CABECERA_IP=cf-connecting-ip`.

### Automatic deployment

[`image.yml`](../.github/workflows/image.yml) runs on a push to `main` (production) and on the PR from `dev` to `main` (testing).
To update testing at any other time: `gh workflow run image.yml --ref dev`.

1. GitHub runs the checks that did not already pass on the same files ([`ci.yml`](../.github/workflows/ci.yml), and for `main` also
   [`e2e.yml`](../.github/workflows/e2e.yml)). If they pass, it builds the image and publishes it to GHCR with the tag of the
   branch.
2. Once it is published, GitHub notifies Coolify: `POST https://coolify.sebasval.dev/api/v1/deploy`, with a token
   and the uuid of that branch's application.
3. Coolify pulls the image and replaces the container.

The tunnel only lets that route through; the panel stays on the private network. In `/etc/cloudflared/config.yml`:

```yaml
- hostname: coolify.sebasval.dev
  path: ^/api/v1/deploy$
  service: http://127.0.0.1:8000
```

In GitHub (Settings → Secrets and variables → Actions):

- Secret `COOLIFY_TOKEN`: Coolify API token with `deploy` permission only.
- Variables `COOLIFY_APP_MAIN` and `COOLIFY_APP_DEV`: uuid of each application.

To repeat a deployment: run the "Notify Coolify" job again, or Redeploy in the panel.

Migration `0004` renames the tables, columns and stored values to English in a single transaction when the new
container starts. During the changeover the old container, if it is still up, returns errors for the few seconds
until it is replaced. To go back to an image from before it, stop the app and run `scripts/db/revert-0004.sql`,
which keeps the data.

### Backups

`coti-backup.timer`, in [`scripts/server`](../scripts/server), takes a `pg_dump` of each database every night, checks
that it can be read and keeps 14 per environment in `/var/backups/coti`.

```bash
sudo install -d /usr/local/lib/coti /etc/coti
sudo install -d -m 2750 -g "$USER" /var/backups/coti
sudo install -m 755 scripts/server/backup.sh /usr/local/lib/coti/
sudo install -m 644 scripts/server/coti-backup.{service,timer} /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now coti-backup.timer
```

Before enabling it, create the configuration file with `600` permissions:

```bash
# /etc/coti/backup.env
COTI_DATABASES="pruebas=contenedor-base-pruebas produccion=contenedor-base-produccion"
```

The server that is already installed keeps the old names (`coti-respaldo.timer`, `/usr/local/lib/coti/respaldo.sh`,
`/etc/coti/respaldo.env` with `COTI_BASES`, `COTI_RESPALDOS` and `COTI_RESPALDOS_MAX`) and works as is. To switch to the
new names, install the new unit and `backup.env` as above, then disable the old timer with
`sudo systemctl disable --now coti-respaldo.timer`.

`copy-backups.sh user@server ~/Respaldos/coti` is run on another computer: it pulls the files over
SSH, keeps them for 90 days and warns if the latest is more than 3 days old.

To restore a database: `docker exec -i <container> pg_restore --no-owner --clean --if-exists -U <user> -d <database> < file.dump`.

## Moving to another host

```bash
pg_dump --format=custom --no-owner "$OLD_DB" > coti.dump
pg_restore --no-owner --clean --if-exists --dbname "$NEW_DB" coti.dump
```

Then copy the variables (with the same `BETTER_AUTH_SECRET`, so nobody has to sign in
again) and change the domain.

## Checking that it is healthy

```bash
curl https://<domain>/api/health
# {"status":"ok"}
curl "https://<domain>/api/health?check=services"
# {"status":"ok"}
```

- `error` (HTTP 503) → the database does not respond or does not have the tables.
- `degraded` (only with `check=services`, HTTP 200) → sign-in or the AI do not work. It does not say which, on purpose:
  - Email: `RESEND_API_KEY` with `COTI_CORREO_DE`, or `SMTP_URL`, is missing: nobody can sign in.
  - AI: `ANTHROPIC_API_KEY` is missing, Anthropic does not accept it (replace it and redeploy) or there was no clear
    answer from Anthropic (it is retried after a minute). The last two leave a `[coti] healthcheck: …` line in the
    logs; a missing key does not, so check the variables of the running app.

A good key is rechecked every 10 minutes. Whether the account has a balance is not checked: that failure shows up in the logs
as `[coti] Anthropic <code>: …` when generating a quote.

## Voice note transcription

Groq does it, with `GROQ_API_KEY`. There is no other engine and nothing to choose: `COTI_STT`, `COTI_DATA_DIR` and
`COTI_PRELOAD` are no longer read, and the `/data` volume is not used.

If Groq fails (no connection, too slow, usage limit, key rejected), no quote is made. The person sees the reason and can
try again with the same recording, or go on without it if they also wrote something or added photos. That attempt does
not count against the caps on AI runs, but it does count for the per-IP limit (`COTI_RATE_CREATE`). The cause is in the logs as `[coti] transcription failed: …`.

## Running the image locally

```bash
docker compose up -d        # Postgres at 127.0.0.1:5433
docker build -t coti .
docker run --rm --network host -e PORT=3206 \
  -e DATABASE_URL=postgres://coti:coti@127.0.0.1:5433/coti \
  -e BETTER_AUTH_SECRET="$(openssl rand -base64 32)" \
  -e COTI_URL_PUBLICA=http://localhost:3206 \
  coti
```

## Checking that the client IP cannot be spoofed

This command does not spend AI (each request answers 401). With the same real IP, a `429` must appear from
request 9 on even though each one sends a different `X-Real-IP`. If it never appears, the proxy lets the header through and
the IP has to be taken some other way (see `lib/security/client-ip.ts`).

```sh
for i in $(seq 1 10); do curl -s -o /dev/null -w '%{http_code} ' -X POST -H "X-Real-IP: 6.6.6.$i" -F note= https://<domain>/api/quotes; done
```
