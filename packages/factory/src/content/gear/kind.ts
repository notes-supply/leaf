/** A product owns its research, machine order, art and capabilities. The
 * durable identifier is its name. Order only fixes wire and belt numbers. */
import type { Brush, Sound } from "@sequoia-leaf/core/craft.ts";
import type { Beast, Bench } from "@sequoia-leaf/core/field.ts";
import type { Dir } from "@sequoia-leaf/core/poses.ts";

import type { StockName } from "../items.ts";
import type { Maker } from "../recipes.ts";
import type * as positions from "./slots/list.ts";

export type Slot = keyof typeof positions;
type Materials = Partial<Record<StockName, number>>;
export interface Design {
  order: number;
  name: string;
  many: string;
  detail: string;
  bench: Bench;
  sample: Beast;
  step: 0 | 1 | 2 | 3 | 4 | 5;
  study: { tier: number; cost: Materials; needs: readonly string[] };
  make: { by: Maker; ticks: number; from: Materials };
}
export interface Inks extends Brush {
  readonly IRON: readonly [string, string, string, string, string];
  readonly STEEL: readonly [string, string, string, string];
  readonly LILAC: readonly [string, string, string, string, string];
  readonly CLAY: readonly [string, string, string, string];
  readonly TEAL: string;
  ink(key: string): string;
}

export type Shot = {
  pattern: { count: number; spread: number; interval: number };
  flight: { speed: number; radius: number; turn: number; lift: number };
  impact: { hits: number; jump?: number; burst?: number };
  trail: {
    shape?: "fletching" | "pebble" | "crescent";
    length: number;
    fire?: boolean;
    small?: boolean;
    crackle?: boolean;
  };
  every?: number;
  distance?: number;
};
type Held = (g: Inks, edge: string) => void;
export interface Arm {
  power: number;
  reach: number;
  arc: number;
  wind: number;
  recover: number;
  cost: number;
  shot?: Shot;
  stagger?: boolean;
  third?: number;
  thrust?: boolean;
  recoil?: number;
  muzzle?: number;
  paint: Held;
  hue: string;
  voice: Sound;
}
export interface Step {
  distance: number;
  cost: number;
  cooldown: number;
}
export interface Protection {
  life: number;
  recovery: number;
}
export interface BodyPose {
  dir: Dir;
  side: boolean;
  back: boolean;
  left: number;
  right: number;
  y: number;
  sitting: boolean;
  air: boolean;
}
export type Layer = (g: Inks, body: BodyPose) => void;
export interface Fit {
  weapon?: Arm;
  lining?: Protection;
  step?: Step;
  /** Small add-ons run after the base pieces, regardless of slot order. */
  adjust?: (stats: Protection & Step) => void;
  layer?: Layer;
  icon?(g: Inks): void;
}
export interface Motion {
  road: number;
  field: number;
  rough: number;
  reverse: number;
  acceleration: number;
  roll: number;
  brake: number;
  wheelbase: number;
  width: number;
  steering: number;
  yaw: number;
}
/** Draw in the vehicle's local pixel coordinates. The renderer projects
 * these solids into the game's palette and separates them at the seat. */
export interface Coachwork {
  box: (x: number, y: number, z: number, width: number, depth: number, height: number, colour: number) => void;
  paint: number;
  tyre: number;
  pipe: number;
  steel: number;
  seat: number;
  head: number;
  tail: number;
  stripe: number;
}
export interface Vehicle {
  /** Old keys predate model numbers. Only the original chassis accepts one. */
  unmarked?: boolean;
  motion: Motion;
  body: {
    colour: string;
    seatHeight: number;
    shadow: readonly [width: number, depth: number];
    tracks: number;
    shape: (kit: Coachwork) => void;
  };
  words: { fit: string; ready: string };
  engine: { idle: number; rev: number; gain: number; wave: "sine" | "triangle" | "sawtooth" };
}
export interface Fact {
  label: string;
  value: string;
}
export const fact = (label: string, value: string | number): Fact => ({ label, value: String(value) });
export const seconds = (ms: number) => (ms / 1000).toFixed(2) + "s";
export const tiles = (px: number) => (px / 16).toFixed(1) + " tiles";
export interface Art {
  rows: string[];
  hue: string;
  facts: readonly Fact[];
}
export type Garment = Art & { slot: Slot; fit: Fit };
type Use = Garment | (Art & { vehicle: Vehicle });
export function good<const I extends string, U extends Use>(id: I, design: Design, use: U) {
  return { id, ...design, tier: design.study.tier, ...use };
}
export function supply<const S extends string, F extends Fit>(slot: S, fit: F, art: Art) {
  return { slot, fit, ...art };
}
export function position<const I extends string, const E extends string, F extends Fit>(
  id: I,
  order: number,
  title: string,
  empty: E,
  label: string,
  fit: F,
) {
  return { id, order, title, empty, label, fit };
}
export function drive(rows: string[], vehicle: Vehicle) {
  const m = vehicle.motion;
  return {
    rows,
    vehicle,
    hue: vehicle.body.colour,
    facts: [
      fact("Road", tiles(m.road) + "/s"),
      fact("Grass", tiles(m.field) + "/s"),
      fact("Rough", tiles(m.rough) + "/s"),
    ],
  };
}
