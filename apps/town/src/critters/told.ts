import type { CrittersView, CritterView, SightingView, WalkView } from "@sequoia-leaf/critters";
import { formOf, levelOf, XP_MOST, xpAt } from "@sequoia-leaf/critters/grow.ts";
import { NUMBERS } from "@sequoia-leaf/critters/numbers.ts";
import { type Place, placeOf } from "@sequoia-leaf/critters/places.ts";
import type { HomeWhy, Item, Jar, Match, Stretch, Wild } from "@sequoia-leaf/critters/shapes.ts";
import { SPECIES, type Told } from "@sequoia-leaf/critters/species.ts";
import { REFUSALS, TRADE_REFUSALS } from "@sequoia-leaf/critters/words.ts";
import { duration, whole } from "@sequoia-leaf/kit/say.ts";

const KINDS: ReadonlyMap<string, Told> = new Map(SPECIES.map((s) => [s.id, s]));
export const kindOf = (id: string): Told | undefined => KINDS.get(id);
export const kindName = (id: string): string => kindOf(id)?.name ?? id;

/** Which of its species' forms a critter of a level is: the first is 1. */
export function formNo(species: string, level: number): number {
  const kind = kindOf(species);
  const form = kind && formOf(kind, level);
  return kind && form ? kind.forms.indexOf(form) + 1 : 1;
}
export const formName = (species: string, level: number): string => {
  const kind = kindOf(species);
  return (kind && formOf(kind, level)?.name) ?? kindName(species);
};

export const calledOf = (c: Pick<CritterView, "name" | "form">): string => c.name?.text ?? c.form;

const OTHER: Readonly<Record<string, string>> = {
  not_enough_coins: "Not enough Coins.",
  signedout: "You are signed out. Sign in to play.",
};
const WORDS: Readonly<Record<string, string>> = { ...REFUSALS, ...OTHER };
/** Why a command was not done, in the game's own words (`words.ts`, which loads nothing with it). Still a promise for the screens that await it. */
export const refusedLine = (code: string): Promise<string> =>
  Promise.resolve(WORDS[code] ?? "That could not be done just now.");

export const percent = (share: number): string => `${Math.round(share * 100)}%`;
export const chanceOf = (s: Pick<SightingView, "odds">, jar: Jar, honey: boolean): number =>
  s.odds[jar][honey ? "honey" : "plain"];
export const throwsLeft = (s: Pick<SightingView, "throws">): number => Math.max(0, NUMBERS.throws - s.throws);

/**
 * The jar in hand as a sighting is opened: clay, whatever the last sighting was thrown at with, so a dear jar
 * picked for one critter is never spent on the next by one press. The same sighting opened again keeps its jar.
 */
export const jarOpened = (
  sighting: number,
  was: { readonly sighting: { readonly n: number }; readonly jar: Jar } | null,
): Jar => (was !== null && was.sighting.n === sighting ? was.jar : "clay");

export const ITEM_WORDS: Readonly<Record<Item, { readonly name: string; readonly does: string }>> = {
  clay: { name: "Clay jar", does: "Catches at the critter's own chance. Comes back by itself." },
  glass: { name: "Glass jar", does: `${NUMBERS.catch.jar.glass} times the chance.` },
  amber: { name: "Amber jar", does: `${NUMBERS.catch.jar.amber} times the chance.` },
  sap: { name: "Sap", does: "Carried on a walk. 1 sap keeps a walk going after a lost fight." },
  honey: { name: "Honey", does: `+${NUMBERS.catch.honey}% chance on 1 throw.` },
};
const AN = /^[aeiou]/i;
export const anItem = (item: Item): string => {
  const name = ITEM_WORDS[item].name.toLowerCase();
  return `${AN.test(name) ? "an" : "a"} ${name}`;
};

export const placeName = (id: string): string => placeOf(id)?.name ?? "a place since gone";
/** A place's name as a title: "The copse by Birchley". */
export const placeTitle = (p: Pick<Place, "name">): string => p.name.charAt(0).toUpperCase() + p.name.slice(1);
export const WALK_NAMES: Readonly<Record<number, string>> = {
  15: "15 min",
  60: "1 hour",
  240: "4 hours",
  480: "8 hours",
};
export const walkName = (minutes: number): string => WALK_NAMES[minutes] ?? duration(minutes * 60);

/** How long until a moment of Leaf's clock, said to the minute: "42 min". */
export const until = (at: number, now: number): string => duration(Math.max(0, Math.ceil((at - now) / 60_000)) * 60);

/** How far into a walk something fell, in whole minutes: "23 min". */
export const minutesIn = (at: number, from: number): string => `${Math.max(0, Math.floor((at - from) / 60_000))} min`;

