// What identifying an item from its photos read but couldn't place in a field
// (an item's identifyNotes, one note per line) is about this particular copy:
// a rental case, stickers, wear, what's included. The title and description
// writing gets those as facts. Notes about the identifying itself (a barcode
// that didn't check out, a category or field left blank) stay out of it.

const PROCESS_NOTE_PATTERNS: RegExp[] = [
  // Locotoko's own remarks on Claude's answer (see parseIdentification).
  /left blank/i,
  /doesn't check out|does not check out/i,
  /isn't one of Locotoko's/i,
  // Remarks on the reading itself rather than the item.
  /\b(unreadable|illegible|not legible|couldn't (be )?read|could not (be )?read|can't read|cannot read)\b/i,
  /\b(barcode|upc|ean|isbn)\b.*\b(not|no)\b.*\b(valid|found|visible|legible|readable)\b/i,
];

export function isProcessNote(note: string): boolean {
  return PROCESS_NOTE_PATTERNS.some((pattern) => pattern.test(note));
}

// The notes worth telling the writing about, from either a list or the saved
// newline-separated text.
export function itemFacts(notes: string | string[] | null | undefined): string[] {
  const lines = Array.isArray(notes) ? notes : typeof notes === "string" ? notes.split("\n") : [];
  const seen = new Set<string>();
  const facts: string[] = [];
  for (const raw of lines) {
    const line = typeof raw === "string" ? raw.trim() : "";
    if (!line || isProcessNote(line) || seen.has(line.toLowerCase())) {
      continue;
    }
    seen.add(line.toLowerCase());
    facts.push(line.slice(0, 500));
  }
  return facts.slice(0, 50);
}

// The part of the writing request that carries the facts, or nothing.
export function itemFactsSection(facts: string[]): string {
  if (!facts.length) {
    return "";
  }
  return `Facts about this particular item, read from its photos:
${facts.map((fact) => `- ${fact}`).join("\n")}

Use these facts: the title and description must reflect them wherever a buyer would care (a rental copy, stickers or labels, writing, wear or damage, what's included or missing), and must not claim anything they contradict (for example, don't call a rental case "original case" or an item "complete" when something is missing).`;
}

// The system and user prompts for writing an item's title, description and
// specifics. Plain functions (no NestJS or SDK), so they can be unit tested.
export function listingSystemPrompt(listingRules: string): string {
  return `You are an expert eBay listing generator. Follow these global rules: ${listingRules}.

IMPORTANT: You must respond with ONLY valid JSON. No markdown, no code blocks, no explanations. Just the raw JSON object.`;
}

export function listingUserPrompt(prompt: string, specificsText: string, notes?: string | string[] | null): string {
  const factsSection = itemFactsSection(itemFacts(notes));
  return `Generate an eBay listing based on the following details:
        - Prompt: ${prompt}
        - Existing Specifics: ${specificsText}
${factsSection ? `\n${factsSection}\n` : ""}
        For the description, ensure that:
        - Use bulleted lists (with emojis instead of other symbols).
        - Use newlines after every bullet.

        For the specifics, ensure that:
        - All specifics are fully filled in (do NOT leave anything undefined).
        - If a specific is missing, infer a reasonable default value.
        - Correct any incorrect specifics (e.g., "Model" should match the correct calculator model).
        - Maintain an array structure where each specific has a { "key": "Some Key", "value": "Some Value" } pair.
        - Ensure that no key is a number or an object.

        Return a JSON object with:
        {
          "title": "Generated Title",
          "description": "Generated Description",
          "specifics": [
            { "key": "Brand", "value": "Texas Instruments" },
            { "key": "Model", "value": "TI-84 Plus Silver Edition" }
          ]
        }`;
}
