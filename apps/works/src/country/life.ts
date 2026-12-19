/** The page paints what moves at each stop. People and the routes between counters
 * belong to the same streets as the rest of the country. */
import { lessMotion } from "@sequoia-leaf/kit/dom.ts";
import type { Stand, Town, World } from "@sequoia-leaf/world";

import { workplaces } from "../art/country/workplaces.ts";
import { postArt } from "../art/post.ts";
import type { Put } from "../figure/you.ts";
import { smoke } from "../fx.ts";
import { place } from "../view/camera.ts";
import { boxesAt, type PostScene } from "./post.ts";
import { type Spot, townStands } from "./squares.ts";

export type Glow = (x: number, y: number, radius: number, power: number) => void;

/** Seconds between a house's puffs, at least, and how much more at most. */
const PUFF = [0.3, 0.3] as const;
const SMOKE = "#9a82a8";

interface StopArt {
  readonly centre: Spot;
  readonly boxes: ReturnType<typeof boxesAt>;
  readonly houses: readonly Stand[];
  readonly work: Stand | undefined;
  readonly lamps: readonly Stand[];
}

const onPage = (x: number, y: number): { x: number; y: number } => ({ x: (x - place.x) * 16, y: (y - place.y) * 16 });

const puffs = new WeakMap<object, number>();
const stops = new WeakMap<World, Map<Town, StopArt>>();
function artAt(world: World, town: Town): StopArt {
  let known = stops.get(world);
  if (!known) {
    known = new Map();
    stops.set(world, known);
  }
  const had = known.get(town);
  if (had) return had;
  const q = town.square;
  const stands = townStands(world).filter(
    (s) => s.x > q.x - 40 && s.x < q.x + q.w + 40 && s.y > q.y - 40 && s.y < q.y + q.h + 40,
  );
  const art = {
    centre: world.nodes[town.node] ?? q,
    boxes: boxesAt(town),
    houses: stands.filter((s) => s.kind === "house"),
    lamps: stands.filter((s) => s.kind === "lamp"),
    work: stands.find((s) => s.kind === "workplace"),
  };
  known.set(town, art);
  return art;
}

/** Delivery boxes, and a short hop on arrival at the right one. */
function postLife(
  f: StopArt,
  post: PostScene,
  t: number,
  draw: (c: HTMLCanvasElement, x: number, y: number, up: number, lamp?: number) => void,
): void {
  const art = postArt();
  for (const p of f.boxes) {
    const box = art.boxes[p.box];
    if (box) draw(box, p.x, p.y, 0, 27);
  }
  const landed = post.landing;
  const age = landed && t > 0 ? t - landed.start : Infinity;
  // The passenger leaps down at its own box before joining the residents.
  if (landed && age >= 0 && age < 1) {
    const target = f.boxes[landed.box];
    const c = art.steps[1];
    if (target && c) {
      const x = f.centre.x + (target.x - f.centre.x) * age;
      const y = f.centre.y + (target.y + 0.25 - f.centre.y) * age;
      draw(c, x, y, Math.round(14 * (1 - age) + Math.sin(age * Math.PI) * 32));
    }
  }
}

export function townLife(
  world: World,
  put: Put,
  view: { readonly x: number; readonly y: number; readonly w: number; readonly h: number },
  seen: (v: number) => number,
  t: number,
  posts: ReadonlyMap<number, PostScene>,
  light: Glow,
): void {
  const m = 112;
  const inView = (p: { x: number; y: number }): boolean =>
    p.x > view.x - m && p.x < view.x + view.w + m && p.y > view.y - m && p.y < view.y + view.h + m * 2;
  const still = lessMotion();
  for (const town of world.towns) {
    const sq = town.square;
    const [a, b] = [onPage(sq.x - 48, sq.y - 48), onPage(sq.x + sq.w + 48, sq.y + sq.h + 48)];
    if (b.x < view.x || a.x > view.x + view.w || b.y < view.y || a.y > view.y + view.h) continue;
    const f = artAt(world, town);
    for (const l of f.lamps) {
      const foot = onPage(l.x + l.w / 2, l.y + l.h);
      if (inView(foot)) light(seen(foot.x) - view.x, seen(foot.y) - view.y - 18, 42, 0.89);
    }
    if (f.work) {
      const w = f.work;
      const foot = onPage(w.x, w.y + w.h);
      const x = seen(foot.x) - view.x,
        y = seen(foot.y) - view.y;
      const art = workplaces[w.look]?.();
      if (art) {
        for (const animate of art.moving) {
          const { c, ax, ay } = animate(still ? 0 : t);
          put(c, x - ax, y - ay, foot.y + 0.2);
        }
        for (const glow of art.lights) light(x + glow.x, y + glow.y, glow.radius, glow.power);
        if (!still && art.vents.length && t >= (puffs.get(w) ?? 0)) {
          puffs.set(w, t + PUFF[0] + Math.random() * PUFF[1]);
          for (const vent of art.vents) smoke(foot.x + vent.x, foot.y + vent.y, SMOKE, 2);
        }
      }
    }
    const post = posts.get(town.id);
    if (post)
      postLife(f, post, still ? 0 : t, (c, x, y, up, lamp) => {
        const p = onPage(x, y);
        if (!inView(p)) return;
        const px = seen(p.x) - view.x;
        const py = seen(p.y) - view.y - up;
        put(c, px - Math.floor(c.width / 2), py - c.height, p.y + 0.1);
        if (lamp) light(px, py - c.height + Math.ceil(c.height / 2), lamp, 0.94);
      });
    if (still) continue;
    for (const h of f.houses) {
      // The chimney's top, as the house's picture has it (`art/country/sprites.ts`): 46 pixels over its foot.
      const w = 40 + (h.look % 2) * 8;
      const cx = (h.look === 2 ? 6 : w - 12) + 3 - w / 2;
      const foot = onPage(h.x + h.w / 2, h.y + h.h);
      const top = { x: foot.x + cx, y: foot.y - 46 };
      if (!inView(top)) continue;
      const next = puffs.get(h) ?? t;
      if (t < next) continue;
      puffs.set(h, t + PUFF[0] + Math.random() * PUFF[1]);
      smoke(top.x, top.y, SMOKE, 2);
    }
  }
}
