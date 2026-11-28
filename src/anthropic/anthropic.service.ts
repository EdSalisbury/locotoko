import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import Anthropic from "@anthropic-ai/sdk";
import { normalizeSpecificValue } from "./specifics-normalizer";
import { LISTING_SCHEMA, listingSystemPrompt, listingUserPrompt, parseListingAnswer, stripEmoji } from "./listing-prompt";

@Injectable()
export class AnthropicService {
    private anthropic: Anthropic;
    private listingRules: string;
    private claudeModel: string;

    constructor(private readonly configService: ConfigService) {
        this.anthropic = new Anthropic({
            apiKey: this.configService.get<string>("ANTHROPIC_API_KEY"),
        });

        this.claudeModel = this.configService.get<string>("CLAUDE_MODEL") || "claude-3-5-haiku-20241022";
        this.listingRules = this.configService.get<string>("LISTING_RULES") || "";

        console.log(`✅ AnthropicService initialized with model: ${this.claudeModel}`);
    }

    // A raw Messages API call on Locotoko's model (identifying drafts from
    // photos builds its own conversation).
    createMessage(params: Omit<Anthropic.MessageCreateParamsNonStreaming, "model">): Promise<Anthropic.Message> {
        return this.anthropic.messages.create({ model: this.claudeModel, ...params });
    }

    // notes: what identifying read from the item's photos (identifyNotes);
    // only the ones about the item itself are passed on as facts. lookups:
    // the facts a web search confirmed (identifyLookups).
    async generateListing(
        prompt: string,
        existingSpecifics: { key: string; value: string }[],
        notes?: string | string[] | null,
        lookups?: string | string[] | null,
    ) {
        // 🔥 Ensure existingSpecifics is always an array
        if (!Array.isArray(existingSpecifics)) {
            existingSpecifics = [];
        }

        // 🔥 Normalize specifics, ensuring no empty keys or undefined values
        existingSpecifics = existingSpecifics
            .filter(s => s.key && typeof s.key === "string") // Remove empty entries
            .map(s => {
                const trimmedKey = s.key.trim();
                return {
                    key: trimmedKey, // Trim whitespace
                    value: normalizeSpecificValue(trimmedKey, s.value), // Default empty values safely
                };
            });

        // 🔥 Convert array to an object for easier handling
        const existingSpecificsObj = existingSpecifics.reduce((acc, item) => {
            acc[item.key] = item.value;
            return acc;
        }, {} as Record<string, string>);

        // 🔥 Format specifics as a readable string for Claude
        const specificsText = Object.entries(existingSpecificsObj)
            .map(([key, value]) => `${key}: ${value}`)
            .join(", ");

        console.log("🟢 Sending to Claude:", { prompt, specificsText });

        // 🔥 Claude System & User Prompts
        const systemPrompt = listingSystemPrompt(this.listingRules);
        const userPrompt = listingUserPrompt(prompt, specificsText, notes, lookups);

        // The answer comes back as structured output in LISTING_SCHEMA's
        // shape. The SDK this uses predates output_config; the API takes it
        // as is. max_tokens leaves room for adaptive thinking (on by default
        // on Sonnet 5.5).
        const response = await this.anthropic.messages.create({
            model: this.claudeModel,
            max_tokens: 16000,
            system: systemPrompt,
            messages: [
                { role: "user", content: userPrompt },
            ],
            output_config: { format: { type: "json_schema", schema: LISTING_SCHEMA } },
        } as any) as Anthropic.Message;

        const stop = response.stop_reason as string;
        if (stop === "refusal") {
            throw new Error("Claude declined to write the listing");
        }
        if (stop === "max_tokens") {
            throw new Error("Claude's listing was cut off before it finished");
        }

        try {
            const result = parseListingAnswer(response.content);
            // No emoji in a title or description, whatever the global rules say.
            result.title = stripEmoji(result.title);
            result.description = stripEmoji(result.description, true);

            console.log("🟢 Claude Response:", result);

            // 🔥 Ensure the response contains valid specifics
            if (!result.specifics || !Array.isArray(result.specifics)) {
                console.error("❌ Invalid specifics format received:", result.specifics);
                result.specifics = [];
            }

            // 🔥 Merge Claude-generated specifics with existing ones
            const mergedSpecifics = {
                ...existingSpecificsObj, ...Object.fromEntries(
                    result.specifics.map(s => {
                        const key = String(s.key).trim();
                        return [key, normalizeSpecificValue(key, s.value)];
                    })
                )
            };

            // 🔥 Convert merged specifics back into an array format
            result.specifics = Object.entries(mergedSpecifics).map(([key, value]) => {
                const trimmedKey = String(key).trim();
                return {
                    key: trimmedKey,
                    value: normalizeSpecificValue(trimmedKey, value),
                };
            });

            console.log("🟢 Final specifics sent to frontend:", result.specifics);

            return result;
        } catch (error) {
            const textContent = response.content.find(block => block.type === "text");
            const responseText = textContent?.type === "text" ? textContent.text : "unknown";
            console.error("❌ Failed to parse Claude response:", responseText);
            throw new Error("Failed to parse Claude response");
        }
    }

}
