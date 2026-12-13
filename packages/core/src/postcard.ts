import { GAME_IDS, type GameId } from "./games.ts";

export interface Postcard {
  readonly waiting: string;
  readonly till: number;
  readonly sky?: readonly string[];
  readonly home?: true;
  // A Works player's cart routes, to towns and between their yards, for everyone's map of the world (Leaf reads them; the
  // town does not).
  readonly carts?: readonly RouteCarts[];
  // A Works yard's gifts to towns' orders, each by town, order and thing (Leaf tallies them), and the tier it has reached.
  readonly gifts?: readonly TownGifts[];
  readonly tier?: number;
  // What a Works yard has sold to each town's building for ever, by the thing's name (Leaf counts it; it pays nothing).
  readonly built?: readonly TownBuilt[];
}

// What a Works yard has sold to one town's building, by the thing's name.
export interface TownBuilt {
  readonly town: number;
  readonly sold: Readonly<Record<string, number>>;
}

// What a Works player has given one town's order, by the thing's name.
export interface TownGifts {
  readonly town: number;
  readonly n: number;
  readonly gave: Readonly<Record<string, number>>;
}

// A route's carts as the world's map draws them: the yard of its loading dock (`from`, an outpost's site; none for the
// home), its far end (a town by its place, or `to`, the yard of its cart dock: an outpost's site, none for the home), the
// road's length in tiles, how many carts, and when they began on Leaf's clock (ms).
export interface RouteCarts {
  readonly from?: number;
  readonly town?: number;
  readonly to?: number;
  readonly length: number;
  readonly carts: number;
  readonly since: number;
}

export type Postcards = Readonly<Partial<Record<GameId, Postcard>>>;

export const NO_POSTCARDS: Postcards = {};

const LONGEST = 160;
const LIGHTS = 8;
const NAME = 40;

const isRecord = (v: unknown): v is Readonly<Record<string, unknown>> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

function skyOf(v: unknown): readonly string[] {
  if (!Array.isArray(v) || v.length > LIGHTS) return [];
  return v.every((n): n is string => typeof n === "string" && n.length > 0 && n.length <= NAME) ? v : [];
}

export function readPostcard(v: unknown): Postcard | null {
  if (!isRecord(v)) return null;
  const { waiting, till } = v;
  if (typeof waiting !== "string" || waiting.length > LONGEST) return null;
  if (typeof till !== "number" || !Number.isSafeInteger(till) || till < 0) return null;
  const sky = skyOf(v.sky);
  return { waiting, till, ...(sky.length > 0 ? { sky } : {}), ...(v.home === true ? { home: true } : {}) };
}

export function readPostcards(v: unknown): Postcards {
  if (!isRecord(v)) return NO_POSTCARDS;
  const read: Partial<Record<GameId, Postcard>> = {};
  for (const id of GAME_IDS) {
    const card = readPostcard(v[id]);
    if (card) read[id] = card;
  }
  return read;
}
