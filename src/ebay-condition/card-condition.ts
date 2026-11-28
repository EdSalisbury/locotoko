// When an item takes eBay's "Card Condition" (Mint/Unplayed and so on): only
// trading card singles that are Ungraded. Condition 4000 alone isn't enough,
// since other categories use 4000 for something else ("Very Good" for video
// games and books), so the category has to carry the descriptor too.
//
// The client has the same rule in client/src/cardCondition.js; keep them alike.

export const UNGRADED_CONDITION_ID = 4000;
// eBay's condition descriptor id for "Card Condition" (ungraded cards).
export const CARD_CONDITION_DESCRIPTOR_ID = "40001";
// Categories known to take it even when eBay's condition list can't be read
// (lookup failed, or it doesn't report descriptors): CCG Individual Cards.
export const KNOWN_CARD_CATEGORY_IDS = [183454];

// A condition as Locotoko's /ebayConditions gives it; Descriptors lists the
// condition descriptor ids eBay has for it, when it has any.
export interface ConditionWithDescriptors {
  ID: string | number;
  DisplayName?: string;
  Descriptors?: (string | number)[];
}

// Does the category (with these eBay conditions, if known) offer a card
// condition with Ungraded? Used to decide whether to offer card conditions at
// all, before a condition is picked.
export function categoryTakesCardCondition(
  categoryId: number | null | undefined,
  conditions: ConditionWithDescriptors[] | null | undefined,
): boolean {
  if (KNOWN_CARD_CATEGORY_IDS.includes(Number(categoryId))) {
    return true;
  }
  const ungraded = (conditions ?? []).find((condition) => Number(condition.ID) === UNGRADED_CONDITION_ID);
  return (ungraded?.Descriptors ?? []).map(String).includes(CARD_CONDITION_DESCRIPTOR_ID);
}

// Does an item with this category and condition take a card condition?
export function takesCardCondition(
  categoryId: number | null | undefined,
  conditionId: number | string | null | undefined,
  conditions: ConditionWithDescriptors[] | null | undefined,
): boolean {
  return Number(conditionId) === UNGRADED_CONDITION_ID && categoryTakesCardCondition(categoryId, conditions);
}

// The ConditionDescriptors part of an eBay AddItem / ReviseItem request: the
// stored card condition when the item takes one, otherwise nothing at all,
// whatever value is stored.
export function buildConditionDescriptors(
  item: { ebayCategoryId: number; ebayConditionId: number; ebayCardConditionValueId?: number | null },
  conditions: ConditionWithDescriptors[] | null | undefined,
): { ConditionDescriptors?: { ConditionDescriptor: { Name: string; Value: string } } } {
  if (!item.ebayCardConditionValueId || !takesCardCondition(item.ebayCategoryId, item.ebayConditionId, conditions)) {
    return {};
  }
  return {
    ConditionDescriptors: {
      ConditionDescriptor: {
        Name: CARD_CONDITION_DESCRIPTOR_ID,
        Value: item.ebayCardConditionValueId.toString(),
      },
    },
  };
}
