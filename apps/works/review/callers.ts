/** The callers picture plays a whole hand-over on the held tour page. Only the tour
 * has these handles. Check each step so a vanishing walker cannot pass between shots. */
import { isFilled, NODES } from "@sequoia-leaf/factory";
import { must } from "@sequoia-leaf/kit/util.ts";

import { stepFlights, stepWalkers, type Walker, walkers } from "../src/actors.ts";
import { TILE } from "../src/art/belts.ts";
import { frameAt, furthestStep, look, restAt } from "../src/camera.ts";
import { callerAt, callers, handOver, onNews } from "../src/events.ts";
import { doorOf } from "../src/figure/you.ts";
import { buildOn } from "../src/outposts/building.ts";
import { eyeX, eyeY, S } from "../src/state.ts";
import { place } from "../src/view/camera.ts";
import { yourSite } from "../src/world-known.ts";
import { homeAt } from "../src/yours.ts";

/** Compare in the drawing's coordinates, independently of the lane or the walker's destination. */
function gate() {
  const site = must(yourSite(null), "claimed home");
  return { x: (site.gate.x - place.x) * TILE, y: (site.gate.y - place.y) * TILE };
}

function checkWaiting(): number {
  const g = gate();
  const o = homeAt();
  const orders = S.home.board.filter((q) => isFilled(q.want, q.filled));
  const places = new Set<string>();
  let furthest = 0;
  for (const q of orders) {
    const p = must(
      walkers.find((w) => w.order === q.id),
      "waiting caller",
    );
    const away = Math.hypot(p.x + o.x - g.x, p.y + o.y - g.y) / TILE;
    if (p.path.length || away > 4.5) throw Error(`Caller ${q.id} not waiting at the gate (${away} tiles)`);
    furthest = Math.max(furthest, away);
    places.add(`${p.x},${p.y}`);
  }
  if (!orders.length || places.size !== orders.length) throw Error("Missing or overlapping callers");
  return furthest;
}

/** Only the depot doorway or the cover of a market stall can hide a walker inside the view. */
function checkEdge(p: Walker): void {
  const o = homeAt();
  const x = p.x + o.x - eyeX();
  const y = p.y + o.y - eyeY();
  if (x < -8 || x > S.view.w + 8 || y < 0 || y > S.view.h + 24) return;
  const door = doorOf(S.home.land);
  if (p.x === door.x && p.y < door.y && p.y >= door.y - TILE) return;
  if (p.hidden?.(p)) return;
  throw Error(`${p.name} appeared or disappeared in view at ${x},${y}`);
}

export function installCallers(): void {
  let last: Walker[] = [];
  let caller: Walker;
  let travel = 0;
  const check = () => {
    for (const p of walkers) if (!last.includes(p)) checkEdge(p);
    for (const p of last) if (!walkers.includes(p)) checkEdge(p);
    last = walkers.slice();
  };
  const advance = (seconds: number) => {
    for (let i = 0; i < seconds * 30; i++) {
      stepWalkers(1 / 30);
      stepFlights(1 / 30);
      check();
    }
  };
  Reflect.set(globalThis, "worksGate", {
    async check(count: number) {
      if (walkers.length !== count) throw Error(`Expected ${count} waiting callers, saw ${walkers.length}`);
      const distance = checkWaiting();
      const original = walkers.slice();
      const first = must(original[0], "caller");
      const closest = restAt(0).closest;
      const far = furthestStep();
      for (let n = closest; n >= far; n--) {
        frameAt(n, gate());
        const selectable = callerAt(first.x, first.y - 7) !== null;
        const close = S.view.z >= Math.max(1, S.view.dpr);
        if (selectable !== close) throw Error(`Caller visibility at rung ${n}`);
      }
      const post = must(S.home.outposts[0], "outpost").site;
      await buildOn(post);
      if (S.site !== post) throw Error("Did not switch to the outpost");
      checkWaiting();
      await buildOn(null);
      if (S.site !== null || original.some((p) => !walkers.includes(p))) throw Error("Swapping yards replaced callers");
      checkWaiting();
      return { distance, rungs: closest - far + 1, waiting: original.length };
    },
    begin() {
      // Let one caller walk away, then replay the same filled order in the framed view.
      last = walkers.slice();
      const board = S.home.board;
      const index = board.findIndex((q) => isFilled(q.want, q.filled));
      const q = must(board.splice(index, 1)[0], "filled order");
      callers();
      advance(45);
      board.splice(index, 0, q);
      callers();
      check();
      caller = must(
        walkers.find((w) => w.order === q.id),
        "arriving caller",
      );
      let from = { x: caller.x, y: caller.y };
      travel = 0;
      for (const point of caller.path) {
        travel += Math.hypot(point.x - from.x, point.y - from.y) / caller.speed;
        from = point;
      }
      return travel;
    },
    walk(share: number) {
      advance(travel * share);
      return { x: caller.x, y: caller.y, carrying: caller.carrying };
    },
    give() {
      checkWaiting();
      if (!handOver(caller.order)) throw Error("Hand-over refused");
      check();
      for (let n = 0; !caller.carrying && n < 1800; n++) advance(1 / 30);
      if (!caller.carrying) throw Error("The caller left without the crate");
      advance(0.9);
      return true;
    },
    finish() {
      advance(45);
      if (walkers.includes(caller)) throw Error("Caller never went home");
      // Follow the hand beyond the original edge, all the way to the town's market.
      const door = doorOf(S.home.land);
      look(door.x, door.y, true);
      const node = must(NODES[0], "commission");
      onNews([{ kind: "done", goal: node.id, title: node.title, pay: 0 }]);
      check();
      const hand = must(
        walkers.find((p) => p.order < 0),
        "yard hand",
      );
      for (let t = 0; t < 180 && walkers.includes(hand); t++) {
        look(hand.x, hand.y, true);
        advance(1);
      }
      if (walkers.includes(hand) || !hand.hidden?.(hand)) throw Error("The hand did not walk into the market");
      return checkWaiting();
    },
  });
}
