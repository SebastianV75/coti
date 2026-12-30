# Coti design

Rules for building or changing any screen. The values live in [`app/globals.css`](app/globals.css) and you can see them working at `/sistema`. If this file and the CSS disagree, the CSS wins and this file gets fixed.

## Brand: Ticket

The quote is a receipt: bone-colored paper, black ink, a single electric blue, large figures and dotted cut lines. Everything around the receipt is calm: flat surfaces, soft solid lines and air, so that the ticket is the only thing on screen that looks like paper.

The person using it quotes with a phone in hand, in full sun and sometimes wearing gloves. So:

- **One step per screen.** A single blue button per view: whatever comes next. Everything else is `outline` or `ghost`.
- **Touch-first.** Buttons and fields 48 px tall; touch targets of at least 44 px (`hit-44` on compact controls).
- **AA contrast.** Text at 4.5:1, control borders and focus at 3:1.
- **Plain Spanish.** "Mándasela por WhatsApp", not "Compartir recurso". Errors say what to do.
- **Little text.** At most one help line per card or field, and only if it prevents an error, explains a state or is legal. Whatever is rarely used (the account conditions, the transcript, the WhatsApp message) goes closed inside a `Collapsible`.
- **The frequent thing first.** If a screen already has its list, the form to add is closed (open only when the list is empty). A list that does not fit on one phone screen gets a search box.
- **Large text is common.** With the phone's text at 200 %, buttons and bars are read whole: a label goes to another line or its box stacks, and in the bars, where there is no other line, it grows only as far as the width allows (`min(…, Nvw)`). In the bar of a quote the icons go first and then the next step takes its own row; the page reserves the height the bar really has (`--action-bar`). In "Hoy" the client's name takes its own row and the amount the next, whole. On tablets the sections go below the logo (`large-text:`). A total is never split: its size comes from its length (`wholeAmount`). `e2e/large-text.spec.ts` checks it.
- **Bad signal is the norm.** Without a connection, `Offline` announces it under the bar and what was typed is not lost.

There is only light mode.

### The client's paper

What the client receives (`/pagar/[id]` and the preview image of the link) belongs to the contractor, not to Coti.

- **Their name is the largest at the top**, with their city and phone. Coti signs at the foot of the page, small: "Hecha con Coti". The preview image only carries the business. The copies the contractor sees (`QuoteTicket`, `QuoteInProgress`) start the same way.
- **The way to accept is always in sight.** While the accept button is further down, `AcceptBar` shows the total and takes the client to it. It never accepts by itself: the deposit and the conditions are read first.
- **Once accepted, first what is paid.** The deposit, the CLABE and the reference to copy and the button for the receipt go before the paper; later, the start date or the balance. The paper with the breakdown stays below.
- **An extra to accept goes before everything else**, each on its own ticket with its amount with IVA and how the account ends up. Only the first has the blue button; meanwhile the receipt button is `outline`. Extras with an answer go together in "Extras de su trabajo", and the original quote stays below as it was accepted.
- **For the contractor, the extras are one card, "Extras"**, under what comes next. An extra marked by them says "lo marcaste tú" and never looks like one the client accepted. The question before asking for the balance or closing names the ones without an answer.
- **Warranty and payment terms** are on the paper, closed in a `Collapsible` before the accept button.

## App navigation

Once signed in, Coti is used like an app, not like a web page. Each screen is of one type:

| Type | Screens | Phone | Desktop (from `xl`) |
|---|---|---|---|
| Section | Cotizaciones (`/`), Mis precios, Mi negocio, Ayuda | Only the logo at the top; at the bottom the bar with the sections and "Nueva" in the center | Fixed sidebar with the section marked; the section name above the content |
| Detail or capture | A quote, Nueva cotización | "‹ Cotizaciones" at the top instead of the logo and no bottom bar: the screen is only for that task. A quote has "Editar" across from it | The same sidebar. A quote has "Todas las cotizaciones" above the title; on `/nueva` the "Nueva cotización" button is marked |

