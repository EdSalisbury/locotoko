// The parts of identifying a draft from photos that don't talk to Claude,
// eBay or the database, kept apart so they can be tested on their own.
import { normalizeGtin } from "./gtin";
import { Completeness, Included, describeCompleteness, parseIncluded } from "./completeness";
import {
  UNGRADED_CONDITION_ID,
  categoryTakesCardCondition,
  takesCardCondition,
} from "../ebay-condition/card-condition";

export interface CategoryRow {
  id: number;
  name: string;
  parentId: number | null;
  level?: number;
}

export interface TemplateRow {
  id: string;
  name: string;
  ebayCategoryId: number;
  specifics?: string | null;
  shippingType?: number | null;
  shipWeightPounds?: number | null;
  shipWeightOunces?: number | null;
  shipSizeHeightInches?: number | null;
  shipSizeWidthInches?: number | null;
  shipSizeDepthInches?: number | null;
  location?: string | null;
  title?: string | null;
}

export interface CategoryChoice {
  id: number;
  path: string;
  templates: string[];
}

export interface Aspect {
  localizedAspectName: string;
  aspectConstraint?: {
    aspectRequired?: boolean;
    aspectMode?: string;
    itemToAspectCardinality?: string;
  };
  aspectValues?: { localizedValue: string }[];
}

export interface Condition {
  ID: string | number;
  DisplayName: string;
  Descriptors?: (string | number)[];
}

export interface Specific {
  key: string;
  value: string;
}

// The four card conditions Add Item offers for "Ungraded" (4000) cards; these
// are the values eBay actually accepts (see the eBay API note). Only for
// categories that take a card condition (see card-condition.ts).
export { UNGRADED_CONDITION_ID };
export const CARD_CONDITIONS: { id: number; name: string }[] = [
  { id: 400010, name: "Mint/Unplayed" },
  { id: 400015, name: "Lightly Played" },
  { id: 400016, name: "Moderately Played" },
  { id: 400017, name: "Heavily Played" },
];

const MAX_CATEGORY_CHOICES = 500;
const MAX_SPECIFIC_LENGTH = 65; // eBay's limit for an item specific's value

export function categoryPath(categoryId: number, byId: Map<number, CategoryRow>): string {
  const names: string[] = [];
  const seen = new Set<number>();
  let current = byId.get(categoryId);
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    names.unshift(current.name);
    if (current.parentId === null || current.parentId === current.id) {
      break;
    }
    current = byId.get(current.parentId);
  }
  return names.join(" > ");
}

// Locotoko's own categories: the ones its templates and items use, most used
// first (templates count as used). Not eBay's whole tree, which is far too
// big to hand Claude.
export function buildCategoryChoices(
  categories: CategoryRow[],
  templates: TemplateRow[],
  usage: { ebayCategoryId: number; count: number }[],
): CategoryChoice[] {
  const byId = new Map(categories.map((category) => [category.id, category]));
  const counts = new Map<number, number>();
  for (const row of usage) {
    counts.set(row.ebayCategoryId, (counts.get(row.ebayCategoryId) ?? 0) + row.count);
  }
  const templatesByCategory = new Map<number, string[]>();
  for (const template of templates) {
    const names = templatesByCategory.get(template.ebayCategoryId) ?? [];
    names.push(template.name);
    templatesByCategory.set(template.ebayCategoryId, names);
    counts.set(template.ebayCategoryId, (counts.get(template.ebayCategoryId) ?? 0) + 1000000);
  }
  return [...counts.entries()]
    .filter(([id]) => id !== 0 && byId.has(id))
    .sort((a, b) => b[1] - a[1] || a[0] - b[0])
    .slice(0, MAX_CATEGORY_CHOICES)
    .map(([id]) => ({
      id,
      path: categoryPath(id, byId),
      templates: templatesByCategory.get(id) ?? [],
    }));
}

// Just the number and path: identifying never picks a template, and a
// template's name ("Atari 2600 Game Lot") next to a category only misleads.
export function describeCategoryChoices(choices: CategoryChoice[]): string {
  return choices.map((choice) => `${choice.id}: ${choice.path}`).join("\n");
}

// What Claude is told about a category once it picks one: its conditions and
// item specifics (eBay's aspects), with the allowed values where eBay limits
// them and a few examples otherwise.
export function describeCategoryDetails(conditions: Condition[], aspects: Aspect[], categoryId: number | null = null) {
  return {
    conditions: conditions.map((condition) => ({ id: Number(condition.ID), name: condition.DisplayName })),
    cardConditions: categoryTakesCardCondition(categoryId, conditions) ? CARD_CONDITIONS : undefined,
    itemSpecifics: aspects.map((aspect) => {
      const selectionOnly = aspect.aspectConstraint?.aspectMode === "SELECTION_ONLY";
      const values = (aspect.aspectValues ?? []).map((value) => value.localizedValue);
      return {
        name: aspect.localizedAspectName,
        required: aspect.aspectConstraint?.aspectRequired === true,
        ...(selectionOnly ? { allowedValues: values.slice(0, 60) } : { examples: values.slice(0, 12) }),
      };
    }),
  };
}

