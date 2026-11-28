import type Anthropic from "@anthropic-ai/sdk";
import type { AnthropicService } from "../anthropic/anthropic.service";
import {
  Aspect,
  CategoryChoice,
  Condition,
  Identification,
  RawIdentification,
  SearchOutcome,
  collectSearchResults,
  describeCategoryChoices,
  describeCategoryDetails,
  emptySearchOutcome,
  lookupNote,
  parseIdentification,
} from "./identify";

// Looks up a category's conditions and item specifics (eBay), so the
// conversation can be tested with recorded answers and no eBay.
export interface CategoryDetailsSource {
  conditions(categoryId: number): Promise<Condition[]>;
  aspects(categoryId: number): Promise<Aspect[]>;
}

export interface IdentifyResult {
  identification: Identification;
  aspects: Aspect[];
}

// Category pick, a search or two (which can pause a turn), then the item.
const MAX_TURNS = 8;

// Anthropic's server-side web search: Claude searches within the same
// conversation and Anthropic runs it (about 1¢ a search). A few at most.
const WEB_SEARCH_MAX_USES = 3;
const WEB_SEARCH_TOOL = { type: "web_search_20250305", name: "web_search", max_uses: WEB_SEARCH_MAX_USES };

const SYSTEM_PROMPT = `You identify items for an eBay store's listings from photos of one item (front, back, labels, close-ups).

Work it out from all the photos together, then:
1. Call choose_category with the category from the store's list that fits best (or null if none fits). You'll get that category's conditions and item specifics.
2. Once you know what the item is, look it up with web_search (one to three searches) for the real facts: release year, publisher or brand, developer, model or edition, genre, rating, region, original contents, and whatever else the category's item specifics ask for.
3. Answer with what you found, in the answer format you're given. That answer comes last, after any tool calls.

Rules:
- Fill in only what you can read in the photos or what a search result confirmed. Never fill anything from memory or a guess: a blank field is better than a wrong one.
- The photos win over a search about this particular copy (an edition, a variant, what's included). When they disagree, go with the photos and say so in unplaced.
- Never suggest a price.
- UPC: only a barcode number you can actually read in a photo, digit for digit. If none is legible, leave it null.
- Condition: pick from the category's conditions only if the photos show it plainly (sealed, a visibly used copy); otherwise null.
- Item specifics: use the category's names exactly; for ones with allowed values, use one of those values.
- Anything useful you read but couldn't place (an edition note, a printing, a defect, a serial number, rental stickers) goes in unplaced, as short plain statements of fact about this copy ("Standard black-label release, not Greatest Hits", "Disc has no visible scratches"), never about the photos ("the photos show", "shown from both sides", "it looks like", "visible in the photos"). What the photos can't settle is left out, not hedged.
- included: before calling anything complete, go through the photos piece by piece and record what's actually there. Never write "complete" or "CIB" anywhere yourself; Locotoko works that out from included.
  - Games (disc, cartridge or game card): the media itself, the case, the cover art and the manual, each "seen", "missing" (the photos show it isn't there, such as an open case with no manual) or "unsure" (the photos can't settle it, such as a manual that could be under the disc, or a back cover that isn't shown).
  - The case: "original" (the game's own kind of case), "rental" (a Blockbuster, Hollywood Video or other rental case; name the store), "generic" (a plain replacement case) or "unsure".
  - The cover art: "original" (the publisher's printed artwork), "store_insert" (a store's own insert in the sleeve instead, such as GameStop's "SAVE 10%" / "TRADE" insert or EB Games'; name the store), "none" or "unsure". Store inserts and rental cases aren't stickers: record them here, not in unplaced.
  - Anything else: list the pieces that make that kind of item complete (box, inserts, accessories, cables, pieces of a set), each seen, missing or unsure.
- lookedUp: each fact a search result confirmed, as a short phrase ("Released in 2006", "Published by Ubisoft"), with the address of the result page it came from. Leave out anything no result confirmed.
- packed: estimate the parcel the item ships in. The store wraps everything fully in bubble wrap and ships it in a box, so allow about an inch or two of padding on every side, the box itself and the wrap. Work from what the item is, its size in the photos and any dimensions or weight a search found. Round up to whole inches and ounces. A reasonable approximation is the goal (a PS2 game in its case packs to about 9 x 6 x 2 inches, 10 ounces); this estimate is the one exception to the no-guessing rule.`;

const TOOLS: Anthropic.Tool[] = [
  {
    name: "choose_category",
    description:
      "Pick the store category the item belongs in, from the list given. Returns that category's conditions and item specifics.",
    input_schema: {
      type: "object",
      properties: {
        categoryId: {
          type: ["integer", "null"],
          description: "The category's number from the list, or null if none fits.",
        },
      },
      required: ["categoryId"],
    },
  },
];

