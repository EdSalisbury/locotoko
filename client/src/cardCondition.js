// When an item takes eBay's "Card Condition": only Ungraded (4000) trading
// card singles. 4000 means something else in other categories ("Very Good"
// for video games), so the category has to carry the descriptor too.
// Same rule as the server's src/ebay-condition/card-condition.ts.

export const UNGRADED_CONDITION_ID = 4000;
export const CARD_CONDITION_DESCRIPTOR_ID = "40001";
// Known card categories, for when eBay's condition list hasn't come in.
export const KNOWN_CARD_CATEGORY_IDS = [183454];

// conditions: the category's condition options ({ value, text, descriptors }).
export const takesCardCondition = (categoryId, conditionId, conditions) => {
  if (Number(conditionId) !== UNGRADED_CONDITION_ID) {
    return false;
  }
  if (KNOWN_CARD_CATEGORY_IDS.includes(Number(categoryId))) {
    return true;
  }
  const ungraded = (conditions || []).find((condition) => Number(condition.value) === UNGRADED_CONDITION_ID);
  return (ungraded?.descriptors || []).map(String).includes(CARD_CONDITION_DESCRIPTOR_ID);
};

// eBay's card conditions for an Ungraded card single (the Card Condition dropdown).
export const CARD_CONDITION_OPTIONS = [
  { value: "400010", text: "Mint/Unplayed" },
  { value: "400015", text: "Lightly Played" },
  { value: "400016", text: "Moderately Played" },
  { value: "400017", text: "Heavily Played" },
];

// An item's condition by name, as its category's Condition dropdown shows it
// ("Very Good"); an Ungraded card adds its card condition ("Ungraded
// (Lightly Played)"). The stored value stays the ID; when the name isn't
// known (eBay's list didn't come in), the ID is shown as before.
export const conditionName = (item, conditions) => {
  const id = Number(item?.ebayConditionId) || 0;
  const name = (conditions || []).find((condition) => Number(condition.value) === id)?.text;
  if (!name) {
    return id ? String(id) : "None";
  }
  if (takesCardCondition(item?.ebayCategoryId, id, conditions)) {
    const card = CARD_CONDITION_OPTIONS.find((option) => Number(option.value) === Number(item?.ebayCardConditionValueId));
    if (card) {
      return `${name} (${card.text})`;
    }
  }
  return name;
};

export default { takesCardCondition, conditionName, CARD_CONDITION_OPTIONS };