- Between `sm` and `xl` (tablets, medium windows) the sections are tabs in the top bar, with "Nueva cotización" and the account. Each section always fits on one line: below `md` the button only shows "Nueva", and a long business name is cut with an ellipsis.
- `TopBar` builds all the bars: `active` marks the section and `back` turns the screen into a detail screen.
- **Title = section name.** A section's `h1` says where you are ("Mis precios") and the line below says what it is for. Task screens may name the task ("Cuéntale el trabajo a Coti.").
- **"Nueva" in the bar.** On phones it goes in the center of the section bar, solid ink (`inverse`), so it never covers an amount nor competes with the blue button. Five places fit because the names are shortened there: Inicio, Precios, Negocio. The screen reader still hears the full name, which starts with or contains what is seen.
- **The dashboard, by urgency.** The money (`Por cobrar`, `Cobrado`), then "Hoy" and then every quote. "Hoy" (`TodayList`) is a single list with what waits for the contractor, each quote once: the next step goes first, marked and open; the others open on tap, one at a time, so there is only one blue button. With nothing waiting, `NextStepCard` says what can be done. The rows of the list carry the status as text (`StatusBadge plain`); the stamp is for the quote.
- **A long list is for reading.** In "Mis precios" each concept is one row: name and price, and below what is earned and the unit. The whole row is the button and opens a sheet with the price, the cost and the profit live; the name, the category, the unit and deleting are also there. The ways to add are behind "Agregar", next to the title, and stay open only while the list is empty.
- **One quote, one way in.** On `/nueva` the microphone is the center of the screen; writing and photos go below, in one card, without step numbers: any of the three is enough. The example is a plain line above.
- **Anything pinned to the bottom** is raised by `--app-bar` (the height of the section bar plus the safe area): the save bar (`max-sm:bottom-(--app-bar)`), the notices and the page's final padding. On a quote it is the height of its actions bar, and on the other screens without a section bar, 0.
- **On phones the document goes before the actions.** A quote (`/cotizacion/[id]`) opens with the name, what comes next and the ticket. The actions go in a bar fixed to the bottom (`data-slot="action-bar"`): the blue one, at most one secondary, and "Más", with words and not dots, which opens a sheet with the rest. `Action` says which ones stay in the bar; the list is written once. A label that does not fit goes to a second line, it is never cut. From `lg` everything is in the card next to the ticket.
- **"Atrás" closes what is open.** With a `Sheet` or an `AlertDialog` open, the phone's back button closes only the one on top, like Escape. Both already do it (`lib/client/back-closes.ts`); screens add nothing.
- **Safe areas.** The top bar adds `env(safe-area-inset-top)` and the bottom one `env(safe-area-inset-bottom)`.

### Desktop

It starts at `xl` (1280 px) and not at `lg`: there, with the wide sidebar, 976 px are left for content, the same as each screen's `lg:` columns have at 1024 px without a sidebar.

- **Sidebar** (`Sidebar`, inside `TopBar`): logo, "Nueva cotización", sections with their icon and, at the bottom, the account (it leads to Mi negocio, where signing out is). It is the same paper as the page and a `border` line separates them. The active section is a white chip (`bg-card shadow-sm`) with a blue icon; on hover, `bg-muted`.
- **Wide or narrow.** The button next to the logo or the `[` key collapses it from 240 to 64 px, icons only with their name in a `Tooltip`. It starts wide and each device remembers the last choice (`localStorage`, `coti:sidebar`). The state lives in `<html data-sidebar="rail">`, set before painting by the script in `app/layout.tsx`: nothing jumps on load. While typing in a field, `[` is text.
- **`--sidebar-width`** is its width and the space the `body` leaves for it. What hides when it collapses carries `data-rail-hidden`; the icons do not move.
- **Content.** Up to 1120 px (760 on forms), centered in the space the sidebar leaves, with 32 px on the sides and at the top (24 at the top if it starts with "volver"). Gaps in multiples of 8.
- **Density.** In the sidebar, controls look 40 px tall and are tapped at 44 (`hit-44`, with 4 px between sections so they do not overlap); the content keeps the usual 48 px.
- **Motion.** Sidebar and content width, 200 ms; names, 150 ms of opacity; the section chip slides to the new one in 220 ms; each screen enters in 180 ms rising 6 px. All with `ease-out` and no JS on scroll. With reduced motion the width changes at once and nothing slides.

## Tokens

Components use roles (`bg-card`, `text-muted-foreground`), never primitives (`--cobalt-500`), Tailwind colors or hex values.

| Role | Use |
|---|---|
| `background` / `card` / `muted` | Page / card / sunken area |
| `foreground` / `muted-foreground` | Text / secondary text |
| `primary` | Next step. As text: `primary-text` |
| `inverse` | Solid ink |
| `highlight` | Construction-site yellow, only in "Qué sigue" (`mark-highlight`) |
| `success`, `warning`, `info`, `destructive` | States; each with its `-soft` |
| `border` / `input` / `cut` | Line between rows, sections and bars, always solid / control border / dashes, only inside the ticket |
| `console-*` | Dark console of `/nueva` |

Quote states take their tone from `STATUS_TONE` in [`StatusBadge`](components/StatusBadge.tsx) and always carry their name.

