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

export default { takesCardCondition };
