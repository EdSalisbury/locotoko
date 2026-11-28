import { IdentifyService } from "./identify.service";
import { collectSearchResults, emptySearchOutcome, lookupNote, parseLookups, siteOf } from "./identify";
import { claudeLp, demoCategories, demoTemplates, recordsAspects, recordsConditions } from "./__fixtures__/demo-shop";
import { claudeLpSearched } from "./__fixtures__/claude-search";
import { buildCategoryChoices } from "./identify";

const choices = buildCategoryChoices(demoCategories, demoTemplates, []);
const details = {
  conditions: async () => recordsConditions,
  aspects: async () => recordsAspects,
};

function claudeWith(answers: any[]) {
  const queue = [...answers];
  return {
    createMessage: jest.fn(async () => {
      const answer = queue.shift();
      if (answer instanceof Error) throw answer;
      if (!answer) throw new Error("no more recorded answers");
      return answer;
    }),
  };
}

describe("looking the item up on the web while identifying", () => {
  it("offers Claude the web search tool, a few searches at most", async () => {
    const claude = claudeWith([claudeLp.chooseCategory, claudeLpSearched.searchAndSubmit]);
    await new IdentifyService(claude as any).identify(["photo"], choices, details);
    const request = (claude.createMessage.mock.calls[0] as any[])[0];
    expect(request.tools).toContainEqual({ type: "web_search_20250305", name: "web_search", max_uses: 3 });
    expect(request.system).toContain("web_search");
    expect(request.system).toContain("Never fill anything from memory or a guess");
  });

  it("keeps facts from pages the search returned, with their site, and drops the rest", async () => {
    const claude = claudeWith([claudeLp.chooseCategory, claudeLpSearched.searchAndSubmit]);
    const { identification } = await new IdentifyService(claude as any).identify(["photo"], choices, details);
    expect(identification.lookedUp).toEqual([
      { fact: "Released in 1976", site: "discogs.com" },
      { fact: "Released on Harbor Records", site: "discogs.com" },
    ]);
    // Confirmed specifics fill their fields as before.
    expect(identification.specifics).toContainEqual({ key: "Release Year", value: "1976" });
    expect(identification.notes.join(" ")).not.toContain("Web lookup");
    // The search's turn goes back to Claude as is, server blocks included.
  });

  it("carries on when the search fails, says so, and keeps nothing it claimed", async () => {
    const claude = claudeWith([claudeLp.chooseCategory, claudeLpSearched.searchFailedAndSubmit]);
    const { identification } = await new IdentifyService(claude as any).identify(["photo"], choices, details);
    expect(identification.lookedUp).toEqual([]);
    expect(identification.notes).toContain("Web lookup didn't help: the search failed (unavailable).");
    // Everything else is identified as without a search.
    expect(identification.categoryId).toBe(176985);
    expect(identification.conditionId).toBe(3000);
    expect(identification.upc).toBe("036000291452");
  });

  it("says so when the search found nothing", async () => {
    const claude = claudeWith([claudeLp.chooseCategory, claudeLpSearched.searchEmptyAndSubmit]);
    const { identification } = await new IdentifyService(claude as any).identify(["photo"], choices, details);
    expect(identification.lookedUp).toEqual([]);
    expect(identification.notes).toContain("Web lookup didn't help: the search found nothing.");
    expect(identification.categoryId).toBe(176985);
  });

  it("sends a paused search turn back so Claude can finish", async () => {
    const claude = claudeWith([claudeLp.chooseCategory, claudeLpSearched.pausedSearch, claudeLpSearched.afterPause]);
    const { identification } = await new IdentifyService(claude as any).identify(["photo"], choices, details);
    expect(claude.createMessage).toHaveBeenCalledTimes(3);
    const third = (claude.createMessage.mock.calls[2] as any[])[0];
    const last = third.messages.at(-1);
    expect(last.role).toBe("assistant");
    expect(last.content.map((block) => block.type)).toEqual(["server_tool_use", "web_search_tool_result"]);
    expect(identification.lookedUp).toEqual([{ fact: "Released in 1976", site: "en.wikipedia.org" }]);
  });

  it("identifies without search when the API won't take the tool", async () => {
    const refused = Object.assign(new Error("400 web_search is not enabled for this organization"), { status: 400 });
    const claude = claudeWith([refused, claudeLp.chooseCategory, claudeLp.submitItem]);
    const { identification } = await new IdentifyService(claude as any).identify(["photo"], choices, details);
    const retry = (claude.createMessage.mock.calls[1] as any[])[0];
    expect(retry.tools.map((tool) => tool.name)).toEqual(["choose_category", "submit_item"]);
    expect(identification.categoryId).toBe(176985);
    expect(identification.notes[identification.notes.length - 1]).toMatch(/^Web lookup didn't help: web search wasn't available/);
  });

  it("doesn't retry other failures", async () => {
    const claude = claudeWith([new Error("overloaded")]);
    await expect(new IdentifyService(claude as any).identify(["photo"], choices, details)).rejects.toThrow("overloaded");
    expect(claude.createMessage).toHaveBeenCalledTimes(1);
  });
});

describe("reading the search results", () => {
  it("collects result addresses and errors from the documented blocks", () => {
    const outcome = emptySearchOutcome();
    collectSearchResults(claudeLpSearched.searchAndSubmit.content, outcome);
    collectSearchResults(claudeLpSearched.searchFailedAndSubmit.content, outcome);
    expect(outcome.searches).toBe(2);
    expect(outcome.resultUrls).toHaveLength(2);
    expect(outcome.errors).toEqual(["unavailable"]);
  });

  it("names sites plainly", () => {
    expect(siteOf("https://www.discogs.com/release/1")).toBe("discogs.com");
    expect(siteOf("en.wikipedia.org")).toBe("en.wikipedia.org");
    expect(siteOf("")).toBeNull();
  });

  it("drops facts with no source, an unknown site or a duplicate", () => {
    const outcome = { searches: 1, resultUrls: ["https://www.discogs.com/x"], errors: [] };
    expect(
      parseLookups(
        [
          { fact: "Released in 1976", source: "https://discogs.com/y" },
          { fact: "released in 1976", source: "https://discogs.com/z" },
          { fact: "Made in Canada" },
          { fact: "Gold record", source: "https://example.com" },
          "not an object",
        ],
        outcome,
      ),
    ).toEqual([{ fact: "Released in 1976", site: "discogs.com" }]);
  });

  it("says why a lookup didn't help, and nothing when it did", () => {
    expect(lookupNote(emptySearchOutcome(), [])).toBe("Web lookup didn't help: no search was made.");
    expect(lookupNote({ searches: 1, resultUrls: ["https://a.com"], errors: [] }, [])).toBe(
      "Web lookup didn't help: nothing in the results could be confirmed.",
    );
    expect(lookupNote(emptySearchOutcome(), [{ fact: "x", site: "a.com" }])).toBeNull();
  });
});
