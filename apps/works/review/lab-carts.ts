/**
 * The movement lab's carts (`lab.ts`): a cart on its route, seen as the page draws it, its place on
 * the screen against a fixed point of the ground. The rig is the country's (`lab-country.ts`), you
 * stepped by the review page's own frame, and the page's carts (`src/carts/carts.ts`) stepped by the
 * same frames' lengths, Leaf's clock running exactly with the scene's; the mover is one cart, drawn
 * through the one rounding everything else on the page is (whole pixels of the screen from the view's
 * corner on that grid). A frame the cart is not placed (out of the view) is said as such (`phase`).
 *
 * The route: from the capital's home site nearest its square to the nearest home site of the town
 * the first road out of the capital goes to, with its legs as Leaf sends them (`legsOf`). Its cart 0
 * passes a point a third of the way along the roads leg two seconds into each scene: you stand on
 * the road there, or drive the trap along the road from behind it and pass the cart.
 */
import { legsOf, pointAlong, roadsWay } from "@sequoia-leaf/country";
import { cartAtTime, type Solid } from "@sequoia-leaf/factory";
import type { Region } from "@sequoia-leaf/land";

import { Carts } from "../src/carts/carts.ts";
import type { KnownRoute } from "../src/carts/heard.ts";
import { toCountry } from "../src/origin.ts";
import { gridOf, type Screen, viewOf } from "./country-step.ts";
import { countryRig } from "./lab-country.ts";
import { againstGround, pace } from "./lab-measures.ts";
import { frameTimes, play, type Pt, RATES, type Rig, type Scene, type Seen } from "./lab.ts";

const PX = 16;
/** Leaf's clock as the scene's starts, in milliseconds. */
const T0 = 1_800_000_000_000;
/** The moment the cart passes the point the scenes are about, in seconds of the scene. */
const PASS = 2;

/** The lab's route, the point on its roads leg (tiles), and the roads leg's way (tiles). */
export interface LabRoute {
  readonly route: KnownRoute;
  readonly at: Pt;
  readonly roads: readonly Pt[];
}

/** The lab's route on a region holding every town's part (`lab-run.ts`), its cart 0 passing `at` at the scene's second `PASS`. */
export function labRoute(region: Region): LabRoute {
  const plan = region.layout;
  const capital = plan.towns[0];
  const road = plan.roads.find((r) => r.from === 0 || r.to === 0);
  if (capital === undefined || road === undefined) throw new Error("No road out of the capital");
  const other = road.from === 0 ? road.to : road.from;
  const [from, to] = [plan.homes(0, 1)[0], plan.homes(other, 1)[0]];
  const said = from && to ? legsOf(plan, from.n, to.n) : null;
  const roads = roadsWay(plan, 0, other);
  if (!from || !to || said === null || roads === null) throw new Error("No route for the lab");
  const [o, m] = said.legs;
  const length = said.legs[0] + said.legs[1] + said.legs[2];
  const r0: KnownRoute = {
    owner: "Quillon",
    player: "lab",
    dock: { site: from.n, tile: 0 },
    route: 0,
    from: from.n,
    to: to.n,
    length,
    carts: 5,
    since: 0,
    legs: said.legs,
    towns: said.towns,
  };
  // When cart 0, begun at 0, is a third of the way along the roads leg: the route begun that long before the pass.
  const share = (o + m / 3) / length;
  let lo = 0;
  let hi = 10 * length * 1000;
  for (let k = 0; k < 60; k++) {
    const mid = (lo + hi) / 2;
    const { along, back } = cartAtTime(r0, 0, mid);
    if (!back && along < share) lo = mid;
    else hi = mid;
  }
  const route = { ...r0, since: T0 + PASS * 1000 - lo };
  return { route, at: pointAlong(roads, 1 / 3), roads };
}

