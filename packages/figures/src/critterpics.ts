/**
 * A critter as pictures ready to draw: one form of a species baked as a figure's typed rows are
 * (`bakeArt` in `sprites.ts`), so it has all a figure has, standing, a breath later, casting, tipped
 * over, hit, dark for one not met yet, facing either way, by day or moonlit. A page moves it as it
 * moves a figure: `beatAt` for which standing picture, `hoverOf` for one that flies, a `Bend` as it goes.
 */
import type { Ctx } from "@sequoia-leaf/kit/util.ts";

import { critterArt, MOONLIT_PAL, moonlitArt } from "./critters.ts";
import { FIGURE_PAL } from "./pal.ts";
import { bakeArt, type Baked, drawFrames, type Frames, framesPortrait, type Shown } from "./sprites.ts";

/** How a critter is shown: as a figure is (`Shown`), but for what only the stump's figures have, and moonlit or not. */
export type CritterShown = Pick<
  Shown,
  "pose" | "beat" | "left" | "flash" | "hurt" | "bend" | "dark" | "lit" | "alpha"
> & {
  moonlit?: boolean;
};

const baked = new Map<string, Baked>();
/** The pictures of one form of a species (the first is 1), facing right or left, by day or moonlit. */
export function critterFrames(species: string, form: number, moonlit = false, left = false): Frames {
  const key = `${species} ${form}${moonlit ? " moonlit" : ""}`;
  let b = baked.get(key);
  if (!b) {
    const art = critterArt(species, form);
    b = moonlit ? bakeArt(moonlitArt(art), MOONLIT_PAL) : bakeArt(art, FIGURE_PAL);
    baked.set(key, b);
  }
  return left ? b.left : b.right;
}

/** Draws a critter with its feet at `x`, `y`. */
export function drawCritter(g: Ctx, species: string, form: number, x: number, y: number, o: CritterShown = {}): void {
  drawFrames(g, critterFrames(species, form, o.moonlit, o.left), x, y, o);
}

/** A critter standing still on a small canvas of its own, for a card or a button. */
export const critterPortrait = (species: string, form: number, o: CritterShown = {}): HTMLCanvasElement =>
  framesPortrait(critterFrames(species, form, o.moonlit, o.left), o);