export interface RawIdentification {
  item?: unknown;
  categoryId?: unknown;
  conditionId?: unknown;
  cardConditionId?: unknown;
  specifics?: unknown;
  upc?: unknown;
  unplaced?: unknown;
  lookedUp?: unknown;
  packed?: unknown;
  included?: unknown;
}

// The packed parcel as identifying estimates it: whole inches, pounds and
// ounces, matching the item's shipping fields (length is shipSizeDepthInches,
// as on the item form).
export interface PackedEstimate {
  lengthInches: number;
  widthInches: number;
  heightInches: number;
  pounds: number;
  ounces: number;
}

// A fact a web search confirmed, with the site it came from (a host name,
// such as "en.wikipedia.org"), so a wrong one is easy to spot.
export interface LookedUpFact {
  fact: string;
  site: string;
}

export interface Identification {
  item: string;
  categoryId: number | null;
  conditionId: number | null;
  cardConditionId: number | null;
  specifics: Specific[];
  upc: string | null;
  // What Claude read but couldn't place (it goes into the description's
  // prompt and the draft's notes), and Locotoko's own remarks on the answer.
  readings: string[];
  notes: string[];
  // Facts confirmed by a web search during identifying.
  lookedUp: LookedUpFact[];
  // The packed size and weight, estimated; null when there's no usable one.
  packed: PackedEstimate | null;
  // What's included, piece by piece, and the honest wording that follows
  // ("Complete in Case (CIB)" only when every piece was seen); null when
  // identifying didn't say.
  included: Included | null;
  completeness: Completeness | null;
}

function asText(value: unknown): string {
  return typeof value === "string" || typeof value === "number" ? String(value).trim() : "";
}

// What the web searches in one identifying conversation came back with: how
// many were made, the result pages' addresses, and the errors of searches
// that failed. Read from the Messages API's server_tool_use and
// web_search_tool_result blocks.
export interface SearchOutcome {
  searches: number;
  resultUrls: string[];
  errors: string[];
}

export function emptySearchOutcome(): SearchOutcome {
  return { searches: 0, resultUrls: [], errors: [] };
}

export function collectSearchResults(content: unknown, outcome: SearchOutcome): SearchOutcome {
  for (const block of Array.isArray(content) ? (content as any[]) : []) {
    if (block?.type === "server_tool_use" && block?.name === "web_search") {
      outcome.searches += 1;
    }
    if (block?.type !== "web_search_tool_result") {
      continue;
    }
    const result = block.content;
    if (Array.isArray(result)) {
      for (const page of result) {
        if (page?.type === "web_search_result" && typeof page.url === "string") {
          outcome.resultUrls.push(page.url);
        }
      }
    } else if (result?.type === "web_search_tool_result_error") {
      outcome.errors.push(String(result.error_code ?? "unknown error"));
    }
  }
  return outcome;
}

export function siteOf(url: string): string | null {
  if (!url) {
    return null;
  }
  try {
    const host = new URL(url.includes("://") ? url : `https://${url}`).hostname.toLowerCase();
    return host.replace(/^www\./, "") || null;
  } catch {
    return null;
  }
}

const MAX_LOOKED_UP = 15;
const MAX_FACT_LENGTH = 200;

// Keeps the looked-up facts whose source is a site one of the searches
// actually returned; anything else is dropped, never guessed.
export function parseLookups(raw: unknown, outcome: SearchOutcome): LookedUpFact[] {
  const sites = new Set(outcome.resultUrls.map(siteOf).filter((site): site is string => !!site));
  const facts: LookedUpFact[] = [];
  const seen = new Set<string>();
  for (const entry of Array.isArray(raw) ? (raw as any[]) : []) {
    const fact = asText(entry?.fact).slice(0, MAX_FACT_LENGTH);
    const site = siteOf(asText(entry?.source));
    if (!fact || !site || !sites.has(site) || seen.has(fact.toLowerCase())) {
      continue;
    }
    seen.add(fact.toLowerCase());
    facts.push({ fact, site });
  }
  return facts.slice(0, MAX_LOOKED_UP);
}

