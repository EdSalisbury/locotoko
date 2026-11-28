import {
  buildConditionDescriptors,
  categoryTakesCardCondition,
  takesCardCondition,
} from "./card-condition";

// eBay's conditions as /ebayConditions gives them.
const cardConditions = [
  { ID: "2750", DisplayName: "Graded", Descriptors: ["27501", "27502", "27503"] },
  { ID: "4000", DisplayName: "Ungraded", Descriptors: ["40001"] },
];
// Video Games: 4000 is "Very Good", with no descriptors.
const videoGameConditions = [
  { ID: "1000", DisplayName: "New" },
  { ID: "3000", DisplayName: "Used" },
  { ID: "4000", DisplayName: "Very Good" },
];

describe("which items take a card condition", () => {
  it("takes one for an Ungraded card single", () => {
    expect(takesCardCondition(183454, 4000, cardConditions)).toBe(true);
    expect(takesCardCondition(183454, "4000", null)).toBe(true); // known category, list unreadable
  });

  it("takes one for any category whose Ungraded has the Card Condition descriptor", () => {
    expect(takesCardCondition(261328, 4000, cardConditions)).toBe(true);
    expect(categoryTakesCardCondition(261328, cardConditions)).toBe(true);
  });

  it("takes none for a video game, even at condition 4000 (Very Good)", () => {
    expect(takesCardCondition(139973, 4000, videoGameConditions)).toBe(false);
    expect(takesCardCondition(139973, 4000, null)).toBe(false);
    expect(categoryTakesCardCondition(139973, videoGameConditions)).toBe(false);
  });

  it("takes none for a card that isn't Ungraded", () => {
    expect(takesCardCondition(183454, 2750, cardConditions)).toBe(false);
    expect(takesCardCondition(183454, 0, cardConditions)).toBe(false);
  });
});

describe("the eBay request's ConditionDescriptors", () => {
  it("carries none for a non-card item with a stored card condition", () => {
    const game = { ebayCategoryId: 139973, ebayConditionId: 4000, ebayCardConditionValueId: 400010 };
    expect(buildConditionDescriptors(game, videoGameConditions)).toEqual({});
    expect(buildConditionDescriptors(game, null)).toEqual({});
    const usedGame = { ...game, ebayConditionId: 3000 };
    expect(buildConditionDescriptors(usedGame, videoGameConditions)).toEqual({});
  });

  it("carries the stored card condition for an Ungraded card single", () => {
    const card = { ebayCategoryId: 183454, ebayConditionId: 4000, ebayCardConditionValueId: 400015 };
    expect(buildConditionDescriptors(card, cardConditions)).toEqual({
      ConditionDescriptors: { ConditionDescriptor: { Name: "40001", Value: "400015" } },
    });
  });

  it("carries none for a card single with no card condition stored", () => {
    const card = { ebayCategoryId: 183454, ebayConditionId: 4000, ebayCardConditionValueId: null };
    expect(buildConditionDescriptors(card, cardConditions)).toEqual({});
  });
});
