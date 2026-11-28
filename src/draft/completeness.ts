// What's included with an item, as identifying read it from the photos piece
// by piece, and the honest wording that follows from it. An item is only
// "Complete" when every piece is seen; otherwise the listing says what's
// there ("Disc and Case, GameStop Insert, No Manual"). Store inserts, rental
// cases and generic cases are named for what they are. Plain functions, so
// they can be tested without Claude.

export type Seen = "seen" | "missing" | "unsure";

export interface GameIncluded {
  mediaType: "disc" | "cartridge" | "card";
  media: Seen;
  case: Seen;
  caseType: "original" | "rental" | "generic" | "unsure";
  rentalStore: string | null;
  artwork: "original" | "store_insert" | "none" | "unsure";
  insertStore: string | null;
  manual: Seen;
}

export interface Included {
  kind: "game" | "other";
  game: GameIncluded | null;
  pieces: { piece: string; seen: Seen }[];
}

export interface Completeness {
  complete: boolean;
  // How the title and description should put it.
  wording: string;
  // Facts for the writing (they join the draft's photo notes).
  facts: string[];
}

const SEEN: Seen[] = ["seen", "missing", "unsure"];
const asSeen = (value: unknown): Seen => (SEEN.includes(value as Seen) ? (value as Seen) : "unsure");
const asText = (value: unknown): string | null => {
  const text = typeof value === "string" ? value.trim() : "";
  return text ? text.slice(0, 60) : null;
};
const oneOf = <T extends string>(value: unknown, allowed: T[], fallback: T): T =>
  allowed.includes(value as T) ? (value as T) : fallback;

// Claude's included answer, checked: anything unreadable counts as unsure,
// which is never claimed.
export function parseIncluded(raw: unknown): Included | null {
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const value = raw as Record<string, any>;
  if (value.kind === "game" && value.game && typeof value.game === "object") {
    const g = value.game;
    return {
      kind: "game",
      game: {
        mediaType: oneOf(g.mediaType, ["disc", "cartridge", "card"], "disc"),
        media: asSeen(g.media),
        case: asSeen(g.case),
        caseType: oneOf(g.caseType, ["original", "rental", "generic", "unsure"], "unsure"),
        rentalStore: asText(g.rentalStore),
        artwork: oneOf(g.artwork, ["original", "store_insert", "none", "unsure"], "unsure"),
        insertStore: asText(g.insertStore),
        manual: asSeen(g.manual),
      },
      pieces: [],
    };
  }
  const pieces = (Array.isArray(value.pieces) ? value.pieces : [])
    .map((entry: any) => ({ piece: asText(entry?.piece), seen: asSeen(entry?.seen) }))
    .filter((entry: { piece: string | null }) => entry.piece)
    .slice(0, 20) as { piece: string; seen: Seen }[];
  return pieces.length ? { kind: "other", game: null, pieces } : null;
}

const MEDIA_WORD: Record<GameIncluded["mediaType"], string> = { disc: "Disc", cartridge: "Cartridge", card: "Game Card" };

