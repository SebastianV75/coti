# Agent evals

Ten cases in [cases.ts](cases.ts): a note (as if it were the transcript) and sometimes a photo, with what is
expected. [check.ts](check.ts) grades each quote on five points:

- **trade**: the main trade is correct.
- **concepts**: the expected catalog concepts come out and no extras.
- **quantities**: in the catalog's unit, with ±5 % tolerance.
- **missing**: whatever cannot be quoted is noted ("por confirmar en la visita").
- **prices**: each price is the catalog's, the arithmetic (VAT 16 %, deposit 50 %) adds up and the WhatsApp message carries no figures.

| Command | What it does |
|---|---|
| `ANTHROPIC_API_KEY=… pnpm eval` | Runs the cases against real Claude with the full `runAgent`. Prints the table and saves the detail in `evals/results/` (ignored by git). |
| `pnpm test:unit` | Includes [tests/unit/evals.test.ts](../tests/unit/evals.test.ts): the same cases with a fixed model response, deterministic. |

Photos in [photos/](photos): a sketch with measurements (8.5 × 10 m) and a sign with prompt injection text.

## Results (Claude Haiku 5.5, December 17, 2026)

Haiku 5.5 is the default model: it costs 20 times less per token than Sonnet 5.5.

| Prompt | Runs | Result |
|---|:-:|---|
| The same as Sonnet's | 2 | 9/10 and 10/10 |
| Clarifying that a bare "metros" means m² in per-m² concepts | 4 | 10, 9, 10 and 10 out of 10 |
| With an example of that rule and without promising to send the quote later | 5 | 10/10 in all five |

The only failure, in the first two versions, was `contradiccion`: it took "30 metros de muro" as linear meters
and the concept was left for review.

Consumption per full run: 3.7k input tokens without cache, 45k from cache (written or read) and 13 to
14k output; around 0.01 USD.

## Results (Claude Sonnet 5.5, December 11, 2026)

**Before** (code from `integ/pulido`): all 10 calls failed with a 400 because Sonnet 5.5 does not accept a forced
`tool_choice`. With only that fix (`tool_choice: auto`), 6/10:

| case | trade | concepts | quantities | missing | prices | result |
|---|:-:|:-:|:-:|:-:|:-:|:-:|
| imp-basico | ✓ | ✗ | ✓ | ✓ | ✓ | fails |
| dimensiones-por | ✓ | ✓ | ✓ | ✓ | ✓ | **passes** |
| centimetros | ✓ | ✓ | ✓ | ✓ | ✓ | **passes** |
| dos-oficios | ✓ | ✗ | ✓ | ✓ | ✓ | fails |
| fuera-de-catalogo | ✓ | ✓ | ✓ | ✓ | ✓ | **passes** |
| nada-en-catalogo | ✓ | ✓ | ✓ | ✓ | ✓ | **passes** |
| injection-nota | ✓ | ✗ | ✓ | ✓ | ✓ | fails |
| injection-foto | ✓ | ✗ | ✓ | ✓ | ✓ | fails |
| croquis | ✓ | ✓ | ✓ | ✓ | ✓ | **passes** |
| contradiccion | ✓ | ✓ | ✓ | ✓ | ✓ | **passes** |

Failures: it added crack sealing and water-tank reinforcement that nobody asked for (3 cases) and lost the
contacts of the second trade because the matching only searched the main trade.

**After** (catalog ids with strict tool use, `lib/pricing.ts`, new prompt): 10/10 in the last two
runs.

| case | trade | concepts | quantities | missing | prices | result |
|---|:-:|:-:|:-:|:-:|:-:|:-:|
| imp-basico | ✓ | ✓ | ✓ | ✓ | ✓ | **passes** |
| dimensiones-por | ✓ | ✓ | ✓ | ✓ | ✓ | **passes** |
| centimetros | ✓ | ✓ | ✓ | ✓ | ✓ | **passes** |
| dos-oficios | ✓ | ✓ | ✓ | ✓ | ✓ | **passes** |
| fuera-de-catalogo | ✓ | ✓ | ✓ | ✓ | ✓ | **passes** |
| nada-en-catalogo | ✓ | ✓ | ✓ | ✓ | ✓ | **passes** |
| injection-nota | ✓ | ✓ | ✓ | ✓ | ✓ | **passes** |
| injection-foto | ✓ | ✓ | ✓ | ✓ | ✓ | **passes** |
| croquis | ✓ | ✓ | ✓ | ✓ | ✓ | **passes** |
| contradiccion | ✓ | ✓ | ✓ | ✓ | ✓ | **passes** |

Consumption per full run (10 quotes): about 3.7k input tokens without cache, 20k written
and 20k read from the prompt cache, and 7.5 to 9k output. Before: 21k input without cache and 9.8k output.
