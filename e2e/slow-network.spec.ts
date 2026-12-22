import http from "node:http";
import type { AddressInfo } from "node:net";
import { expect, PORT, test } from "./base";
import { ID } from "./seed";

const PIECE = "<script>self.__next_f";
const PAUSE_MS = 300;

/** Server in front of Coti that sends the HTML in two halves with a pause, like a slow network. `?corte=n` says before which script. */
async function splittingProxy() {
  const server = http.createServer((req, res) => {
    const cut = Number(new URL(req.url!, "http://localhost").searchParams.get("corte"));
    const upstream = http.request(
      { host: "localhost", port: PORT, path: req.url, method: req.method, headers: { ...req.headers, "accept-encoding": "identity" } },
      async (answer) => {
        res.writeHead(answer.statusCode!, answer.headers);
        if (!cut || !answer.headers["content-type"]?.includes("text/html")) return void answer.pipe(res);
        let html = "";
        for await (const chunk of answer.setEncoding("utf8")) html += chunk;
        const at = html.split(PIECE, cut).join(PIECE).length;
        res.write(html.slice(0, at));
        setTimeout(() => res.end(html.slice(at)), PAUSE_MS);
      }
    );
    upstream.on("error", () => res.destroy());
    req.pipe(upstream);
  });
  await new Promise<void>((ready) => server.listen(0, "localhost", ready));
  return {
    url: `http://localhost:${(server.address() as AddressInfo).port}`,
    close: () => {
      server.close();
      server.closeAllConnections();
    },
  };
}

// React threw away the painted page and drew it again when the HTML stopped at certain points (patches/next@*.patch).
// The points depend on the build, so the HTML is cut before each script that brings data. The pause is
// short on purpose: holding the rest until React has settled does not show the error. `consoleGuard` fails with any hydration error.
test("a quote that arrives in pieces keeps what was already painted", async ({ page, context }) => {
  test.slow();
  const path = `/cotizacion/${ID.enviada}`;
  const pieces = (await (await page.request.get(path)).text()).split(PIECE).length - 1;
  expect(pieces).toBeGreaterThan(10);
  const proxy = await splittingProxy();
  try {
    const cuts = Array.from({ length: pieces }, (_, i) => i + 1);
    await Promise.all(
      Array.from({ length: 6 }, async () => {
        const tab = await context.newPage();
        for (let cut = cuts.shift(); cut; cut = cuts.shift()) {
          await tab.goto(`${proxy.url}${path}?corte=${cut}`);
          // The error comes out once React has gone over the page.
          await tab.waitForTimeout(300);
        }
        await tab.close();
      })
    );
  } finally {
    proxy.close();
  }
});
