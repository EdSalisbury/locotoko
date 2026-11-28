import { changedSinceWhere, parseSince } from "./changed-since";

describe("parseSince", () => {
  it("is undefined when no since was given", () => {
    expect(parseSince(undefined)).toBeUndefined();
    expect(parseSince("")).toBeUndefined();
  });

  it("reads an ISO date, keeping the milliseconds", () => {
    expect(parseSince("2026-11-28T16:07:21.425Z")?.toISOString()).toBe("2026-11-28T16:07:21.425Z");
  });

  it("is null for something that isn't a date", () => {
    expect(parseSince("yesterday-ish")).toBeNull();
  });
});

describe("changedSinceWhere", () => {
  it("includes rows saved in the same millisecond", () => {
    const since = new Date("2026-11-28T16:07:21.425Z");
    expect(changedSinceWhere(since)).toEqual({ updatedAt: { gte: since } });
  });
});
