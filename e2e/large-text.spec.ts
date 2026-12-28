import type { Locator, Page } from "@playwright/test";
import { age, changeFromElsewhere, expireFollowUp, setClient, setDeposit, setStart, setTotal, setViews } from "./data";
import { ID } from "./seed";
import { expect, expectNoHorizontalOverflow, openMoreActions, settled, test } from "./base";

/** Text sizes of the phone, in percent, and the screens where they have to work. */
const SIZES = [100, 115, 125, 200];
const WIDTHS = [360, 390, 768];

const enlarge = (page: Page, size: number) => page.evaluate((s) => void (document.documentElement.style.fontSize = `${s}%`), size);

/** What a person could not read or tap among the controls of `root`: cut, off the screen, too small or covered by another. */
async function unusable(root: Locator): Promise<string[]> {
  await settled(root.page());
  return root.evaluate((r) => {
    const out: string[] = [];
    // "Saltar al contenido" is only seen with the keyboard.
    const controls = [...r.querySelectorAll<HTMLElement>('a:not([href="#contenido"]), button')]
      .filter((e) => e.offsetWidth > 2 && e.offsetHeight > 2)
      .map((e) => ({ e, name: e.textContent, box: e.getBoundingClientRect() }));
    for (const { e, name, box } of controls) {
      if (box.left < -0.5 || box.right > innerWidth + 0.5) out.push(`off the screen: ${name}`);
      if (box.width < 43.5 || box.height < 43.5) out.push(`small: ${name}`);
      const texts = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
      for (let node = texts.nextNode(); node; node = texts.nextNode()) {
        const text = document.createRange();
        text.selectNodeContents(node);
        // Text only for the screen reader is clipped to 1 px on purpose.
        if (getComputedStyle(node.parentElement!).position === "absolute") continue;
        if ([...text.getClientRects()].some((t) => t.left < box.left - 0.5 || t.right > box.right + 0.5)) out.push(`cut: ${name}`);
      }
    }
    controls.forEach((a, i) =>
      controls.slice(i + 1).forEach((b) => {
        const across = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left);
        const down = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top);
        if (across > 0.5 && down > 0.5) out.push(`on top of each other: ${a.name} / ${b.name}`);
      })
    );
    return out;
  });
}

/** Every text the bar of a quote can carry, with how the quote gets there. */
const ACTIONS: [string, (id: string) => Promise<void>][] = [
  ["Enviar por WhatsApp", (id) => changeFromElsewhere(id, "draft")],
  ["Mandar seguimiento", (id) => changeFromElsewhere(id, "sent")],
  ["Reenviar link", (id) => setViews(id, 0)],
  ["Llamarle", (id) => setViews(id, 4)],
  ["Pedir el anticipo", (id) => changeFromElsewhere(id, "accepted")],
  ["Poner fecha de inicio", (id) => changeFromElsewhere(id, "deposit_paid")],
  ["Avisarle la fecha", (id) => setStart(id, 9)],
  ["Ya terminé el trabajo", (id) => setStart(id, -3)],
  ["Cobrar el saldo", (id) => changeFromElsewhere(id, "finished")],
  ["Agradecerle", (id) => changeFromElsewhere(id, "closed")],
  ["Reabrir cotización", (id) => changeFromElsewhere(id, "lost")],
  ["Renovar vigencia", async (id) => (await changeFromElsewhere(id, "sent"), await age(id, 60))],
  // Without a phone the bar also says what is missing.
  ["Cobrar el saldo", async (id) => (await changeFromElsewhere(id, "finished"), await setClient(id, { name: "Roberto Salas", phone: "", address: "" }))],
];

