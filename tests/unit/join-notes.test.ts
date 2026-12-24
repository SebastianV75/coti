import { describe, expect, it } from "vitest";
import { joinNotes } from "@/components/new-quote/capture";

describe("The note of the draft and what was written before it came back", () => {
  it.each([
    ["only the draft", "Azotea de Ramiro", "", "Azotea de Ramiro"],
    ["only blanks written", "Azotea de Ramiro", " \n", "Azotea de Ramiro"],
    ["only what was written", "", "Son 62 metros", "Son 62 metros"],
    ["both: one under the other", "Azotea de Ramiro", "Son 62 metros", "Azotea de Ramiro\nSon 62 metros"],
    ["the same note written again", "Azotea de Ramiro", "Azotea de Ramiro", "Azotea de Ramiro"],
    ["the same with other spaces and line breaks", "Azotea de Ramiro\n62 metros", "Azotea  de Ramiro 62 metros ", "Azotea  de Ramiro 62 metros "],
    ["the same and something more", "Azotea de Ramiro", "Azotea de Ramiro, 62 metros", "Azotea de Ramiro, 62 metros"],
  ])("%s", (_, saved, written, note) => expect(joinNotes(saved, written)).toBe(note));

  it("does not cut anything, even over the limit of the field", () => {
    expect(joinNotes("a".repeat(1500), "b".repeat(1500))).toHaveLength(3001);
  });
});
