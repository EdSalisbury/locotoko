// Claude's answers for the demo shop's first LP when it looks the record up
// on the web, written by hand in the Messages API's response format for the
// server-side web search tool: a server_tool_use block (the search Claude
// made), a web_search_tool_result block (what Anthropic's search returned,
// or a web_search_tool_result_error), then Claude's answer as structured
// output (the item's JSON in a text block, stop_reason end_turn). Nothing
// here calls Claude or the web.

const submitInput = {
  item: "The Velvet Tides - Midnight Harbor, 12-inch vinyl LP, 1976 original pressing",
  categoryId: 176985,
  conditionId: 3000,
  cardConditionId: null,
  specifics: [
    { key: "Artist", value: "The Velvet Tides" },
    { key: "Release Title", value: "Midnight Harbor" },
    { key: "Release Year", value: "1976" },
    { key: "Record Label", value: "Harbor Records" },
  ],
  upc: "036000291452",
  unplaced: ["Catalog number VT-1976 on the spine"],
  packed: { lengthInches: 15, widthInches: 15, heightInches: 3, pounds: 1, ounces: 8 },
};

const search = (id: string, query: string) => ({
  type: "server_tool_use",
  id,
  name: "web_search",
  input: { query },
});

const results = (toolUseId: string) => ({
  type: "web_search_tool_result",
  tool_use_id: toolUseId,
  content: [
    {
      type: "web_search_result",
      url: "https://www.discogs.com/release/1234567-The-Velvet-Tides-Midnight-Harbor",
      title: "The Velvet Tides - Midnight Harbor | Releases | Discogs",
      encrypted_content: "EqgfCioIARgBIiQ3YTAwMjY1Mi1mZjM5LTQ1NGUtODgxNC1kNjNjNTk1ZWI3Y2MSDGNvbnRlbnQtdHlwZQ==",
      page_age: "March 3, 2019",
    },
    {
      type: "web_search_result",
      url: "https://en.wikipedia.org/wiki/The_Velvet_Tides",
      title: "The Velvet Tides - Wikipedia",
      encrypted_content: "EqgfCioIARgBIiQ3YTAwMjY1Mi1mZjM5LTQ1NGUtODgxNC1kNjNjNTk1ZWI3Y2MSDGV4YW1wbGUtcGFnZQ==",
      page_age: null,
    },
  ],
});

const message = (id: string, content: unknown[], stopReason: string) => ({
  id,
  type: "message",
  role: "assistant",
  model: "claude-haiku-4-5-20251001",
  content,
  stop_reason: stopReason,
  stop_sequence: null,
  usage: { input_tokens: 5210, output_tokens: 310, server_tool_use: { web_search_requests: 1 } },
});

// The item as structured output: its JSON in a text block.
const submit = (_id: string, lookedUp: unknown[]) => ({
  type: "text",
  text: JSON.stringify({ ...submitInput, lookedUp }),
});

export const claudeLpSearched = {
  // One search with results, then the item: two facts from a page the search
  // returned, and one claimed from a site it never returned (dropped).
  searchAndSubmit: message(
    "msg_demo_lp_search_1",
    [
      search("srvtoolu_demo_1", "The Velvet Tides Midnight Harbor LP 1976"),
      results("srvtoolu_demo_1"),
      { type: "text", text: "Discogs lists the 1976 pressing on Harbor Records." },
      submit("toolu_demo_lp_s1", [
        { fact: "Released in 1976", source: "https://www.discogs.com/release/1234567-The-Velvet-Tides-Midnight-Harbor" },
        { fact: "Released on Harbor Records", source: "discogs.com" },
        { fact: "Reached number 12 on the charts", source: "https://www.example-charts.com/velvet-tides" },
      ]),
    ],
    "end_turn",
  ),

  // The search failed; Claude still submits (and claims a fact anyway, which
  // has no result behind it and is dropped).
  searchFailedAndSubmit: message(
    "msg_demo_lp_search_2",
    [
      search("srvtoolu_demo_2", "The Velvet Tides Midnight Harbor LP 1976"),
      {
        type: "web_search_tool_result",
        tool_use_id: "srvtoolu_demo_2",
        content: { type: "web_search_tool_result_error", error_code: "unavailable" },
      },
      submit("toolu_demo_lp_s2", [{ fact: "Released in 1976", source: "https://www.discogs.com/release/1234567" }]),
    ],
    "end_turn",
  ),

  // A search with no results.
  searchEmptyAndSubmit: message(
    "msg_demo_lp_search_3",
    [
      search("srvtoolu_demo_3", "The Velvet Tides Midnight Harbor LP 1976"),
      { type: "web_search_tool_result", tool_use_id: "srvtoolu_demo_3", content: [] },
      submit("toolu_demo_lp_s3", []),
    ],
    "end_turn",
  ),

  // A long search turn paused by the API, then carried on.
  pausedSearch: message(
    "msg_demo_lp_search_4",
    [search("srvtoolu_demo_4", "The Velvet Tides Midnight Harbor LP 1976"), results("srvtoolu_demo_4")],
    "pause_turn",
  ),
  afterPause: message(
    "msg_demo_lp_search_5",
    [submit("toolu_demo_lp_s5", [{ fact: "Released in 1976", source: "https://en.wikipedia.org/wiki/The_Velvet_Tides" }])],
    "end_turn",
  ),
};
