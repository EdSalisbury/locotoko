// What identifying an item from its photos read but couldn't place in a field
// (an item's identifyNotes, one note per line) is about this particular copy:
// a rental case, stickers, wear, what's included. The title and description
// writing gets those as facts. Notes about the identifying itself (a barcode
// that didn't check out, a category or field left blank, a lookup that
// didn't help) stay out of it.

import { LEGACY_UNCONFIRMED_PREFIX, UNCONFIRMED_PREFIX } from "../draft/completeness";

const PROCESS_NOTE_PATTERNS: RegExp[] = [
  // Locotoko's own remarks on Claude's answer (see parseIdentification).
  /left blank/i,
  /doesn't check out|does not check out/i,
  /isn't one of Locotoko's/i,
  /web lookup didn't help/i,
  // Remarks on the reading itself rather than the item.
  /\b(unreadable|illegible|not legible|couldn't (be )?read|could not (be )?read|can't read|cannot read)\b/i,
  /\b(barcode|upc|ean|isbn)\b.*\b(not|no)\b.*\b(valid|found|visible|legible|readable)\b/i,
];

export function isProcessNote(note: string): boolean {
  return PROCESS_NOTE_PATTERNS.some((pattern) => pattern.test(note));
}

function noteLines(notes: string | string[] | null | undefined): string[] {
  const lines = Array.isArray(notes) ? notes : typeof notes === "string" ? notes.split("\n") : [];
  const seen = new Set<string>();
  const kept: string[] = [];
  for (const raw of lines) {
    const line = typeof raw === "string" ? raw.trim() : "";
    if (!line || seen.has(line.toLowerCase())) {
      continue;
    }
    seen.add(line.toLowerCase());
    kept.push(line.slice(0, 500));
  }
  return kept.slice(0, 50);
}

// The notes worth telling the writing about, from either a list or the saved
// newline-separated text. A piece the photos couldn't settle, saved in the
// older "not shown" wording, is passed on in the current leave-it-out one.
export function itemFacts(notes: string | string[] | null | undefined): string[] {
  return noteLines(notes)
    .filter((line) => !isProcessNote(line))
    .map((line) =>
      line.startsWith(LEGACY_UNCONFIRMED_PREFIX)
        ? `${UNCONFIRMED_PREFIX}${line.slice(LEGACY_UNCONFIRMED_PREFIX.length)}`
        : line,
    );
}

// Facts a web search confirmed while identifying (identifyLookups: one
// "fact (site)" per line).
export function lookedUpFacts(lookups: string | string[] | null | undefined): string[] {
  return noteLines(lookups);
}

// The part of the writing request that carries the facts, or nothing.
export function itemFactsSection(facts: string[], lookedUp: string[] = []): string {
  const parts: string[] = [];
  if (facts.length) {
    parts.push(`Facts about this particular item:
${facts.map((fact) => `- ${fact}`).join("\n")}

Use these facts: the title and description must reflect them wherever a buyer would care (a rental copy, stickers or labels, writing, wear or damage, what's included or missing), and must not claim anything they contradict (for example, don't call a rental case "original case" or an item "complete" when something is missing). Some were noted while looking at the photos and say so ("the photos show", "it looks like", "no scratches are visible in the photos"): write them as plain facts about the item (say "no visible scratches", not "no scratches are visible in the photos"). Identifying details (catalog or product codes, copyright years, serials, printing notes) are not wear and never go under "Condition:". They can go in the title or the specifics, and a disc's or cartridge's serial can name it under "What's included:"; in the intro, only one a buyer cares about (the region, the edition). Leave the rest out of the description.`);
  }
  if (lookedUp.length) {
    parts.push(`Facts about this item looked up on the web (the site each came from is in brackets; don't mention the sites in the listing):
${lookedUp.map((fact) => `- ${fact}`).join("\n")}`);
  }
  return parts.join("\n\n");
}

// Ed's listing standard for titles and descriptions (Blue Dragon Trading's
// "Titles and descriptions for lots and used items"), as the writing's rules.
export const LISTING_STANDARD = `How to write the listing:

Title (80 characters at most):
- Front-load the words buyers search for: the item's name, then the key qualifier (year, model, platform or lot size), the condition, and anything notably included or missing.
- When there's room, add a common alternate spelling searchers use (such as "18" alongside "Eighteen").

Description, as plain text in this order (no HTML, no Markdown, no emoji):
1. One short intro paragraph with a light collector or enthusiast angle. Not a sales pitch.
2. "What's included:" then a bullet list ("- " bullets, never emoji) with quantities spelled out ("1x", "3x", "Lot of 5"), matching what the details say is there. Markings the item comes with from the factory (a bundle's "Not for individual sale" stickers on its inner cases) are described here, as part of what the item is.
3. "Condition:" then the plain wear level and, one by one, every defect: wear, damage, writing, missing or replaced pieces, store inserts and rental or replacement packaging. Nothing else belongs here: no codes, copyright years, serials or other identifying details, and no factory markings that come with every copy. End it with exactly "See photos for details."
4. "Perfect for:" then one short line on who'd want it (collectors, retro gamers and so on).
5. A closing line inviting questions. Don't mention the photos again.
Put a blank line between sections.

The seller's voice:
- Write as the seller describing the item in hand: state what's true of this copy as plain facts, in sentences like "Standard black-label release (not Greatest Hits)." or "Manual included." (these show the style only; say only what the details here say about this item).
- Never describe the photos instead of the item: no "it looks like", "appears to be", "the photos show", "shown from both sides", "visible in the photos", "pictured" or "photos are of the actual item". The only mention of the photos is the one "See photos for details." that ends "Condition:".
- Leave out whatever the details can't confirm. Don't hedge it and don't say it isn't shown: just don't mention it.

Facts only:
- State only what the details here give you: the prompt, the item specifics, the facts about the item and the facts looked up on the web. Leave out anything you can't find in them rather than guessing, including trivia, history, reputation and contents nobody listed.
- Tested and cleaned: the store tests what can be tested and cleans everything. Say so where the global rules call for it, unless the details say otherwise (untested, for parts or not working, visually graded only, not play-tested): then say what they say instead, and never claim it was tested.
- When nothing says what condition it's in or what's included, say only what the details support.
- Never call an item complete, "CIB" or "complete in case" unless the facts say every piece is there. Otherwise say what's there, worded the way the facts word it (such as "Disc and Case, No Manual"), and list only what's there under "What's included:".
- A store's insert (GameStop, EB Games), a rental case (Blockbuster, Hollywood Video) or a generic replacement case isn't the original packaging: say so plainly under "Condition:" (never as "stickers"), and never call it the original case or artwork.

Tone:
- Friendly and plain. No exclamation-point hype, no superlatives ("classic", "legendary", "must-have", "fantastic opportunity", "don't miss out") and no emoji anywhere, in the title or the description.

These rules win over the global rules wherever the two disagree (emoji, hype, long sales exposition, repeating the photo pointer).`;

