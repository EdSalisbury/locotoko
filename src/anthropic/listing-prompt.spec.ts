import { LEGACY_UNCONFIRMED_PREFIX, UNCONFIRMED_PREFIX } from "../draft/completeness";
import {
  isProcessNote,
  itemFacts,
  itemFactsSection,
  listingSystemPrompt,
  listingUserPrompt,
  stripEmoji,
} from "./listing-prompt";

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
    expect(text).toContain("Facts about this particular item:");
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
    const standard = text.indexOf("How to write the listing:");
    const positions = sections.map((section) => text.indexOf(section, standard));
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
    expect(request).toContain('Never call an item complete, "CIB" or "complete in case" unless the facts say every piece is there');
    expect(request).toContain("isn't the original packaging");
    expect(request).toContain('(never as "stickers")');
  });
});

// The Gran Turismo 3 draft (2026-11-28) as identifying saved it, before the
// readings were written as plain facts: the photo talk came from here.
const gt3Notes = [
  "Disc is marked SCUS-97102",
  "Back cover has a 2001 copyright",
  "Photos don't show a Greatest Hits label, so it looks like the standard black-label release",
  "Disc is shown from both sides; no scratches are visible in the photos",
  "What's included, checked piece by piece: 1x disc, 1x case",
  `${UNCONFIRMED_PREFIX} manual`,
].join("\n");

describe("the seller's voice", () => {
  const request = listingUserPrompt("Gran Turismo 3: A-Spec for PS2", "Platform: Sony PlayStation 2", gt3Notes);
  const standard = request.slice(request.indexOf("How to write the listing:"));

  it("writes about the item, not the photos", () => {
    expect(request).toContain("Write as the seller describing the item in hand");
    expect(request).toContain("Never describe the photos instead of the item");
    for (const phrase of ['"it looks like"', '"the photos show"', '"shown from both sides"', '"visible in the photos"']) {
      expect(standard).toContain(phrase);
    }
    expect(request).toContain("write them as plain facts about the item");
  });

  it("leaves out what can't be confirmed instead of saying it isn't shown", () => {
    expect(request).toContain("Leave out whatever the details can't confirm");
    expect(request).toContain("- Can't be confirmed, so leave it out of the listing entirely");
    // The standard itself never asks for a "not shown" sentence.
    expect(standard).not.toMatch(/say (so|that) (it|they) (isn't|aren't|is not|are not) shown/i);
    expect(request).not.toContain("so don't list it as included or claim it either way");
  });

  it("passes an older draft's not-shown note on in the leave-it-out wording", () => {
    const legacy = `${LEGACY_UNCONFIRMED_PREFIX} manual, original cover art`;
    expect(itemFacts(legacy)).toEqual([`${UNCONFIRMED_PREFIX} manual, original cover art`]);
    const text = listingUserPrompt("Gran Turismo 3", "", legacy);
    expect(text).not.toContain("Not shown in the photos");
    expect(text).toContain("leave it out of the listing entirely (don't mention it at all, not even as not shown or not pictured): manual");
  });

  it("keeps Condition to condition, with the photo pointer once", () => {
    expect(standard).toContain("Nothing else belongs here: no codes, copyright years, serials or other identifying details");
    expect(standard).toContain('End it with exactly "See photos for details."');
    expect(standard).toContain("A closing line inviting questions. Don't mention the photos again.");
    expect(standard).toContain('a bundle\'s "Not for individual sale" stickers');
    expect(request).toContain(
      'Identifying details (catalog or product codes, copyright years, serials, printing notes) are not wear and never go under "Condition:"',
    );
    expect(request).toContain("in the intro, only one a buyer cares about (the region, the edition)");
    // The style examples aren't facts to copy into every listing.
    expect(standard).not.toContain("Disc is clean with no visible scratches");
    expect(standard).toContain("these show the style only");
  });

  it("keeps tested and cleaned as the default, unless the item says otherwise", () => {
    expect(standard).toContain("the store tests what can be tested and cleans everything");
    expect(standard).toContain("untested, for parts or not working, visually graded only, not play-tested");
    expect(standard).toContain("never claim it was tested");
    expect(standard).not.toContain('"tested" or "working" claims');
  });
});

describe("no emoji", () => {
  it("the standard wins over global rules that ask for emoji", () => {
    const system = listingSystemPrompt("Use emojis in place of bullet point dashes.");
    expect(system).toContain("follow the standard. Never use emoji.");
    const request = listingUserPrompt("x", "");
    expect(request).toContain("These rules win over the global rules wherever the two disagree");
    expect(request).toContain('("- " bullets, never emoji)');
  });

  it("takes emoji out of what comes back, turning emoji bullets into dashes", () => {
    const written = [
      "What's included:",
      "🎮 1x Gran Turismo 3: A-Spec disc (SCUS-97102)",
      "📦 1x original case",
      "",
      "🔧 Condition:",
      "Used ✅ and clean 👍🏽.",
      "Jeopardy!™ and Wheel of Fortune® © 2011",
    ].join("\n");
    expect(stripEmoji(written, true)).toBe(
      [
        "What's included:",
        "- 1x Gran Turismo 3: A-Spec disc (SCUS-97102)",
        "- 1x original case",
        "",
        "Condition:",
        "Used and clean .",
        "Jeopardy!™ and Wheel of Fortune® © 2011",
      ].join("\n"),
    );
    expect(stripEmoji("Halo 3 Xbox 360 🔥 Tested")).toBe("Halo 3 Xbox 360 Tested");
    // A title loses a leading emoji without turning into a bullet.
    expect(stripEmoji("🎵 Midnight Harbor LP")).toBe("Midnight Harbor LP");
    expect(stripEmoji("Plain - text\n  indented")).toBe("Plain - text\n  indented");
    expect(stripEmoji(null)).toBeNull();
    expect(stripEmoji(undefined)).toBeUndefined();
  });
});