/** A rig whose mover is cart `c` of the lab's route; you as the scene puts you. */
export function cartRig(
  region: Region,
  solid: Solid,
  screen: Screen,
  z: number,
  roadAt: number | null,
  lab: LabRoute,
  c = 0,
): Rig {
  const base = countryRig(region, solid, screen, z, roadAt);
  const carts = { now: new Carts(region), ground: { x: 0, y: 0 }, last: null as null | ReturnType<Rig["seen"]> };
  return {
    ...base,
    start(at, trap, head) {
      base.start(at, trap, head);
      carts.now = new Carts(region);
      const p = base.stage().me.place;
      carts.ground = { x: Math.round(p.x), y: Math.round(p.y) };
    },
    frame(dt, t) {
      base.frame(dt, t);
      const s = base.stage();
      carts.now.step(dt, [lab.route], viewOf(s, screen), s.me.place, T0 + t * 1000);
    },
    seen() {
      const s = base.stage();
      const k = carts.now.shown.find((x) => x.c === c);
      const zoom = s.cam.z;
      const g = carts.ground;
      const ground = {
        gx: Math.round(g.x * zoom) - Math.round(s.corner.x * zoom),
        gy: Math.round(g.y * zoom) - Math.round(s.corner.y * zoom),
      };
      if (k === undefined)
        return {
          ...(carts.last ?? { x: 0, y: 0, sx: 0, sy: 0, z: zoom, speed: 0, face: 0, road: true }),
          ...ground,
          z: zoom,
          phase: "hidden",
        };
      const grid = gridOf(s);
      const at = toCountry(k.x, k.y);
      const seen = {
        x: at.x,
        y: at.y,
        // Whole pixels of the screen by the one rounding the page draws a cart through (`seenFrom`, from the view's corner).
        sx: Math.round((Math.round(k.x * grid) / grid - s.corner.x) * zoom),
        sy: Math.round((Math.round(k.y * grid) / grid - s.corner.y) * zoom),
        ...ground,
        z: zoom,
        speed: 256,
        face: k.face,
        phase: "cart",
        road: true,
      };
      carts.last = seen;
      return seen;
    },
  };
}

/** The scenes: standing on the road as the cart passes, and driving along it from behind, passing the cart. */
export function cartScenes(lab: LabRoute): { scene: Scene; standing: boolean }[] {
  const at = { x: lab.at.x * PX + PX / 2, y: lab.at.y * PX + PX / 2 };
  // Seventy tiles back along the road from where the cart passes.
  const behind = pointAlong(lab.roads, 1 / 3 - 70 / Math.max(1, lengthOf(lab.roads)));
  const ahead = [0.36, 0.4, 0.45].map((t) => {
    const p = pointAlong(lab.roads, t);
    return { x: p.x * PX + PX / 2, y: p.y * PX + PX / 2 };
  });
  return [
    { standing: true, scene: { name: "a cart passes you on the road", start: at, trap: false, acts: [], seconds: 5 } },
    {
      standing: false,
      scene: {
        name: "you drive past a cart",
        start: { x: behind.x * PX + PX / 2, y: behind.y * PX + PX / 2 },
        trap: true,
        acts: [{ at: 0.1, along: ahead }],
        seconds: 6,
      },
    },
  ];
}

/** A way's length in tiles. */
function lengthOf(way: readonly Pt[]): number {
  let out = 0;
  for (let k = 1; k < way.length; k++)
    out += Math.hypot((way[k]?.x ?? 0) - (way[k - 1]?.x ?? 0), (way[k]?.y ?? 0) - (way[k - 1]?.y ?? 0));
  return out;
}

/** The longest run of frames in which the cart was placed. */
function shownRun(seen: readonly Seen[]): Seen[] {
  let [best, run]: [Seen[], Seen[]] = [[], []];
  for (const s of seen) {
    if (s.phase === "cart") run.push(s);
    else run = [];
    if (run.length > best.length) best = [...run];
  }
  return best;
}

/**
 * Plays the cart scenes on every screen at every frame rate and prints their numbers: frames the
 * cart was placed, its true pace (steady at a cart's 256 pixels a second), and frames its step on the
 * screen is a screen pixel off its step against the ground (`againstGround`), and frames it shook.
 */
export function runCarts(
  region: Region,
  solid: Solid,
  screens: Readonly<Record<string, Screen & { readonly z: number }>>,
  road: number | null,
): Record<string, unknown>[] {
  const lab = labRoute(region);
  const rows: Record<string, unknown>[] = [];
  for (const [size, screen] of Object.entries(screens))
    for (const { scene } of cartScenes(lab))
      for (const rate of RATES) {
        const seen = play(cartRig(region, solid, screen, screen.z, road, lab), scene, frameTimes(rate, scene.seconds));
        const run = shownRun(seen);
        const span = { from: (run[0]?.t ?? 0) + 0.3, to: run.at(-1)?.t ?? 0 };
        const p = pace(run, span);
        const g = againstGround(run);
        const row = {
          size,
          z: run[0]?.z ?? 0,
          scene: scene.name,
          rate,
          shown: run.length,
          frames: seen.length,
          pace: p,
          off: g.off,
          shake: g.shake,
          moved: g.moved,
        };
        rows.push(row);
        console.log(
          `| ${size} z${row.z} | ${scene.name} | ${rate} | shown ${run.length}/${seen.length} | ${p.least.toFixed(0)}-${p.most.toFixed(0)} mean ${p.mean.toFixed(0)} | off ${g.off}/${g.moved} shake ${g.shake} |`,
        );
      }
  return rows;
}
