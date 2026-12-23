import type { Locator } from "@playwright/test";
import { expect } from "./base";

/**
 * A server-rendered control is in sight before the page answers to it: a tap then does nothing, or submits the
 * form natively. Waits until React has attached to the element, so that a single tap is enough.
 */
export async function hydrated(control: Locator) {
  await expect
    .poll(() => control.evaluate((e) => Object.keys(e).some((key) => key.startsWith("__reactProps"))), "The page must answer to taps")
    .toBe(true);
}
