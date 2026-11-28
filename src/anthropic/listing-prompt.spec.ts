import { isProcessNote, itemFacts, itemFactsSection, listingUserPrompt } from "./listing-prompt";

// Notes in the shape identifying saves them (identifyNotes: one per line,
// Claude's readings first, then Locotoko's own remarks), from the Blockbuster
// rental copy that came out "Complete in Original Case!".
const blockbusterNotes = [
  "Blockbuster Video rental version",
  "1-week rental label visible",
  "Read a barcode number 3308004188, but it doesn't check out (a digit is likely misread); UPC left blank.",
].join("\n");

describe("identify notes as facts for the title and description", () => {
  it("keeps notes about the item and drops notes about the identifying", () => {
    expect(itemFacts(blockbusterNotes)).toEqual(["Blockbuster Video rental version", "1-week rental label visible"]);
    expect(isProcessNote("Claude suggested category 99, which isn't one of Locotoko's; category left blank.")).toBe(true);
    expect(isProcessNote("Barcode unreadable on the back")).toBe(true);
    expect(isProcessNote("Name written on the back cover in marker")).toBe(false);
    expect(isProcessNote("No manual included")).toBe(false);
  });

  it("handles no notes, blank lines, duplicates and a list", () => {
    expect(itemFacts(null)).toEqual([]);
    expect(itemFacts(undefined)).toEqual([]);
    expect(itemFacts("\n  \n")).toEqual([]);
    expect(itemFacts(["Disc scratched", " disc scratched ", "", "Manual included"])).toEqual([
      "Disc scratched",
      "Manual included",
    ]);
    expect(itemFactsSection([])).toBe("");
  });

  it("puts the facts about the item in the writing request, never the process notes", () => {
    const text = listingUserPrompt("Midnight Club PS2 game", "Platform: Sony PlayStation 2", blockbusterNotes);
    expect(text).toContain("- Prompt: Midnight Club PS2 game");
    expect(text).toContain("Facts about this particular item, read from its photos:");
    expect(text).toContain("- Blockbuster Video rental version");
    expect(text).toContain("- 1-week rental label visible");
    expect(text).toContain("must not claim anything they contradict");
    expect(text).not.toContain("3308004188");
    expect(text).not.toContain("left blank");
  });

  it("leaves the request as it was when there are no notes (Add Item, older items)", () => {
    const text = listingUserPrompt("Midnight Club PS2 game", "Platform: Sony PlayStation 2");
    expect(text).not.toContain("Facts about this particular item");
    expect(text).toContain("- Existing Specifics: Platform: Sony PlayStation 2\n\n        For the description");
  });
});
