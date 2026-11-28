// The items list asks for what changed since the newest updatedAt it holds
// (GET /items?since=<ISO date>), so it can keep itself current without
// fetching every item again. Plain functions, since jest can't load Nest.

// undefined when no since was given, null when it isn't a date.
export function parseSince(value: string | undefined): Date | null | undefined {
  if (value === undefined || value === "") {
    return undefined;
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

// The Prisma filter for items changed at or after `since`. At or after, not
// only after: two saves in the same millisecond would otherwise hide the
// second one. The page merges by id, so seeing a row twice is harmless.
export function changedSinceWhere(since: Date) {
  return { updatedAt: { gte: since } };
}