// The writing's answer, as structured output (output_config.format) in the
// Messages API: title, description and specifics.
export const LISTING_SCHEMA = {
  type: "object",
  properties: {
    title: { type: "string" },
    description: { type: "string" },
    specifics: {
      type: "array",
      items: {
        type: "object",
        properties: { key: { type: "string" }, value: { type: "string" } },
        required: ["key", "value"],
        additionalProperties: false,
      },
    },
  },
  required: ["title", "description", "specifics"],
  additionalProperties: false,
};

// The answer's JSON from the response's text blocks (structured output puts
// it in one; a stray code fence is tolerated). Throws when there's none.
export function parseListingAnswer(content: { type: string; text?: string }[]): any {
  const texts = content.filter((block) => block.type === "text").map((block) => block.text ?? "");
  for (const text of [...texts.slice().reverse(), texts.join("")]) {
    const trimmed = text.trim().replace(/^```(?:json)?\s*/, "").replace(/\s*```$/, "");
    if (!trimmed.startsWith("{")) {
      continue;
    }
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed;
      }
    } catch {
      // not this one
    }
  }
  throw new Error("No listing in Claude's answer");
}

// Takes emoji out of a written title or description, whatever the global
// rules asked for. ©, ® and ™ count as pictographs in Unicode but stay: they
// belong to product names. An emoji used as a bullet becomes a "- " bullet.
const EMOJI_CHAR = String.raw`(?:(?![©®™])\p{Extended_Pictographic}|[\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}️‍⃣])`;
const HAS_EMOJI = new RegExp(EMOJI_CHAR, "u");
const ALL_EMOJI = new RegExp(EMOJI_CHAR, "gu");
const LEADING_EMOJI = new RegExp(String.raw`^\s*${EMOJI_CHAR}+\s+(?=\S)`, "u");

function stripEmojiLine(line: string, bullets: boolean): string {
  if (!HAS_EMOJI.test(line)) {
    return line;
  }
  const lead = LEADING_EMOJI.exec(line);
  const rest = lead ? line.slice(lead[0].length) : line;
  const cleaned = rest.replace(ALL_EMOJI, "").replace(/[ \t]{2,}/g, " ").trim();
  // An emoji bullet becomes "- "; a heading such as "🎮 What's Included:" gets none.
  return bullets && lead && cleaned && !cleaned.endsWith(":") ? `- ${cleaned}` : cleaned;
}

// bullets: turn a line's leading emoji into a "- " bullet (descriptions; a
// title just loses it).
export function stripEmoji<T extends string | null | undefined>(text: T, bullets = false): T {
  if (typeof text !== "string") {
    return text;
  }
  return text
    .split("\n")
    .map((line) => stripEmojiLine(line, bullets))
    .join("\n") as T;
}

// The system and user prompts for writing an item's title, description and
// specifics. Plain functions (no NestJS or SDK), so they can be unit tested.
export function listingSystemPrompt(listingRules: string): string {
  return `You write eBay listings for a small resale store, in the seller's voice. Follow these global rules: ${listingRules}.

Where the global rules disagree with the listing standard in the request (emoji, hype, sales exposition, mentioning the photos more than once), follow the standard. Never use emoji.

IMPORTANT: You must respond with ONLY valid JSON. No markdown, no code blocks, no explanations. Just the raw JSON object.`;
}

export function listingUserPrompt(
  prompt: string,
  specificsText: string,
  notes?: string | string[] | null,
  lookups?: string | string[] | null,
): string {
  const factsSection = itemFactsSection(itemFacts(notes), lookedUpFacts(lookups));
  return `Write an eBay listing for this item from these details:
- Prompt: ${prompt}
- Item specifics: ${specificsText}
${factsSection ? `\n${factsSection}\n` : ""}
${LISTING_STANDARD}

Item specifics:
- Fill in a missing specific only when the details above state it; otherwise leave its value empty.
- Correct a specific only when the details above contradict it.
- Return them as an array of { "key": "Some Key", "value": "Some Value" } pairs; no key is a number or an object.

Return a JSON object with:
{
  "title": "The title",
  "description": "The description",
  "specifics": [
    { "key": "Brand", "value": "Texas Instruments" },
    { "key": "Model", "value": "TI-84 Plus Silver Edition" }
  ]
}`;
}
