import { DraftInputError, DraftNotFoundError, DraftService } from "./draft.service";
import { IdentifyService } from "./identify.service";
import {
  claudeLp,
  demoCategories,
  demoOwners,
  demoPhoto,
  demoTemplates,
  itemAnswer,
  recordsAspects,
  recordsConditions,
} from "./__fixtures__/demo-shop";
import { shippingPriceFor } from "./identify";
import { draftAnswer } from "./draft-answer";
import { claudeLpSearched } from "./__fixtures__/claude-search";

// A small in-memory stand-in for the parts of Prisma the drafts use, holding
// the demo shop. Nothing here touches a database, eBay or Claude.
function fakePrisma(owners = demoOwners, templates = demoTemplates) {
  const items: any[] = [];
  const categories = new Map(demoCategories.map((category) => [category.id, { ...category }]));
  let next = 1;
  const pick = (row: any, select?: Record<string, boolean>) => {
    if (!row || !select) return row ? { ...row } : row;
    return Object.fromEntries(Object.keys(select).map((key) => [key, row[key]]));
  };
  const matches = (row: any, where: any = {}) => Object.entries(where).every(([key, value]) => row[key] === value);
  const newest = (rows: any[], orderBy: any) =>
    orderBy?.createdAt === "desc" ? [...rows].sort((a, b) => b.createdAt - a.createdAt) : rows;
  return {
    items,
    categories,
    item: {
      create: async ({ data, select }) => {
        const row = { id: `draft-${next++}`, createdAt: new Date(Date.now() + next), description: null, upc: null, identifyNotes: null, identifyError: null, ...data };
        items.push(row);
        return pick(row, select);
      },
      findUnique: async ({ where, select }) => pick(items.find((row) => row.id === where.id), select),
      findFirst: async ({ where, orderBy, select }) => pick(newest(items.filter((row) => matches(row, where)), orderBy)[0], select),
      findMany: async ({ where, select }) => items.filter((row) => matches(row, where)).map((row) => pick(row, select)),
      update: async ({ where, data, select }) => {
        const row = items.find((candidate) => candidate.id === where.id);
        if (!row) throw new Error("no such item");
        Object.assign(row, data);
        return pick(row, select);
      },
      groupBy: async () => {
        const counts = new Map<number, number>();
        for (const row of items) counts.set(row.ebayCategoryId, (counts.get(row.ebayCategoryId) ?? 0) + 1);
        return [...counts.entries()].map(([ebayCategoryId, count]) => ({ ebayCategoryId, _count: { _all: count } }));
      },
    },
    owner: {
      findFirst: async ({ where }: any = {}) => owners.find((owner) => !where || owner.name === where.name) ?? null,
    },
    ebayCategory: {
      upsert: async ({ where, create }) => {
        if (!categories.has(where.id)) categories.set(where.id, create);
        return categories.get(where.id);
      },
    },
    template: { findMany: async () => templates },
  };
}

function setup(options: { claude?: any[]; generate?: () => Promise<any>; owners?: any[]; templates?: any[] } = {}) {
  const prisma = fakePrisma(options.owners, options.templates);
  const claudeAnswers = [...(options.claude ?? [claudeLp.chooseCategory, claudeLp.submitItem])];
  const anthropic = {
    createMessage: jest.fn(async () => {
      const answer = claudeAnswers.shift();
      if (!answer) throw new Error("no more recorded answers");
      return answer;
    }),
    generateListing: jest.fn(options.generate ?? (async () => claudeLp.generateListing)),
  };
  const categoryService = { getCategories: async () => demoCategories };
  const conditions = { getConditions: jest.fn(async () => JSON.stringify(recordsConditions)) };
  const specifics = { getSpecifics: jest.fn(async () => JSON.stringify(recordsAspects)) };
  const service = new DraftService(
    prisma as any,
    anthropic as any,
    new IdentifyService(anthropic as any),
    categoryService as any,
    conditions as any,
    specifics as any,
  );
  return { service, prisma, anthropic };
}

const lpPhotos = () => [
  { buffer: demoPhoto("demo-item-01_01.jpg"), originalname: "IMG_0001.jpg" },
  { buffer: demoPhoto("demo-item-01_02.jpg"), originalname: "IMG_0002.jpg" },
];

