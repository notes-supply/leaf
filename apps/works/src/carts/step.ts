/**
 * The carts' frame on the page (`carts.ts`): the routes the marks heard say (`heard.ts`), the view as
 * the camera has it, and Leaf's clock as the page last heard it (`leafClock`).
 */
import type { Place } from "@sequoia-leaf/factory";
import type { Mark } from "@sequoia-leaf/kit/country.ts";
import { outside } from "@sequoia-leaf/kit/net.ts";
import { leafClock } from "@sequoia-leaf/kit/realtime.ts";

import { S } from "../state.ts";
import type { Carts } from "./carts.ts";
import { heardRoutes } from "./heard.ts";

/** Leaf's clock as the carts read it, in milliseconds: as the page last heard it. A review page's clips, which step the page's own clock, may set it to theirs. */
export const cartsClock = { now: (): number => leafClock(outside.now()) };

/** No marks: before the page is in the country's room. */
const NONE: ReadonlyMap<string, Mark> = new Map();

/** A frame of `dt` seconds of the carts round you (`me`, the page's pixels), of the routes the room's marks say. */
export function stepCarts(carts: Carts, dt: number, marks: ReadonlyMap<string, Mark> | undefined, me: Place): void {
  const view = { x: S.cam.x, y: S.cam.y, w: S.view.w, h: S.view.h };
  carts.step(dt, heardRoutes(marks ?? NONE), view, me, cartsClock.now());
}
