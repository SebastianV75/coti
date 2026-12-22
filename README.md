<div align="center">

# coti.

### Quotes from photos and a voice note.

**Send a photo and a voice note. Coti builds the quote and gets the WhatsApp message ready to send.**

[Open Coti](https://coti.sebasval.dev) · [How it works](#how-it-works) · [Try it on your machine](#try-it-on-your-machine)

![Coti dashboard with quotes, collected deposits and close rate](docs/screenshot.png)

<details>
<summary><strong>See the quote, the client page and the PDF</strong></summary>

<br>

<img src="docs/quote.png" alt="Quote with WhatsApp follow-up, total and line items" width="900">

<img src="docs/checkout.png" alt="The client reviews concepts and amounts before booking the job" width="700">

<img src="docs/pdf.png" alt="PDF of a Coti quote" width="480">

</details>

</div>

---

## The problem

Mexico has millions of independent tradespeople: waterproofers, painters, plumbers, electricians, masons. They are good at their work, but selling is hard for them:

- **They quote at night**, in a notebook or in Excel, after a day on the job site.
- **They take a day or two** to send the price, and by then the client has already called someone else.
- **They forget to follow up** on quotes that got no reply.
- **They collect the deposit in cash** once they are already on site, if they collect it at all.

Agencies charge between $10,000 and $60,000 pesos for a bot that solves only part of this. Most of these businesses will never pay that.

## The solution

Coti is an assistant that handles the whole process of selling a job, from your phone and in the time it takes to send an audio message.

You describe the job **the way you would tell your helper**: a photo of the roof and an audio that says “es para doña Rosa, en Jardines del Sur, son 62 metros, tiene dos grietas y lo quiere para el viernes”. Coti does the rest.

> **From two days to two minutes**, with the client accepting from their phone.

## How it works

| | | |
|---|---|---|
| **1. You send a photo and audio** | **2. Coti builds the quote** | **3. Your client accepts it** |
| From your phone, without filling in forms. You can also type the note if you do not want to talk. | It listens to the audio, looks at the photos, understands the job and prices it with **your** prices. | You get the finished PDF, the WhatsApp message already written and a link where the client accepts it and sees where to send the deposit. |

While it works, Coti shows you what it is doing at each moment: listening to the audio, reviewing the photos, looking up your prices, calculating, building the PDF. It is not a black box or a chat; you see the work done step by step.

## What Coti does for you

- **🎙️ It listens to you.** It understands voice notes in Spanish, spoken the way you normally talk. The audio is transcribed with Groq (cloud Whisper) and is not stored: only the text is kept. If you run Coti on your own machine, it can also transcribe right there, offline.
- **📸 It sees the job.** It reads the photos and spots what matters for quoting: cracks, moisture, surface type, access.
- **💰 It quotes with your prices.** It never makes up figures. It uses your price list, and if a piece of data is missing it marks it “por confirmar en la visita”.
- **❓ It asks for what is missing.** If the name or phone number is not there, it asks you for it. If a concept from your list has no quantity, you can answer right there or leave it for the site visit.
- **📄 It delivers a professional document.** A PDF with folio number, client details, line items with their calculation, VAT and deposit.
- **✏️ It lets you correct it.** With **Editar cotización** you change quantities and unit prices, remove or add concepts (from Mis precios or free-form) and fix the client and job details. With **Ajustar total** you leave it at an agreed figure, IVA included, or give a discount. The server recalculates the totals.
- **💬 It helps you send it by WhatsApp.** You can send it from the ticket or from the quote. Coti opens WhatsApp with the message and the link; you confirm the send.
- **🧾 The client accepts from their link, without creating an account.** They see concepts, amounts and what is still to be confirmed; they can download the PDF or write you a question.
- **💳 The deposit goes straight to your bank.** On accepting, the client sees your CLABE and sends you their payment receipt. Coti never touches that money: you confirm when it arrived.
- **🔨 It follows the job until it is paid.** You set the start date, which the client sees in their link, mark the job as finished and ask for the balance by WhatsApp. Each step can be corrected and stays in the history of the quote.
- **🔒 Each business sees only its own data.** You sign in with your email and a code, no password.
- **🔔 It does not let anyone slip away.** The dashboard tells you who to write to today; it also recovers drafts that have gone more than three hours without being sent.
- **📊 It shows how your business is doing.** How much you have quoted, how much you have collected, how much is still to collect and how many quotes you close.

## Who it is for

Any business that quotes per job. When you create your account you choose your trades and Coti loads a starter list for you, with sample prices that you replace with your own.

In **Mis precios** you add, edit and delete your concepts (with their unit, price and category), create new categories just by typing them, or load your whole list at once: with a photo of it, by dictating it, or by pasting it from Excel or Google Sheets. With a photo or a dictation Coti shows what it read for you to review before saving, and a price it could not read stays empty. Coti quotes only with those numbers: anything not on your list is left pending for the visit, and only you can set another price by hand.

If you enter your cost, Coti suggests the price with the markup over cost that you choose and shows the profit in money and as a percentage of the price, in Mis precios and in the quote. The cost and the profit are not included in the PDF, the WhatsApp message or the client link. In **Mi negocio** you enter the name, phone number, payment terms, warranty and the account for the deposit.

## What works today

| Part | Status |
|---|---|
| Understanding the audio | ✅ Works: in the cloud with Groq, or on your machine with Whisper |
| Reading the photos and understanding the job | ✅ Works, with AI |
| Quoting with your prices | ✅ Works |
| Quote PDF | ✅ Works |
| Accounts, each business with its own data | ✅ Works: you sign in with a code sent by email |
| WhatsApp message | ✅ WhatsApp opens with the message already written; you send it |
| The client accepts from their link | ✅ Works, no account needed |
| Deposit collection | ✋ By transfer to your account; you mark when it arrived. Collecting by card, OXXO or SPEI is the next priority on the [roadmap](docs/roadmap.md) |
| Start date, end of the job and balance | ✅ You mark each step; the client sees it in their link |
| Phone notifications | ✅ When the client accepts; follow-up reminders show up when you open Coti |

## What is next

**Real payments with Mercado Pago or Stripe.** The deposit goes to the contractor's account and the quote becomes paid when the processor confirms it.

The full list is on the [roadmap](docs/roadmap.md).

---

## Try it on your machine

You need [Node.js](https://nodejs.org) 22 or newer, [pnpm](https://pnpm.io/installation), Docker (for the database) and `ffmpeg`.

```bash
git clone https://github.com/SebastianV75/coti.git
cd coti
pnpm install
cp .env.example .env
docker compose up -d   # Postgres at 127.0.0.1:5433
pnpm dev
```

Open <http://localhost:3000> and create your account with any email: on your machine, with no mail server configured, **the access code is printed in the terminal** where `pnpm dev` is running.

Without an Anthropic key, Coti runs in demo mode: it reads the written note with simple rules and does not analyze the photos. In **Nueva cotización**, the **Usar el ejemplo** button loads a sample job.

**To use it with your own photos and audio**, add your Anthropic key to `.env`. The Groq key is optional and is used to transcribe in the cloud:

```bash
ANTHROPIC_API_KEY=sk-ant-...
GROQ_API_KEY=gsk_...
```

Without the Groq key, the audio is transcribed on your machine; the first time, the Whisper model is downloaded (about 80 MB). The rest of the variables are in [`.env.example`](.env.example) and the steps to publish it are in [`docs/deploy.md`](docs/deploy.md).

The preview image for GitHub is at [`docs/social-preview.png`](docs/social-preview.png) (1280 × 640).

### Tests

```bash
pnpm lint
pnpm typecheck
pnpm test           # unit tests
pnpm exec playwright install chromium   # first time only
pnpm test:e2e       # browser flows with Playwright
```

`pnpm test:e2e` builds the app, uses port 3202 (change it with `E2E_PORT`) and the Postgres from `docker compose up -d`, in a separate database that it drops before starting.

<details>
<summary><strong>How it is built (for anyone who wants to see the code)</strong></summary>

<br>

- **App:** Next.js and React, designed phone-first.
- **AI:** Claude reads the photos, understands the job and writes the message.
- **Audio:** Groq (cloud Whisper) if there is a key; otherwise, Whisper on the machine.
- **PDF:** generated on the server with `pdf-lib`.
- **Data:** Postgres with Drizzle. To change the tables: edit `lib/db/schema.ts` and `pnpm db:generate` writes the migration, which is applied automatically on startup.
- **Accounts:** Better Auth with an email code, in the same database.

The agent is a sequence of named steps (transcribe, analyze photos, extract data, look up prices, calculate, generate PDF, write WhatsApp). The screen shows each step live with the real time it took.

```
app/          Screens (landing, sign-up, dashboard, quotes, client link, prices, help) and the API
components/   Interface components
lib/          The agent, the AI, transcription, prices and the PDF
drizzle/      Database migrations
tests/, e2e/  Unit and browser tests
evals/        Cases to measure the AI's answers
DESIGN.md     Design rules: brand, tokens and components (shown at /sistema)
docs/         Screenshots, deployment, performance and roadmap
```

</details>

## License

The code is under the [MIT](LICENSE) license. The typefaces in `assets/fonts/` have their own license (SIL OFL), included in the same folder.

---

<div align="center">

**Coti** · Made in Mexico

</div>