const counted = (wild: readonly Wild[]): string => {
  const by = new Map<string, number>();
  for (const w of wild) by.set(w.species, (by.get(w.species) ?? 0) + 1);
  const parts = [...by].map(([id, n]) => `${n} ${kindName(id)}`);
  const last = parts.pop() ?? "";
  return parts.length === 0 ? last : `${parts.join(", ")} and ${last}`;
};

export interface StretchTold {
  readonly at: number;
  /** Null for a stretch with nobody met. */
  readonly won: boolean | null;
  readonly lines: readonly string[];
}

/** One stretch of a walk as short sentences, in the order it happened. */
export function stretchTold(s: Stretch): StretchTold {
  const lines: string[] = [];
  const m = s.meeting;
  if (m) {
    lines.push(`Met ${counted(m.wild)}, level ${m.wild[0]?.level ?? 1}.`);
    if (m.won) {
      lines.push(`Won. +${whole(m.xp)} xp each.`);
      const lead = m.wild[0];
      if (m.sighting !== undefined && lead) lines.push(`A ${kindName(lead.species)} waits to be caught.`);
      else lines.push(`${NUMBERS.sightings} sightings wait already. Nothing new waits.`);
    } else lines.push(m.sap ? "Lost. 1 sap used, the walk went on." : "Lost. The party came home.");
  }
  if (s.found) lines.push(`Found ${anItem(s.found)}.`);
  if (lines.length === 0) lines.push("A quiet stretch.");
  return { at: s.at, won: m ? m.won : null, lines };
}

const HOME_WORDS: Readonly<Record<HomeWhy, string>> = {
  done: "The walk is done.",
  beaten: "Beaten with no sap left. The party came home.",
  called: "Called home.",
};
export const homeLine = (why: HomeWhy): string => HOME_WORDS[why];

/** Xp a walk has paid each critter of its party so far. */
export const xpOf = (walk: Pick<WalkView, "stretches">): number =>
  walk.stretches.reduce((sum, s) => sum + (s.meeting?.won ? s.meeting.xp : 0), 0);

export interface Stage {
  readonly level: number;
  readonly form: number;
  readonly name: string;
  /** How far through its level, 0 to 1. */
  readonly share: number;
}
function stageAt(species: string, xp: number): Stage {
  const level = levelOf(xp);
  const [from, to] = [xpAt(level), xpAt(level + 1)];
  const share = xp >= XP_MOST || to <= from ? 1 : (xp - from) / (to - from);
  return { level, form: formNo(species, level), name: formName(species, level), share };
}

/** A critter of the party as it set off (`WalkView.setOff`): a walk's xp is told, and its levels shown, when it comes home. */
export function asSetOff(c: CritterView, walk: Pick<WalkView, "setOff"> | null): Stage {
  return stageAt(c.species, walk?.setOff.find((o) => o.n === c.n)?.xp ?? c.xp);
}

export interface Grown {
  readonly n: number;
  readonly species: string;
  readonly moonlit: boolean;
  readonly called: string;
  readonly from: Stage;
  readonly to: Stage;
}

export interface Brought {
  readonly place: string;
  readonly why: HomeWhy;
  readonly fights: number;
  readonly won: number;
  readonly coins: number;
  /** Xp each critter of the party got. */
  readonly xp: number;
  readonly found: readonly { readonly item: Item; readonly count: number }[];
  readonly sightings: number;
  readonly grown: readonly Grown[];
}

/** What a walk brought home: counted from its stretches, and each of the party as it left and as it is now. */
export function broughtOf(walk: WalkView, view: Pick<CrittersView, "hollow" | "party">): Brought {
  const met = walk.stretches.flatMap((s) => (s.meeting ? [s.meeting] : []));
  const found = new Map<Item, number>();
  for (const s of walk.stretches) if (s.found) found.set(s.found, (found.get(s.found) ?? 0) + 1);
  const party = view.party.flatMap((n) => view.hollow.find((c) => c.n === n) ?? []);
  return {
    place: walk.place,
    why: walk.home?.why ?? "called",
    fights: met.length,
    won: met.filter((m) => m.won).length,
    coins: walk.coins,
    xp: xpOf(walk),
    found: [...found].map(([item, count]) => ({ item, count })),
    sightings: met.filter((m) => m.sighting !== undefined).length,
    grown: party.map((c) => ({
      n: c.n,
      species: c.species,
      moonlit: c.moonlit,
      called: calledOf(c),
      from: asSetOff(c, walk),
      to: stageAt(c.species, c.xp),
    })),
  };
}

/** How far through its level a critter is, 0 to 1. */
export const shareOf = (c: Pick<CritterView, "level" | "toNext">): number =>
  c.toNext === null ? 1 : 1 - c.toNext / Math.max(1, xpAt(c.level + 1) - xpAt(c.level));

