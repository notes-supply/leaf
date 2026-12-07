/**
 * Leaf's routes for cart routes (`docs/COUNTRY.md` 10), as the page reads them: where a loading dock
 * may send (each of your other yards, the road's length, a cart's time there and back, or why not), a
 * route joined, and a cart bought at the price shown. Each answer is read into one value, whatever
 * came: a refusal is its code and Leaf's own words; anything that is not one of the route's answers is
 * `failed`, never a guess; shut, `shut`, as the outposts' are (`outposts/leaf.ts`).
 */
import type { Dock } from "@sequoia-leaf/factory";
import { type Answer, ask, isRecord } from "@sequoia-leaf/kit/net.ts";

import { type Asking, comingOf, num, shut } from "../home/routes.ts";
import { type Refused, refusedOf, whyNot } from "../outposts/leaf.ts";

/** Why something may not be, as Leaf says it. */
export type Said = { readonly code: string; readonly message: string } | null;

/** A tile of a yard. */
export interface Tile {
  readonly x: number;
  readonly y: number;
}

/** A yard a loading dock may send to: its site (null: the home), its town, the cart dock a route would join, the road's length and a cart's time there and back in seconds; or why it cannot be. */
export interface SendYard {
  readonly site: number | null;
  readonly town: number;
  readonly drop: Tile | null;
  readonly length: number | null;
  readonly round: number | null;
  readonly refused: Said;
}

/** Where a loading dock may send: what a cart carries, why the dock may send nowhere if so, and each of your other yards. */
export type Sends =
  | { readonly is: "sends"; readonly carries: number; readonly refused: Said; readonly yards: readonly SendYard[] }
  | { readonly is: "coming"; readonly seconds: number }
  | Refused
  | { readonly is: "shut" }
  | { readonly is: "failed" };

/** What joining two docks came to. */
export type Joining =
  | {
      readonly is: "joined";
      readonly route: number;
      readonly dock: Dock;
      readonly length: number;
      readonly rev: number;
    }
  | { readonly is: "coming"; readonly seconds: number }
  | Refused
  | { readonly is: "shut" }
  | { readonly is: "failed" };

/** What buying a route another cart came to. */
export type Buying =
  | { readonly is: "bought"; readonly carts: number; readonly rev: number }
  | Refused
  | { readonly is: "shut" }
  | { readonly is: "failed" };

/** A tile as an answer names it, or null. */
function tileOf(v: unknown): Tile | null {
  const [x, y] = isRecord(v) ? [num(v.x), num(v.y)] : [null, null];
  return x === null || y === null ? null : { x, y };
}

/** A number or null as an answer says it: the number, null, or undefined for one that does not read. */
const numOrNull = (v: unknown): number | null | undefined => (v === null ? null : (num(v) ?? undefined));

/** A yard of the list, or null. */
function sendYardOf(v: unknown): SendYard | null {
  if (!isRecord(v)) return null;
  const [site, town, length, round] = [numOrNull(v.site), num(v.town), numOrNull(v.length), numOrNull(v.round)];
  const drop = v.drop === null ? null : tileOf(v.drop);
  const refused = whyNot(v.refused);
  if (site === undefined || town === null || length === undefined || round === undefined || refused === undefined)
    return null;
  return drop === null && v.drop !== null ? null : { site, town, drop, length, round, refused };
}

/** `GET /v1/game/country/routes/sends`, read. */
export function readSends(a: Answer): Sends {
  if (shut(a)) return { is: "shut" };
  if (!isRecord(a.body)) return { is: "failed" };
  if (a.status === 202 && a.body.code === "coming") return comingOf(a.body);
  if (a.status !== 200) return refusedOf(a) ?? { is: "failed" };
  const { body } = a;
  const carries = num(body.carries);
  const refused = whyNot(body.refused);
  const yards = Array.isArray(body.yards) ? body.yards.map(sendYardOf) : null;
  if (carries === null || refused === undefined || yards === null || yards.some((y) => y === null))
    return { is: "failed" };
  return { is: "sends", carries, refused, yards: yards.filter((y) => y !== null) };
}

/** `POST /v1/game/country/routes`, read. */
export function readJoining(a: Answer): Joining {
  if (shut(a)) return { is: "shut" };
  if (!isRecord(a.body)) return { is: "failed" };
  if (a.status === 202 && a.body.code === "coming") return comingOf(a.body);
  if (a.status !== 200) return refusedOf(a) ?? { is: "failed" };
  const [route, dock, length, rev] = [num(a.body.route), dockOf(a.body.dock), num(a.body.length), num(a.body.rev)];
  return route === null || dock === null || length === null || rev === null
    ? { is: "failed" }
    : { is: "joined", route, dock, length, rev };
}

/** Where a route loads, as Leaf says it (its yard's site, null for the home; its tile), or none. */
function dockOf(v: unknown): Dock | null {
  if (!isRecord(v)) return null;
  const [site, tile] = [numOrNull(v.site), num(v.tile)];
  return site === undefined || tile === null ? null : { site, tile };
}

/** `POST /v1/game/country/routes/carts`, read. */
export function readBuying(a: Answer): Buying {
  if (shut(a)) return { is: "shut" };
  if (!isRecord(a.body)) return { is: "failed" };
  if (a.status !== 200) return refusedOf(a) ?? { is: "failed" };
  const [carts, rev] = [num(a.body.carts), num(a.body.rev)];
  return carts === null || rev === null ? { is: "failed" } : { is: "bought", carts, rev };
}

/** A route's two docks, as Leaf names them: each yard by its site (null: the home), each dock by its tile there. */
export interface Ends {
  readonly from: number | null;
  readonly load: Tile;
  readonly to: number | null;
  readonly drop: Tile;
}

/** The routes' calls, asked through `asking`. A cart sends the price the page showed: Leaf refuses one that has moved since. */
export interface RouteCalls {
  sends(from: number | null, load: Tile): Promise<Sends>;
  join(ends: Ends): Promise<Joining>;
  /** Another cart for the route of a name (`route`: the route's own, given when it was joined and never again). */
  buyCart(route: number, price: number): Promise<Buying>;
}

const posted = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

export const routesOn = (asking: Asking = ask): RouteCalls => ({
  sends: async (from, load) =>
    readSends(await asking(`/v1/game/country/routes/sends?from=${from ?? "home"}&x=${load.x}&y=${load.y}`)),
  join: async (ends) => readJoining(await asking("/v1/game/country/routes", posted(ends))),
  buyCart: async (route, price) => readBuying(await asking("/v1/game/country/routes/carts", posted({ route, price }))),
});
