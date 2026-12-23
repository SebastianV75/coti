import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

const COMPILED = path.join(process.cwd(), "node_modules/next/dist/compiled");
const read = (file: string) => readFileSync(path.join(COMPILED, file), "utf8");

// On a slow network the data of a page arrives after its HTML, and React waits for it inside an element it had already
// taken. Before React 19.3 (Next 16.2) it lost its place, gave error #418 and painted the page again. When it happens
// in the real app depends on milliseconds, so it is provoked here with the same React that Next sends to the browser.
for (const build of ["production", "development"]) {
  test(`React keeps the painted page when its data arrives late (${build})`, { tag: "@smoke" }, async ({ page }) => {
    const modules = {
      react: read(`react/cjs/react.${build}.js`),
      scheduler: read(`scheduler/cjs/scheduler.${build}.js`),
      "react-dom": read(`react-dom/cjs/react-dom.${build}.js`),
      client: read(`react-dom/cjs/react-dom-client.${build}.js`),
    };
    await page.setContent('<div id="root"><label>Total</label></div>');
    const result = await page.evaluate(async (sources) => {
      type React = typeof import("react");
      const loaded: Record<string, { exports: unknown }> = {};
      const load = (name: string): unknown => {
        const key = name.replace("next/dist/compiled/", "");
        if (!loaded[key]) {
          loaded[key] = { exports: {} };
          new Function("require", "module", "exports", "process", sources[key as keyof typeof sources])(
            load,
            loaded[key],
            loaded[key].exports,
            { env: {} }
          );
        }
        return loaded[key].exports;
      };
      const React = load("react") as React;
      const { hydrateRoot } = load("client") as typeof import("react-dom/client");

      const root = document.getElementById("root")!;
      const painted = root.firstChild;
      const errors: string[] = [];
      const late = Promise.resolve("Total");
      let committed = false;
      const ref = () => {
        committed = true;
      };
      React.startTransition(() => {
        hydrateRoot(root, React.createElement("label", { ref }, late), {
          onRecoverableError: (error) => errors.push(String(error)),
        });
      });
      const giveUp = Date.now() + 5000;
      while (!committed && Date.now() < giveUp) await new Promise((done) => setTimeout(done, 20));
      const hydrated = Object.keys(painted!).some((key) => key.startsWith("__reactFiber"));
      return { hydrated, errors, html: root.innerHTML, sameElement: root.firstChild === painted };
    }, modules);
    expect(result).toEqual({ hydrated: true, errors: [], html: "<label>Total</label>", sameElement: true });
  });
}
