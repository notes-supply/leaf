/**
 * The shapes of Critters: a species, the critters a player keeps, the walk their party is on, what it met,
 * and everything Leaf keeps of one player. Words are the game's own: a hollow, a party, a walk, a sighting,
 * jars, sap, honey, moonlit.
 */
import type { Rarity } from "@sequoia-leaf/raid/content/catalog.ts";
import type { FigureId, FigureSpec } from "@sequoia-leaf/raid/content/figures.ts";

export type SpeciesId = string;

export const HABITATS = ["woods", "marsh", "shore", "pond", "hills", "fields", "town"] as const;
export type Habitat = (typeof HABITATS)[number];

/** A form is a name and its art, reached at a level; a species' first is reached at 1. */
export interface Form {
  readonly name: string;
  readonly from: number;
}

/**
 * A kind of critter. It fights as a figure of The Little Raid does: its numbers are its own, and its
 * ability is done by the raid's code for the figure it `moves` as, with this species' own `ability.n`
 * (which names what that figure's does). No two species move as the same figure.
 */
export interface Species extends FigureSpec {
  readonly id: SpeciesId;
  readonly rarity: Rarity;
  readonly lives: readonly Habitat[];
  readonly forms: readonly Form[];
  readonly starter?: true;
  readonly moves: FigureId;
}

export const JARS = ["clay", "glass", "amber"] as const;
export type Jar = (typeof JARS)[number];
export const ITEMS = [...JARS, "sap", "honey"] as const;
export type Item = (typeof ITEMS)[number];
/** What is bought with Coins: every item but clay, which comes back by itself. */
export const FOR_SALE = ["glass", "amber", "sap", "honey"] as const;
export type ForSale = (typeof FOR_SALE)[number];
export type Bag = Readonly<Record<Item, number>>;

/** One caught creature: the player's own thing, and the thing that is traded (`trade.ts`). */
export interface Critter {
  /** The holder's own count, never reused: the sighting's it was caught from, or the next one when it came by a trade. */
  readonly n: number;
  readonly species: SpeciesId;
  readonly moonlit: boolean;
  /** Level and form are worked out from xp. */
  readonly xp: number;
  /** A nickname, tidied as chat is; shown only to its owner until names are moderated. */
  readonly name?: string;
  /**
   * When, where (a place's id, or `start` for a starter) and by whom (a player's id) it was first caught, and its
   * catcher's number for it then: `by` and `n` are who it is for good, whoever holds it after (`identityOf`).
   */
  readonly met: { readonly at: number; readonly place: string; readonly by: string; readonly n: number };
}

/** A wild critter met on a walk and beaten, waiting to be caught. */
export interface Sighting {
  readonly n: number;
  readonly species: SpeciesId;
  readonly moonlit: boolean;
  readonly level: number;
  readonly at: number;
  readonly place: string;
  readonly throws: number;
}

/** A wild critter in a meeting. */
export interface Wild {
  readonly species: SpeciesId;
  readonly level: number;
}

/** A meeting: who was met (the first is the one that becomes a sighting), and how the fight went. */
export interface Meeting {
  readonly wild: readonly Wild[];
  readonly won: boolean;
  /** Xp each critter of the party got. */
  readonly xp: number;
  /** The sighting it left, if it was won while fewer than the most waited. */
  readonly sighting?: number;
  /** A sap was used to carry the walk on after it was lost. */
  readonly sap?: true;
}

/** One stretch of a walk: what was found, and the meeting, if anybody lived there to be met. */
export interface Stretch {
  readonly at: number;
  readonly found?: Item;
  readonly meeting: Meeting | null;
}

export type HomeWhy = "done" | "beaten" | "called";

/**
 * A walk, worked out from its dice (`seed`), start and length as Leaf's clock passes (`advance`): the
 * stretches done so far, and when and why it came home once it has. The party on it is the state's, which
 * stays as it is while it is out. Its Coins are paid, and it is let go, by the next `home` or `walk`.
 */
export interface Walk {
  readonly n: number;
  readonly place: string;
  readonly from: number;
  readonly minutes: number;
  /** Sap still carried. */
  readonly sap: number;
  readonly seed: number;
  readonly stretches: readonly Stretch[];
  readonly coins: number;
  readonly home: { readonly at: number; readonly why: HomeWhy } | null;
}

export interface State {
  readonly v: 1;
  readonly hollow: readonly Critter[];
  readonly party: readonly number[];
  readonly walk: Walk | null;
  readonly sightings: readonly Sighting[];
  readonly bag: Bag;
  /** Leaf's clock when the next clay jar comes back. */
  readonly clayAt: number;
  /** Species met, and caught, in the order first met or caught. */
  readonly seen: readonly SpeciesId[];
  readonly caught: readonly SpeciesId[];
  /** Throws each species has slipped from this player since one of it was last caught. */
  readonly slipped: Readonly<Record<SpeciesId, number>>;
  /** The next number a critter, a sighting, a walk or a purchase takes. */
  readonly next: number;
}