**Typography.** Geist for reading, titles and amounts; Geist Mono (`type-code`, `type-eyebrow`) only for what the ticket prints: the folio, measurements and its labels, plus the CLABE and the text pasted in columns, which are checked character by character. Counts, units and dates on the screens are `type-caption`. Nothing below 13 px.

- Screens: `type-display`, `type-title-lg`, `type-title`, `type-heading`, `type-body-lg`, `type-body`, `type-body-sm`, `type-caption`, `type-micro`, `type-label`, `type-eyebrow`, `type-code`.
- Amounts: `type-amount-xl`, `type-amount`. Any figure that gets compared carries `tnum`.
- `text-xs` (13 px), `text-sm` (14), `text-base` (16) and `text-lg` (17) are for the `ui/` components.

**Spacing.** Gaps in multiples of 8: 8 inside a group, 16 between groups, 24 between cards, 32 between sections. 4 and 12 only inside a control or between a title and its line. Cards have 16 px of padding on phones and 24 from `sm`.

**Radii.** `sm` 4 px stamps · `md` 6 tickets and thumbnails · `lg` 8 small buttons · `xl` 10 buttons, fields and notices · `2xl` 14 cards and dialogs · `3xl` 16 console. What goes inside has a smaller radius than what contains it.

**Elevation.** Surfaces are flat. `shadow-md` is a card: a 1 px warm edge and almost no shadow. `shadow-lg` is for the featured card and the console, `shadow-xl` for what floats (dialogs and notices). `key` gives buttons a 1 px edge that sinks on press and `inset-shadow-well` outlines fields and filters.

**Motion.** `ease-out` to enter and respond, `ease-in-out` to move on screen, never `ease-in`. Press 150–160 ms, menus and notices 200 ms. Amounts that change on screen use `RollingAmount`: the digits roll in 300 ms and the amount is tinted for 1 s (`animate-flash`, also on a line item just added); with reduced motion only the tint stays. Everything respects `prefers-reduced-motion`. On the landing page, scroll-driven motion uses `scroll-rise`, `scroll-tilt`, `scroll-drift` and `scroll-stamp` (stagger with `--delay`): it only moves, rotates or scales, never changes opacity, and stays still without `animation-timeline` or with reduced motion. It is not used outside the landing page.

**The ticket is printed in front of you.** While Coti works, `/nueva` shows the ticket coming out of the printer with what is already known: what it heard or what was written, the photos, and what is left to do. Progress comes from the server (`lib/progress-stream.ts`): no step is marked by a timer, no percentage is invented and no wait is added so the animation can be seen. What is unknown is left blank ("Total con IVA … al final"), and the only clock is the real elapsed time. On phones the ticket takes the place of the form while it works and when it is ready, with "Hacer otra cotización" to go back; on an error the form returns with everything that was captured.

**Ticket motifs.** `edge-perforated`, `edge-torn`, `ticket-cut`, `bg-ruler` and `stamp` are for the quote and its receipts, not for decorating any card. So are the dashes (`border-cut`): rows, bars, cards and empty lists are separated with a solid `border`. The only dashes outside the ticket are the large photo tile, because that is how a drop area is recognized, and the draft stamp. The same goes for `type-eyebrow` (uppercase mono): it labels the ticket; outside it, in screen headings, panels and the console, the label is `type-label` in lowercase. `type-hero` (sized by its `@container`) and the `bg-notebook` grid belong only to the landing page hero.

**Landing page hero.** First what it is about, then how: the `h1` says "Cotizaciones en un dos por tres." and the sum "Foto + nota de voz = cotización." goes below, on a single line from 360 px (`type-title`, `type-title-lg` from `sm`), followed by one paragraph: what you stop doing (notebook, Excel), what Coti does and for whom. `type-hero` is calculated so the title fits on two lines from 360 px; "dos por tres." is never split. At 390 × 844 the first screenful reaches the voice note of the sample, so the ticket is seen coming. The sample tells the whole flow: photo and voice note, ticket, WhatsApp message, accepted.

**Landing page claims.** Only what the app does today, with its limits (no signal: it captures, but does not build the quote). No testimonials, user counts or times that nobody has measured. Sample data comes from `components/landing/sample.ts` and is labeled as such.

## Components

| Folder | What goes there |
|---|---|
| `components/ui/` | shadcn basics (`radix-maia` style) adapted to Coti. They know nothing about the business |
| `components/` | Own pieces used by several screens |
| `components/<topic>/` | Single-purpose pieces: `new-quote`, `edit-quote`, `prices`, `business`, `onboarding`, `landing`, `client-ticket` |

