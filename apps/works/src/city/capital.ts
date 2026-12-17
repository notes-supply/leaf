import { Streets, type Walk } from "@sequoia-leaf/country/city/walk.ts";
/** The streets the country shows at every scale. The Works page owns the walk and the camera. */
import type { Painter } from "@sequoia-leaf/kit/painter.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";
import type { Pt } from "@sequoia-leaf/kit/util.ts";
import { unpackCity } from "@sequoia-leaf/world/city";

import type { Country } from "../country/regions.ts";
import { townStands } from "../country/squares.ts";
import { yourLook } from "../figure/you.ts";
import { inSteps } from "../steps.ts";
import { framing, place } from "../view/camera.ts";
import { Footsteps } from "./footsteps.ts";
import { CityPaint } from "./street.ts";

interface Capital {
  streets: Streets | null;
  paint: CityPaint | null;
  walk: Walk | null;
  start: (home?: () => void, gate?: number, held?: ReadonlySet<string>) => void;
  enterGate: (site: number) => void;
  end: () => void;
  dismiss: (() => void) | null;
  tick: (dt: number) => void;
  waiting: boolean;
}
const idle = () => {};
export const city: Capital = {
  streets: null,
  paint: null,
  walk: null,
  start: idle,
  enterGate: idle,
  end: idle,
  dismiss: null,
  tick: idle,
  waiting: false,
};
export async function makeCapital(country: Country, held: Scope): Promise<void> {
  const bytes = country.picturesOn([0, 0])?.pictures.city;
  if (!bytes?.length) return;
  const streets = new Streets(unpackCity(bytes), {
    ground: (x, y) => country.groundAt(x, y),
    site: (x, y) => country.siteAt(x, y),
    stands: townStands(country.world),
    towns: country.world.towns,
    world: country.world,
  });
  const paint = new CityPaint(streets, yourLook);
  paint.feet = new Footsteps((x, y) => country.groundAt(x, y));
  await inSteps(paint.prepare(), held);
  city.paint = paint;
  city.streets = streets;
}
export function drawCapital(p: Painter, corner: Pt): void {
  const { paint, streets, walk } = city;
  if (!paint || !streets) return;
  if (streets.order && !walk?.send) streets.filled(streets.order.filled, walk?.body);
  const k = framing.k;
  const left = corner.x + place.x * 16,
    top = corner.y + place.y * 16;
  const w = p.canvas.width,
    h = p.canvas.height;
  if (
    !walk &&
    (left > 2400 * 16 || top > 2380 * 16 || left + w / k < 1380 * 16 || top + h / k < 1340 * 16) &&
    !streets.towns.some(
      ({ square: q }) =>
        q.x * 16 < left + w / k + 32 &&
        q.y * 16 < top + h / k + 32 &&
        (q.x + q.w) * 16 > left - 32 &&
        (q.y + q.h) * 16 > top - 32,
    )
  )
    return;
  paint.draw(p, { left, top, w, h, k }, performance.now() / 1000, walk);
}

export function cityLights(
  corner: Pt,
  w: number,
  h: number,
  light: (x: number, y: number, r: number, power: number) => void,
): void {
  city.paint?.lights(corner.x + place.x * 16, corner.y + place.y * 16, w, h, light, city.walk);
}

export function overCapital(p: Painter, corner: Pt): void {
  if (!city.walk || !city.paint) return;
  const left = corner.x + place.x * 16,
    top = corner.y + place.y * 16;
  city.paint.over(
    p,
    { left, top, w: p.canvas.width, h: p.canvas.height, k: framing.k, dpr: devicePixelRatio },
    performance.now() / 1000,
    city.walk,
  );
}
