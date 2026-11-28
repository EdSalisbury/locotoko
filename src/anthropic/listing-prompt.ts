// What identifying an item from its photos read but couldn't place in a field
// (an item's identifyNotes, one note per line) is about this particular copy:
// a rental case, stickers, wear, what's included. The title and description
// writing gets those as facts. Notes about the identifying itself (a barcode
// that didn't check out, a category or field left blank, a lookup that
// didn't help) stay out of it.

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
// newline-separated text.
export function itemFacts(notes: string | string[] | null | undefined): string[] {
  return noteLines(notes).filter((line) => !isProcessNote(line));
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
    parts.push(`Facts about this particular item, read from its photos:
${facts.map((fact) => `- ${fact}`).join("\n")}

Use these facts: the title and description must reflect them wherever a buyer would care (a rental copy, stickers or labels, writing, wear or damage, what's included or missing), and must not claim anything they contradict (for example, don't call a rental case "original case" or an item "complete" when something is missing).`);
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
2. "What's included:" then a bullet list ("- " bullets) with quantities spelled out ("1x", "3x", "Lot of 5"), matching what the details say is there.
3. "Condition:" then the plain wear level, with every defect or notable mark called out (rental stickers, names written on covers, damage), and a pointer to the photos.
4. "Perfect for:" then one short line on who'd want it (collectors, retro gamers and so on).
5. A closing line inviting questions and pointing to the photos.
Put a blank line between sections.

Facts only:
- State only what the details here give you: the prompt, the item specifics, the facts read from the photos and the facts looked up on the web. Leave out anything you can't find in them rather than guessing, including trivia, history, reputation, "tested" or "working" claims and contents nobody listed.
- When nothing says what condition it's in or what's included, say only what the details support and point to the photos.
- Never call an item complete, "CIB" or "complete in case" unless the facts say every piece was seen in the photos. Otherwise say what's there, worded the way the facts word it (such as "Disc and Case, No Manual"), and list only what's there under "What's included:".
- A store's insert (GameStop, EB Games), a rental case (Blockbuster, Hollywood Video) or a generic replacement case isn't the original packaging: say so plainly under "Condition:" (never as "stickers"), and never call it the original case or artwork.

Tone:
- Friendly and plain. No exclamation-point hype, no superlatives ("classic", "legendary", "must-have", "fantastic opportunity", "don't miss out") and no emoji anywhere.`;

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

// The system and user prompts for writing an item's title, description and
// specifics. Plain functions (no NestJS or SDK), so they can be unit tested.
export function listingSystemPrompt(listingRules: string): string {
  return `You write eBay listings for a small resale store. Follow these global rules: ${listingRules}.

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
