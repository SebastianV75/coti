# Roadmap

What comes next for Coti. It comes from going through Coti the way a contractor on site would, from a phone, and seeing what it lacks for quoting, sending and collecting to work with real businesses and real money.

The size is approximate: **S** is a small change, **M** touches several screens, **L** is a new feature.

## Done

- **Database and accounts** (December 2026). Postgres instead of JSON files; sign-up and sign-in with an email code; each business with its quotes, its prices and its data; costs, profit and status changes visible only to the owner; usage limit per business. The client still enters through their link, without an account.
- **First steps.** Three steps when creating the account (details, terms and prices by trade), a guide on the dashboard until the first quote is sent, and a Help page.
- **Frozen terms.** When a quote is sent or accepted, a copy of the validity, payment method and warranty is saved: changing them in Mi negocio no longer affects what the client saw.
- **Configurable deposit.** Each business sets its percentage and in each quote it can be changed to another percentage or a fixed amount, for example what the job costs.
- **Own domain and email.** Production at <https://coti.sebasval.dev>, with the codes sent from that domain.
- **The client accepts from their link** and sees where to send the deposit. The owner confirms that it arrived.
- **Price adjustments on site** (December 2026). The owner changes the unit price of a line item, leaves the total at an agreed figure or gives a discount, and adds free-form concepts, with the option to save them in Mis precios. The agreed figure includes IVA. The AI still cannot set prices.
- **After the deposit** (December 2026). The owner sets a start date that the client sees in their link, marks the job as finished, asks for the balance by WhatsApp and marks it as received. A pending balance shows up in the follow-up two days after finishing. Each step can be corrected and the quote keeps its history.

## Priorities

| # | What | Size | Why it goes first |
|---|---|---|---|
| 1 | [Real payments with Mercado Pago or Stripe](#2-real-payments-with-mercado-pago-or-stripe--l) | L | Today the deposit is a transfer and the owner marks it by hand. |

Before collecting real money: privacy notice, terms and a server that does not depend on a house.

After that come the flow improvements, in no fixed order.

## 1. Pending account items · S–M

- **Sign in with WhatsApp.** The code over WhatsApp needs the official API and an approved template; for now there is only email.
- **Delete the account** and download the data from the app.
- **Several people in one business**, for example a helper who quotes without seeing costs.

## 2. Real payments with Mercado Pago or Stripe · L

Today the client sees the business's CLABE, deposits on their own and the owner marks the deposit as received.

- **A real processor.** Mercado Pago as the first option, because in Mexico it accepts card, OXXO and SPEI transfer; Stripe as an alternative. It goes on the same client page, next to the transfer.
- **The money goes to the contractor.** Each business connects its own account (Mercado Pago or Stripe Connect) and the deposit is paid there, not into a Coti account.
- **State confirmed by the processor.** The quote moves to "Anticipo pagado" when the processor's notification (webhook) arrives, not when someone marks it. This also records pending OXXO or SPEI payments, rejections and refunds.
- **Receipt.** The client receives their receipt and the contractor sees the payment on the dashboard.
- **Later:** CFDI invoice for the deposit and the balance.

## 3. The client takes part in the flow · M–L

The client already accepts from their link. Still missing:

- **"Vista"** state: knowing whether the client opened the link and how many times.
- **More notifications** to the contractor: when the client opens the quote or pays. Today a notification arrives on acceptance.
- With that, more useful follow-up: "La abrió 3 veces, llámale".

## 5. First use without typing · M–L

- **Import prices from a photo** of their list or of an old quote, with Claude reading the image, or dictate them by voice.
- Search in Mis precios.
- **Learn from corrections**: "Siempre subes este concepto a $240, ¿actualizo tu precio?".

## 6. No signal and nothing lost · M

Today, if the tab reloads or the phone closes the browser when opening the camera, the photos and audio are lost.

- Save the draft (photos, audio and note) on the phone with IndexedDB.
- A send queue that sends the quote when the signal returns.

## 7. Photos of the finished job · M

The job is closed when the balance arrives, without photos. Coti does not store photos on disk today, so this needs a decision first: where they are stored, for how long and who can see them.

## 8. Repeat clients and jobs · M

- Autocomplete clients from earlier quotes.
- Pick from the phone's contacts (Contact Picker on Android).
- "Duplicar cotización".

## 9. Coti as a WhatsApp contact · L

The contractor sends the photo and audio to a WhatsApp number and receives the quote ready to forward. There is no app to open.
