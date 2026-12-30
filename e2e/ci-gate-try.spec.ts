import { expect, test } from "@playwright/test";

// Throwaway: shows that the required smoke check turns red. Never merge.
test("ci gate try: fails on purpose", { tag: "@smoke" }, () => {
  expect("smoke").toBe("broken on purpose");
});
