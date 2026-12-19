/** A shop is one address, one sign and a stack of occupied floors.
 * The surveyor, the artists and the people all see the same floor plans. */
import type { Brush } from "../craft.ts";
import type * as shops from "./shops/list.ts";
export type Store = keyof typeof shops;
export type Fitting =
  | "desk"
  | "bed"
  | "organ"
  | "pendulum"
  | "loom"
  | "rack"
  | "stove"
  | "table"
  | "bookcase"
  | "chart"
  | "tree"
  | "seedlings"
  | "flour"
  | "bread"
  | "gears"
  | "bells"
  | "roost"
  | "telescope"
  | "stool"
  | "pot"
  | "parcels";
export interface Fixture {
  kind: Fitting;
  x: number;
  y: number;
  w: number;
  h: number;
}
export type Arrangement = readonly [kind: Fitting, x: number, y: number, width: number, depth: number];
export interface Look {
  top?: string;
  detail?: "scarf" | "apron" | "buttons" | "belt";
  trim?: string;
  hair?: string;
  light?: string;
  style?: "short" | "long" | "cap" | "hood";
  glasses?: boolean;
  sleeves?: "short" | "long";
}

interface Headwear {
  name: string;
  paint(g: Brush): void;
}
const hat = (name: string, paint: Headwear["paint"]): Headwear => ({ name, paint });
export const hats = {
  rust: hat("Rust cap", (g) => {
    const { CORAL } = g;
    g.rect(-5, -2, 10, 3, "#b0483a");
    g.rect(-4, -4, 8, 3, "#b0483a");
    g.rect(-3, -4, 5, 1, CORAL);
    g.rect(-5, 0, 11, 2, "#7a2f2a");
    g.rect(-5, 0, 10, 1, CORAL);
  }),
  pine: hat("Pine hood", (g) => {
    const { GOLD, GREEN } = g;
    g.rect(-5, -3, 10, 5, GREEN[1]);
    g.rect(-4, -4, 8, 2, GREEN[3]);
    g.rect(-4, -6, 5, 3, GREEN[2]);
    g.rect(-6, -6, 4, 2, GREEN[2]);
    g.rect(-6, -5, 2, 2, GOLD[1]);
    g.rect(-3, -5, 3, 1, GREEN[4]);
    g.rect(-5, 0, 10, 1, GREEN[3]);
  }),
  straw: hat("Straw hat", (g) => {
    const { BARK, GOLD, GREEN } = g;
    g.rect(-4, -3, 8, 4, GOLD[0]);
    g.rect(-3, -4, 6, 2, GOLD[1]);
    g.rect(-4, -1, 8, 1, BARK[2]);
    g.rect(-7, 0, 14, 2, GOLD[1]);
    g.rect(-6, 0, 7, 1, GOLD[2]);
    g.rect(4, -3, 2, 2, GREEN[3]);
  }),
};
export type Hat = keyof typeof hats;
export const hatIds = Object.keys(hats) as Hat[];
export function isHat(x: unknown): x is Hat {
  return typeof x === "string" && Object.hasOwn(hats, x);
}
export interface Visit {
  hat: Hat | null;
  met: Set<string>;
  tune: boolean;
  supper: boolean;
}
/** Lines are written by the shopkeeper. The page gets only public words and
 * the number of each reply. A reply is evaluated on the current visit. */
export interface Speech {
  who: string;
  text: string;
  rest?: boolean;
  replies?: readonly [string, () => Speech][];
}
export interface Greeting {
  visit: Visit;
  stage: number;
  again: boolean;
  town?: string | undefined;
  say: (text: string, replies?: Speech["replies"]) => Speech;
}
export interface Person {
  name: string;
  look: Look;
  greet(ctx: Greeting): Speech;
}
export function resident(name: string, look: Look, words: string | Person["greet"]): Person {
  return { name, look, greet: typeof words === "string" ? ({ say }) => say(words) : words };
}
export interface Front {
  display?: (g: Brush) => void;
  roof?: "tile" | "moss" | "slate" | "plum";
  masonry?: boolean;
  wing?: "left" | "right";
  canopy?: "awning" | "counter";
  dial?: boolean;
  dormer?: boolean;
  flue?: number;
  crates?: boolean;
  tree?: boolean;
  antenna?: boolean;
  dome?: "orchard" | "vents";
  ages?: readonly (0 | 1 | 2 | 3)[];
  detached?: boolean;
  tower?: boolean;
  industrial?: boolean;
  bay?: boolean;
}
export interface Room {
  title: string;
  person: Person;
  furniture: readonly Arrangement[];
  finish?: "cobble" | "patina" | "steel";
  looseStep?: number;
  rug?: readonly [dx: number, y: number, width: number, margin: number];
  wash?: string;
  sun?: boolean;
  table?: "keys" | "cloth" | "meal" | "pots" | "dial" | "ledger";
  backdrop: readonly (
    | "hearth"
    | "drapes"
    | "stars"
    | "bolts"
    | "pans"
    | "loaves"
    | "flowers"
    | "lintel"
    | "shelves"
    | "panes"
    | "weights"
    | "birds"
  )[];
}
export interface Shop {
  order: number;
  name: string;
  site: readonly [cx: number, foot: number, width: number, depth: number];
  address: number;
  districts?: readonly string[];
  directions?: readonly string[];
  front: Front;
  sign: { offset: number; words: string; emblem: readonly string[] };
  mirror?: boolean;
  rooms: readonly [Room, ...Room[]];
  guide?: { trail: number; service: string };
  services?: readonly string[];
}
export function store<const K extends string>(id: K, value: Shop) {
  const [first, second] = value.rooms;
  return { id, ...value, host: first.person.name, guest: second?.person.name ?? "", upstairs: second?.title ?? "" };
}
