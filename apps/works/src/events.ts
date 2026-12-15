/**
 * The yard's moments: what happens in the yard itself when the node in hand is finished, when a
 * standing order is filled, and when one is handed over. Things in the world move; nothing is only
 * a notice.
 */

import { goalNamed, isFilled, isNode, item, ITEM_INFO, type News, NODES, type Standing } from "@sequoia-leaf/factory";
import { CREAM, GOLD } from "@sequoia-leaf/kit/palette.ts";
import { coinsText, num } from "@sequoia-leaf/kit/say.ts";
import { timedTask } from "@sequoia-leaf/kit/scope.ts";
import { tell } from "@sequoia-leaf/kit/shell.ts";
import { hash, type Pt } from "@sequoia-leaf/kit/util.ts";

import { flights, send, speak, toss, type Walker, walker, walkers } from "./actors.ts";
import { TILE } from "./art/belts.ts";
import { MARGIN } from "./art/ground.ts";
import { PIPWICK_HAT } from "./art/hats.ts";
import { handOverAct, handOverDue } from "./auto.ts";
import { designName, designsLit, designsOf, wasAwaited } from "./designs/designs.ts";
import { siteGateOf } from "./figure/gate.ts";
import { burst, sparkle } from "./fx.ts";
import { layout } from "./layout.ts";
import { activeYard } from "./outposts/active.ts";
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

/** How far apart the points a walker is sent along the lane are, in its points (3 pixels each). */
const LANE_STRIDE = 6;

/**
 * The depot's doorstep, the two sides of the gate, the way out through it (`out`) and across it, and the
 * lane between door and gate (`lane`, door first), in the page's pixels: your home's, wherever you stand (an
 * outpost's house sells nothing, and takes only what its clearing asks for), its land's corner where it lies
 * on the page (`homeAt`).
 */
function spots(): { door: Pt; inside: Pt; outside: Pt; away: Pt; out: readonly [number, number]; lane: Pt[] } {
  const w = S.home;
  const L = layout(w);
  const o = homeAt();
  const door = { x: o.x + w.land.depot[0] * TILE + 8, y: o.y + (w.land.depot[1] + 2) * TILE + 3 };
  const { out } = L.gate;
  const at = (k: number): Pt => ({ x: o.x + L.gate.x + out[0] * k, y: o.y + L.gate.y + out[1] * k });
  // The trunk runs from the gate to the door: walked from the door, its first points (past the sill) left out.
  const trunk = L.lane.ways[0]?.at;
  const lane: Pt[] = [];
  if (trunk)
    for (let k = trunk.length / 2 - 1; k >= 4; k -= LANE_STRIDE)
      lane.push({ x: o.x + (trunk[2 * k] ?? 0), y: o.y + (trunk[2 * k + 1] ?? 0) });
  return {
    door,
    inside: at(-5),
    outside: at(9),
    // Not past the edge of the picture, when the gate stands at a yard alone's southern edge.
    away: at(out[1] > 0 && siteGateOf(w.land) === null ? MARGIN.b - 8 : 40),
    out,
    lane,
  };
}

/** Where a walker at `p` goes away by: out along the way out of the gate, as far as `away` is out. */
const awayFrom = (p: Pt, s: ReturnType<typeof spots>): Pt => {
  const far = (s.away.x - p.x) * s.out[0] + (s.away.y - p.y) * s.out[1];
  return { x: p.x + s.out[0] * far, y: p.y + s.out[1] * far };
};

/**
 * Who comes for an order: always a gnome. Pipwick for his own, in his blue hat; for anybody (or
 * anywhere) else, one of the town's gnomes, sent on their behalf.
 */
function comer(order: Standing): { name: string; hat: number; sent: boolean } {
  if (order.from === PIPWICK) return { name: PIPWICK, hat: PIPWICK_HAT, sent: false };
  return { name: "A gnome", hat: Math.floor(hash(order.id, 7, 3) * 4), sent: true };
}

/** Where the nth to arrive stands to wait, outside the gate: in a row across the way out, the first in the middle. */
const waitAt = (n: number): Pt => {
  const s = spots();
  const [across, back] = [(n % 2 ? -1 : 1) * Math.ceil(n / 2) * 13, n > 0 ? 3 : 0];
  return {
    x: s.outside.x + Math.abs(s.out[1]) * across + s.out[0] * back,
    y: s.outside.y + Math.abs(s.out[0]) * across + s.out[1] * back,
  };
};

