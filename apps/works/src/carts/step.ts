/**
 * The carts' frame on the page (`carts.ts`): the routes the page knows (`heard.ts`: Leaf's list, asked
 * a minute after each asking, joined with your own from your state), the view as the camera has it,
 * and Leaf's clock as the page last heard it (`leafClock`).
 */
import type { Place } from "@sequoia-leaf/factory";
import { outside } from "@sequoia-leaf/kit/net.ts";
import { leafClock } from "@sequoia-leaf/kit/realtime.ts";

import { cartSizeAt } from "../map/cartmarks.ts";
import { countryFar } from "../map/country.ts";
import { S } from "../state.ts";
import type { Carts } from "./carts.ts";
import { homeRoutes, knownRoutes, type ListNet, type OwnRoutes, ownRoutes, RouteList } from "./heard.ts";

/** Leaf's clock as the carts read it, in milliseconds: as the page last heard it. A review page's clips, which step the page's own clock, may set it to theirs. */
export const cartsClock = { now: (): number => leafClock(outside.now()) };

/** Leaf's list of every route, one for the page: it outlives any one time out in the country. */
const LIST = new RouteList();
/** The list as the page holds it: for a review page and a test. */
export const routeList = (): RouteList => LIST;

/** Leaf, through the kit's `outside`, asked with the tag held. */
const leafList: ListNet = {
  get: (path, tag) =>
    outside.fetch(path, {
      headers: tag === null ? {} : { "if-none-match": `"${tag}"` },
      signal: AbortSignal.timeout(outside.deadline),
    }),
};

/**
 * Your own routes now (`me`: your player, and your name), from your home (`homeRoutes`: the state's,
 * and its site's number, `homeSite`, from the far map): what each frame of the carts joins with Leaf's
 * list. Not known (null) while the far map knows no home site of yours.
 */
export const ownNow = (
  me: { readonly player: string; readonly name: string | null },
  homeSite: number | null = countryFar.now?.homeSite ?? null,
): OwnRoutes | null => ownRoutes(homeRoutes(S, homeSite), me);

/** Whether carts are placed at the view's rung now: where the markers draw any (`cartSizeAt`), none at the Country rung. */
export const cartsDrawn = (): boolean => cartSizeAt(16 * S.view.z) !== null;

/** A frame of `dt` seconds of the carts round you (`me`, the page's pixels), of the routes the page knows, your own (`own`, `ownRoutes`) among them. */
export function stepCarts(carts: Carts, dt: number, me: Place, own: OwnRoutes | null): void {
  LIST.step(leafList, performance.now());
  const view = { x: S.cam.x, y: S.cam.y, w: S.view.w, h: S.view.h };
  carts.step(dt, knownRoutes(LIST.listed, own), view, me, cartsClock.now(), cartsDrawn());
}
