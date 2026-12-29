import AxeBuilder from "@axe-core/playwright";
import type { Locator, Page } from "@playwright/test";
import { acceptExtraVerbally, cancelExtra } from "../lib/extras-store";
import { expect, getQuote, mx2, settled, test, together } from "./base";
import { addAcceptedExtra, addExtra } from "./data";
import { ID } from "./seed";

// The rules (who accepts, which amount, one notice) are in tests/unit/extras-client.test.ts: here what the client sees.

const ID_QUOTE = ID.aceptada;
const card = (page: Page, concept: string) => page.getByRole("region", { name: concept });
const accept = (page: Page, concept: string) => card(page, concept).getByRole("button", { name: "Acepto este extra" });

/** The texts of a ticket that come out of it. */
const outside = (ticket: Locator) =>
  ticket.evaluate((root) => {
    const { left, right } = root.getBoundingClientRect();
    const out: string[] = [];
    const texts = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = texts.nextNode(); node; node = texts.nextNode()) {
      const range = document.createRange();
      range.selectNodeContents(node);
      if ([...range.getClientRects()].some((r) => r.left < left || r.right > right)) out.push(node.textContent!);
    }
    return out;
  });

test.describe("Extras in the client link", () => {
  test("accepts one of two and sees how the account ends up", { tag: ["@smoke", "@mobile"] }, async ({ client, request }) => {
    const q = await getQuote(request, ID_QUOTE);
    await addExtra(ID_QUOTE, "muro", "Muro del patio", 1500);
    await addExtra(ID_QUOTE, "contactos", "Dos contactos", 800);
    await client.clock.install();
    await client.goto(`/pagar/${ID_QUOTE}`);

    const wall = card(client, "Muro del patio");
    await expect(wall).toContainText(together("Ya aceptado", mx2(q.total)));
    await expect(wall).toContainText(together("Saldo nuevo", mx2(q.total + 1500 - q.deposit)));
    const question = await wall.getByRole("link", { name: "Tengo una duda" }).getAttribute("href");
    expect(decodeURIComponent(question!)).toContain("Muro del patio");

    const sent: string[] = [];
    client.on("request", (r) => void (r.url().includes("/extras/") && sent.push(r.url())));
    await client.clock.pauseAt(Date.now() + 60_000);
    await accept(client, "Muro del patio").dblclick();
    const notice = client.getByRole("status").filter({ hasText: "Usted aceptó el extra 1" });
    await expect(notice).toBeFocused();
    await expect(notice).toContainText(mx2(q.total + 1500 - q.deposit));
    // It is now where the first one was: an impatient second tap does not accept it.
    await expect(accept(client, "Dos contactos")).toBeDisabled();
    expect(sent).toHaveLength(1);
    await client.clock.resume();

    const answered = client.getByRole("region", { name: "Extras de su trabajo" });
    await expect(answered).toContainText(/Usted aceptó este extra el \d+ de \w+/);
    await expect(answered).toContainText(together("Total con extras", mx2(q.total + 1500)));
    // The other one waits for its own answer, and the original quote is as it was accepted.
    await expect(accept(client, "Dos contactos")).toBeEnabled();
    await expect(client.getByRole("region", { name: /^Su cotización de / })).toContainText(together("Total", mx2(q.total)));
    expect((await getQuote(request, ID_QUOTE)).extrasTotal).toBe(1500);
  });

  test("one marked by the business can still be accepted by the client", async ({ client }) => {
    await addAcceptedExtra(ID_QUOTE, "muro", "Muro del patio", 1500);
    await client.goto(`/pagar/${ID_QUOTE}`);
    const answered = client.getByRole("region", { name: "Extras de su trabajo" });
    await expect(answered).toContainText(/Aceptado de palabra, lo marcó .+ el \d+ de \w+/);
    await answered.getByRole("button", { name: "Acepto este extra" }).click();
    await expect(answered.getByRole("status")).toHaveText(/Usted aceptó este extra/);
    await expect(answered.getByRole("button")).toHaveCount(0);
  });

  test("without signal or with a server error it says so, and it can be tried again", async ({ client, allowConsole }) => {
    allowConsole.push(/Failed to load resource/);
    await addExtra(ID_QUOTE, "muro", "Muro del patio", 1500);
    await client.goto(`/pagar/${ID_QUOTE}`);
    const wall = card(client, "Muro del patio");

    await client.route("**/extras/**", (r) => r.abort());
    await accept(client, "Muro del patio").click();
    await expect(wall.getByRole("alert")).toContainText("Revise su conexión");
    await client.unroute("**/extras/**");

    await client.route("**/extras/**", (r) => r.fulfill({ status: 500, body: "" }));
    await accept(client, "Muro del patio").click();
    await expect(wall.getByRole("alert")).toContainText("No se pudo registrar su respuesta");
    await client.unroute("**/extras/**");

    await accept(client, "Muro del patio").click();
    await expect(client.getByText("Usted aceptó el extra 1")).toBeVisible();
  });

  test("cancelled while the page was open, it is not accepted and asks to reload", async ({ client, request, allowConsole }) => {
    allowConsole.push(/409/);
    const businessId = await addExtra(ID_QUOTE, "muro", "Muro del patio", 1500);
    await client.goto(`/pagar/${ID_QUOTE}`);
    // Only an accepted extra is cancelled: one that waits is removed.
    await acceptExtraVerbally(businessId, ID_QUOTE, "muro");
    expect((await cancelExtra(businessId, ID_QUOTE, "muro")).ok).toBe(true);
    await accept(client, "Muro del patio").click();
    await client.getByRole("button", { name: "Recargar la página" }).click();
    await expect(client.getByText(/^Cancelado el \d+ de \w+/)).toBeVisible();
    await expect(client.getByRole("button", { name: "Acepto este extra" })).toHaveCount(0);
    expect((await getQuote(request, ID_QUOTE)).extrasTotal).toBe(0);
  });

  test("everything fits with large text, and has no serious accessibility violations", { tag: "@mobile" }, async ({ client }) => {
    await addExtra(ID_QUOTE, "muro", "Muro del patio", 1_000_000);
    await addAcceptedExtra(ID_QUOTE, "contactos", "Dos contactos", 800);
    await client.goto(`/pagar/${ID_QUOTE}`);
    await settled(client);
    const { violations } = await new AxeBuilder({ page: client }).analyze();
    expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual([]);
    for (const width of [320, 360, 390]) {
      await client.setViewportSize({ width, height: 800 });
      for (const size of [100, 200]) {
        await client.evaluate((s) => void (document.documentElement.style.fontSize = `${s}%`), size);
        await settled(client);
        for (const ticket of [card(client, "Muro del patio"), card(client, "Extras de su trabajo")]) {
          expect(await outside(ticket), `outside the ticket at ${width} px and ${size} %`).toEqual([]);
        }
      }
    }
  });

  test("if the business reopened the quote with another price, accepting an extra loads the new account", async ({ client, request }) => {
    await addExtra(ID_QUOTE, "muro", "Muro del patio", 1500);
    await client.goto(`/pagar/${ID_QUOTE}`);
    await expect(accept(client, "Muro del patio")).toBeVisible();
    for (const data of [{ undo: "accepted" }, { discount: { type: "total", value: 5000 } }, { status: "accepted" }])
      expect((await request.patch(`/api/quotes/${ID_QUOTE}`, { data })).ok()).toBe(true);

    await accept(client, "Muro del patio").click();
    await expect(client.getByText(/^Usted aceptó este extra/)).toBeVisible();
    await expect(client.getByRole("main")).toContainText(together(mx2(2500), "de un total de ", mx2(6500)));
    await expect(client.getByRole("region", { name: /^Su cotización de / })).toContainText(together("Total", mx2(5000)));
  });

  test("accepting the quote on an old page shows the extra that waits", async ({ client, request }) => {
    await client.goto(`/pagar/${ID.enviada}`);
    expect((await request.patch(`/api/quotes/${ID.enviada}`, { data: { status: "accepted" } })).ok()).toBe(true);
    await addExtra(ID.enviada, "muro", "Muro del patio", 1500);
    await client.getByRole("button", { name: "Acepto la cotización" }).click();
    await expect(client.getByText("Usted aceptó la cotización")).toBeVisible();
    await expect(accept(client, "Muro del patio")).toBeVisible();
  });
});
