import {
  buildCategoryChoices,
  describeCategoryChoices,
  describeCategoryDetails,
  generationNotes,
  generationPrompt,
  mergeSpecifics,
  parseIdentification,
  parsePacked,
  shippingFields,
  shippingPriceFor,
} from "./identify";
import { demoCategories, demoTemplates, recordsAspects, recordsConditions } from "./__fixtures__/demo-shop";

describe("Locotoko's own categories for Claude", () => {
  it("lists the categories templates and items use, with full paths, templates first", () => {
    const choices = buildCategoryChoices(demoCategories, demoTemplates, [
      { ebayCategoryId: 176984, count: 7 }, // CDs: used by items, no template
      { ebayCategoryId: 176985, count: 2 },
    ]);
    const ids = choices.map((choice) => choice.id);
    expect(ids).toEqual(expect.arrayContaining([176985, 139973, 617, 261186, 183454, 176984]));
    expect(ids[ids.length - 1]).toBe(176984); // no template, so after the templated ones
    expect(choices.find((choice) => choice.id === 617)).toEqual({
      id: 617,
      path: "Movies & TV > DVDs & Blu-ray Discs",
      templates: ["DVD"],
    });
    // Template names stay out of what Claude sees: identifying never picks one.
    expect(describeCategoryChoices(choices).split("\n")).toContain("176985: Music > Records");
    expect(describeCategoryChoices(choices)).not.toContain("templates");
  });

  it("leaves out category 0 and categories Locotoko doesn't know", () => {
    const choices = buildCategoryChoices(demoCategories, [], [
      { ebayCategoryId: 0, count: 5 },
      { ebayCategoryId: 999999, count: 5 },
      { ebayCategoryId: 617, count: 1 },
    ]);
    expect(choices.map((choice) => choice.id)).toEqual([617]);
  });
});

describe("a category's details for Claude", () => {
  it("gives conditions and specifics, with allowed values where eBay limits them", () => {
    const details = describeCategoryDetails(recordsConditions, recordsAspects);
    expect(details.conditions).toEqual([
      { id: 1000, name: "Brand New" },
      { id: 3000, name: "Used" },
    ]);
    expect(details.cardConditions).toBeUndefined();
    expect(details.itemSpecifics.find((aspect) => aspect.name === "Format")).toEqual({
      name: "Format",
      required: true,
      allowedValues: ["Record"],
    });
  });

  it("offers the card conditions when the category's Ungraded (4000) takes a card condition", () => {
    const details = describeCategoryDetails([{ ID: "4000", DisplayName: "Ungraded", Descriptors: ["40001"] }], [], 261328);
    expect(details.cardConditions.map((card) => card.id)).toEqual([400010, 400015, 400016, 400017]);
    const known = describeCategoryDetails([{ ID: "4000", DisplayName: "Ungraded" }], [], 183454);
    expect(known.cardConditions).toHaveLength(4);
  });

  it("offers no card conditions where 4000 means something else (Very Good for video games)", () => {
    const details = describeCategoryDetails([{ ID: "4000", DisplayName: "Very Good" }], [], 139973);
    expect(details.cardConditions).toBeUndefined();
  });
});

describe("checking Claude's answer", () => {
  const offered = { categoryIds: new Set([176985, 617]), conditions: recordsConditions, aspects: recordsAspects };

  it("keeps what fits and moves the rest to readings", () => {
    const result = parseIdentification(
      {
        item: "Midnight Harbor LP",
        categoryId: 176985,
        conditionId: 3000,
        specifics: [
          { key: "artist", value: "The Velvet Tides" },
          { key: "Pressing Plant", value: "Harbor Sound" },
          { key: "Genre", value: "" },
        ],
        upc: "036000291452",
        unplaced: ["Catalog number VT-1976"],
        packed: { lengthInches: 15, widthInches: 15, heightInches: 3, pounds: 1, ounces: 8 },
      },
      offered,
    );
    expect(result.categoryId).toBe(176985);
    expect(result.conditionId).toBe(3000);
    expect(result.specifics).toEqual([{ key: "Artist", value: "The Velvet Tides" }]);
    expect(result.upc).toBe("036000291452");
    expect(result.readings).toEqual(["Catalog number VT-1976", "Pressing Plant: Harbor Sound"]);
    expect(result.notes).toEqual([]);
    expect(result.packed).toEqual({ lengthInches: 15, widthInches: 15, heightInches: 3, pounds: 1, ounces: 8 });
  });

  it("notes a missing or unusable packed estimate", () => {
    const result = parseIdentification({ item: "x", categoryId: 176985, packed: { lengthInches: 0 } }, offered);
    expect(result.packed).toBeNull();
    expect(result.notes).toEqual(["No usable packed size and weight estimate; shipping size and weight left blank."]);
  });

  it("blanks a category that wasn't offered, a condition the category lacks and a bad barcode", () => {
    const result = parseIdentification(
      {
        item: "x",
        categoryId: 12345,
        conditionId: 3000,
        specifics: [],
        upc: "036000291453",
        unplaced: [],
        packed: { lengthInches: 9, widthInches: 6, heightInches: 2, pounds: 0, ounces: 10 },
      },
      offered,
    );
    expect(result.categoryId).toBeNull();
    expect(result.conditionId).toBeNull();
    expect(result.upc).toBeNull();
    expect(result.notes).toHaveLength(2);

    const badCondition = parseIdentification({ categoryId: 176985, conditionId: 7000 }, offered);
    expect(badCondition.conditionId).toBeNull();
  });

  it("keeps a card condition only for Ungraded cards", () => {
    const cards = {
      categoryIds: new Set([183454]),
      conditions: [{ ID: "4000", DisplayName: "Ungraded" }],
      aspects: [],
    };
    expect(parseIdentification({ categoryId: 183454, conditionId: 4000, cardConditionId: 400015 }, cards).cardConditionId).toBe(
      400015,
    );
    expect(parseIdentification({ categoryId: 183454, conditionId: 4000, cardConditionId: 1 }, cards).cardConditionId).toBeNull();
    const games = {
      categoryIds: new Set([139973]),
      conditions: [{ ID: "4000", DisplayName: "Very Good" }],
      aspects: [],
    };
    expect(
      parseIdentification({ categoryId: 139973, conditionId: 4000, cardConditionId: 400010 }, games).cardConditionId,
    ).toBeNull();
  });
});

