import { IdentifyService, ITEM_SCHEMA } from "./identify.service";
import { buildCategoryChoices } from "./identify";
import {
  claudeLp,
  demoCategories,
  demoTemplates,
  itemAnswer,
  recordsAspects,
  recordsConditions,
} from "./__fixtures__/demo-shop";

// Identifying on models that refuse a forced tool_choice (Sonnet 5.5): the
// item comes back as structured output. Hand-written answers in the
// Messages API's documented shape; nothing here calls Claude.

const choices = buildCategoryChoices(demoCategories, demoTemplates, []);

function setup(answers: any[]) {
  const queue = [...answers];
  const claude = {
    createMessage: jest.fn(async () => {
      const answer = queue.shift();
      if (!answer) throw new Error("no more recorded answers");
      return answer;
    }),
  };
  const details = {
    conditions: jest.fn(async () => recordsConditions),
    aspects: jest.fn(async () => recordsAspects),
  };
  return { claude, details, service: new IdentifyService(claude as any) };
}

function everyObject(schema: any, visit: (node: any) => void) {
  if (!schema || typeof schema !== "object") return;
  if (schema.properties) {
    visit(schema);
    Object.values(schema.properties).forEach((child) => everyObject(child, visit));
  }
  if (schema.items) everyObject(schema.items, visit);
}

describe("identifying with structured output", () => {
  it("never forces a tool, and asks for the item in the answer format", async () => {
    const { claude, details, service } = setup([claudeLp.chooseCategory, claudeLp.submitItem]);
    await service.identify(["photo"], choices, details);
    for (const [request] of claude.createMessage.mock.calls as any[]) {
      expect(request.tool_choice).toBeUndefined();
      expect(request.output_config).toEqual({ format: { type: "json_schema", schema: ITEM_SCHEMA } });
      expect(request.max_tokens).toBe(16000);
      expect(request.tools.map((tool) => tool.name ?? tool.type)).toEqual(["choose_category", "web_search"]);
    }
  });

  it("closes every object in the answer format, as structured output requires", () => {
    const objects: any[] = [];
    everyObject(ITEM_SCHEMA, (node) => objects.push(node));
    expect(objects.length).toBeGreaterThanOrEqual(6);
    for (const node of objects) {
      expect(node.additionalProperties).toBe(false);
    }
    expect(ITEM_SCHEMA.required).toEqual(
      expect.arrayContaining(["item", "categoryId", "conditionId", "specifics", "upc", "unplaced", "included", "packed"]),
    );
  });

  it("reads the answer after thinking and a sentence of its own", async () => {
    const answer = itemAnswer(claudeLp.submittedItem, "msg_thought", [
      { type: "thinking", thinking: "", signature: "c2lnbmF0dXJl" },
      { type: "text", text: "Here is the item." },
    ]);
    const { details, service } = setup([claudeLp.chooseCategory, answer]);
    const { identification } = await service.identify(["photo"], choices, details);
    expect(identification.categoryId).toBe(176985);
    expect(identification.conditionId).toBe(3000);
    expect(identification.upc).toBe("036000291452");
  });

  it("sends the category turn back as is, thinking included", async () => {
    const chooseWithThinking = {
      ...claudeLp.chooseCategory,
      content: [{ type: "thinking", thinking: "", signature: "c2ln" }, ...claudeLp.chooseCategory.content],
    };
    const { claude, details, service } = setup([chooseWithThinking, claudeLp.submitItem]);
    await service.identify(["photo"], choices, details);
    const second = (claude.createMessage.mock.calls[1] as any[])[0];
    expect(second.messages[1].content).toEqual(chooseWithThinking.content);
    expect(second.messages[2].content[0]).toMatchObject({ type: "tool_result", tool_use_id: "toolu_demo_lp_1" });
  });

  it("looks the category up when Claude answers without choosing one first", async () => {
    const { details, service } = setup([claudeLp.submitItem]);
    const { identification, aspects } = await service.identify(["photo"], choices, details);
    expect(details.aspects).toHaveBeenCalledWith(176985);
    expect(identification.conditionId).toBe(3000);
    expect(aspects).toEqual(recordsAspects);
  });

  it("fails plainly when Claude declines", async () => {
    const refusal = { ...itemAnswer({}), content: [], stop_reason: "refusal" };
    const { service, details } = setup([claudeLp.chooseCategory, refusal]);
    await expect(service.identify(["photo"], choices, details)).rejects.toThrow("Claude declined to identify the item");
  });

  it("fails plainly when the answer is cut off", async () => {
    const cut = { ...itemAnswer({}), content: [{ type: "text", text: '{"item": "The Vel' }], stop_reason: "max_tokens" };
    const { service, details } = setup([claudeLp.chooseCategory, cut]);
    await expect(service.identify(["photo"], choices, details)).rejects.toThrow("cut off");
  });

  it("fails plainly when there's no item in the answer", async () => {
    const noJson = { ...itemAnswer({}), content: [{ type: "text", text: "I can't tell what this is." }] };
    const { service, details } = setup([claudeLp.chooseCategory, noJson]);
    await expect(service.identify(["photo"], choices, details)).rejects.toThrow("Claude didn't answer with the item");
  });
});
