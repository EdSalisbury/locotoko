import { UNCONFIRMED_PREFIX, claimsComplete, describeCompleteness, parseIncluded } from "./completeness";
import { parseIdentification } from "./identify";

// Identify answers' included part, written by hand in the documented shape.
const game = (overrides: Record<string, unknown> = {}) =>
  parseIncluded({
    kind: "game",
    game: {
      mediaType: "disc",
      media: "seen",
      case: "seen",
      caseType: "original",
      rentalStore: null,
      artwork: "original",
      insertStore: null,
      manual: "seen",
      ...overrides,
    },
  });

const wordingOf = (overrides: Record<string, unknown> = {}) => describeCompleteness(game(overrides));

describe("what's included, and how to put it", () => {
  it("calls a full set Complete in Case (CIB)", () => {
    const result = wordingOf();
    expect(result.complete).toBe(true);
    expect(result.wording).toBe("Complete in Case (CIB)");
    expect(result.facts.join("\n")).toContain("1x manual");
  });

  it("says No Manual when the manual is missing, never Complete", () => {
    const result = wordingOf({ manual: "missing" });
    expect(result.complete).toBe(false);
    expect(result.wording).toBe("Disc and Case, No Manual");
    expect(result.facts.join("\n")).toContain("Missing (confirmed not there): manual");
    expect(claimsComplete(result.wording)).toBe(false);
  });

  it("names a store insert, as for Medal of Honor Frontline", () => {
    const result = wordingOf({ artwork: "store_insert", insertStore: "GameStop", manual: "missing" });
    expect(result.complete).toBe(false);
    expect(result.wording).toBe("Disc and Case, GameStop Insert, No Manual");
    const facts = result.facts.join("\n");
    expect(facts).toContain("For Condition: GameStop store insert in place of the original cover art (no original artwork)");
    expect(facts).not.toMatch(/sticker/i);
    expect(facts).toContain('Not complete: never call it complete, CIB or "complete in case" anywhere.');
  });

  it("names a rental case", () => {
    const result = wordingOf({ caseType: "rental", rentalStore: "Blockbuster", manual: "missing" });
    expect(result.complete).toBe(false);
    expect(result.wording).toBe("Disc in Blockbuster Rental Case, No Manual");
    expect(result.facts.join("\n")).toContain("For Condition: Blockbuster rental case, not the original packaging");
  });

  it("names a generic case", () => {
    const result = wordingOf({ caseType: "generic", artwork: "none" });
    expect(result.complete).toBe(false);
    expect(result.wording).toBe("Disc in Generic Case, No Artwork");
    expect(result.facts.join("\n")).toContain("For Condition: Generic replacement case, not the original");
  });

  it("doesn't claim what the photos can't settle, either way", () => {
    const result = wordingOf({ manual: "unsure" });
    expect(result.complete).toBe(false);
    expect(result.wording).toBe("Disc and Case");
    expect(result.wording).not.toContain("Manual");
    const facts = result.facts.join("\n");
    expect(facts).toContain(`${UNCONFIRMED_PREFIX} manual`);
    expect(facts).toContain("leave it out of the listing entirely");
    expect(facts).not.toContain("1x manual");
    // Nothing about the photos: that wording spilled into whole descriptions.
    expect(facts).not.toMatch(/in the photos|photos show/i);
  });

  it("says Disc Only without a case, and a cartridge is a cartridge", () => {
    expect(wordingOf({ case: "missing", manual: "missing" }).wording).toBe("Disc Only, No Manual");
    expect(wordingOf({ mediaType: "cartridge", case: "missing", manual: "missing" }).wording).toBe(
      "Cartridge Only, No Manual",
    );
  });

  it("treats anything unreadable as unsure, so it's never Complete", () => {
    const result = describeCompleteness(parseIncluded({ kind: "game", game: { media: "yes", manual: "maybe" } }));
    expect(result.complete).toBe(false);
  });

  it("checks other items piece by piece", () => {
    const full = describeCompleteness(
      parseIncluded({ kind: "other", pieces: [{ piece: "box", seen: "seen" }, { piece: "power cable", seen: "seen" }] }),
    );
    expect(full.complete).toBe(true);
    const short = describeCompleteness(
      parseIncluded({
        kind: "other",
        pieces: [
          { piece: "box", seen: "seen" },
          { piece: "power cable", seen: "missing" },
          { piece: "manual", seen: "unsure" },
        ],
      }),
    );
    expect(short.complete).toBe(false);
    expect(short.wording).toBe("No Power Cable");
  });

  it("says nothing when identifying didn't say", () => {
    expect(describeCompleteness(parseIncluded(undefined))).toBeNull();
    expect(describeCompleteness(parseIncluded({ kind: "other", pieces: [] }))).toBeNull();
  });
});

describe("claims of completeness in what was written", () => {
  it("spots complete and CIB, but not 'not complete' or 'incomplete'", () => {
    expect(claimsComplete("Medal of Honor Frontline PS2 Complete In Case")).toBe(true);
    expect(claimsComplete("This is a complete copy")).toBe(true);
    expect(claimsComplete("Halo 3 CIB")).toBe(true);
    expect(claimsComplete("Not complete: no manual")).toBe(false);
    expect(claimsComplete("Incomplete set")).toBe(false);
    expect(claimsComplete("Disc and Case, GameStop Insert, No Manual")).toBe(false);
  });
});

describe("the facts reach the writing with the photo notes", () => {
  it("adds the included facts to the readings", () => {
    const result = parseIdentification(
      {
        item: "Medal of Honor Frontline for PS2",
        categoryId: 139973,
        included: {
          kind: "game",
          game: {
            mediaType: "disc",
            media: "seen",
            case: "seen",
            caseType: "original",
            artwork: "store_insert",
            insertStore: "GameStop",
            manual: "missing",
          },
        },
        unplaced: ["Light scratches on the disc"],
      },
      { categoryIds: new Set([139973]) },
    );
    expect(result.completeness.wording).toBe("Disc and Case, GameStop Insert, No Manual");
    expect(result.readings[0]).toBe("Light scratches on the disc");
    expect(result.readings).toContain(
      'Not complete: never call it complete, CIB or "complete in case" anywhere. Describe it as: Disc and Case, GameStop Insert, No Manual.',
    );
  });
});
