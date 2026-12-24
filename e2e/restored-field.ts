import type { Page } from "@playwright/test";

/**
 * Going back, a browser may put in the fields what they had. `autocomplete="off"` asks it not to; "ignored" is a
 * browser that does it anyway: the attribute is taken out of the page's HTML.
 */
export const AUTOCOMPLETE_OFF = ["respected", "ignored"] as const;

export async function ignoreAutocompleteOff(page: Page) {
  await page.route("**/nueva", async (route) => {
    if (route.request().resourceType() !== "document") return route.fallback();
    const response = await route.fetch({ maxRedirects: 0 });
    await route.fulfill({ response, body: (await response.text()).replace(/(<textarea[^>]*) autocomplete="off"/i, "$1") });
  });
}