// The note saying a lookup didn't help, or null when it did.
export function lookupNote(outcome: SearchOutcome, lookedUp: LookedUpFact[], unavailable?: string): string | null {
  if (lookedUp.length) {
    return null;
  }
  let why: string;
  if (unavailable) {
    why = `web search wasn't available (${unavailable})`;
  } else if (outcome.searches === 0 && !outcome.resultUrls.length && !outcome.errors.length) {
    why = "no search was made";
  } else if (outcome.errors.length && !outcome.resultUrls.length) {
    why = `the search failed (${[...new Set(outcome.errors)].join(", ")})`;
  } else if (!outcome.resultUrls.length) {
    why = "the search found nothing";
  } else {
    why = "nothing in the results could be confirmed";
  }
  return `Web lookup didn't help: ${why}.`;
}

function asInt(value: unknown): number | null {
  const number = typeof value === "string" ? Number(value.trim()) : value;
  return typeof number === "number" && Number.isInteger(number) ? number : null;
}

// Checks Claude's answer against what was actually offered: a category that
// wasn't in the list, a condition the category doesn't have or a barcode with
// a wrong check digit is left blank (and noted) rather than kept.
export function parseIdentification(
  raw: RawIdentification,
  offered: { categoryIds: Set<number>; conditions?: Condition[]; aspects?: Aspect[] },
  search: SearchOutcome = emptySearchOutcome(),
): Identification {
  const notes: string[] = [];
  const readings = Array.isArray(raw.unplaced) ? raw.unplaced.map(asText).filter(Boolean) : [];

  let categoryId = asInt(raw.categoryId);
  if (categoryId !== null && !offered.categoryIds.has(categoryId)) {
    notes.push(`Claude suggested category ${categoryId}, which isn't one of Locotoko's; category left blank.`);
    categoryId = null;
  }

  let conditionId = categoryId === null ? null : asInt(raw.conditionId);
  if (conditionId !== null) {
    const allowed = (offered.conditions ?? []).map((condition) => Number(condition.ID));
    if (!allowed.includes(conditionId)) {
      conditionId = null;
    }
  }

  let cardConditionId = takesCardCondition(categoryId, conditionId, offered.conditions)
    ? asInt(raw.cardConditionId)
    : null;
  if (cardConditionId !== null && !CARD_CONDITIONS.some((card) => card.id === cardConditionId)) {
    cardConditionId = null;
  }

  const aspectNames = new Map(
    (offered.aspects ?? []).map((aspect) => [aspect.localizedAspectName.toLowerCase(), aspect.localizedAspectName]),
  );
  const specifics: Specific[] = [];
  const seen = new Set<string>();
  for (const entry of Array.isArray(raw.specifics) ? raw.specifics : []) {
    const key = asText(entry?.key);
    const value = asText(entry?.value);
    if (!key || !value || seen.has(key.toLowerCase())) {
      continue;
    }
    const name = categoryId === null ? undefined : aspectNames.get(key.toLowerCase());
    if (!name) {
      readings.push(`${key}: ${value}`);
      continue;
    }
    seen.add(key.toLowerCase());
    specifics.push({ key: name, value: value.slice(0, MAX_SPECIFIC_LENGTH) });
  }

  const upcText = asText(raw.upc);
  const upc = normalizeGtin(upcText);
  if (upcText && !upc) {
    notes.push(`Read a barcode number ${upcText}, but it doesn't check out (a digit is likely misread); UPC left blank.`);
  }

  const lookedUp = parseLookups(raw.lookedUp, search);
  const packed = parsePacked(raw.packed);
  // What's included becomes facts for the writing, kept with the photo notes
  // (so Edit Item's Generate gets them too).
  const included = parseIncluded(raw.included);
  const completeness = describeCompleteness(included);
  if (completeness) {
    readings.push(...completeness.facts);
  }
  if (!packed) {
    notes.push("No usable packed size and weight estimate; shipping size and weight left blank.");
  }

  return {
    item: asText(raw.item),
    categoryId,
    conditionId,
    cardConditionId,
    specifics,
    upc,
    readings,
    notes,
    lookedUp,
    packed,
    included,
    completeness,
  };
}

// USPS's limits, roughly: no side over 108 inches, no parcel over 70 lb (150
// allowed here, for freight-sized oddities); anything outside is nonsense.
const MAX_SIDE_INCHES = 108;
const MAX_POUNDS = 150;

function asPositiveNumber(value: unknown): number | null {
  const number = typeof value === "string" ? Number(value.trim()) : value;
  return typeof number === "number" && Number.isFinite(number) && number >= 0 ? number : null;
}

// The packed estimate, rounded up to whole inches and ounces, or null when
// it's missing or not believable.
export function parsePacked(raw: unknown): PackedEstimate | null {
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const value = raw as Record<string, unknown>;
  const sides = [value.lengthInches, value.widthInches, value.heightInches].map(asPositiveNumber);
  if (sides.some((side) => side === null || side <= 0 || side > MAX_SIDE_INCHES)) {
    return null;
  }
  const pounds = asPositiveNumber(value.pounds ?? 0);
  const ounces = asPositiveNumber(value.ounces ?? 0);
  if (pounds === null || ounces === null) {
    return null;
  }
  const totalOunces = Math.ceil(pounds * 16 + ounces);
  if (totalOunces <= 0 || totalOunces > MAX_POUNDS * 16) {
    return null;
  }
  const [lengthInches, widthInches, heightInches] = sides.map((side) => Math.ceil(side as number));
  return {
    lengthInches,
    widthInches,
    heightInches,
    pounds: Math.floor(totalOunces / 16),
    ounces: totalOunces % 16,
  };
}

