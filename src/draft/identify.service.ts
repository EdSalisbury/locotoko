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
3. Call submit_item with what you found.

Rules:
- Fill in only what you can read in the photos or what a search result confirmed. Never fill anything from memory or a guess: a blank field is better than a wrong one.
- The photos win over a search about this particular copy (an edition, a variant, what's included). When they disagree, go with the photos and say so in unplaced.
- Never suggest a price.
- UPC: only a barcode number you can actually read in a photo, digit for digit. If none is legible, leave it null.
- Condition: pick from the category's conditions only if the photos show it plainly (sealed, a visibly used copy); otherwise null.
- Item specifics: use the category's names exactly; for ones with allowed values, use one of those values.
- Anything useful you read but couldn't place (an edition note, a printing, a defect, a serial number, rental stickers) goes in unplaced, as short plain phrases about this copy.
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
  {
    name: "submit_item",
    description: "Submit what the item is and every field you could fill in. Call this once, last.",
    input_schema: {
      type: "object",
      properties: {
        item: {
          type: "string",
          description: "What the item is, in one plain sentence (e.g. 'Halo 3 for Xbox 360, complete in case with manual').",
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
      required: ["item", "categoryId", "conditionId", "specifics", "upc", "unplaced", "packed"],
    },
  },
];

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
  // conditions and item specifics, looks the item up, then submits it.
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
      const response = await this.anthropic.createMessage({
        max_tokens: 4096,
        system,
        tools,
        tool_choice: { type: "any" },
        messages,
      });
      collectSearchResults(response.content, search);

      // A long search turn can pause; sending it back lets Claude carry on.
      if ((response.stop_reason as string) === "pause_turn") {
        messages.push({ role: "assistant", content: response.content as any });
        continue;
      }

      const toolUse = response.content.find(
        (block): block is Anthropic.ToolUseBlock => block.type === "tool_use",
      );
      if (!toolUse) {
        throw new Error("Claude didn't answer with the item");
      }

      if (toolUse.name === "submit_item") {
        const raw = (toolUse.input ?? {}) as RawIdentification;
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
        result = { note: "No category: submit with categoryId and conditionId null, and no specifics." };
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
