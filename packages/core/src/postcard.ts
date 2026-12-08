import { GAME_IDS, type GameId } from "./games.ts";

export interface Postcard {
  readonly waiting: string;
  readonly till: number;
  readonly sky?: readonly string[];
  readonly home?: true;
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