function gameCompleteness(g: GameIncluded): Completeness {
  const media = MEDIA_WORD[g.mediaType];
  const mediaLower = media.toLowerCase();
  const complete =
    g.media === "seen" && g.case === "seen" && g.caseType === "original" && g.artwork === "original" && g.manual === "seen";
  if (complete) {
    return {
      complete: true,
      wording: "Complete in Case (CIB)",
      facts: [
        `What's included, checked piece by piece: 1x ${mediaLower}, 1x original case with its original cover art, 1x manual`,
        "Complete: every piece (the " + mediaLower + ", the original case, the original cover art and the manual) is there, so it can be called Complete in Case (CIB).",
      ],
    };
  }

  const included: string[] = [];
  const missing: string[] = [];
  const notShown: string[] = [];
  const condition: string[] = [];
  const parts: string[] = [];

  const track = (seen: Seen, name: string, includedAs = `1x ${name}`) => {
    if (seen === "seen") included.push(includedAs);
    else if (seen === "missing") missing.push(name);
    else notShown.push(name);
  };

  track(g.media, mediaLower);
  const caseSeen = g.case === "seen";
  if (caseSeen) {
    if (g.caseType === "rental") {
      const store = g.rentalStore ? `${g.rentalStore} ` : "";
      included.push(`1x ${store}rental case`);
      condition.push(`${store}rental case, not the original packaging`);
    } else if (g.caseType === "generic") {
      included.push("1x generic replacement case");
      condition.push("Generic replacement case, not the original");
    } else {
      included.push("1x case");
    }
  } else {
    track(g.case, "case");
  }

  // The base: what the item is, physically.
  if (g.media === "seen") {
    if (caseSeen && g.caseType === "rental") parts.push(`${media} in ${g.rentalStore ? g.rentalStore + " " : ""}Rental Case`);
    else if (caseSeen && g.caseType === "generic") parts.push(`${media} in Generic Case`);
    else if (caseSeen) parts.push(`${media} and Case`);
    else parts.push(`${media} Only`);
  } else if (caseSeen) {
    parts.push(g.media === "missing" ? `Case Only, No ${media}` : "Case");
  }

  // The cover art.
  if (caseSeen) {
    if (g.artwork === "store_insert") {
      const store = g.insertStore ?? "Store";
      parts.push(`${store} Insert`);
      included.push(`1x ${g.insertStore ? g.insertStore + " " : ""}store insert in place of the cover art`);
      condition.push(
        `${g.insertStore ? g.insertStore + " store insert" : "A store insert"} in place of the original cover art (no original artwork)`,
      );
    } else if (g.artwork === "none") {
      parts.push("No Artwork");
      missing.push("cover art");
    } else if (g.artwork === "original") {
      included.push("original cover art");
    } else {
      notShown.push("original cover art");
    }
  }

  // The manual.
  if (g.manual === "seen") {
    included.push("1x manual");
  } else if (g.manual === "missing") {
    parts.push("No Manual");
    missing.push("manual");
  } else {
    notShown.push("manual");
  }

  const wording = parts.join(", ") || "See photos for what's included";
  return { complete: false, wording, facts: notCompleteFacts(wording, included, missing, notShown, condition) };
}

// Pieces the photos can't settle: the listing leaves them out entirely, with
// no claim either way and no "not shown" sentence.
export const UNCONFIRMED_PREFIX =
  "Can't be confirmed, so leave it out of the listing entirely (don't mention it at all, not even as not shown or not pictured):";
// How drafts identified before v0.70.0 saved the same fact (Edit Item's
// Generate still sends those saved notes).
export const LEGACY_UNCONFIRMED_PREFIX = "Not shown in the photos, so don't list it as included or claim it either way:";

function notCompleteFacts(
  wording: string,
  included: string[],
  missing: string[],
  notShown: string[],
  condition: string[],
): string[] {
  const facts: string[] = [];
  if (included.length) facts.push(`What's included, checked piece by piece: ${included.join(", ")}`);
  if (missing.length) facts.push(`Missing (confirmed not there): ${missing.join(", ")}`);
  if (notShown.length) facts.push(`${UNCONFIRMED_PREFIX} ${notShown.join(", ")}`);
  for (const line of condition) facts.push(`For Condition: ${line}`);
  facts.push(`Not complete: never call it complete, CIB or "complete in case" anywhere. Describe it as: ${wording}.`);
  return facts;
}

function otherCompleteness(pieces: { piece: string; seen: Seen }[]): Completeness {
  const seen = pieces.filter((entry) => entry.seen === "seen").map((entry) => entry.piece);
  const missing = pieces.filter((entry) => entry.seen === "missing").map((entry) => entry.piece);
  const notShown = pieces.filter((entry) => entry.seen === "unsure").map((entry) => entry.piece);
  if (!missing.length && !notShown.length) {
    return {
      complete: true,
      wording: "Complete",
      facts: [
        `What's included, checked piece by piece: ${seen.join(", ")}`,
        "Complete: every piece is there, so it can be called complete.",
      ],
    };
  }
  const wording = missing.length ? missing.map((piece) => `No ${titleCase(piece)}`).join(", ") : "See photos for what's included";
  return { complete: false, wording, facts: notCompleteFacts(wording, seen, missing, notShown, []) };
}

const titleCase = (text: string) => text.replace(/\b\w/g, (letter) => letter.toUpperCase());

// The wording and facts for what's included, or null when identifying didn't
// say (then nothing is claimed either way).
export function describeCompleteness(included: Included | null): Completeness | null {
  if (!included) return null;
  if (included.kind === "game" && included.game) return gameCompleteness(included.game);
  if (included.pieces.length) return otherCompleteness(included.pieces);
  return null;
}

// Does a written title or description call the item complete?
const COMPLETE_CLAIM = /(?<!\bnot\s)(?<!\bnot\s\s)\b(complete|CIB)\b/i;
export function claimsComplete(text: string | null | undefined): boolean {
  return COMPLETE_CLAIM.test(text ?? "");
}
