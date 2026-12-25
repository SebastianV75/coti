import path from "node:path";

const config = {
  plugins: {
    "@tailwindcss/postcss": {},
    // Tailwind writes its CSS inside `@layer`. Browsers without it (before Safari 15.4, Firefox 97 and Chrome 99) skip
    // all of that and show Coti without styles. This keeps the same order of priority with plain selectors.
    "@csstools/postcss-cascade-layers": {},
    // Adds `@supports not (...)` fallbacks for `translate`/`rotate`/`scale` (Chrome < 104) and `dvh`/`svh`/`lvh`
    // (Chrome < 108, Safari < 15.4, Firefox < 101) without changing modern browsers.
    // Absolute path because Turbopack runs `postcss.config.mjs` from `.next/build/chunks/`.
    [path.resolve(process.cwd(), "postcss-old-phones.mjs")]: {},
  },
};

export default config;
