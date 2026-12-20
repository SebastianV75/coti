# Performance

Measurements taken on December 11, 2026 on the production build (`next build` + `next start`) in demo mode (without `ANTHROPIC_API_KEY`), with 300 seeded quotes. "Before" and "after" are the code prior to and following the performance changes.

They predate the "Ticket" redesign and the move from JSON files to Postgres, and have not been repeated: today's page weight and initial JS are larger, and the database read times no longer apply (the scripts that measured them were removed).

## Server and database (December 18, 2026)

Production build in demo mode, local Postgres 18, real account with a session. "Before" is `d9e6566` and "after" is the `perf/rendimiento-backend` branch; both builds ran at the same time against the same database, in alternating rounds. Median in ms (p95 in parentheses).

| Measurement | Before | After |
|---|---|---|
| `GET /` (dashboard), 300 quotes | 55–58 (64–79) | 36–41 (45–52) |
| `GET /api/quotes`, 300 quotes | 11–12 (16) | 7–8 (10–13) |
| `GET /` (dashboard), 3,000 quotes | 213–218 (231–245) | 110–116 (131–135) |
| `GET /api/quotes`, 3,000 quotes | 70–73 (81–94) | 32–35 (37–43) |
| Spend cap query, 50,000 runs | 4.6 (scans the table) | 0.3–0.4 (index) |

The other routes (`/cotizacion/[id]`, `/pagar/[id]`, the PDF, `/precios`, `PATCH`) did not change: 5–17 ms.

- The dashboard and `GET /api/quotes` read only the summary columns (`listSummaries`). Before, they fetched the full row: with 300 quotes, 725 KB per request to use 125 KB.
- `runs_created_at_idx`: the spend cap reads the app-wide runs of the last 24 hours and runs inside the lock that queues quotes. The table is never cleaned up, so without an index the query grew with every quote.
- `lib/format.ts` creates each `Intl` formatter once. Creating one costs 22–48 µs and using it 0.4–0.8 µs; the dashboard formats hundreds of amounts and dates.
- Each request with a session makes 2–5 queries, with no N+1. The PDF takes 3 ms. What remains of the dashboard is the React render of 50 rows (about 38 ms of CPU per request with `--cpu-prof`); with gzip the page weighs 25 KB.

To reproduce: the steps are at the top of `scripts/perf/backend-bench.mjs`.

## First visit and late pages (December 19, 2026)

Pixel 7 emulated in Chromium, 300 ms of latency and 1.6 Mb/s, 300 quotes, production build in demo mode. "Before" is `b29b596` and "after" is `f6a5740`, both against the same database in five alternating rounds; medians.

JS each page needs on a first visit (gzip, from the build manifest):

| Page | Before | After |
|---|---|---|
| `/` (dashboard) | 169.5 kB | 151.3 kB |
| `/nueva` | 176.8 kB | 158.5 kB |
| `/negocio` | 199.3 kB | 183.5 kB |
| `/ayuda` | 163.4 kB | 147.5 kB |
| `/precios` | 210.4 kB | 198.8 kB |
| `/cotizacion/[id]` | 218.1 kB | 206.4 kB |

From the tap to something with the shape of the next page, and to the page itself, when it was not prefetched (measured with data saver on):

| Journey | Shape, before | Shape, after | Page ready, before | Page ready, after |
|---|---|---|---|---|
| Cotizaciones → Mis precios | 724 ms | 193 ms | 724 ms | 1131 ms |
| Mis precios → Mi negocio | 706 ms | 196 ms | 706 ms | 702 ms |
| Mi negocio → Cotizaciones | 763 ms | 196 ms | 763 ms | 774 ms |
| Cotizaciones → a quote | 420 ms | 187 ms | 420 ms | 1169 ms |
| A quote → Cotizaciones | 755 ms | 195 ms | 755 ms | 771 ms |
| Cotizaciones → Nueva cotización | 746 ms | 193 ms | 746 ms | 755 ms |

- **The page does not arrive sooner; its shape does.** `components/ScreenSkeleton.tsx` draws it in the browser after 150 ms. A `loading.tsx` would not help: the wait is the network's, so the server's skeleton would arrive with the page. The current page stays mounted underneath.
- **Two journeys are slower with data saver on**, and it is the cost of a fix. The dashboard prefetched its first three quotes even then (243 KB of JS instead of 165 KB), which left the JS of other pages downloaded. Now nothing that was not tapped is downloaded, and the first tap brings it (58–66 kB). Without data saver those quotes are still prefetched.
- Prefetched pages did not change beyond noise: 34–66 ms (before, 35–85 ms). A quote further down the list is not prefetched until it is touched: 422 ms, with its shape at 189 ms.
- **What left the first visit** is the Radix tooltip and its positioning, about 20 kB that phones downloaded for a desktop sidebar they never show. `components/HoverTip.tsx` requests it on the first hover or focus.
- With everything prefetched, the total JS drops only about 5 KB: the same code is now split differently between pages. First paint did not change (1.06–1.24 s): it depends on the network, the HTML and the CSS.
- No page is requested twice on load. If the app was opened without signal, the sections are prefetched when it returns.
- On desktop the CSS entrance and the JS one ran together and moved the page diagonally; only the CSS one remains. On phones the slide takes 200 ms.

To reproduce: `node scripts/perf/navigation.mjs <base> [another base]`; the steps are at the top of the file. `e2e/fluidity.spec.ts` covers the skeleton, the single request per section, data saver and the return of the signal.

Pending:
- zod is still 26 kB of `/precios`, `/negocio` and `/cotizacion/[id]`: their forms validate with the same schemas as the server. Taking it out means splitting `parseAmount` and the limits from the schemas, and validating on submit with a deferred import.
- It has not been measured on a real phone or repeated with Lighthouse.

