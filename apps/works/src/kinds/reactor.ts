/**
 * The reactor on the page (`kinds/reactor.ts` in the rules): a stand-in, the powerhouse's picture, until the
 * designer's reactor of nine tiles whose glow shows its heat. Dark: nothing unlocks it yet.
 */
import { STEEL } from "../art/pal.ts";
import { powerhouseIcon } from "../art/powerhouse.ts";
import type { KindPage } from "./kind.ts";

const PLATE = [STEEL[3], STEEL[1]] as const;

export const reactor: KindPage = {
  picture: () => powerhouseIcon(),
  map: PLATE,
  dot: PLATE[0],
  dock: 29,
};
