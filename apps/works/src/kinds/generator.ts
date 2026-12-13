/**
 * The generator on the page (`kinds/generator.ts` in the rules): a stand-in, the powerhouse's picture, until the
 * designer's generator of six tiles. Dark: nothing unlocks it yet.
 */
import { STEEL } from "../art/pal.ts";
import { powerhouseIcon } from "../art/powerhouse.ts";
import type { KindPage } from "./kind.ts";

const PLATE = [STEEL[2], STEEL[0]] as const;

export const generator: KindPage = {
  picture: () => powerhouseIcon(),
  map: PLATE,
  dot: PLATE[0],
  dock: 30,
};