// The final answer: what the item is and every field that could be filled
// in. It comes back as structured output (output_config.format), not as a
// forced tool call: Sonnet 5.5 refuses a forced tool_choice ("any" or
// "tool"), and structured output works the same on Haiku 4.5.
export const ITEM_SCHEMA = closeObjects({
  type: "object",
  properties: {
    item: {
      type: "string",
      description:
        "What the item is, in one plain sentence, saying only what the photos show (e.g. 'Halo 3 for Xbox 360, disc in its original case with the manual').",
    },
    categoryId: { type: ["integer", "null"] },
    conditionId: { type: ["integer", "null"] },
    cardConditionId: {
      type: ["integer", "null"],
      description: "Only for condition 4000 (Ungraded cards): one of the card conditions, if plain from the photos.",
    },
    specifics: {
      type: "array",
      items: {
        type: "object",
        properties: { key: { type: "string" }, value: { type: "string" } },
        required: ["key", "value"],
      },
    },
    upc: { type: ["string", "null"] },
    unplaced: { type: "array", items: { type: "string" } },
    lookedUp: {
      type: "array",
      description: "Facts a web search result confirmed, each with the address of the page it came from.",
      items: {
        type: "object",
        properties: { fact: { type: "string" }, source: { type: "string" } },
        required: ["fact", "source"],
      },
    },
    included: {
      type: "object",
      description: "What's included, read piece by piece from the photos (see the rules).",
      properties: {
        kind: { type: "string", enum: ["game", "other"] },
        game: {
          type: ["object", "null"],
          description: "For video games only.",
          properties: {
            mediaType: { type: "string", enum: ["disc", "cartridge", "card"] },
            media: { type: "string", enum: ["seen", "missing", "unsure"] },
            case: { type: "string", enum: ["seen", "missing", "unsure"] },
            caseType: { type: "string", enum: ["original", "rental", "generic", "unsure"] },
            rentalStore: { type: ["string", "null"] },
            artwork: { type: "string", enum: ["original", "store_insert", "none", "unsure"] },
            insertStore: { type: ["string", "null"] },
            manual: { type: "string", enum: ["seen", "missing", "unsure"] },
          },
          required: ["mediaType", "media", "case", "caseType", "artwork", "manual"],
        },
        pieces: {
          type: "array",
          description: "For anything that isn't a game: each piece that makes it complete.",
          items: {
            type: "object",
            properties: {
              piece: { type: "string" },
              seen: { type: "string", enum: ["seen", "missing", "unsure"] },
            },
            required: ["piece", "seen"],
          },
        },
      },
      required: ["kind"],
    },
    packed: {
      type: "object",
      description:
        "Estimated size and weight of the parcel it ships in: the item fully bubble-wrapped and boxed. Whole inches and pounds plus ounces, rounded up.",
      properties: {
        lengthInches: { type: "number" },
        widthInches: { type: "number" },
        heightInches: { type: "number" },
        pounds: { type: "number" },
        ounces: { type: "number" },
      },
      required: ["lengthInches", "widthInches", "heightInches", "pounds", "ounces"],
    },
  },
  required: ["item", "categoryId", "conditionId", "specifics", "upc", "unplaced", "included", "packed"],
});

// Structured output wants additionalProperties: false on every object.
function closeObjects<T>(schema: T): T {
  const node = schema as any;
  if (node && typeof node === "object") {
    if (Array.isArray(node)) {
      node.forEach(closeObjects);
    } else {
      if (node.properties) {
        node.additionalProperties = false;
        Object.values(node.properties).forEach(closeObjects);
      }
      if (node.items) {
        closeObjects(node.items);
      }
    }
  }
  return schema;
}

const OUTPUT_FORMAT = { format: { type: "json_schema", schema: ITEM_SCHEMA } };

// Long enough for adaptive thinking (on by default on Sonnet 5.5), the
// searches' turns and the answer.
const MAX_TOKENS = 16000;

// The answer's JSON: the last text block that parses as an object.
function readAnswer(content: Anthropic.ContentBlock[]): RawIdentification | null {
  const texts = content
    .filter((block): block is Anthropic.TextBlock => block.type === "text")
    .map((block) => block.text);
  const candidates = [...texts.slice().reverse(), texts.join("")];
  for (const text of candidates) {
    const trimmed = text.trim().replace(/^```(?:json)?\s*/, "").replace(/\s*```$/, "");
    if (!trimmed.startsWith("{")) {
      continue;
    }
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as RawIdentification;
      }
    } catch {
      // not this one
    }
  }
  return null;
}

// An API refusal that's about the web search tool itself (not enabled for
// the organization, or not offered for the model): identifying goes on
// without it.
function isSearchUnavailable(error: unknown): boolean {
  const status = (error as { status?: number })?.status;
  const message = error instanceof Error ? error.message : String(error);
  return (status === 400 || status === 403 || status === undefined) && /web_search|web search/i.test(message);
}

// Plain class (no NestJS, so it can be unit tested); DraftModule provides it.
export class IdentifyService {
  constructor(private anthropic: Pick<AnthropicService, "createMessage">) {}

