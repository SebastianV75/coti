const config = {
  plugins: {
    "@tailwindcss/postcss": {},
    // Tailwind writes its CSS inside `@layer`. Browsers without it (before Safari 15.4, Firefox 97 and Chrome 99) skip
    // all of that and show Coti without styles. This keeps the same order of priority with plain selectors.
    "@csstools/postcss-cascade-layers": {},
  },
};

export default config;
