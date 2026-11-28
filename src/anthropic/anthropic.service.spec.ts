// NestJS ships as ES modules Jest can't load here; the service only needs
// its decorator and the ConfigService type.
jest.mock("@nestjs/common", () => ({ Injectable: () => () => undefined }));
jest.mock("@nestjs/config", () => ({ ConfigService: class {} }));

import { AnthropicService } from "./anthropic.service";
import { LISTING_SCHEMA, parseListingAnswer } from "./listing-prompt";

// Writing the title and description with structured output, so it works on
// Sonnet 5.5 and Haiku 4.5 alike. Hand-written answers in the Messages API's
// documented shape; nothing here calls Claude.

const listing = {
  title: "The Velvet Tides Midnight Harbor LP 1976 Vinyl",
  description: "A 1976 pressing of Midnight Harbor.\n\nWhat's included:\n- 1x LP",
  specifics: [{ key: "Speed", value: "33 RPM" }],
};

function message(content: unknown[], stopReason = "end_turn") {
  return {
    id: "msg_write",
    type: "message",
    role: "assistant",
    model: "claude-sonnet-5-5",
    content,
    stop_reason: stopReason,
    stop_sequence: null,
    usage: { input_tokens: 900, output_tokens: 200 },
  };
}

function setup(answer: unknown, model = "claude-sonnet-5-5") {
  const settings: Record<string, string> = { ANTHROPIC_API_KEY: "test-key", CLAUDE_MODEL: model };
  const service = new AnthropicService({ get: (key: string) => settings[key] } as any);
  const create = jest.fn(async () => answer);
  (service as any).anthropic = { messages: { create } };
  return { service, create };
}

describe("writing the listing with structured output", () => {
  beforeEach(() => {
    jest.spyOn(console, "log").mockImplementation(() => undefined);
    jest.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  it("asks for the answer format on the configured model, without forcing a tool", async () => {
    const { service, create } = setup(message([{ type: "text", text: JSON.stringify(listing) }]));
    await service.generateListing("Midnight Harbor LP", [{ key: "Artist", value: "The Velvet Tides" }]);
    const [request] = (create.mock.calls[0] as any[]);
    expect(request.model).toBe("claude-sonnet-5-5");
    expect(request.output_config).toEqual({ format: { type: "json_schema", schema: LISTING_SCHEMA } });
    expect(request.tool_choice).toBeUndefined();
    expect(request.tools).toBeUndefined();
    expect(request.max_tokens).toBe(16000);
  });

  it("works the same on Haiku 4.5", async () => {
    const { service, create } = setup(message([{ type: "text", text: JSON.stringify(listing) }]), "claude-haiku-4-5");
    const result = await service.generateListing("Midnight Harbor LP", []);
    expect((create.mock.calls[0] as any[])[0].model).toBe("claude-haiku-4-5");
    expect(result.title).toBe(listing.title);
  });

  it("reads the answer after thinking, and merges the specifics as before", async () => {
    const { service } = setup(
      message([
        { type: "thinking", thinking: "", signature: "c2ln" },
        { type: "text", text: JSON.stringify(listing) },
      ]),
    );
    const result = await service.generateListing("Midnight Harbor LP", [{ key: "Artist", value: "The Velvet Tides" }]);
    expect(result.title).toBe(listing.title);
    expect(result.description).toBe(listing.description);
    expect(result.specifics).toEqual([
      { key: "Artist", value: "The Velvet Tides" },
      { key: "Speed", value: "33 RPM" },
    ]);
  });

  it("returns no emoji in the title or description, whatever the global rules asked for", async () => {
    const withEmoji = {
      ...listing,
      title: "🎵 Midnight Harbor LP 1976",
      description: "A 1976 pressing.\n\nWhat's included:\n💿 1x LP\n📄 1x lyric insert",
    };
    const { service, create } = setup(message([{ type: "text", text: JSON.stringify(withEmoji) }]));
    (service as any).listingRules = "Use emojis in place of bullet point dashes.";
    const result = await service.generateListing("Midnight Harbor LP", []);
    expect(result.title).toBe("Midnight Harbor LP 1976");
    expect(result.description).toBe("A 1976 pressing.\n\nWhat's included:\n- 1x LP\n- 1x lyric insert");
    expect((create.mock.calls[0] as any[])[0].system).toContain("Never use emoji.");
  });

  it("fails plainly when Claude declines or is cut off", async () => {
    await expect(setup(message([], "refusal")).service.generateListing("x", [])).rejects.toThrow(
      "Claude declined to write the listing",
    );
    await expect(
      setup(message([{ type: "text", text: '{"title": "Mid' }], "max_tokens")).service.generateListing("x", []),
    ).rejects.toThrow("cut off");
  });

  it("fails plainly when there's no listing in the answer", async () => {
    await expect(setup(message([{ type: "text", text: "Sorry." }])).service.generateListing("x", [])).rejects.toThrow(
      "Failed to parse Claude response",
    );
  });

  it("closes every object in the answer format", () => {
    expect(LISTING_SCHEMA.additionalProperties).toBe(false);
    expect(LISTING_SCHEMA.properties.specifics.items.additionalProperties).toBe(false);
    expect(LISTING_SCHEMA.required).toEqual(["title", "description", "specifics"]);
  });

  it("tolerates a stray code fence and picks the JSON block", () => {
    expect(parseListingAnswer([{ type: "text", text: "```json\n" + JSON.stringify(listing) + "\n```" }])).toEqual(listing);
    expect(
      parseListingAnswer([
        { type: "text", text: "Here it is." },
        { type: "text", text: JSON.stringify(listing) },
      ]),
    ).toEqual(listing);
    expect(() => parseListingAnswer([])).toThrow("No listing");
  });
});
