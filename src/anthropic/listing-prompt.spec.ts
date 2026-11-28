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

  it("has no facts sections when there are no notes (Add Item, older items)", () => {
    const text = listingUserPrompt("Midnight Club PS2 game", "Platform: Sony PlayStation 2");
    expect(text).not.toContain("Facts about this particular item");
    expect(text).not.toContain("Facts about this item looked up on the web");
    expect(text).toContain("- Item specifics: Platform: Sony PlayStation 2");
  });

  it("keeps the lookup's own remark out of the facts", () => {
    expect(itemFacts("Rental sticker on the spine\nWeb lookup didn't help: the search found nothing.")).toEqual([
      "Rental sticker on the spine",
    ]);
  });
});

describe("Ed's listing standard in the writing request", () => {
  const text = listingUserPrompt(
    "Rayman Raving Rabbids for PS2",
    "Platform: Sony PlayStation 2, Publisher: Ubisoft",
    "Blockbuster Video rental version",
    "Released in 2006 (en.wikipedia.org)\nPublished by Ubisoft (ubisoft.com)",
  );

  it("asks for the standard's title and description sections, in order", () => {
    expect(text).toContain("Front-load the words buyers search for");
    expect(text).toContain("alternate spelling");
    const sections = ["intro paragraph", "\"What's included:\"", '"Condition:"', '"Perfect for:"', "closing line inviting questions"];
    const positions = sections.map((section) => text.indexOf(section));
    expect(positions.every((position) => position > 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    expect(text).toContain('quantities spelled out ("1x", "3x", "Lot of 5")');
  });

  it("holds it to the facts it was given, in a plain tone", () => {
    expect(text).toContain("State only what the details here give you");
    expect(text).toContain("rather than guessing");
    expect(text).toContain("No exclamation-point hype");
    expect(text).toContain("no emoji anywhere");
    expect(text).not.toContain("with emojis");
    expect(text).not.toContain("infer a reasonable default");
  });

  it("carries the fields, the photo notes and the looked-up facts together", () => {
    expect(text).toContain("- Prompt: Rayman Raving Rabbids for PS2");
    expect(text).toContain("Publisher: Ubisoft");
    expect(text).toContain("- Blockbuster Video rental version");
    expect(text).toContain("Facts about this item looked up on the web");
    expect(text).toContain("- Released in 2006 (en.wikipedia.org)");
    expect(text).toContain("- Published by Ubisoft (ubisoft.com)");
  });
});

describe("completeness in the writing rules", () => {
  it("never allows complete or CIB unless every piece was seen, and names store and rental packaging", () => {
    const request = listingUserPrompt("Medal of Honor Frontline PS2", "Platform: Sony PlayStation 2");
    expect(request).toContain('Never call an item complete, "CIB" or "complete in case" unless the facts say every piece was seen');
    expect(request).toContain("isn't the original packaging");
    expect(request).toContain('(never as "stickers")');
  });
});
