/**
 * A dock's route as its card says it (`route-card.ts`), read from the yard you build in: the far yard's
 * name, the road, the carts and what is where, and the next cart's price against your Coins; for a cart
 * dock with none, your other yards with a loading dock free to send here; for a cart dock, what stops it
 * handing on (`stopOf`); and whether the dock stands at an outpost. And another cart bought at
 * the price its card showed (Leaf refuses one that has moved): one at a time, Leaf's yard read again
 * once it is bought.
 */
import {
  ahead,
  ARRIVED,
  at,
  CARTDOCK,
  holderOf,
  LOADING,
  nextCart,
  NONE,
  pieceOf,
  ringSize,
  roundTrip,
  type Route,
  routeAt,
  takes,
  TICK_MS,
  WAITING,
  wants,
  type Yard,
  yardsOf,
} from "@sequoia-leaf/factory";

import type { DockView, Stop } from "../kinds/route-card.ts";
import { S } from "../state.ts";
import { feed } from "../ui/notes.ts";
import { again, coins } from "../yard.ts";
import { nameWords } from "../yours.ts";
import { UNASKED } from "./card.ts";
import { type RouteCalls, routesOn } from "./leaf.ts";

/** How many things ride a route's carts now. */
const onRoad = (r: Route): number => {
  let n = 0;
  for (let c = 0; c < r.carts; c++) n += ringSize(r, 1 + c);
  return n;
};

/** Whether a yard has a loading dock standing with no route. */
const freeLoading = (y: Yard): boolean =>
  Array.from(y.kind.keys()).some(
    (i) => y.kind[i] === LOADING && (y.part[i] ?? 0) === 0 && routeAt(y, i, true) === null,
  );

/**
 * What stops the cart dock on tile `i` handing on (`Stop`): the thing in its hand, which the rules keep
 * there while the tile ahead will not take it (`kinds/cartdock.ts`): nothing stands ahead, the piece
 * there takes nothing from the dock's side (`takes`), or it does not take that thing (`wants`: an
 * outpost's house takes only what its clearing asks for). None while it hands on.
 */
function stopOf(w: Yard, i: number): Stop | null {
  const thing = w.holders.out[holderOf(w, i)] ?? NONE;
  if (thing === NONE) return null;
  const to = ahead(w, i);
  const kind = to < 0 ? NONE : (w.kind[pieceOf(w, to)] ?? NONE);
  if (kind === NONE) return { thing, ahead: NONE, side: false };
  if (!takes(w, to, i)) return { thing, ahead: kind, side: true };
  return wants(w, to, thing) ? null : { thing, ahead: kind, side: false };
}

/** The dock on tile (`x`, `y`) of the yard you build in, a loading dock (`load`) or a cart dock, as its card says it. */
export function dockView(x: number, y: number, load: boolean): DockView {
  const w = S.world;
  const i = at(w, x, y);
  const r = routeAt(w, i, load);
  const outpost = w.site !== null;
  if (r === null) {
    const loading = load ? [] : yardsOf(S.home).filter((o) => o.site !== w.site && freeLoading(o));
    return { joined: null, loading: loading.map((o) => nameWords(o.site)), outpost };
  }
  const price = nextCart(r);
  return {
    outpost,
    joined: {
      route: r.id,
      far: nameWords(load ? r.to : r.from),
      length: r.length,
      carts: r.carts,
      round: roundTrip(r.length),
      begins: Math.max(0, Math.ceil(((r.since - S.home.tick) * TICK_MS) / 1000)),
      waiting: ringSize(r, WAITING),
      onRoad: onRoad(r),
      arrived: ringSize(r, ARRIVED),
      price,
      short: price === null ? 0 : Math.max(0, price - coins()),
      stops: load ? null : stopOf(w, i),
    },
  };
}

/**
 * What the card of the dock on tile (`x`, `y`) of the yard you build in shows of its route, as one
 * string: part of the key a pinned card is kept by (`cardKey`), since a route's carts and loads are
 * read through the card's hands and not its print. Whether Coins are short, not by how many: the till
 * grows every tick. Nothing for a tile with no dock.
 */
export function dockSays(x: number, y: number, load: boolean): string {
  const w = S.world;
  const k = w.kind[at(w, x, y)];
  if (k !== (load ? LOADING : CARTDOCK)) return "";
  const d = dockView(x, y, load);
  return JSON.stringify(d.joined === null ? d : { ...d.joined, short: d.joined.short > 0 });
}

/** Leaf's route calls, and whether a cart is being bought. */
const buying: { calls: RouteCalls; on: boolean } = { calls: routesOn(), on: false };

/** Buys the route named `route` (its own name, `Route.id`) another cart at `price`, the price its card showed: bought, said and Leaf's yard read again (the dock's card stays up, its numbers new); else Leaf's words (`say`). One at a time. */
export async function buyCartHere(route: number, price: number, say: (words: string) => void): Promise<void> {
  if (buying.on) return;
  buying.on = true;
  try {
    const answer = await buying.calls.buyCart(route, price);
    if (answer.is === "bought") {
      feed(`Another cart is on the road: ${answer.carts} on this route.`, "gold");
      await again();
      return;
    }
    say(answer.is === "refused" ? `${answer.message}.` : answer.is === "shut" ? "The country is shut." : UNASKED);
  } finally {
    buying.on = false;
  }
}