describe("drafts from photos", () => {
  it("makes the draft at once with its photos, then fills it in from Claude's answers", async () => {
    // Records has several templates (as Video Games had Atari 2600 Game Lot):
    // none of them may be applied.
    const recordLot = {
      id: "demo-tpl-lp-lot",
      name: "Record Lot",
      ebayCategoryId: 176985,
      title: "Lot of Records",
      location: "Bin L",
      shippingType: 4,
      shipWeightPounds: 9,
      shipWeightOunces: 0,
      shipSizeWidthInches: 20,
      shipSizeHeightInches: 20,
      shipSizeDepthInches: 14,
      specifics: JSON.stringify([{ key: "Format", value: "Record" }, { key: "Speed", value: "Mixed" }]),
    };
    const { service, prisma, anthropic } = setup({ templates: [recordLot, ...demoTemplates] });

    const draft = await service.createDraft("riley", lpPhotos(), "L-1042");
    expect(draft.identifyStatus).toBe("identifying");
    const stored = prisma.items[0];
    expect(stored.images).toHaveLength(2);
    expect(stored.images[0]).toMatch(/^data:image\/jpeg;base64,/);
    expect(stored.lucidaItemNumber).toBe("L-1042");
    expect(stored.ownerId).toBe("demo-owner-house"); // no "The Hoard" in the demo shop: the first owner
    expect(stored.price).toBe("0.00");
    expect(stored.acquisitionId).toBeUndefined();

    await service.idle();

    const item = prisma.items[0];
    expect(item.identifyStatus).toBe("ready");
    expect(item.identifyError).toBeNull();
    expect(item.ebayCategoryId).toBe(176985);
    expect(item.ebayConditionId).toBe(3000);
    expect(item.upc).toBe("036000291452");
    expect(item.title).toBe(claudeLp.generateListing.title);
    expect(item.description).toBe(claudeLp.generateListing.description);
    // No template and nothing from one: Template and Location blank.
    expect(item.templateId ?? null).toBeNull();
    expect(item.location ?? "").toBe("");
    // Shipping from Claude's packed estimate, always Calculated.
    expect(item.shippingType).toBe(99);
    expect(item.shipSizeDepthInches).toBe(15);
    expect(item.shipSizeWidthInches).toBe(15);
    expect(item.shipSizeHeightInches).toBe(3);
    expect(item.shipWeightPounds).toBe(1);
    expect(item.shipWeightOunces).toBe(8);
    expect(item.shippingPrice).toBe(shippingPriceFor(99, 1, { width: 15, height: 3, length: 15 }).toFixed(2));
    // Specifics: the category's own (required first), filled with what Claude
    // read; no template defaults, and the title generator's aren't taken.
    const specifics = JSON.parse(item.specifics);
    const value = (key: string) => specifics.find((entry) => entry.key === key)?.value;
    expect(specifics.slice(0, 2).map((entry) => entry.key)).toEqual(["Artist", "Release Title"]);
    expect(value("Artist")).toBe("The Velvet Tides");
    expect(value("Release Title")).toBe("Midnight Harbor");
    expect(value("Release Year")).toBe("1976");
    expect(value("Genre")).toBe("Rock");
    expect(value("Speed") ?? "").toBe("");
    expect(value("Record Size") ?? "").toBe("");
    expect(item.identifyNotes.split("\n")).toEqual([
      "Catalog number VT-1976 on the spine",
      "Small seam split at the top of the sleeve",
      "Pressing Plant: Harbor Sound",
      // These recorded answers make no web search.
      "Web lookup didn't help: no search was made.",
    ]);
    expect(item.identifyLookups).toBeNull();
    // Never a price.
    expect(item.price).toBe("0.00");

    // The title and description writing gets what was read but not placed.
    const [, , notes, lookups] = anthropic.generateListing.mock.calls[0] as any[];
    expect(notes).toEqual([
      "Catalog number VT-1976 on the spine",
      "Small seam split at the top of the sleeve",
      "Pressing Plant: Harbor Sound",
    ]);
    expect(lookups).toEqual([]);

    // One conversation: both turns carry the photos, sent once each as images.
    expect(anthropic.createMessage).toHaveBeenCalledTimes(2);
    const firstCall = (anthropic.createMessage.mock.calls[0] as any[])[0];
    const images = firstCall.messages[0].content.filter((block) => block.type === "image");
    expect(images).toHaveLength(2);
    const prompt = firstCall.messages[0].content.at(-1).text;
    expect(prompt).toContain("176985: Music > Records");
    expect(prompt).not.toContain("Record Lot");
    // Claude isn't asked for a template.
    // The answer comes back as structured output, never as a forced tool
    // call (Sonnet 5.5 refuses tool_choice "any" and "tool").
    expect(firstCall.tool_choice).toBeUndefined();
    expect(firstCall.tools.map((tool) => tool.name)).not.toContain("submit_item");
    const schema = firstCall.output_config.format.schema;
    expect(firstCall.output_config.format.type).toBe("json_schema");
    expect(schema.properties.templateName).toBeUndefined();
    expect(schema.required).toContain("packed");
  });

  it("saves what a web search confirmed and hands it to the writing", async () => {
    const { service, prisma, anthropic } = setup({
      claude: [claudeLp.chooseCategory, claudeLpSearched.searchAndSubmit],
    });
    await service.createDraft("riley", lpPhotos(), "L-10");
    await service.idle();
    const item = prisma.items[0];
    expect(item.identifyStatus).toBe("ready");
    expect(item.identifyLookups.split("\n")).toEqual([
      "Released in 1976 (discogs.com)",
      "Released on Harbor Records (discogs.com)",
    ]);
    // A confirmed specific fills its field.
    expect(JSON.parse(item.specifics)).toContainEqual({ key: "Release Year", value: "1976" });
    expect(item.identifyNotes).not.toContain("Web lookup");
    const [, , , lookups] = anthropic.generateListing.mock.calls[0] as any[];
    expect(lookups).toEqual(["Released in 1976 (discogs.com)", "Released on Harbor Records (discogs.com)"]);
  });

  it("writes it again when an item that isn't complete comes back called complete", async () => {
    const submit = itemAnswer({
      ...claudeLp.submittedItem,
      included: {
        kind: "other",
        pieces: [
          { piece: "record", seen: "seen" },
          { piece: "picture sleeve", seen: "seen" },
          { piece: "lyric insert", seen: "missing" },
        ],
      },
    });
    const answers = [
      { ...claudeLp.generateListing, title: "The Velvet Tides Midnight Harbor LP 1976 Complete" },
      { ...claudeLp.generateListing, title: "The Velvet Tides Midnight Harbor LP 1976, No Lyric Insert" },
    ];
    const { service, prisma, anthropic } = setup({
      claude: [claudeLp.chooseCategory, submit],
      generate: async () => answers.shift(),
    });
    await service.createDraft("riley", lpPhotos(), "L-3");
    await service.idle();
    expect(anthropic.generateListing).toHaveBeenCalledTimes(2);
    const [, , firstNotes] = anthropic.generateListing.mock.calls[0] as any[];
    expect(firstNotes).toContain("Missing (the photos show it isn't there): lyric insert");
    const [, , retryNotes] = anthropic.generateListing.mock.calls[1] as any[];
    expect(retryNotes.at(-1)).toContain("call it: No Lyric Insert");
    expect(prisma.items[0].title).toBe("The Velvet Tides Midnight Harbor LP 1976, No Lyric Insert");
    expect(prisma.items[0].identifyNotes).toContain("Not complete: never call it complete");
  });

  it("doesn't write it again when a complete item is called complete", async () => {
    const submit = itemAnswer({
      ...claudeLp.submittedItem,
      included: { kind: "other", pieces: [{ piece: "record", seen: "seen" }] },
    });
    const { service, anthropic } = setup({
      claude: [claudeLp.chooseCategory, submit],
      generate: async () => ({ ...claudeLp.generateListing, title: "Midnight Harbor LP Complete" }),
    });
    await service.createDraft("riley", lpPhotos(), "L-4");
    await service.idle();
    expect(anthropic.generateListing).toHaveBeenCalledTimes(1);
  });

  it("uses the owner named The Hoard when there is one", async () => {
    const owners = [...demoOwners, { id: "hoard", name: "The Hoard", rate: "0" }];
    const { service, prisma } = setup({ owners });
    await service.createDraft("riley", lpPhotos(), "L-1");
    expect(prisma.items[0].ownerId).toBe("hoard");
    await service.idle();
  });

  it("keeps the photos and the reason when identifying fails", async () => {
    const { service, prisma } = setup({ claude: [] });
    const draft = await service.createDraft("riley", lpPhotos(), "L-2");
    await service.idle();
    const item = prisma.items[0];
    expect(item.identifyStatus).toBe("failed");
    expect(item.identifyError).toBe("Identifying the item with Claude failed: no more recorded answers");
    expect(item.images).toHaveLength(2);
    expect(draftAnswer({ ...item, id: draft.id }, "https://store.example").error).toBe(item.identifyError);
  });

  it("keeps what was identified when only the title and description fail", async () => {
    const { service, prisma } = setup({
      generate: async () => {
        throw new Error("Failed to parse Claude response");
      },
    });
    await service.createDraft("riley", lpPhotos(), "L-3");
    await service.idle();
    const item = prisma.items[0];
    expect(item.identifyStatus).toBe("failed");
    expect(item.identifyError).toBe("Writing the title and description failed: Failed to parse Claude response");
    expect(item.ebayCategoryId).toBe(176985);
    expect(item.title).toBe("The Velvet Tides - Midnight Harbor, 12-inch vinyl LP, 1976 original pressing");
  });

  it("refuses no photos, too many, a non-image and a missing item number", async () => {
    const { service, prisma } = setup();
    await expect(service.createDraft("riley", [], "L-4")).rejects.toThrow("No photos were sent");
    const thirteen = Array.from({ length: 13 }, () => lpPhotos()[0]);
    await expect(service.createDraft("riley", thirteen, "L-4")).rejects.toThrow("Too many photos (13)");
    await expect(
      service.createDraft("riley", [{ buffer: Buffer.from("not a photo"), originalname: "notes.txt" }], "L-4"),
    ).rejects.toThrow("notes.txt isn't an image");
    await expect(service.createDraft("riley", lpPhotos(), "  ")).rejects.toBeInstanceOf(DraftInputError);
    expect(prisma.items).toHaveLength(0);
  });

  it("finds the newest draft for a Lucida item number", async () => {
    const { service } = setup({
      claude: [claudeLp.chooseCategory, claudeLp.submitItem, claudeLp.chooseCategory, claudeLp.submitItem],
    });
    await service.createDraft("riley", lpPhotos(), "L-5");
    const second = await service.createDraft("riley", lpPhotos(), "L-5");
    await service.idle();
    expect((await service.findByLucidaItemNumber("L-5")).id).toBe(second.id);
    await expect(service.findByLucidaItemNumber("L-6")).rejects.toBeInstanceOf(DraftNotFoundError);
  });

  it("replaces a draft's photos and nothing else", async () => {
    const { service, prisma } = setup();
    const draft = await service.createDraft("riley", lpPhotos(), "L-7");
    await service.idle();
    const before = { ...prisma.items[0] };
    await service.replacePhotos(draft.id, [lpPhotos()[1]]);
    const after = prisma.items[0];
    expect(after.images).toHaveLength(1);
    expect(after.images[0]).not.toEqual(before.images[0]);
    expect({ ...after, images: undefined }).toEqual({ ...before, images: undefined });
    await expect(service.replacePhotos("nope", lpPhotos())).rejects.toBeInstanceOf(DraftNotFoundError);
  });

  it("carries on with drafts still identifying after a restart", async () => {
    const { service, prisma } = setup();
    await service.createDraft("riley", lpPhotos(), "L-8");
    // As if Locotoko stopped before identifying it: a fresh service finds it.
    const restarted = new DraftService(
      prisma as any,
      { generateListing: async () => claudeLp.generateListing } as any,
      new IdentifyService({ createMessage: jest.fn().mockResolvedValueOnce(claudeLp.chooseCategory).mockResolvedValueOnce(claudeLp.submitItem) } as any),
      { getCategories: async () => demoCategories } as any,
      { getConditions: async () => JSON.stringify(recordsConditions) } as any,
      { getSpecifics: async () => JSON.stringify(recordsAspects) } as any,
    );
    await service.idle(); // the first one finishes it...
    prisma.items[0].identifyStatus = "identifying"; // ...so put it back as if it hadn't
    await restarted.resumeUnfinished();
    await restarted.idle();
    expect(prisma.items[0].identifyStatus).toBe("ready");
  });

  it("answers Lucida with the status and the edit page's address", () => {
    const answer = draftAnswer(
      {
        id: "abc",
        title: "",
        lucidaItemNumber: "L-9",
        identifyStatus: "identifying",
        identifyError: null,
        createdAt: new Date(0),
      },
      "https://store.example",
    );
    expect(answer).toMatchObject({ status: "identifying", error: null, editUrl: "https://store.example/editItem/abc" });
    expect(draftAnswer({ ...answer, identifyStatus: null, identifyError: null } as any, "x").status).toBe("ready");
  });
});
