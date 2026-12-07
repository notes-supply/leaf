/**
 * A cart you can read (`docs/COUNTRY.md` 10): pressing a cart on foot pins its card, as pressing
 * anything does (the kit's `pick`), saying whose route it is and between which two towns (the route's
 * own, as its mark sends them, named from the plan's base), and which
 * of its carts it is and how it goes: "Quillon's cart", "Guild Town to Stonehill", "Cart 3 of 5,
 * going out loaded." Up in the trap a press is where to drive, as everywhere (`press.ts`).
 */
import { townNames } from "@sequoia-leaf/country";
import type { Place } from "@sequoia-leaf/factory";
import { type Description, pick, register } from "@sequoia-leaf/kit/card.ts";
import type { Region } from "@sequoia-leaf/land";

import { cartLook } from "../art/cart.ts";
import { out } from "../figure/out.ts";
import { pressingNow } from "../press.ts";
import { S, toPage } from "../state.ts";
import type { Cart } from "./carts.ts";
import { type KnownRoute, routeId } from "./heard.ts";

/** The carts whose cards were pinned lately, by their reference (`cartRef`): the route itself and which of its carts, held as they are; the last few kept. */
const PINNED = new Map<string, { readonly route: KnownRoute; readonly c: number }>();
const PINNED_MOST = 8;
const pinned = { n: 0 };

/** A cart's card's reference (`cart:<n>`): a number the cart is held by (its route and which of its carts), never its fields joined as text. */
export function cartRef(k: Pick<Cart, "route" | "c">): string {
  const id = String(++pinned.n);
  PINNED.set(id, { route: k.route, c: k.c });
  for (const old of PINNED.keys()) if (PINNED.size > PINNED_MOST) PINNED.delete(old);
  return `cart:${id}`;
}

/** The towns' names, by number, worked out once. */
const named: { towns: ReadonlyMap<number, string> | null } = { towns: null };

/** What a cart's card says in words, by its reference's id, of the carts placed now (`shown`) on a plan; none for a cart no longer placed. */
export function cartWords(
  id: string,
  shown: readonly Cart[],
  region: Region,
): { readonly name: string; readonly tag: string; readonly glance: string } | null {
  // The route by its identity (`routeId`): the same route when the list is read again; and which of its carts.
  const held = PINNED.get(id);
  const want = held === undefined ? null : routeId(held.route);
  const k = shown.find(
    (s) => s.c === held?.c && (s.route === held.route || (want !== null && routeId(s.route) === want)),
  );
  if (k === undefined) return null;
  // The route's own towns, as its mark sends them: named from the plan's base, which every page holds.
  named.towns ??= townNames(region.layout.towns);
  const town = (n: number | undefined): string => named.towns?.get(n ?? -1) ?? "a town";
  const [a, b] = [town(k.route.towns?.[0]), town(k.route.towns?.[1])];
  return {
    name: k.route.owner === null ? "A cart" : `${k.route.owner}'s cart`,
    tag: a === b ? `Within ${a}` : `${a} to ${b}`,
    glance: `Cart ${k.c + 1} of ${k.route.carts}, ${k.loaded ? "going out loaded" : "coming back empty"}.`,
  };
}

/** What a cart's card says, by its reference's id: its words, and the cart loaded as its picture. */
export function cartCard(id: string): Description | null {
  const o = out();
  const words = o === null ? null : cartWords(id, o.carts.shown, o.region);
  if (words === null) return null;
  return { ...words, icon: cartLook().frames[2]?.[0]?.[1]?.c ?? null };
}

/** Whether the cards know what a cart is: told the first time one is pressed. */
const told = { cart: false };

/** A press on foot on a cart (`p`, the page's pixels) pins its card: says whether it was on one. */
export function pressedCart(p: Place): boolean {
  const k = pressingNow() === "foot" ? (out()?.carts.at(p) ?? null) : null;
  if (k === null) return false;
  if (!told.cart) register("cart", cartCard);
  told.cart = true;
  const corner = toPage(k.x - 21, k.y - 26);
  const scale = S.view.z / S.view.dpr;
  pick(cartRef(k), corner.x, corner.y, 42 * scale, 28 * scale);
  return true;
}