Before creating something, check whether it already exists:

| You need | Use |
|---|---|
| Page width and margins | `Container` |
| Screen header | `PageHeader` |
| App bars | `TopBar` when signed in (on the side on desktop; at the top and, on phones, the section bar; see "App navigation"), `PublicHeader` when signed out |
| Page footer | `Footer`: when signed in it is a strip with help and legal links (the screens are already in the navigation); `landing` makes it ink-colored with the large brand and the credit for the example photo |
| Name of an icon without text, on desktop | `Tooltip`, in addition to its accessible name |
| Internal link | `AppLink`, which shows the wait |
| Action | `Button`; if it changes text on save, `BusyLabel` (or `ButtonFaces` for other faces), always with `aria-busy`. The lookup actions of a quote (PDF, client view, resend) go in a row of shortcuts, not stacked |
| Saving next to Cancelar on a phone | The blue button takes the wide part (`flex-1`) and Cancelar only what it needs |
| Saving a long form on a phone | Bar pinned to the bottom (`max-sm:sticky max-sm:bottom-0`, or `max-sm:bottom-(--app-bar)` if the screen has a section bar, like `/negocio`), as in `/nueva`, `/negocio`, `/bienvenida` and the quote editor. With `data-slot="sticky-bar"` the focus of a field with an error is not covered by it. Inside a `Card`, the card carries `overflow-clip`: with `overflow-hidden` the bar does not stick. If the action fails, the reason goes inside the bar, next to the button: outside it, a short phone does not show it |
| Field | `Field` + `FieldLabel` + `Input`, `Textarea` or `NativeSelect` |
| Field error | `FieldError`, with `aria-invalid` on the field |
| Hidden detail | `Collapsible`, not `<details>` |
| Not losing what was typed in a form when the page closes | `useUnsaved` (`lib/client/unsaved.ts`), with an `Alert` that says it was recovered. It is kept per user, and signing out asks about it |
| Confirming something that cannot be undone | `AlertDialog`, not `window.confirm` |
| In-page notice / floating notice | `Alert` / `toast` |
| Empty list | `Empty` |
| Searching a long list | `Input type="search"` with `SearchIcon`, accent- and case-insensitive (`lib/search.ts`), and a "Borrar la búsqueda" when there are no results |
| Text by topic that is consulted now and then | `CollapsibleTopics` (Ayuda); `Topics` with an index for legal text |
| Public guide (`/guias/*`) | `GuidePage`, with its text in `lib/guides.ts`; `SampleQuote` for a filled-in quote and `CopyText` for a text to copy; `GuideList` to link the guides |
| Copying a value | `CopyButton`; the value stays readable and selectable next to it |
| Waiting | `Skeleton` with the shape of the content; `Spinner` inside the button |
| Link to WhatsApp, the PDF or another tab | `ExternalLink`: its icon turns into a spinner and ignores a second tap |
| State, folio number | `StatusBadge`, `Folio` |
| List that adds or removes rows | `AnimatedList` |
| Taking or uploading photos | `PhotoDropzone`. Another tile next to it uses its `dropTile` and `dropTileIcon` |
| Way of adding that stays closed in a list | `AddOption`: icon, name and one line; several go in the same card |
| Reading prices from a photo, a PDF or a dictation | `PriceReader`. It only reads; whoever uses it shows the rows and says, in `alternative`, what can be done on that screen while the AI is not available |
| Reviewing rows that the AI read | `EditablePriceRows`. What could not be read stays empty and marked, never with an estimated value, and nothing is saved without the person's button. A concept that is already in the list says its current price and only changes if the person presses "Cambiar a…" |

### Adding one from shadcn

1. `pnpm dlx shadcn@latest add <name>`. Do not overwrite the ones that already exist: they have Coti changes.
2. Import `cn` from `@/lib/utils` (ESLint checks it).
3. Adjust touch height, radii and focus. A new field uses `controlClass` from `components/ui/control.ts`.
4. Add it to `/sistema` with its states.

## Avoid

- Two blue buttons in the same view.
- Color as the only signal of a state.
- Native `<button>`, `<input>` or `<select>` with custom styles if a component that fits exists.
- Loose sizes like `text-[15px]`. Current exceptions: the 15 px of `Button`, `Card` and the notices, the large stamp of `/pagar` and the access code.
- Gradients, glows and gray shadows.

## Before finishing

The unit tests of what you changed; the PR runs lint, types and the rest. If the interface changed, also the E2E specs of that flow and `e2e/a11y.spec.ts`, on desktop and phone.