/** What the next level needs, and where a critter is in its levels. */
export function levelLine(c: Pick<CritterView, "level" | "toNext">): string {
  if (c.toNext === null) return `Level ${c.level}, the highest.`;
  return `Level ${c.level}. ${whole(c.toNext)} xp to level ${c.level + 1}.`;
}

/** The next form a species takes past a level, and the level it comes at; null for one fully grown. */
export function nextForm(species: string, level: number): { readonly name: string; readonly from: number } | null {
  return kindOf(species)?.forms.find((f) => f.from > level) ?? null;
}

// ---------- matches ----------

export const RESULT_WORDS: Readonly<Record<Match["result"], string>> = { win: "Won", loss: "Lost", draw: "Draw" };

/** How a match came out, said to the one whose party fought it. */
export function matchLine(m: Pick<Match, "result" | "with">): string {
  const { name } = m.with;
  if (m.result === "draw") return `A draw against ${name}.`;
  return m.result === "win" ? `You won against ${name}.` : `You lost against ${name}.`;
}

/** How far a rated match moved the rating: "+16", "-14", "0". */
export function ratingMoved(r: NonNullable<Match["rating"]>): string {
  const by = r.now - r.was;
  return by > 0 ? `+${by}` : String(by);
}

/** What a match paid each critter of the party, or why it paid nothing. */
export function paidLine(m: Pick<Match, "kind" | "xp">): string {
  if (m.kind === "spar") return "A spar. No rating, no xp.";
  return m.xp > 0 ? `+${whole(m.xp)} xp each` : `No xp. ${NUMBERS.match.paidADay} matches a day pay xp.`;
}

/** The one rule of a match that a result may hide: nobody fights at its own level. */
export const foughtLine = (level: number, over: boolean): string =>
  `Every critter ${over ? "fought" : "fights"} at level ${level}.`;

/** Another player the page knows of: where from, and their rating if they are on the Critters board. */
export interface Someone {
  readonly id: string;
  readonly name: string;
  readonly where: "town" | "about" | "board" | "lately";
  readonly rating: number | null;
}
const NEAREST: readonly Someone["where"][] = ["town", "about", "board", "lately"];
/** Those whose name has what was typed (everybody, for nothing typed): those in town first, then by name. */
export function peopleNamed(all: readonly Someone[], typed: string): Someone[] {
  const has = typed.trim().toLowerCase();
  return all
    .filter((p) => has === "" || p.name.toLowerCase().includes(has))
    .toSorted((a, b) => NEAREST.indexOf(a.where) - NEAREST.indexOf(b.where) || a.name.localeCompare(b.name));
}

// ---------- trades ----------

export const TRADING_SHUT = "Trading is not open yet.";
/** Said where an offer is sent: Leaf keeps an offer exactly as it was made. */
export const OFFER_FIXED = "An offer cannot be changed once it is sent. You can withdraw it while it waits.";

/** How long ago a moment of Leaf's clock was, to the minute: "12 min ago". */
export function since(at: number, now: number): string {
  const minutes = Math.max(0, Math.floor((now - at) / 60_000));
  return minutes === 0 ? "Just now" : `${duration(minutes * 60)} ago`;
}

/** How an offer that waits no longer ended, said to the player who made it (`made`) or the one it was to. */
export function offerEnded(
  o: { readonly status: string; readonly void: { readonly code: string; readonly by: "maker" | "taker" } | null },
  made: boolean,
): string {
  if (o.status === "declined") return made ? "They declined it." : "You declined it.";
  if (o.status === "withdrawn") return made ? "You withdrew it." : "They withdrew it.";
  if (o.status === "expired") return "It ran out with no answer.";
  if (o.status === "traded") return "Traded.";
  if (o.status !== "void" || o.void === null) return "It waits.";
  const words: Readonly<Record<string, { readonly you: string; readonly they: string }>> = TRADE_REFUSALS;
  const mine = o.void.by === (made ? "maker" : "taker");
  return `Void. ${words[o.void.code]?.[mine ? "you" : "they"] ?? "Something it named was gone."}`;
}

/** One thing of an offer in words: "Windhover (level 33, moonlit)", "2 glass jars". */
export function thingTold(
  t:
    | { readonly kind: "critter"; readonly name: string; readonly level: number; readonly moonlit: boolean }
    | { readonly kind: "item"; readonly item: Item; readonly count: number },
): string {
  if (t.kind === "critter") return `${t.name} (level ${t.level}${t.moonlit ? ", moonlit" : ""})`;
  const name = ITEM_WORDS[t.item].name.toLowerCase();
  return `${t.count} ${name}${t.count > 1 && name.endsWith("jar") ? "s" : ""}`;
}
/** A side of an offer in words: its things in a row, or "nothing". */
export function offerTold(things: readonly string[]): string {
  const last = things.at(-1);
  if (last === undefined) return "nothing";
  return things.length === 1 ? last : `${things.slice(0, -1).join(", ")} and ${last}`;
}
