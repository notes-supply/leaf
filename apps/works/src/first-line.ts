/** The last two lessons make the parts for the guild's order. Showing a place
 * to join them must never move a piece or take the player's tools away. */
import {
  at,
  behind,
  BELT,
  BENCH,
  countedFor,
  DEPOT,
  type Dir,
  direction,
  DRAW,
  DX,
  DY,
  goal,
  type Item,
  item,
  type Kind,
  kindAt,
  lastRecipe,
  leftOf,
  litOf,
  nextOf,
  NONE,
  power,
  refusal,
  rightOf,
  SPLITTER,
  TICK_MS,
  type Yard,
} from "@sequoia-leaf/factory";

export const BANNERS = goal("banners");
const GEAR = item("gear");
export const POLE = item("pole");
const ENGINE = item("engine");
const INGOTS = goal("ingots");
const TOOLS = goal("tools");
const PARTS = goal("gears");

export function startingOrder(w: Yard): boolean {
  const got = w.got[BANNERS];
  return w.hand === BANNERS && (!got?.[POLE] || !got?.[ENGINE]);
}

export interface BenchPlan {
  readonly out: Item;
  readonly label: string;
  readonly parts: string;
  readonly powerLine: string;
}

/** Once a line has sent something, the next example is the other half of the order. */
export function firstLine(w: Yard): { tip: string; plan: BenchPlan | null } | null {
  if (w.hand === INGOTS) return { tip: "Use a Mill on ore for ingots and on stone for bricks.", plan: null };
  if (w.hand === TOOLS) return { tip: "Keep the tool belt for engines.", plan: null };
  if (w.hand === PARTS)
    return {
      tip: "Split the bricks between 2 Benches. Add ingots for gears and planks for frames.",
      plan: null,
    };
  if (w.hand !== BANNERS) return null;
  const got = w.got[BANNERS];
  const away = (w.open.away * TICK_MS) / 3_600_000;
  const returning = `Your yard runs for up to ${away} hours away. Your letter lists deliveries.`;
  if (got?.[POLE] && got[ENGINE]) return { tip: returning, plan: null };
  const pole = !got?.[POLE];
  const { demand, supply } = power(w);
  const draw = DRAW[BENCH] ?? 0;
  const speed = Math.min(100, Math.floor((100 * supply) / (demand + draw)));
  const parts = pole ? "1 frame and 1 gear" : "1 tool and 1 gear";
  return {
    tip: pole ? "Split the gear belt. Send gears and frames to a new Bench." : "Send tools and gears to another Bench.",
    plan: {
      out: pole ? POLE : ENGINE,
      label: pole ? "Show me poles" : "Show me engines",
      parts,
      powerLine: speed < 100 ? `+1 Bench at ${speed}% speed` : "Power for 1 more Bench",
    },
  };
}

interface BenchSpot {
  readonly x: number;
  readonly y: number;
  readonly dir: Dir;
}

/** Leave room for both input belts. Try the sides before the tiles hidden by the depot roof. */
export function besideDepot(w: Yard): BenchSpot | null {
  const [cx, cy] = w.land.depot;
  const lit = litOf(w);
  const clear = (x: number, y: number) => kindAt(w, x, y) === NONE && refusal(w, BELT, x, y, Infinity) === null;
  for (const dir of [0, 2, 3, 1] as const) {
    for (const offset of [0, 1, -1]) {
      const x = cx - 2 * DX[dir] + offset * DY[dir];
      const y = cy - 2 * DY[dir] + offset * DX[dir];
      const i = at(w, x, y);
      if (w.kind[i] !== NONE || !lit[i] || w.land.deposit[i] !== NONE) continue;
      if (kindAt(w, x + DX[dir], y + DY[dir]) !== DEPOT || refusal(w, BENCH, x, y, Infinity, dir)) continue;
      if (DX.filter((dx, d) => clear(x + dx, y + (DY[d] ?? 0))).length >= 2) return { x, y, dir };
    }
  }
  return null;
}

/** Once the marked Bench stands, follow it as the player turns it to face the depot. */
export function benchStep(w: Yard, spot: { x: number; y: number; tool?: Kind | "select" | null } | null) {
  if (!spot) return null;
  const i = at(w, spot.x, spot.y);
  if (spot.tool === SPLITTER) return w.kind[i] === BELT ? "split" : "blocked";
  if (w.kind[i] === NONE) return "place";
  if (w.kind[i] !== BENCH) return "blocked";
  return w.kind[nextOf(w, i)] === DEPOT ? "feed" : "connect";
}

/** Prefer a Bench already making the thing, then a free one pointing at the depot. */
export function showLine(w: Yard, plan: BenchPlan) {
  const working = w.kind.findIndex((kind, tile) => kind === BENCH && countedFor(w, tile)?.out === plan.out);
  const i =
    working >= 0
      ? working
      : w.kind.findIndex(
          (kind, tile) =>
            kind === BENCH && w.kind[nextOf(w, tile)] === DEPOT && litOf(w)[tile] === 1 && !countedFor(w, tile),
        );
  if (i >= 0)
    return {
      x: i % w.land.w,
      y: Math.floor(i / w.land.w),
      tool: null,
      text: `Feed this Bench ${plan.parts}.`,
    };
  const spot = besideDepot(w);
  if (!spot) {
    const lit = litOf(w);
    for (const [tile, kind] of w.kind.entries()) {
      if (kind !== BENCH || lastRecipe(w, tile)?.out !== GEAR) continue;
      const belt = nextOf(w, tile);
      if (w.kind[belt] !== BELT || behind(w, belt) !== tile) continue;
      if (
        ![leftOf(w, belt), rightOf(w, belt)].some(
          (side) =>
            w.kind[side] === NONE &&
            lit[side] === 1 &&
            refusal(w, BELT, side % w.land.w, Math.floor(side / w.land.w), Infinity) === null,
        )
      )
        continue;
      return {
        x: belt % w.land.w,
        y: Math.floor(belt / w.land.w),
        tool: SPLITTER,
        text: "Place a Splitter here to share the gears.",
      };
    }
    return null;
  }
  return {
    ...spot,
    tool: BENCH,
    text: `Bench facing ${direction(spot.dir)}. Feed it ${plan.parts}.`,
  };
}