## Response to a tap (December 16, 2026)

In production the server builds each page in 13–35 ms, but the response takes 290–400 ms to arrive: almost all of the wait is network. That is why the app requests the sections before they are tapped and shows changes without waiting for the server.

From tap to page ready, on a phone, on the production build and with 300 ms of simulated network:

| Journey | Before | After |
|---|---|---|
| Cotizaciones → Mis precios | 678 ms | 29 ms |
| Mis precios → Mi negocio | 625 ms | 9 ms |
| Mi negocio → Cotizaciones | 325 ms | 10 ms |
| Cotizaciones → a quote | 661 ms | 13 ms |
| A quote → Cotizaciones | 325 ms | 8 ms |
| Cotizaciones → Nueva cotización | 642 ms | 7 ms |
| "Me dijo que sí" → next step | 318 ms | 5 ms |

These are the times when the page has already been prefetched. If that did not happen in time (app just opened or data saver on), the wait is the network's and the loading line shows.

- Prefetched or recently viewed pages are reused for 60 s (`staleTimes` in `next.config.ts`). Every action that saves something must call `useRefresh()`, which discards them; they are also discarded when returning to the app, if there is signal. On the screens where something is being filled in (`/nueva`, `/precios`, `/negocio`) this waits until the person leaves, so as not to touch what was entered.
- `components/AppLink.tsx` replaces `next/link`. `e2e/fluidity.spec.ts` covers the loading mark, the return when the server fails and reduced motion.

## What weighed the most

| Measurement | Before | After | How to reproduce |
|---|---|---|---|
| Upload of 1 photo of 5.3 MB over slow 4G (1.6 Mb/s down, 750 Kb/s up, 150 ms) | 58.8 s (original photo) | 3.4 s (reduced photo, 257 KB) | `BASE_URL=http://localhost:3204 PERF_TOOLS=<dir> node scripts/perf/compress-bench.mjs photo.jpg` |
| Size of each photo leaving the phone | 334 KB (1600 px, JPEG 0.85) | 257 KB (1568 px, JPEG 0.8) | the same script |
| Request to Anthropic with 1 photo of 5.3 MB | 7.1 MB in base64: exceeds the 5 MB cap and the photo **was discarded without being analyzed** | 0.34 MB | `lib/ai.ts` (`MAX_IMAGE_BASE64`) |
| Database read with 300 quotes (`listQuotes` / `getQuote`) | 1.41 / 1.39 ms per call | 0.03 / 0.02 ms | no longer applies |
| `GET /api/quotes` (median, 300 quotes) | 6.0 ms | 4.6 ms | `node scripts/perf/server-times.mjs http://localhost:3204 photo.jpg` |
| `GET /api/quotes/[id]/pdf` repeated by the same client | 5.1–6.0 ms and 3 KB each time | `304` with no body and without building the PDF | same script, with `If-None-Match` |
| Claude output per quote | repeats the full transcript in its response | no longer repeats it (fewer output tokens) | `tests/unit/ai.test.ts` |
| First voice note if there is no Hex | Whisper download and load inside the request: 33 s the first time (download), 0.55 s with the model on disk | done at startup, in the background | `lib/transcribe.ts` (`warmUpTranscription`), `instrumentation.ts` |

The first row is the one that matters: the original photo did not even fit under Anthropic's cap. The app already reduced photos on the new quote screen; the new module `lib/client/compress-image.ts` does it without losing the whole batch if one file fails, respects EXIF orientation (checked with a photo with orientation 6), does not recompress what is already small and processes two at a time so as not to run out of memory.

## What was already fine

Mobile Lighthouse (default throttling) before and after the changes; the pages did not change, so the differences are noise (TBT jumps between 10 and 83 ms from one run to another).

| Page | Perf | LCP (s) | TBT (ms) | CLS | Weight (KB) | Initial JS (KB) |
|---|---|---|---|---|---|---|
| `/` | 98 | 2.0 | 14–15 | 0 | 352 | 105 |
| `/nueva` | 100 | 0.8 | 12–15 | 0 | 130 | 110 |
| `/cotizacion/[id]` | 100 | 0.7 | 11–83 | 0 | 141 | 108 |
| `/pagar/[id]` | 100 | 0.6 | 11–83 | 0 | 118 | 104 |
| `/precios` | 100 | 0.8 | 10–83 | 0 | 129 | 105 |

To reproduce: `scripts/perf/serve.sh 3204 <data-folder>` and, in another terminal, `node scripts/perf/lighthouse.mjs http://localhost:3204 perf-0` (needs Chromium; `pnpm dlx` downloads Lighthouse).

- Neither transformers, onnxruntime nor pdf-lib reach the browser. The JS of each page is in the December 19 section. The native packages stay in `serverExternalPackages`.
- The fonts (Geist and Geist Mono, Latin subset, about 52 KB) are in the repo and served from the app itself with `font-display: swap`.
- The static files under `/_next/static` already go out with `Cache-Control: public, max-age=31536000, immutable`.

## What is measured and cannot be improved from here

- `POST /api/quotes` in demo takes 675 ms, of which 650 are the simulated wait of demo mode; the real work (reading the form, building the PDF, saving) is about 25 ms. The time with Claude was not measured because no key was used.
- In the real agent the transcription has to finish before calling Claude (the text goes inside the same request), so there is no independent work to parallelize without changing the result.
- `GET /` takes about 115 ms and weighs 1 MB of HTML (225 KB compressed) with 300 quotes, about 3.4 KB per quote. With a few it is insignificant; the improvement (listing only the most recent) requires changing `app/(dashboard)/page.tsx`.
