/**
 * An outpost's house (`kinds/house.ts`): its own picture, not the depot's. It stands where a depot
 * would, on the nine tiles nearest the gate, and like a depot it powers and lights its yard; but it
 * takes and sells nothing, so it has no wide delivery door, no order board and no wheel of the Works.
 * A lodge of logs on a stone foot, under a thatched roof, its chimney on the side away from the
 * depot's, a plank door with a lantern beside it and two lit windows. The same size and foot as the
 * depot's picture (`machines.ts`, 52 by 64, standing on its middle), so it sits on its tiles as one.
 */
import { BARK, GOLD, SKY } from "@sequoia-leaf/kit/palette.ts";
import { R, shingles } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { stones } from "./machines.ts";
import { DARK, spr, type Sprite } from "./pal.ts";

/** Thatch, dark to light. */
const THATCH = [BARK[1], BARK[3], GOLD[0], GOLD[1]] as const;

/** A wall of logs laid flat, each with its lit top and its shadowed seam. */
function logs(g: Ctx, x: number, y: number, w: number, h: number): void {
  for (let ly = y; ly < y + h; ly += 3) {
    R(g, x, ly, w, 3, (ly - y) % 6 === 0 ? BARK[3] : BARK[2]);
    R(g, x, ly, w, 1, BARK[4]);
    R(g, x, ly + 2, w, 1, BARK[1]);
  }
}

/** A small window lit from within, four panes in a dark frame. */
function pane(g: Ctx, x: number, y: number): void {
  R(g, x, y, 8, 7, BARK[0]);
  R(g, x + 1, y + 1, 6, 5, GOLD[1]);
  R(g, x + 1, y + 1, 6, 2, GOLD[2]);
  R(g, x + 4, y + 1, 1, 5, BARK[1]);
  R(g, x + 1, y + 3, 6, 1, BARK[1]);
}

/** An outpost's house, standing on its middle. */
export function outpostHouse(): Sprite {
  const { c, g } = makeCanvas(52, 64);
  stones(g, 4, 56, 44, 8, 31);
  logs(g, 6, 38, 40, 18);
  for (const x of [4, 45]) {
    R(g, x, 37, 3, 20, BARK[1]);
    R(g, x, 37, 1, 20, BARK[3]);
  }
  pane(g, 9, 43);
  pane(g, 35, 43);
  // The door: planks in a dark frame, the warm light of the house in the gap under it, and its latch.
  R(g, 21, 43, 11, 15, BARK[0]);
  R(g, 22, 44, 9, 13, BARK[2]);
  for (const x of [24, 27]) R(g, x, 44, 1, 13, BARK[1]);
  R(g, 22, 56, 9, 1, GOLD[1]);
  R(g, 29, 50, 1, 2, GOLD[2]);
  // A lantern on a bracket beside the door, the light the outpost keeps.
  R(g, 33, 44, 3, 1, BARK[0]);
  R(g, 34, 45, 2, 3, GOLD[2]);
  R(g, 34, 45, 2, 1, GOLD[3]);
  // The step.
  R(g, 20, 57, 13, 2, BARK[3]);
  R(g, 20, 57, 13, 1, BARK[4]);
  // The thatch, its ridge, and the shadow of its eaves.
  shingles(g, 0, 12, 52, 26, (r) => Math.round((26 - r) * 0.5), THATCH, 7);
  R(g, 13, 11, 26, 2, BARK[1]);
  R(g, 13, 11, 26, 1, BARK[3]);
  R(g, 0, 37, 52, 1, SKY[0]);
  // The chimney, of the foot's stone, on the side away from the depot's.
  stones(g, 8, 3, 7, 22, 37);
  R(g, 7, 1, 9, 3, BARK[0]);
  R(g, 9, 2, 5, 1, DARK);
  return spr(c, 26, 64);
}

/** The house's picture, made the first time it is drawn. */
const made: { house: Sprite | null } = { house: null };
export const houseSprite = (): Sprite => (made.house ??= outpostHouse());