/** Somebody comes to the gate for every filled order on the board, and waits there for as long as it takes. */
export function callers(): void {
  const w = S.world;
  for (const order of w.board) {
    if (!isFilled(order.want, order.filled)) continue;
    if (walkers.some((p) => p.order === order.id)) continue;
    const waiting = walkers.filter((p) => p.order >= 0 && !p.gone).length;
    const who = comer(order);
    const s = spots();
    const side = waiting % 2 ? -8 : 8;
    const p = walker(
      who.name,
      who.hat,
      { x: s.away.x + Math.abs(s.out[1]) * side, y: s.away.y + Math.abs(s.out[0]) * side },
      order.id,
    );
    send(p, [waitAt(waiting)], () => {
      p.dir = 3;
      speak(p, who.sent ? `For ${order.from.replace(/^The /, "the ")}.` : "Is it ready?", 3.2);
    });
  }
  // Anybody still waiting for an order that is no longer on the board goes home.
  for (const p of walkers)
    if (p.order >= 0 && !p.gone && !p.carrying && !w.board.some((o) => o.id === p.order)) leaveBy(p);
}

function leaveBy(p: Walker): void {
  const s = spots();
  p.order = -1;
  send(p, [awayFrom(p, s)], () => {
    p.gone = true;
  });
}

/** The caller a point in the yard is on, if any. */
export function callerAt(x: number, y: number): Walker | null {
  return walkers.find((p) => p.order >= 0 && !p.gone && Math.abs(p.x - x) < 8 && y > p.y - 18 && y < p.y + 4) ?? null;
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
  const s = spots();
  if (!p) {
    coinsFrom(toPage(s.door.x, s.door.y - 12), pay);
    return true;
  }
  p.order = -1;
  const hands = { x: p.x, y: p.y - 16 };
  const glad = (): void => {
    p.carrying = true;
    p.hop = 0.28;
    speak(p, THANKS[Math.floor(hash(order.id, 9, 3) * THANKS.length)] ?? "Thank you!", 2.2);
    burst(p.x, p.y - 18, 8, [GOLD[2], CREAM], 30);
    coinsFrom(toPage(p.x, p.y - 16), pay);
    window.setTimeout(
      timedTask("order", () => {
        p.speed = 30;
        send(p, [awayFrom(p, s)], () => {
          p.gone = true;
        });
      }),
      900,
    );
  };
  // A gate within a toss of the door, the crate is tossed from it; further, the yard's hand carries it out along the lane and tosses it from inside the gate.
  if (Math.hypot(s.inside.x - s.door.x, s.inside.y - s.door.y) <= TOSS_MOST) {
    toss({ x: s.door.x, y: s.door.y - 12 }, hands, glad);
    return true;
  }
  const hand = walker(HAND.name, HAND.hat, { x: s.door.x, y: s.door.y - 4 });
  hand.carrying = true;
  hand.speed = 48;
  send(hand, [s.door, ...s.lane, s.inside], () => {
    hand.carrying = false;
    toss({ x: hand.x, y: hand.y - 12 }, hands, glad);
    send(hand, [...s.lane.toReversed(), s.door], () => {
      hand.gone = true;
    });
  });
  return true;
}

/** The furthest from the door a crate is tossed to whoever waits at the gate, in art pixels. */
const TOSS_MOST = 6 * TILE;

/**
 * A moment at the gate, a few times a second: somebody comes for each filled order, with the
 * switch on, the page hands one waiting over itself (`handOverDue`), and a plot the queue cleared is
 * bought (`buyDue`). Not while `letter`, the letter about a time away, is up.
 */
export function atTheGate(letter: boolean): void {
  callers();
  handOverDue(letter, (order) => handOver(order, true));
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
      const s = spots();
      const p = walker(HAND.name, HAND.hat, { x: s.door.x, y: s.door.y - 4 });
      p.carrying = true;
      p.speed = 42;
      speak(p, "Off it goes!", 1.8);
      send(p, [s.door, ...s.lane, s.inside, s.away], () => {
        p.gone = true;
      });
      sparkle(s.door.x, s.door.y - 14, 14, 10);
      // A project pays nothing: no Coins fly for it.
      if (n.pay > 0) coinsFrom(toPage(s.door.x, s.door.y - 14), n.pay);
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
let firsts: number[] | null = null;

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
  if (firsts) {
    CAPSTONES.forEach((k, n) => {
      if (firsts?.[n] !== 0 || (now[n] ?? 0) <= 0) return;
      const name = (ITEM_INFO[k]?.name ?? "").toLowerCase();
      const s = spots();
      sparkle(s.door.x, s.door.y - 20, 24, 14);
      feed(`The yard has made its first ${name}.`, "gold");
      tell({ town: "news", text: `The Works made its first ${name}.`, tone: "gold" });
    });
  }
  firsts = now;
}

activeYard.use((life) => life.hold(forget));

/** Forgets what was noticed: the yard has been swapped for another. */
export function forget(): void {
  firsts = null;
  walkers.length = 0;
  flights.length = 0;
}
