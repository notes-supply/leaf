import type { BaseLook } from "@sequoia-leaf/figures/sprites.ts";
import { GREEN } from "@sequoia-leaf/kit/palette.ts";
import type { Fight, FightEvent, TraitId } from "@sequoia-leaf/raid";
import type { Catalog } from "@sequoia-leaf/raid/content/catalog.ts";
import { figureIn, isFigureId, type UnitKind } from "@sequoia-leaf/raid/content/figures.ts";
import { mirror, type Side } from "@sequoia-leaf/raid/hex.ts";

import { TRAIT_COLOUR } from "./art/pal.ts";
import { cellXY, type Pt } from "./geometry.ts";
import type { Speed } from "./keep.ts";
import type { Shot } from "./marks.ts";
import type { Actor } from "./motion.ts";
import type { Playback } from "./playback.ts";

export interface Flash {
  cell: number;
  t0: number;
  col: string;
}
export interface Sign {
  pic: HTMLCanvasElement;
  id: number;
  t0: number;
}

export type Stage = "off" | "run-in" | "run" | { done: number };

export const FV: {
  pb: Playback | null;
  actors: (Actor | undefined)[];
  speed: Speed;
  stage: Stage;
  shots: Shot[];
  flashes: Flash[];
  signs: Sign[];
  dusk: number;
  wane: number;
  clacked: boolean;
  bump: { at: number; px: number };
  bases: BaseLook;
  done: (() => void) | null;
  seen: FightEvent[];
  woke: ((trait: TraitId) => void) | null;
  ours: Side;
} = {
  pb: null,
  actors: [],
  speed: 1,
  stage: "off",
  shots: [],
  flashes: [],
  signs: [],
  dusk: 0,
  wane: 0,
  clacked: false,
  bump: { at: -99, px: 0 },
  bases: "plain",
  done: null,
  seen: [],
  woke: null,
  ours: 0,
};

export const fightNow = (): Fight | null => FV.pb?.fight ?? null;
export const clockNow = (): number => FV.pb?.clock ?? 0;

export const shownCell = (cell: number): number => (FV.ours === 0 ? cell : mirror(cell));

export const FOOT = 3;
export const feetAt = (cell: number): Pt => {
  const p = cellXY(shownCell(cell));
  return { x: p.x, y: p.y + FOOT };
};
export const colourOf = (cat: Catalog, kind: UnitKind): string =>
  isFigureId(kind) ? TRAIT_COLOUR[figureIn(cat, kind).kin] : GREEN[3];

export function travel(a: Actor, to: Pt, t0: number, ticks: number, arc: number, under = false): void {
  a.move = { from: { x: a.x, y: a.y }, to, t0, dur: Math.max(1, ticks), arc, smooth: false, under };
  if (Math.abs(to.x - a.x) > 1) a.left = to.x < a.x;
}

export function face(a: Actor, toward: Actor | undefined): void {
  if (toward && Math.abs(toward.x - a.x) > 1) a.left = toward.x < a.x;
}