  // One conversation with all the photos: Claude picks a category, gets its
  // conditions and item specifics, looks the item up, then answers.
  async identify(
    photos: string[],
    choices: CategoryChoice[],
    details: CategoryDetailsSource,
  ): Promise<IdentifyResult> {
    try {
      return await this.converse(photos, choices, details, true);
    } catch (e) {
      if (!isSearchUnavailable(e)) {
        throw e;
      }
      const reason = (e instanceof Error ? e.message : String(e)).slice(0, 200);
      console.error(`Web search unavailable, identifying without it: ${reason}`);
      return this.converse(photos, choices, details, false, reason);
    }
  }

  private async converse(
    photos: string[],
    choices: CategoryChoice[],
    details: CategoryDetailsSource,
    withSearch: boolean,
    searchUnavailable?: string,
  ): Promise<IdentifyResult> {
    const categoryIds = new Set(choices.map((choice) => choice.id));

    const imageBlocks: Anthropic.ImageBlockParam[] = photos.map((data) => ({
      type: "image",
      source: { type: "base64", media_type: "image/jpeg", data },
    }));
    // Cache the photos: the follow-up turns send them again.
    if (imageBlocks.length) {
      (imageBlocks[imageBlocks.length - 1] as any).cache_control = { type: "ephemeral" };
    }

    const messages: Anthropic.MessageParam[] = [
      {
        role: "user",
        content: [
          ...imageBlocks,
          {
            type: "text",
            text:
              `These ${photos.length} photo(s) are all of one item. The store's categories (number: path):\n\n` +
              describeCategoryChoices(choices),
          },
        ],
      },
    ];
    // The SDK this uses predates server tools; the API takes them as is.
    const tools = (withSearch ? [...TOOLS, WEB_SEARCH_TOOL] : TOOLS) as Anthropic.Tool[];
    const system = withSearch
      ? SYSTEM_PROMPT
      : SYSTEM_PROMPT + "\n\nWeb search isn't available this time: skip step 2 and leave lookedUp empty.";

    let conditions: Condition[] = [];
    let aspects: Aspect[] = [];
    let chosenCategory: number | null = null;
    const search: SearchOutcome = emptySearchOutcome();

    for (let turn = 0; turn < MAX_TURNS; turn++) {
      // tool_choice stays automatic: forcing it is refused on Sonnet 5.5.
      // The SDK this uses predates output_config; the API takes it as is.
      const response = await this.anthropic.createMessage({
        max_tokens: MAX_TOKENS,
        system,
        tools,
        messages,
        output_config: OUTPUT_FORMAT,
      } as any);
      collectSearchResults(response.content, search);

      // A long search turn can pause; sending it back lets Claude carry on.
      if ((response.stop_reason as string) === "pause_turn") {
        messages.push({ role: "assistant", content: response.content as any });
        continue;
      }

      const stop = response.stop_reason as string;
      if (stop === "refusal") {
        throw new Error("Claude declined to identify the item");
      }
      if (stop === "max_tokens") {
        throw new Error("Claude's answer was cut off before it finished");
      }

      const toolUse = response.content.find(
        (block): block is Anthropic.ToolUseBlock => block.type === "tool_use" && block.name === "choose_category",
      );
      if (!toolUse) {
        const raw = readAnswer(response.content);
        if (!raw) {
          throw new Error("Claude didn't answer with the item");
        }
        // A category it didn't look up first gets its details now, so the
        // answer can still be checked against them.
        const submitted = typeof raw.categoryId === "number" ? raw.categoryId : null;
        if (submitted !== null && submitted !== chosenCategory && categoryIds.has(submitted)) {
          ({ conditions, aspects } = await this.lookUp(details, submitted));
        }
        const identification = parseIdentification(raw, { categoryIds, conditions, aspects }, search);
        const note = lookupNote(search, identification.lookedUp, searchUnavailable);
        if (note) {
          identification.notes.push(note);
        }
        return { identification, aspects: identification.categoryId === null ? [] : aspects };
      }

      // choose_category
      const requested = (toolUse.input as { categoryId?: unknown })?.categoryId;
      let result: unknown;
      if (typeof requested === "number" && categoryIds.has(requested)) {
        chosenCategory = requested;
        ({ conditions, aspects } = await this.lookUp(details, requested));
        result = describeCategoryDetails(conditions, aspects, requested);
      } else if (requested === null || requested === undefined) {
        chosenCategory = null;
        conditions = [];
        aspects = [];
        result = { note: "No category: answer with categoryId and conditionId null, and no specifics." };
      } else {
        result = { error: `${requested} isn't in the list; choose one of the listed numbers, or null.` };
      }

      messages.push({ role: "assistant", content: response.content as any });
      messages.push({
        role: "user",
        content: [{ type: "tool_result", tool_use_id: toolUse.id, content: JSON.stringify(result) }],
      });
    }
    throw new Error("Claude didn't finish identifying the item");
  }

  private async lookUp(details: CategoryDetailsSource, categoryId: number) {
    const [conditions, aspects] = await Promise.all([
      details.conditions(categoryId).catch(() => [] as Condition[]),
      details.aspects(categoryId).catch(() => [] as Aspect[]),
    ]);
    return { conditions, aspects };
  }
}
