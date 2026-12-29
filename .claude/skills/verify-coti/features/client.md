# Client

Opens the link without an account: `/pagar/<id>`. In a walkthrough, use the `client` page.

| Flow | How to get there | What must be seen | Walk | Tests |
|---|---|---|---|---|
| Read the quote | Link of a sent quote | The contractor's name on top, concepts, total and validity. Never costs or profit | 2-03 | `client`, `private-costs` (unit) |
| Accept | Acepto la cotización | Accepted, and only now the deposit to pay and the CLABE, above the breakdown and without scrolling | 2-04 | `client` |
| Send the receipt | Accepted → Mandar mi comprobante | WhatsApp to the contractor; the owner gets one email | – | `owner-emails` |
| Follow the job | Same link after the deposit | Deposit received and the start date, without scrolling | 2-07 | `after-deposit` |
| Accept an extra | Same link once accepted, with an extra the contractor charged (`addExtra` in `e2e/data.ts` makes one directly) | On top, its amount with IVA and the new balance. Then "Usted aceptó este extra", and the original quote unchanged. The owner gets one notice; the PDF lists it | 2-07c | `extras`, `extras-client` (unit) |
| Pay the balance | Same link when the job is finished | The balance and the CLABE again | 2-09 | `after-deposit` |
| All paid | Same link after the balance | Total paid, no CLABE | 2-11 | `after-deposit` |
| Changed meanwhile | The contractor edits after the link was opened | It takes them to the new version before accepting | – | `client`, `negotiate` |
| Expired or lost | Link of a quote past its validity (15 days unless the business changed it), or lost | It cannot be accepted; a way to write to the contractor. The PDF says it is no longer valid and has no link | 4-03 | `client`, `pdf` (unit) |
| Not sent yet | Link of a draft, or Vista del cliente from it | Everything but the accept button, and that the business is still preparing it | – | `client` |
| Wrong link | `/pagar/no-existe` | It says so and what to do | 4-04 | `errors` |

Tests are `e2e/<name>.spec.ts`, except those marked "unit" (`tests/unit/<name>.test.ts`).