// A draft's shipping fields from the estimate: always Calculated, with Add
// Item's rough postage figure. Without an estimate, size and weight stay
// blank for Ed to fill in.
export const CALCULATED_SHIPPING_TYPE = 99;

export function shippingFields(packed: PackedEstimate | null) {
  const size = {
    width: packed?.widthInches ?? 0,
    height: packed?.heightInches ?? 0,
    length: packed?.lengthInches ?? 0,
  };
  const pounds = packed?.pounds ?? 0;
  return {
    shippingType: CALCULATED_SHIPPING_TYPE,
    shippingPrice: shippingPriceFor(CALCULATED_SHIPPING_TYPE, pounds, size).toFixed(2),
    ...(packed
      ? {
          shipWeightPounds: packed.pounds,
          shipWeightOunces: packed.ounces,
          shipSizeWidthInches: size.width,
          shipSizeHeightInches: size.height,
          shipSizeDepthInches: size.length,
        }
      : {}),
  };
}

function parseSpecificsList(text: string | null | undefined): Specific[] {
  if (!text) {
    return [];
  }
  try {
    const parsed = JSON.parse(text);
    if (Array.isArray(parsed)) {
      return parsed
        .map((entry) => (typeof entry === "string" ? { key: entry, value: "" } : entry))
        .filter((entry) => entry && typeof entry.key === "string")
        .map((entry) => ({ key: entry.key, value: entry.value == null ? "" : String(entry.value) }));
    }
    if (parsed && typeof parsed === "object") {
      return Object.entries(parsed).map(([key, value]) => ({ key, value: value == null ? "" : String(value) }));
    }
  } catch {
    // not JSON: no specifics
  }
  return [];
}

// The item specifics list: the category's own with required ones first (or a
// template's, when one is given), filled with what Claude read. Drafts from
// photos never get a template's.
export function mergeSpecifics(template: TemplateRow | undefined, aspects: Aspect[], identified: Specific[]): Specific[] {
  let base: Specific[];
  if (template) {
    base = parseSpecificsList(template.specifics);
  } else {
    const required = aspects.filter((aspect) => aspect.aspectConstraint?.aspectRequired === true);
    const other = aspects.filter((aspect) => aspect.aspectConstraint?.aspectRequired !== true);
    base = [...required, ...other].map((aspect) => ({ key: aspect.localizedAspectName, value: "" }));
  }
  const merged = base.map((entry) => ({ ...entry }));
  for (const specific of identified) {
    const existing = merged.find((entry) => entry.key.toLowerCase() === specific.key.toLowerCase());
    if (existing) {
      existing.value = specific.value;
    } else {
      merged.push({ ...specific });
    }
  }
  return merged;
}

// Add Item's shipping price for a shipping type (the same table and rough
// calculation as ItemAdd.vue).
export function shippingPriceFor(
  shippingType: number,
  pounds: number,
  size: { width: number; height: number; length: number },
): number {
  const flat: Record<number, number> = { 1: 1, 2: 5, 3: 8, 4: 14, 5: 19 };
  if (flat[shippingType] !== undefined) {
    return flat[shippingType];
  }
  if (shippingType !== 99) {
    return 0;
  }
  const dimensionalWeight = Math.ceil((size.length * size.width * size.height) / 166) || 0;
  const billableWeight = Math.max(1, Math.max(pounds || 0, dimensionalWeight));
  const rawPrice = 5 + 2 * billableWeight;
  return Number((rawPrice * 0.8).toFixed(2));
}

// The prompt the existing title and description generation gets. What was
// read but not placed goes along separately, as facts (generationNotes).
export function generationPrompt(identification: Identification): string {
  const lines = [identification.item];
  if (identification.upc) {
    lines.push(`UPC: ${identification.upc}`);
  }
  return lines.filter(Boolean).join("\n");
}

// The notes the title and description writing gets: what Claude read but
// couldn't place. Locotoko's own remarks (identification.notes) are about
// the identifying, not the item, so they stay out.
export function generationNotes(identification: Identification): string[] {
  return [...identification.readings];
}

// The looked-up facts as saved on the item (identifyLookups) and handed to
// the writing: "fact (site)" lines.
export function lookupLines(lookedUp: LookedUpFact[]): string[] {
  return lookedUp.map((entry) => `${entry.fact} (${entry.site})`);
}
