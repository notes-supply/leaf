/**
 * A cart you can read (`docs/COUNTRY.md` 10): pressing a cart on foot pins its card, as pressing
 * anything does (the kit's `pick`), saying whose route it is and between which two towns, and which
 * of its carts it is and how it goes: "Quillon's cart", "Guild Town to Stonehill", "Cart 3 of 5,
 * going out loaded." Up in the trap a press is where to drive, as everywhere (`press.ts`).
 */
import { meeting, townNames } from "@sequoia-leaf/country";
import type { Place } from "@sequoia-leaf/factory";
import { type Description, pick, register } from "@sequoia-leaf/kit/card.ts";

import { cartLook } from "../art/cart.ts";
import { out } from "../figure/out.ts";
import { pressingNow } from "../press.ts";
import { S, toPage } from "../state.ts";
import type { Cart } from "./carts.ts";

/** A cart's card's reference: its route's two sites and start, and which of its carts (`cart:<from>.<to>.<since>.<c>`). */
export const cartRef = (k: Pick<Cart, "route" | "c">): string =>
  `cart:${k.route.from}.${k.route.to}.${k.route.since}.${k.c}`;

/** The towns' names, by number, worked out once. */
const named: { towns: ReadonlyMap<number, string> | null } = { towns: null };

/** What a cart's card says, by its reference's id; none for a cart no longer known. */
export function cartCard(id: string): Description | null {
  const o = out();
  const [from, to, since, c] = id.split(".").map(Number);
  const k = o?.carts.shown.find(
    (s) => s.route.from === from && s.route.to === to && s.route.since === since && s.c === c,
  );
  if (o === null || k === undefined) return null;
  const plan = o.region.layout;
  named.towns ??= townNames(plan.towns);
  const town = (n: number): string => named.towns?.get(meeting(plan, n)?.town ?? -1) ?? "a town";
  const [a, b] = [town(k.route.from), town(k.route.to)];
  const look = cartLook().frames[2]?.[0]?.[1];
  return {
    name: k.route.owner === null ? "A cart" : `${k.route.owner}'s cart`,
    icon: look?.c ?? null,
    tag: a === b ? `Within ${a}` : `${a} to ${b}`,
    glance: `Cart ${k.c + 1} of ${k.route.carts}, ${k.loaded ? "going out loaded" : "coming back empty"}.`,
  };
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
