/** A target has one place to stand, one footprint to press and one
 * use. Keyboard, touch, the map and the country server all use that target. */
import type { Brush } from "@sequoia-leaf/core/craft.ts";
import type { Work } from "@sequoia-leaf/core/keepers.ts";
import type { Bench, Speech } from "@sequoia-leaf/core/places.ts";
import type { Beast } from "@sequoia-leaf/factory/field.ts";
import type { Point, Stand } from "@sequoia-leaf/world";
import type { Shop } from "@sequoia-leaf/world/city";

import type { Key } from "../buggy.ts";
import type { Fixture as Furniture } from "../plan.ts";
import type { Clearing } from "../range.ts";
import type { Stop } from "../stops.ts";
import type { Streets, Walk } from "../walk.ts";

export interface Speaker {
  /** Point over the actual speaker, in country pixels. */
  above: Point;
  bench?: Bench | undefined;
  services?: readonly string[] | undefined;
  shop?: Shop;
}
/** A link only opens an existing local control. All in-world effects
 * are closures on Leaf, selected by a reply number on the live conversation. */
export interface Link {
  id: string;
  value?: string;
  index?: number;
}
export interface Response {
  label: string;
  preview?: Key;
  specimen?: Beast;
  towards?: Point;
  link?: Link;
}
export interface Choice extends Response {
  select?: (w: Walk, now: number) => Line | void;
}
export interface Line extends Speech {
  /** While choosing a variant, answer just that question. */
  focused?: boolean;
  object?: boolean;
  reading?: string;
  notes?: readonly number[];
  work?: Work;
  replies?: readonly [string, () => Line][];
  offers?: readonly Choice[];
}
export interface Dialogue {
  who: string;
  text: string;
  above: Point;
  object?: boolean;
  reading?: string;
  notes?: readonly number[];
  work?: Work;
  bench?: Bench;
  choices: readonly Choice[];
}
export interface Pages {
  streets: Streets;
  work?: Work | undefined;
  take: (work: Work) => void;
  pack: (id: Bench | Beast | "trails") => void;
}
export interface Trader {
  who: string;
  at: Point;
  light?: Point & { radius: number };
  counter?: number;
  stop?: Stop;
}
export interface Fixture {
  key: string;
  w: number;
  h: number;
  paint: (g: Brush) => void;
  light?: Point & { radius: number };
}
export interface Prompt extends Point, Speaker {
  fixture?: Fixture;
  fromSeat?: boolean;
  action: string;
  label: string;
  caption?: string;
  kerb?: Point;
  /** A known destination can be chosen from directions, regardless of distance. */
  address?: string;
  trail?: number;
  name?: string;
  destination: Point;
  glyph: Point;
  trader?: Trader;
  inside?: Shop;
  floor?: number;
  aim?: Point;
  priority?: number;
  footprint?: number;
  available?: (walk: Walk, tap: Point | null) => boolean;
  hit: (p: Point) => boolean;
  score: (w: Walk) => number;
  arrived: (w: Walk) => boolean;
  immediate?: boolean;
  use: (w: Walk, target: Prompt) => Line | void;
}
export interface Places {
  streets: Streets;
  add: (p: Prompt) => void;
}
export interface Interaction {
  prepare?: (places: Places) => void;
  stand?: (places: Places, stand: Stand, foot: Point) => void;
  building?: (places: Places, shop: Shop) => void;
  fitting?: (places: Places, shop: Shop, floor: number, fixture: Furniture, foot: Point) => void;
  clearing?: (places: Places, trail: Clearing) => void;
  moving?: (w: Walk) => Prompt | null;
  offer?: (speaker: Speaker, w: Walk, words: Line) => Choice | undefined;
  /** Only this definition needs to know how to open the service it offers. */
  service?: { id: string; open: (link: Link, pages: Pages) => (() => void) | null };
}
export function activity(definition: Interaction): Interaction {
  return definition;
}
export const offset = (at: Point, x: number, y: number): Point => ({ x: at.x + x, y: at.y + y });
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
export const near = (a: Point, b: Point, max: number) => {
  const d = distance(a, b);
  return d < max ? d : Infinity;
};
export const over =
  (at: Point, half: number, height: number, under = 4) =>
  (p: Point) =>
    Math.abs(p.x - at.x) < half && p.y > at.y - height && p.y < at.y + under;

type Options = Pick<Prompt, "action" | "label" | "use"> & Partial<Omit<Prompt, "x" | "y" | "action" | "label" | "use">>;
export function target(at: Point, action: Options): Prompt {
  const actor = action.trader?.at ?? at;
  return {
    x: at.x,
    y: at.y,
    above: offset(actor, 0, -29),
    glyph: offset(actor, 0, -29),
    destination: offset(at, 0, 13),
    hit: over(at, 16, 31),
    score: (w) => near(at, w.body, 29),
    arrived: (w) => distance(at, w.body) < 29,
    ...action,
  };
}
export const route = (label: string, address: string, s: Streets): Choice[] => {
  const p = s.actions.byAddress.get(address);
  return p ? [{ label, towards: { x: p.x, y: p.y }, select: (w) => w.act(p) }] : [];
};