describe("filling the draft like Add Item", () => {
  it("starts from a template's specifics when given one, filling in what Claude read", () => {
    const template = demoTemplates.find((entry) => entry.id === "demo-tpl-lp");
    const merged = mergeSpecifics(template, recordsAspects, [
      { key: "Artist", value: "The Velvet Tides" },
      { key: "Speed", value: "45 RPM" },
    ]);
    expect(merged).toEqual([
      { key: "Format", value: "Record" },
      { key: "Record Size", value: '12"' },
      { key: "Speed", value: "45 RPM" },
      { key: "Artist", value: "The Velvet Tides" },
    ]);
  });

  it("without a template, lists the category's specifics, required first, blanks left blank", () => {
    const merged = mergeSpecifics(undefined, recordsAspects, [{ key: "Genre", value: "Rock" }]);
    expect(merged.slice(0, 3).map((entry) => entry.key)).toEqual(["Artist", "Release Title", "Format"]);
    expect(merged.find((entry) => entry.key === "Genre").value).toBe("Rock");
    expect(merged.find((entry) => entry.key === "Artist").value).toBe("");
  });

  it("ships a draft Calculated, sized and weighed from the packed estimate", () => {
    const packed = { lengthInches: 9, widthInches: 6, heightInches: 2, pounds: 0, ounces: 10 };
    expect(shippingFields(packed)).toEqual({
      shippingType: 99,
      shippingPrice: shippingPriceFor(99, 0, { width: 6, height: 2, length: 9 }).toFixed(2),
      shipWeightPounds: 0,
      shipWeightOunces: 10,
      shipSizeWidthInches: 6,
      shipSizeHeightInches: 2,
      shipSizeDepthInches: 9,
    });
    // No estimate: still Calculated, size and weight left for Ed.
    expect(shippingFields(null)).toEqual({ shippingType: 99, shippingPrice: "5.60" });
  });

  it("rounds the packed estimate up and refuses nonsense", () => {
    expect(parsePacked({ lengthInches: 8.2, widthInches: "5.5", heightInches: 1.1, pounds: 0.5, ounces: 2.5 })).toEqual({
      lengthInches: 9,
      widthInches: 6,
      heightInches: 2,
      pounds: 0,
      ounces: 11,
    });
    expect(parsePacked({ lengthInches: 12, widthInches: 10, heightInches: 6, pounds: 1, ounces: 20 })).toEqual({
      lengthInches: 12,
      widthInches: 10,
      heightInches: 6,
      pounds: 2,
      ounces: 4,
    });
    expect(parsePacked(null)).toBeNull();
    expect(parsePacked({ lengthInches: 0, widthInches: 6, heightInches: 2, pounds: 0, ounces: 10 })).toBeNull();
    expect(parsePacked({ lengthInches: 200, widthInches: 6, heightInches: 2, pounds: 0, ounces: 10 })).toBeNull();
    expect(parsePacked({ lengthInches: 9, widthInches: 6, heightInches: 2, pounds: 0, ounces: 0 })).toBeNull();
    expect(parsePacked({ lengthInches: 9, widthInches: 6, heightInches: 2, pounds: -1, ounces: 10 })).toBeNull();
    expect(parsePacked({ lengthInches: 9, widthInches: "big", heightInches: 2, pounds: 0, ounces: 10 })).toBeNull();
  });

  it("prices shipping the way Add Item does", () => {
    expect(shippingPriceFor(1, 0, { width: 0, height: 0, length: 0 })).toBe(1);
    expect(shippingPriceFor(5, 0, { width: 0, height: 0, length: 0 })).toBe(19);
    expect(shippingPriceFor(0, 3, { width: 1, height: 1, length: 1 })).toBe(0);
    // 14x14x2 = 392 / 166 -> 3 lb dimensional; (5 + 2*3) * 0.8 = 8.8
    expect(shippingPriceFor(99, 1, { width: 14, height: 14, length: 2 })).toBe(8.8);
  });

  it("hands the title generation what Claude found, never Locotoko's remarks", () => {
    const identification = {
      item: "Midnight Harbor LP",
      categoryId: 176985,
      conditionId: null,
      cardConditionId: null,
      specifics: [],
      upc: "036000291452",
      readings: ["Catalog number VT-1976"],
      notes: ["Claude suggested category 1"],
      lookedUp: [],
      packed: null,
      included: null,
      completeness: null,
    };
    expect(generationPrompt(identification)).toBe("Midnight Harbor LP\nUPC: 036000291452");
    expect(generationNotes(identification)).toEqual(["Catalog number VT-1976"]);
  });
});
