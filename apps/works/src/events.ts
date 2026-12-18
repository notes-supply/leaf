/**
 * The yard's moments: what happens in the yard itself when the node in hand is finished, when a
 * standing order is filled, and when one is handed over. Things in the world move; nothing is only
 * a notice.
 */

import { goalNamed, isFilled, isNode, item, ITEM_INFO, type News, NODES, type Standing } from "@sequoia-leaf/factory";
import { patterns, type Product } from "@sequoia-leaf/factory/field.ts";
import { CREAM, GOLD } from "@sequoia-leaf/kit/palette.ts";
import { coinsText, num } from "@sequoia-leaf/kit/say.ts";
import { tell } from "@sequoia-leaf/kit/shell.ts";
import { hash, must, type Pt } from "@sequoia-leaf/kit/util.ts";

import { flights, send, speak, toss, type Walker, walker, walkers } from "./actors.ts";
import { TILE } from "./art/belts.ts";
import { PIPWICK_HAT } from "./art/hats.ts";
import { handOverAct, handOverDue } from "./auto.ts";
import { designName, designsLit, designsOf, wasAwaited } from "./designs/designs.ts";
import { doorOf } from "./figure/you.ts";
import { burst, sparkle } from "./fx.ts";
import { gateWalk, type Stretch, stretches, waitingPlaces, type Walk, walkerOrigin } from "./gate-walk.ts";
import { tellOutpostsOnce } from "./outposts/open.ts";
import { buyLand } from "./plots.ts";
import { buyDue } from "./queue-buys.ts";
import { yardSfx } from "./sound.ts";
import { S, toPage } from "./state.ts";
import { coinsFrom, deliverNotices, feed, goalNotice } from "./ui/notes.ts";
import { doNow } from "./yard.ts";
import { homeAt } from "./yours.ts";

/** The gnome who comes for an order himself, when it is his. */
const PIPWICK = "Pipwick";
/** The yard's own gnome, who carries story orders out to town, and his hat. */
const HAND = { name: "the yard's gnome", hat: 3 };
const THANKS = [
  "Thank you!",
  "Lovely. Thank you!",
  "That's the lot? Wonderful.",
  "Just what was wanted.",
  "Much obliged!",
];

/** A place in the home yard, in the pixels of the yard the page is drawing. */
function onPage(p: Pt): Pt {
  const o = homeAt();
  return { x: o.x + p.x, y: o.y + p.y };
}

/**
 * Who comes for an order: always a gnome. Pipwick for his own, in his blue hat; for anybody (or
 * anywhere) else, one of the town's gnomes, sent on their behalf.
 */
function comer(order: Standing): { name: string; hat: number; sent: boolean } {
  if (order.from === PIPWICK) return { name: PIPWICK, hat: PIPWICK_HAT, sent: false };
  return { name: "A gnome", hat: Math.floor(hash(order.id, 7, 3) * 4), sent: true };
}

/** Everybody who comes together follows the same road, a tile apart. */
const PACE = 3 * TILE;
/** News shared by all the yards, including crates ready before Leaf has told the home gate. */
const home: { hands: number; firsts: number[] | null } = { hands: 0, firsts: null };

/** Everybody at the gate belongs to the home. A false return keeps the clerk from
 * seeing an empty queue while the page is waiting for the gate to be placed. */
export function callers(): boolean {
  const { board } = S.home;
  let walk: Walk | null = null;
  let places: Pt[] | null = null;
  let road: Stretch | null = null;
  let next = 0;
  if (home.hands) {
    walk = gateWalk();
    if (!walk) return false;
    while (home.hands > 0) {
      sendHand(walk);
      home.hands--;
    }
  }
  for (const order of board) {
    if (!isFilled(order.want, order.filled) || walkers.some((p) => p.order === order.id)) continue;
    walk ??= gateWalk();
    if (!walk) return false;
    places ??= waitingPlaces(walk);
    const wait = places.find((q) => !walkers.some((p) => p.wait?.x === q.x && p.wait.y === q.y));
    if (!wait) continue;
    if (!road) {
      road = must(stretches(walk).next().value, "road to the gate");
      road.path.reverse();
    }
    const who = comer(order);
    const p = walker(who.name, who.hat, must(road.path[0], "road"), order.id);
    p.wait = wait;
    p.hidden = road.hidden;
    p.speed = PACE;
    p.pause = (next++ * TILE) / PACE;
    send(p, [...road.path, walk.gate, walk.sill, wait], () => {
      p.hidden = null;
      p.dir = 3;
      if (!walkers.some((w) => w.say))
        speak(p, who.sent ? `For ${order.from.replace(/^The /, "the ")}.` : "Is it ready?", 3.2);
    });
  }
  // An order may have gone from the board while its caller was still on the road.
  for (const p of walkers) {
    if (p.order < 0 || board.some((o) => o.id === p.order)) continue;
    walk ??= gateWalk();
    if (!walk) return false;
    p.order = -1;
    const way = walk;
    if (p.path.length) p.after = () => leaveBy(p, way);
    else leaveBy(p, way);
  }
  return true;
}

