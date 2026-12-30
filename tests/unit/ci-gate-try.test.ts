import { expect, it } from "vitest";

// Throwaway: shows that the protection of dev blocks a red PR. Never merge.
it("ci gate try: fails on purpose", () => {
  expect("checks").toBe("broken on purpose");
});
