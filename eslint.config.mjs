import nextVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";

/** Pure domain modules. */
const DOMAIN = [
  "lib/pricing.ts",
  "lib/follow-up.ts",
  "lib/job-progress.ts",
  "lib/quote-views.ts",
  "lib/owner-email.ts",
  "lib/deposit.ts",
  "lib/discount.ts",
  "lib/extras.ts",
  "lib/edit-line-items.ts",
  "lib/edit-details.ts",
  "lib/duplicate-quote.ts",
  "lib/previous-clients.ts",
  "lib/client-details.ts",
  "lib/pdf.ts",
  "lib/agent.ts",
  "lib/format.ts",
  "lib/profit.ts",
  "lib/folio.ts",
  "lib/catalog.ts",
  "lib/types.ts",
];

/**
 * What a browser of `browserslist` (package.json) may not have. The ones Coti needs are added by lib/client/old-phones.ts
 * and can be used. `x.name?.()` is allowed: it already says what happens without it.
 */
const OLD_PHONES = "Los teléfonos viejos no tienen esta función. Usa otra forma, llámala con ?.() o agrégala en lib/client/old-phones.ts.";
const MISSING_METHODS =
  "replaceAll|matchAll|allSettled|any|arrayBuffer|stream|animate|getAnimations|replaceChildren|requestSubmit|showModal|showPopover|checkVisibility|startViewTransition|formatRange|isWellFormed|toWellFormed";
const MISSING_GLOBALS = ["structuredClone", "ResizeObserver", "requestIdleCallback", "WeakRef"];

const config = [
  {
    ignores: [
      ".next/**",
      "node_modules/**",
      ".cache/**",
      "data/**",
      "public/pdfjs/**",
      "out/**",
      "coverage/**",
      "playwright-report/**",
      "test-results/**",
      "next-env.d.ts",
    ],
  },
  ...nextVitals,
  ...nextTypescript,
  {
    // New in eslint-config-next 16, as errors. Temporary: fix the components they point at, then delete this block.
    rules: {
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/purity": "warn",
      "react-hooks/refs": "warn",
    },
  },
  {
    // A single path for `cn`. `shadcn add` imports it from "cn": it has to be changed when adding a component.
    files: ["app/**", "components/**"],
    rules: {
      "no-restricted-imports": ["error", { paths: [{ name: "cn", message: "Importa cn de @/lib/utils." }] }],
    },
  },
  {
    // Pure domain modules: no database, no Next.js, no stores. Persistence lives in the *-store.ts files.
    files: DOMAIN,
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            { group: ["@/lib/db/*", "./db/*", "drizzle-orm", "drizzle-orm/*"], message: "Domain modules do not touch the database." },
            { group: ["next/*", "next"], message: "Domain modules do not depend on Next.js." },
            { group: ["*-store", "./*-store", "@/lib/*-store"], message: "Domain modules do not import stores; the store imports the domain." },
          ],
        },
      ],
    },
  },
  {
    // Code that runs on the phone.
    files: ["app/**", "components/**", "lib/client/**", "instrumentation-client.ts", ...DOMAIN],
    ignores: ["app/api/**"],
    rules: {
      "no-restricted-syntax": [
        "error",
        { selector: `CallExpression[optional=false] > MemberExpression.callee[property.name=/^(${MISSING_METHODS})$/]`, message: OLD_PHONES },
        { selector: "Literal[regex.pattern=/\\(\\?<[!=]/]", message: OLD_PHONES },
      ],
      "no-restricted-globals": ["error", ...MISSING_GLOBALS.map((name) => ({ name, message: OLD_PHONES }))],
    },
  },
  {
    // The Playwright fixtures use a parameter called `use` that is not a React hook.
    files: ["e2e/**"],
    rules: { "react-hooks/rules-of-hooks": "off" },
  },
];

export default config;