/** Walk out through the arch. Recheck the edge at the end of each stretch in case the camera followed. */
function leaveBy(p: Walker, walk: Walk): void {
  p.wait = null;
  const road = stretches(walk);
  const onward = (): void => {
    const next = road.next();
    if (next.done) {
      p.gone = true;
      return;
    }
    p.hidden = next.value.hidden;
    send(p, next.value.path, onward);
  };
  send(p, [walk.sill, walk.gate], onward);
}

/** The caller a point in the yard is on, if any. */
export function callerAt(x: number, y: number): Walker | null {
  const o = walkerOrigin();
  if (!o) return null;
  // In a group a press can reach two hats. Prefer the body nearest the press.
  let found: Walker | null = null;
  let best = Infinity;
  for (const p of walkers) {
    if (p.order < 0 || p.hidden?.(p)) continue;
    const dx = x - o.x - p.x;
    const dy = y - o.y - p.y + 7;
    const distance = dx * dx + dy * dy;
    if (Math.abs(dx) < 8 && Math.abs(dy) < 11 && distance < best) {
      best = distance;
      found = p;
    }
  }
  return found;
}

/**
 * Hands a filled standing order over, by its id: a crate comes out of the depot's door to whoever
 * is waiting, they are glad of it, the Coins fly to the purse, and they carry it off through the gate.
 * `auto`: the page does it by itself (`auto.ts`), and says so to Leaf; it looks and sounds the same.
 */
export function handOver(id: number, auto = false): boolean {
  const w = S.world;
  const order = w.board.find((o) => o.id === id);
  if (!order || !isFilled(order.want, order.filled)) return false;
  callers();
  const p = walkers.find((q) => q.order === order.id);
  if ("refused" in doNow(handOverAct(id, auto))) return false;
  const pay = order.pay;
  yardSfx.handOver();
  feed(`Handed over: ${order.title}.`, "gold");
  const s = gateWalk();
  if (!p || !s || !p.wait) {
    const door = onPage(doorOf(S.home.land));
    coinsFrom(toPage(door.x, door.y - 12), pay);
    return true;
  }
  p.order = -1;
  const hands = { x: p.wait.x, y: p.wait.y - 16 };
  const glad = (): void => {
    p.carrying = true;
    p.hop = 0.28;
    speak(p, THANKS[Math.floor(hash(order.id, 9, 3) * THANKS.length)] ?? "Thank you!", 2.2);
    const at = onPage(p);
    burst(at.x, at.y - 18, 8, [GOLD[2], CREAM], 30);
    coinsFrom(toPage(at.x, at.y - 16), pay);
    p.pause = 0.9;
    leaveBy(p, s);
  };
  // A press on the board counts at once, even if the caller has yet to reach the gate.
  const offer = (from: Pt, back?: () => void): void => {
    const give = () => {
      toss({ x: from.x, y: from.y - 12 }, hands, glad);
      back?.();
    };
    if (p.path.length) p.after = give;
    else give();
  };
  if (Math.hypot(s.gate.x - s.door.x, s.gate.y - s.door.y) <= TOSS_MOST) offer(s.door);
  else sendHand(s, offer);
  return true;
}

/** From inside the depot, down the lane. A hand bringing a side order comes back through
 * the door. One carrying the last crate of a commission walks on to town. */
function sendHand(s: Walk, offer?: (at: Pt, back: () => void) => void): void {
  const inside = { x: s.door.x, y: s.door.y - 8 };
  const hand = walker(HAND.name, HAND.hat, inside);
  hand.carrying = true;
  hand.speed = offer ? 48 : 42;
  if (!offer) speak(hand, "Off it goes!", 1.8);
  send(hand, s.lane, () => {
    if (!offer) return leaveBy(hand, s);
    offer(hand, () => {
      hand.carrying = false;
      send(hand, [...s.lane.toReversed(), inside], () => {
        hand.gone = true;
      });
    });
  });
}

/** The furthest from the door a crate is tossed to whoever waits at the gate, in art pixels. */
const TOSS_MOST = 6 * TILE;

/**
 * A moment at the gate, a few times a second: somebody comes for each filled order, with the
 * switch on, the page hands one waiting over itself (`handOverDue`), and a plot the queue cleared is
 * bought (`buyDue`). Not while `letter`, the letter about a time away, is up.
 */
