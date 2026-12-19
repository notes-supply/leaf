import type { Animation, Brush } from "../craft.ts";
import * as pavilions from "./barrows/list.ts";
import type { Look, Store } from "./kind.ts";
import * as trades from "./stops/list.ts";

type Ramp = readonly [string, string, string, string];
type Wall = (x: number, y: number, w: number, h: number, seed: number) => void;

export interface StreetArt extends Brush {
  readonly CLAY: Ramp;
  readonly DARK: string;
  readonly EARTH: readonly [string, string, string];
  readonly IRON: readonly [...Ramp, string];
  readonly STEEL: Ramp;
  readonly STONE: Ramp;
  readonly plum: Ramp;
  readonly brick: Ramp;
  readonly moss: Ramp;
  readonly slate: Ramp;
  bar(x: number, y: number, w: number, h: number): void;
  arch(x: number, y: number, w: number, h: number, colour: string): void;
  planks: Wall;
  stones: Wall;
  ashlar: Wall;
  roof(x: number, y: number, w: number, h: number, tiles: Ramp, seed: number): void;
  windowPane(x: number, y: number, w: number, h: number, lit: boolean): void;
  gear(x: number, y: number, r: number, teeth: number, turn: number, body: string, shade: string): void;
  fern(x: number, y: number, size: number, seed: number): void;
  planter(x: number, y: number, w: number): void;
}

export interface WorkshopArt extends StreetArt {
  lamp(x: number, y: number): void;
  glow(x: number, y: number, r: number, strength: number): void;
  smoke(x: number, y: number): void;
  animation: Animation;
}

export interface Stop {
  town: number;
  name: string;
  trade: string;
  hand: string;
  side: -1 | 1;
  mixedWood?: boolean;
  look: Look;
  story: readonly [string, string, string];
  paint(g: WorkshopArt): void;
  cargo(g: StreetArt): void;
}

export interface Barrow {
  who: string;
  x: number;
  y: number;
  offset: number;
  look: Look;
  place: Store;
  text: string;
  awning: "moss" | "brick" | "plum" | "slate";
  display(g: StreetArt): void;
}

export const barrowLamp = { x: -24, y: -30, radius: 55 } as const;
export const barrows = Object.values(pavilions).toSorted((a, b) => a.x - b.x);
export const STOPS = Object.values(trades).toSorted((a, b) => a.town - b.town);
