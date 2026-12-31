# Contractor

On phones, a quote shows its next step in the bar at the bottom; what is marked (Más) is in the "Más acciones" sheet of that bar.

Signed in, unless it says otherwise. "Walk" is the capture that `scripts/verify.sh walk` leaves.

| Flow | How to get there | What must be seen | Walk | Tests |
|---|---|---|---|---|
| Create the account | `/` signed out → Crear mi cuenta → email and code → `/bienvenida` | Two steps (business, prices), then `/nueva`. What is not saved is still there after a reload | 1-01 to 1-04 | `account`, `landing` |
| Empty dashboard | `/` with a new account | "Manda tu primera cotización", 1 of 3 steps done | 1-05 | `account` |
| Make a quote | Nueva → photo, voice or note (or Usar el ejemplo) → Generar cotización | The ticket with the prices of their list, and what is missing | 1-06 to 1-08 | `new-quote` |
| Send it | Quote → Enviar por WhatsApp | WhatsApp opens with the message; the quote is now sent | 1-09 | `new-quote`, `quote` |
| Correct a yes marked by mistake | Sent quote → Me dijo que sí → Todavía no me dice que sí (Más) | It is sent again, with Editar and the reminder it had; the history keeps both. Not offered if the client accepted from their link | – | `quote`, `after-deposit` (unit) |
| Edit it | Quote → Editar, in the top bar | Amounts follow what is typed; the total and the PDF match on saving. Leaving halfway loses nothing: the editor opens again with "Cambios recuperados." Cancelar asks if there are changes | 2-01 | `edit-quote` |
| Negotiate | Quote → Ajustar total (Más) | The agreed figure with IVA, the discount and the new deposit | 2-02 | `negotiate` |
| Duplicate | Quote → Duplicar (Más) | A new draft; another client can be chosen | – | `duplicate-quote` |
| Deposit | Accepted quote → Ya recibí el anticipo | It asks first; then asks for the start date | 2-05 | `client`, `dashboard` |
| Tell the deposit was received | Quote with deposit and phone → Poner fecha de inicio → Avisarle la fecha por WhatsApp. Without a date, or once that day has passed, there is no such button: the text is only in Ver el mensaje de WhatsApp (Más) | "Ya recibí su anticipo" and the day the job starts | – | `after-deposit` |
| Start date, end, balance | Quote with deposit → Poner fecha de inicio → Ya terminé el trabajo (Más, until the job starts) → Ya recibí el saldo | Each step tells what comes next; it can be corrected | 2-06, 2-08, 2-10 | `after-deposit` |
| Charge an extra | Accepted quote, not paid in full → Cobrar un extra (Más) → Mandar por WhatsApp | The balance before and after while typing; WhatsApp opens with what it is, the amount and the link. "Extra 1, esperando respuesta" in the Extras card, not in the balance yet | 2-07a, 2-07e | `extras-owner`, `extras-owner` (unit) |
| Follow an extra | Extras card → Reenviar, Me dijo que sí, Quitar; once accepted, Cancelar extra | Who accepted it and when. Without an answer, it is named before asking for the balance or closing | 2-07f | `extras-owner`, `extras-at-once` (unit) |
| Dashboard | `/` | The money, Hoy with the next step open, the list and the totals | 3-01 | `dashboard` |
| Prices | `/precios` | List by category and search; tapping a row opens its price, cost and profit; Agregar opens photo, voice or pasted list | 3-02 | `prices` |
| Business | `/negocio` | Details, conditions, account for the deposit, notices, sign out | 3-03 | `prices`, `owner-emails`, `pwa` |
| Help | `/ayuda` | Topics that open one by one | 3-04 | `landing` |
| Server failure | `/nueva` when `POST /api/quotes` fails | The reason next to the button; nothing typed is lost | 4-01 | `new-quote`, `fluidity` |
| Voice note not heard | `/nueva` with a recording, when Groq fails | The reason next to the button and the recording still there; with text or photos, "Seguir sin la nota de voz" | – | `new-quote` |
| Two jobs in two tabs | `/nueva` in two tabs, each with its own job; close both and open `/nueva` | The last one in the form and the other one in "Tienes otro borrador guardado en este teléfono", which can be opened once the form is free | – | `new-quote` |
| The phone does not save | `/nueva` with IndexedDB failing; record, leave to another screen, or generate | "Este teléfono no dejó guardar el borrador" next to the form, also while recording, and in the strip of the other screens with "Revisar". For a quote on its way, the strip says "no cierres Coti" also while another one is made. With a slow IndexedDB, what is written while the draft is read shows the notice one second after `/nueva` starts, and not before | – | `new-quote` |
| Refused quote | Generar cotización with the server answering 400, on `/nueva` or after leaving it | On `/nueva`, the reason next to the button and everything still in the form. If the screen was left, "No se pudo armar" and "Volver a editar", which brings it back. Reloading at any time does not lose it. If the phone has not saved it yet, it is in the form all the same, and after a reload the corrected text is in the form and the quote, as it was sent and with its photos, in "No se pudo armar". The refused quote is never sent again on its own, not even if the phone never saved the refusal. If the phone refuses to save it, the form says "No cierres Coti hasta generar", and after a reload there is only the quote as it was sent | – | `new-quote` |
| Photos that do not fit | `/nueva`, choose 8 photos and leave before they load | "Solo caben 6 fotos; 2 no se añadieron." in the strip of the other screens with "Revisar", and next to the photos on `/nueva` | – | – |
| No signal | `/nueva` offline → Generar cotización | "Pendiente de mandar"; it goes out on its own when the signal returns | 4-02 | `new-quote`, `errors` |

Tests are `e2e/<name>.spec.ts`. On desktop, `sidebar` covers the navigation; `a11y` and `console` go through every main page.