export function atTheGate(letter: boolean): void {
  if (callers()) handOverDue(letter, (order) => handOver(order, true));
  // The plots the queue cleared are bought as a plot bought by hand is, and said: what, and for how much.
  buyDue(letter, (plot, price) => {
    const bought = buyLand(plot, price);
    if (bought)
      feed(`Bought ${S.world.land.plots[plot]?.name ?? ""} for ${coinsText(price)}: your queue cleared it.`, "gold");
    return bought;
  });
}

/** What the screen makes of the yard's news. */
export function onNews(news: readonly News[]): void {
  const w = S.world;
  for (const n of news) {
    if (n.kind === "done") {
      const g = goalNamed(n.goal);
      if (g === null) continue;
      // Research known: the sheet says what it unlocked, and what is studied next.
      if (!isNode(g)) {
        yardSfx.ready();
        goalNotice(g, w.line[0] ?? null);
        continue;
      }
      const gift = NODES[g]?.gift;
      yardSfx.order();
      goalNotice(g, w.hand === -1 ? null : w.hand);
      // The yard's hand carries the last crate out of the door, along the lane and through the gate.
      const s = gateWalk();
      if (s) sendHand(s);
      else home.hands++;
      const door = onPage(doorOf(S.home.land));
      sparkle(door.x, door.y - 14, 14, 10);
      // A project pays nothing: no Coins fly for it.
      if (n.pay > 0) coinsFrom(toPage(door.x, door.y - 14), n.pay);
      tell({ town: "news", text: gift ? gift.line : `The Works filled "${n.title}".`, tone: "gold" });
    } else if (n.kind === "clearing") {
      yardSfx.ready();
      feed(`${n.title}: everything for its clearing is delivered. Hand it over in Orders.`, "gold");
    } else if (n.kind === "filled") {
      yardSfx.ready();
      const order = w.board.find((o) => o.id === n.id);
      feed(
        `${n.title}: filled. ${order ? comer(order).name : "Somebody"} is coming to the gate to collect it.`,
        "gold",
      );
      callers();
    } else if (n.kind === "measured" || n.kind === "unmeasured") measureNews(n);
  }
}

/** A design's measure landed: one saved on this page is said ready, by its name; one Leaf's measure refused says why. */
function measureNews(n: Extract<News, { kind: "measured" | "unmeasured" }>): void {
  const w = S.world;
  const awaited = wasAwaited(n.design);
  if (!designsLit(w)) return;
  if (n.kind === "unmeasured") {
    yardSfx.no();
    return feed(`Design ${num(n.design)} does nothing: ${n.why}.`, "coral");
  }
  const d = designsOf(w).find((o) => o.id === n.design);
  if (!awaited || !d) return;
  yardSfx.ready();
  feed(`${designName(d, designsOf(w))}: ready in Designs.`, "gold");
}

/** The two things that take the whole yard, and what has ever come in of each, to notice the first of each. */
const CAPSTONES = [item("beacon"), item("crab")] as const;

export function parcelArrived(id: Product): void {
  const product = patterns[id];
  const door = onPage(doorOf(S.home.land));
  sparkle(door.x, door.y - 19, 18, 14);
  yardSfx.ready();
  feed(
    product.name +
      ("vehicle" in product ? " delivered. Pick a paint at the garage." : " delivered. Open Equipment to try it on."),
    "gold",
  );
}

/** The yard's firsts, each told once: the first Beacon or clockwork crab made, and outposts opening to its member (`outposts/open.ts`). */
export function yardFirsts(): void {
  capstones();
  tellOutpostsOnce();
  deliverNotices();
}

/** Tells the town the first time a Beacon or a clockwork crab is made. */
function capstones(): void {
  const w = S.world;
  const now = CAPSTONES.map((k) => w.depot[k] ?? 0);
  const { firsts } = home;
  if (firsts) {
    CAPSTONES.forEach((k, n) => {
      if (firsts[n] !== 0 || (now[n] ?? 0) <= 0) return;
      const name = (ITEM_INFO[k]?.name ?? "").toLowerCase();
      const door = onPage(doorOf(S.home.land));
      sparkle(door.x, door.y - 20, 24, 14);
      feed(`The yard has made its first ${name}.`, "gold");
      tell({ town: "news", text: `The Works made its first ${name}.`, tone: "gold" });
    });
  }
  home.firsts = now;
}

/** Only replacing the entire home on a review page resets its visitors. */
export function forget(): void {
  home.firsts = null;
  home.hands = 0;
  walkers.length = 0;
  flights.length = 0;
}
