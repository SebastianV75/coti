import AxeBuilder from "@axe-core/playwright";
import { createQuote, expect, expectNoHorizontalOverflow, getQuote, listQuotes, test, openMoreActions } from "./base";
import { setClient } from "./data";
import { ID } from "./seed";

test.describe("Duplicate a quote", { tag: "@mobile" }, () => {
  test("a similar job for a previous client: duplicate, pick them and it is ready to send", { tag: "@smoke" }, async ({ page, request }) => {
    const original = await getQuote(request, ID.pagada);
    const before = (await listQuotes(request)).length;

    // Also from one that is already closed, where nothing can be edited.
    await page.goto(`/cotizacion/${original.id}`);
    await expectNoHorizontalOverflow(page);
    await openMoreActions(page);
    await page.getByRole("button", { name: "Duplicar" }).click();
    await expect(page).not.toHaveURL(new RegExp(original.id));
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Cliente sin nombre");

    const card = page.getByRole("form", { name: /Coti necesita/ });
    const name = card.getByRole("combobox", { name: "Nombre del cliente" });
    await name.click();
    await expect(card.getByRole("listbox", { name: "Clientes anteriores" })).toBeVisible();
    await name.fill("rob");
    await expect(card.getByRole("option")).toHaveCount(1);
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
    await card.getByRole("option", { name: /Roberto Salas/ }).click();
    await expect(name).toHaveValue("Roberto Salas");
    await expect(card.getByRole("listbox")).toHaveCount(0);
    await expect(card.getByLabel("Teléfono del cliente")).not.toHaveValue("");
    await expectNoHorizontalOverflow(page);
    await card.getByRole("button", { name: "Guardar datos" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Roberto Salas");
    await expect(page.getByRole("link", { name: "Enviar por WhatsApp" })).toHaveAttribute("href", /wa\.me\/52\d{10}/);

    const copy = await getQuote(request, page.url().split("/").pop()!);
    expect(copy).toMatchObject({ status: "draft", client: { name: "Roberto Salas" }, job: { description: original.job.description } });
    expect(copy.folio).not.toBe(original.folio);
    expect(copy.items.map((i) => [i.description, i.quantity])).toEqual(original.items.map((i) => [i.description, i.quantity]));
    expect(await listQuotes(request)).toHaveLength(before + 1);
    expect(await getQuote(request, original.id)).toEqual(original);
  });

  test("without signal it says so, and trying again makes a single copy", async ({ page, request, allowConsole }) => {
    allowConsole.push(/ERR_FAILED/);
    const before = (await listQuotes(request)).length;
    await page.goto(`/cotizacion/${ID.enviada}`);
    // It reaches the server and the answer is lost: the worst case for duplicates.
    await page.route("**/duplicate", async (route) => {
      await route.fetch();
      await route.abort("failed");
    });
    const button = page.getByRole("button", { name: "Duplicar" });
    await openMoreActions(page);
    await button.click();
    await expect(page.getByText("Sin conexión")).toBeVisible();
    await expect(button).toBeEnabled();
    await page.unroute("**/duplicate");
    // Leaving "Más acciones" and coming back is still the same try.
    await page.keyboard.press("Escape");
    await openMoreActions(page);
    await button.click();
    await expect(page).not.toHaveURL(new RegExp(ID.enviada));
    expect(await listQuotes(request)).toHaveLength(before + 1);
  });

  test("choosing another client does not keep the phone or the address of the first one", async ({ page, request }) => {
    const other = await createQuote(request, "Pintar la sala, 40 metros");
    await setClient(other.id, { name: "Nora Solís", phone: "", address: "Calle Lago 9" });
    const q = await getQuote(request, ID.pagada);
    const copy = (await (await request.post(`/api/quotes/${q.id}/duplicate`)).json()).quote;
    await page.goto(`/cotizacion/${copy.id}`);
    const card = page.getByRole("form", { name: /Coti necesita/ });
    const name = card.getByRole("combobox", { name: "Nombre del cliente" });
    await name.fill("rob");
    await card.getByRole("option", { name: /Roberto Salas/ }).click();
    await expect(card.getByLabel("Teléfono del cliente")).not.toHaveValue("");
    await name.fill("nora");
    await card.getByRole("option", { name: /Nora Solís/ }).click();
    await expect(card.getByLabel("Teléfono del cliente")).toHaveValue("");
    await expect(card.getByLabel("Dirección")).toHaveValue("Calle Lago 9");
    // One that was corrected is where this job is: it stays.
    await card.getByLabel("Dirección").fill("Obra 3");
    await name.fill("rob");
    await card.getByRole("option", { name: /Roberto Salas/ }).click();
    await expect(card.getByLabel("Dirección")).toHaveValue("Obra 3");

    await page.getByRole("button", { name: "Editar cotización" }).click();
    const editor = page.getByRole("form", { name: "Editar cotización" });
    const editorName = editor.getByRole("combobox", { name: "Nombre del cliente" });
    await editorName.fill("rob");
    await editor.getByRole("option", { name: /Roberto Salas/ }).click();
    await expect(editor.getByLabel("Dirección")).not.toHaveValue("");
    await editorName.fill("nora");
    await editor.getByRole("option", { name: /Nora Solís/ }).click();
    await expect(editor.getByLabel("Teléfono del cliente")).toHaveValue("");
    await expect(editor.getByLabel("Dirección")).toHaveValue("Calle Lago 9");
  });

  test("with a slow network, duplicating does not take the owner out of what they are writing", async ({ page }) => {
    await page.goto(`/cotizacion/${ID.enviada}`);
    let answer = () => {};
    const waiting = new Promise<void>((r) => (answer = r));
    await page.route("**/duplicate", async (route) => {
      await waiting;
      await route.continue();
    });
    await openMoreActions(page);
    await page.getByRole("button", { name: "Duplicar" }).click();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Editar cotización" }).click();
    const address = page.getByRole("form", { name: "Editar cotización" }).getByLabel("Dirección");
    await address.fill("Calle Nueva 7");
    answer();
    await expect(page.getByText(/Creaste la COT-/)).toBeVisible();
    await expect(address).toHaveValue("Calle Nueva 7");
    await page.getByRole("button", { name: "Abrir", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Cliente sin nombre");
  });

  test("with a slow network, a client picked meanwhile is not lost", async ({ page, request }) => {
    const copy = (await (await request.post(`/api/quotes/${ID.pagada}/duplicate`)).json()).quote;
    await page.goto(`/cotizacion/${copy.id}`);
    let answer = () => {};
    const waiting = new Promise<void>((r) => (answer = r));
    await page.route("**/duplicate", async (route) => {
      await waiting;
      await route.continue();
    });
    await openMoreActions(page);
    await page.getByRole("button", { name: "Duplicar" }).click();
    await page.keyboard.press("Escape");
    const name = page.getByRole("combobox", { name: "Nombre del cliente" });
    await name.click();
    await page.getByRole("option", { name: /Roberto Salas/ }).click();
    await page.keyboard.press("Tab");
    answer();
    await expect(page.getByRole("button", { name: "Abrir", exact: true })).toBeVisible();
    await expect(page).toHaveURL(new RegExp(copy.id));
    await expect(name).toHaveValue("Roberto Salas");
  });

  test("the editor fills in a previous client with the keyboard and keeps the job's address", async ({ page, request }) => {
    const q = await createQuote(request, "Pintar la sala de Roberto, 40 metros");
    await request.patch(`/api/quotes/${q.id}`, { data: { details: { client: { address: "Obra nueva 5" } } } });
    await page.goto(`/cotizacion/${q.id}`);
    await page.getByRole("button", { name: "Editar cotización" }).click();
    const editor = page.getByRole("form", { name: "Editar cotización" });
    const name = editor.getByRole("combobox", { name: "Nombre del cliente" });
    await name.fill("laura");
    await expect(name).toHaveAttribute("aria-expanded", "true");
    // Escape closes only the list; the arrows open it again.
    await name.press("Escape");
    await expect(name).toHaveAttribute("aria-expanded", "false");
    await expect(name).toHaveValue("laura");
    await name.press("ArrowDown");
    await expect(editor.getByRole("listbox", { name: "Clientes anteriores" }).getByRole("option").first()).toHaveAttribute("aria-selected", "true");
    await name.press("Enter");
    await expect(name).toHaveValue("Laura Mendoza");
    await expect(editor.getByLabel("Teléfono del cliente")).not.toHaveValue("");
    await expect(editor.getByLabel("Dirección")).toHaveValue("Obra nueva 5");
    await editor.getByRole("button", { name: "Guardar" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Laura Mendoza");
  });
});
