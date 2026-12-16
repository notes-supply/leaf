import { FACTORY_SIZES } from "../content/machines.ts";
import type { Factory, Opening, Yard } from "../yard.ts";
import { kind, type KindDef } from "./kind.ts";
import type { Kit } from "./kit.ts";
import { around } from "./ports.ts";
import { as, NO_POWER } from "./say.ts";

/** All edges, including both faces of a corner, keep their index when the shell turns. */
function outside(k: Kit, y: Yard, i: number, tile: number, side: number): Opening | undefined {
  const factory = y.factories.get(i);
  if (!factory) return;
  const outs = k.outsOf(y, i);
  for (let j = 0; j < outs.length; j++) {
    const o = outs[j];
    if (o && o.way === side && i + o.dx + o.dy * y.land.w === tile) return factory.ports[j];
  }
  return;
}

function space(p: Opening | undefined, inward: boolean): p is Opening {
  return !!p && (p.count === 0 || (p.inward === inward && p.count < p.cargo.length));
}

function push(p: Opening | undefined, n: number, inward: boolean): void {
  if (!p) return;
  p.inward = inward;
  p.cargo[p.count++] = n;
}

const inside = (y: Yard, i: number) => y.inside?.ports[y.set[i] ?? -1];

function input(k: Kit, y: Yard, i: number, side: number, tile: number): Opening | undefined {
  const p = outside(k, y, i, tile, side);
  const floor = y.factories.get(i)?.floor;
  if (!floor || !space(p, true)) return;
  // A line has to go somewhere. An empty floor can never eat the first few items on a passing belt.
  const bits = k.wireOf(floor).taken[p.inner] ?? 0;
  return bits & (17 << p.side) ? p : undefined;
}

function ready(k: Kit, y: Yard, i: number, to: number): boolean {
  const f = y.factories.get(i);
  if (f)
    for (let j = 0; j < f.ports.length; j++) {
      const p = f.ports[j];
      if (p && !p.inward && p.count && k.portTo(y, i, j) === to) return true;
    }
  return false;
}

// Incoming lanes normally run full when the next recipe is still cooking.
const blocked = (f: Factory) => f.ports.find((p) => !p.inward && p.count === p.cargo.length);
function condition(k: Kit, y: Yard, i: number, lit: boolean): number {
  const f = y.factories.get(i);
  if (!lit) return as("unpowered", true);
  if (!f) return as("idle");
  if (blocked(f)) return as("blocked", true);
  if (f.ports.some((p) => p.count)) return as("carrying");
  return as(f.floor.kind.some((t) => t !== k.NONE && t !== k.HATCH) ? "working" : "idle");
}

type Size = (typeof FACTORY_SIZES)[number];
function shell<N extends Size["kind"]>(size: Size & { kind: N }): KindDef<N> {
  const { side, w, h } = size;
  const edges = around(side, side);
  return kind({
    name: size.kind,
    info: {
      name: side === 1 ? "Modular Machine" : "Modular Machine " + side + "×" + side,
      cost: size.price,
      draw: 0,
      gives: 0,
      what:
        "Build on a " +
        w +
        "×" +
        h +
        " floor. Belts meet at the walls, which carry power from the yard. Each one you build doubles the price of the next one this size.",
    },
    graded: true,
    holds: true,
    size: [side, side],
    ports: {
      in: edges,
      out: edges.map(([x, y, way]) => ({ at: [x, y], side: way, sends: "out" })),
    },
    rules: {
      sides: () => 15,
      wants: () => true,
      room: (k, y, i, _n, way, _wire, tile = i) => !!input(k, y, i, way, tile),
      give: (k, y, i, n, way, _over, _wire, tile = i) => push(outside(k, y, i, tile, way), n, true),
      ready,
      condition,
      words(k, y, i, state) {
        if (state === "unpowered") return { line: NO_POWER };
        const f = y.factories.get(i);
        const p = f && blocked(f);
        const n = p?.cargo[0];
        if (p && n !== undefined && k.isItem(n))
          return { line: "The " + (k.ITEM_INFO[n]?.many ?? "goods") + " are backing up at the wall.", stuck: n };
        return {
          line:
            state === "idle"
              ? "Step inside to lay your first belt."
              : f
                ? f.floor.land.w - 2 + "×" + (f.floor.land.h - 2) + " inside."
                : "",
        };
      },
      over: () => "A Modular Machine stands here",
    },
  });
}

export const factory = shell(FACTORY_SIZES[0]);
export const factory2 = shell(FACTORY_SIZES[1]);
export const factory3 = shell(FACTORY_SIZES[2]);

/** The other end of the very same queue. Its only neighbour is the tile on the floor. */
export const hatch = kind({
  name: "hatch",
  info: {
    name: "Wall opening",
    cost: 0,
    gives: 0,
    draw: 0,
    what: "Point a belt at the wall to send goods out. Run it away from the wall to bring goods in.",
  },
  fixed: true,
  rules: {
    sides: (_k, y, i) => 1 << (y.dir[i] ?? 0),
    next: (_k, y, i) => inside(y, i)?.inner ?? -1,
    wants: () => true,
    room: (_k, y, i) => space(inside(y, i), false),
    give: (_k, y, i, n) => push(inside(y, i), n, false),
    ready: (_k, y, i, to) => {
      const p = inside(y, i);
      return !!p && p.inner === to && p.inward && p.count > 0;
    },
    condition: (_k, y, i) => as(inside(y, i)?.count ? "carrying" : "idle"),
    words: (k, y, i) => {
      const p = inside(y, i);
      if (p) {
        const n = p.count ? p.cargo[0] : y.item[p.inner];
        if (n !== undefined && k.isItem(n)) {
          const item = k.ITEM_INFO[n]?.name ?? "Goods";
          return {
            line:
              item +
              (p.count && !p.inward && p.count === p.cargo.length
                ? " · Exit blocked"
                : k.nextOf(y, p.inner) === p.wall
                  ? " · Going out"
                  : " · Coming in"),
          };
        }
      }
      return { line: "Belts carry goods both ways." };
    },
  },
});
