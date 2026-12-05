/**
 * Whether the arrows on belts move or stand still: chosen on this device in the settings menu's View
 * tab (`ui/settings.ts`), and kept with the screen's own settings (`works.screen.v1`). Until the
 * player chooses, they stand still where the system asks for less motion, and move everywhere else.
 * Standing still, the belts of every grade are drawn at the first step of their march (`marchAt`);
 * what rides them moves on as ever.
 */
import { lessMotion } from "@sequoia-leaf/kit/dom.ts";

import { marching } from "./art/belts.ts";
import { keepScreen, screen } from "./yard.ts";

/** Whether belt arrows stand still: as the player chose, or until they choose, as the system asks (`less`, for less motion). */
export const arrowsStill = (less = lessMotion()): boolean =>
  screen.arrows === undefined ? less : screen.arrows === "still";

/** The player's choice, kept on this device. */
export function setArrowsStill(still: boolean): void {
  screen.arrows = still ? "still" : "moving";
  keepScreen();
}

/** Has the belts' march follow the choice (`marching`), from now on. */
export function followArrows(): void {
  marching.still = () => arrowsStill();
}