test.describe("Large text", () => {
  for (const width of WIDTHS) {
    test(`the bars and "Marcar perdida" stay whole at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/");
      for (const size of SIZES) {
        await enlarge(page, size);
        expect(await unusable(page.locator('[data-slot="topbar"]')), `top bar at ${size}%`).toEqual([]);
        if (width < 640) expect(await unusable(page.locator('[data-slot="app-bar"]')), `section bar at ${size}%`).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth), `width of the page at ${size}%`).toBeLessThanOrEqual(width);
      }

      await page.goto(`/cotizacion/${ID.enviada}`);
      await openMoreActions(page);
      const sheet = page.getByRole("dialog", { name: "Más acciones" });
      const row = page.getByRole("button", { name: "Marcar perdida" }).locator("xpath=..");
      for (const size of SIZES) {
        await enlarge(page, size);
        expect(await unusable(row), `"Marcar perdida" at ${size}%`).toEqual([]);
        expect(await sheet.evaluate((s) => s.scrollWidth - s.clientWidth), `the sheet moves sideways at ${size}%`).toBe(0);
      }
    });

    test(`the actions of a quote are read whole and cover nothing at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      const bar = page.locator('[data-slot="action-bar"]');
      for (const [text, prepare] of ACTIONS) {
        await prepare(ID.enviada);
        await page.goto(`/cotizacion/${ID.enviada}`);
        await expect(bar).toContainText(text);
        for (const size of SIZES) {
          await enlarge(page, size);
          expect(await unusable(bar), `"${text}" at ${size}%`).toEqual([]);
          await expect
            .poll(() => bar.evaluate((b) => b.getBoundingClientRect().height - parseFloat(getComputedStyle(document.body).paddingBottom)), {
              message: `what the bar of "${text}" covers at ${size}%`,
            })
            .toBeLessThan(0.5);
        }
      }
    });

    test(`"Hoy" says whose each pending is at ${width} px`, async ({ page }) => {
      await setClient(ID.enviada, { name: "Constructora e Inmobiliaria Hernández de la Garza", phone: "5213316772210", address: "" });
      await setClient(ID.aceptada, { name: "Fraccionamiento Residencial Bosques", phone: "5213316772210", address: "" });
      await setTotal(ID.aceptada, 1_284_350.5);
      await expireFollowUp(ID.enviada);
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/");
      const rows = page.getByTestId("today").locator("button[data-row]");
      await expect(rows).toHaveCount(3);
      for (const size of SIZES) {
        await enlarge(page, size);
        await settled(page);
        for (const row of await rows.all()) {
          const seen = await row.evaluate((r) => {
            const [name, amount] = r.children as unknown as HTMLElement[];
            const cut = (e: HTMLElement) => e.scrollWidth > e.clientWidth;
            return { ems: name.clientWidth / parseFloat(getComputedStyle(name).fontSize), nameCut: cut(name), amountCut: cut(amount) };
          });
          // With normal text a long name may end in "…", but what is left has to say who it is.
          expect(seen.ems, `room for the name at ${size}%`).toBeGreaterThan(6);
          expect(seen.amountCut, `the amount at ${size}%`).toBe(false);
          if (width < 640 && size >= 125) expect(seen.nameCut, `the name at ${size}%`).toBe(false);
        }
      }
    });

    test(`the totals of the dashboard fit on one line at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      for (const amount of [850, 5_619_669.3, 12_345_678.9]) {
        await setDeposit(ID.aceptada, amount);
        await setDeposit(ID.pagada, amount);
        await page.goto("/");
        for (const size of SIZES) {
          await enlarge(page, size);
          for (const total of await page.getByRole("region", { name: "Resumen" }).locator("dd").all()) {
            const seen = await total.evaluate((d) => {
              const text = document.createRange();
              text.selectNodeContents(d);
              return { lines: text.getClientRects().length, fits: text.getBoundingClientRect().width <= d.clientWidth + 0.5 };
            });
            expect(seen, `${amount} at ${size}%`).toEqual({ lines: 1, fits: true });
          }
        }
      }
      await expectNoHorizontalOverflow(page);
    });
  }

  test("the landing page header stays whole at 768 px up to 200%", async ({ client }) => {
    await client.setViewportSize({ width: 768, height: 800 });
    await client.goto("/");
    const header = client.locator('[data-slot="topbar"]');
    for (const size of [100, 150, 200]) {
      await enlarge(client, size);
      expect(await unusable(header), `landing header at ${size}%`).toEqual([]);
      expect(await client.evaluate(() => document.documentElement.scrollWidth), `landing width at ${size}%`).toBeLessThanOrEqual(768);
    }
  });

  test("/nueva does not overflow sideways at 390 px up to 200%", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/nueva");
    for (const size of [100, 150, 200]) {
      await enlarge(page, size);
      await settled(page);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), `/nueva width at ${size}%`).toBeLessThanOrEqual(390);
      const example = page.getByRole("region", { name: "¿Primera vez?" });
      const exampleIssues = await example.evaluate((s) => {
        const heading = s.querySelector("h2")!.getBoundingClientRect();
        const button = s.querySelector("button")!.getBoundingClientRect();
        const across = Math.min(heading.right, button.right) - Math.max(heading.left, button.left);
        const down = Math.min(heading.bottom, button.bottom) - Math.max(heading.top, button.top);
        return across > 0.5 && down > 0.5 ? ["example heading and button overlap"] : [];
      });
      expect(exampleIssues, `/nueva example row at ${size}%`).toEqual([]);
      const dropzoneClipped = await page.getByRole("region", { name: "Fotos del trabajo" }).evaluate((s) => s.scrollWidth > s.clientWidth + 1);
      expect(dropzoneClipped, `/nueva photo dropzone at ${size}%`).toBe(false);
    }
  });

  test("/ayuda does not overflow sideways at 390 px up to 200%", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/ayuda");
    const cta = page.getByRole("main").getByRole("link", { name: "Hacer una cotización" }).locator("xpath=..");
    for (const size of [100, 150, 200]) {
      await enlarge(page, size);
      await settled(page);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), `/ayuda width at ${size}%`).toBeLessThanOrEqual(390);
      expect(await unusable(cta), `/ayuda CTA at ${size}%`).toEqual([]);
    }
  });

  test("the install banner stays whole at 390 px up to 200%", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    const offered = await page.evaluate(() => {
      const e = new Event("beforeinstallprompt", { cancelable: true });
      Object.assign(e, { prompt: async () => {}, userChoice: Promise.resolve({ outcome: "accepted" }) });
      window.dispatchEvent(e);
      return e.defaultPrevented;
    });
    expect(offered).toBe(true);

    const banner = page.getByRole("region", { name: "Instalar Coti" });
    await expect(banner).toBeVisible();
    for (const size of [100, 150, 200]) {
      await enlarge(page, size);
      await settled(page);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), `install banner page width at ${size}%`).toBeLessThanOrEqual(390);
      const issues = await banner.evaluate((s) => {
        const out: string[] = [];
        const box = s.getBoundingClientRect();
        if (s.scrollWidth > s.clientWidth + 1) out.push(`banner overflows: ${s.scrollWidth} > ${s.clientWidth}`);
        const pieces = [...s.querySelectorAll<HTMLElement>("p, button")].map((e) => ({
          tag: e.tagName,
          e,
          r: e.getBoundingClientRect(),
        }));
        for (const { tag, e, r } of pieces) {
          if (r.right > box.right + 0.5 || r.left < box.left - 0.5) out.push(`${tag} outside banner`);
          if (tag === "P" && e.scrollWidth > e.clientWidth + 1) out.push(`text overflows: ${e.scrollWidth} > ${e.clientWidth}`);
        }
        pieces.forEach((a, i) =>
          pieces.slice(i + 1).forEach((b) => {
            const across = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
            const down = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
            if (across > 0.5 && down > 0.5) out.push(`${a.tag} overlaps ${b.tag}`);
          })
        );
        return out;
      });
      expect(issues, `install banner layout at ${size}%`).toEqual([]);
    }
  });
});
