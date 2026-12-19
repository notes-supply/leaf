import { Streets } from "@sequoia-leaf/country/city/walk.ts";
/** The streets the country shows at every scale. The Works page owns the walk and the camera. */
import type { Painter } from "@sequoia-leaf/kit/painter.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";
import type { Pt } from "@sequoia-leaf/kit/util.ts";
import { unpackCity } from "@sequoia-leaf/world/city";

import { prepareLandmarks } from "../country/landmarks.ts";
import type { Country } from "../country/regions.ts";
import { townStands } from "../country/squares.ts";
import { yourLook } from "../figure/you.ts";
import { inSteps } from "../steps.ts";
import { framing, place } from "../view/camera.ts";
import { Footsteps } from "./footsteps.ts";
import { streetLink } from "./network.ts";
import { city } from "./state.ts";
import { CityPaint, paintRoad, type Traffic } from "./street.ts";

export { city };
export async function makeCapital(country: Country, held: Scope): Promise<void> {
  const pictures = country.picturesOn([0, 0])?.pictures;
  const bytes = pictures?.city;
  if (!bytes?.length) return;
  const streets = new Streets(unpackCity(bytes), {
    bridges: pictures?.bridges ?? [],
    ground: (x, y) => country.groundAt(x, y),
    site: (x, y) => country.siteAt(x, y),
    stands: townStands(country.world),
    towns: country.world.towns,
    world: country.world,
  });
  const paint = new CityPaint(streets, yourLook);
  paint.feet = new Footsteps((x, y) => country.groundAt(x, y));
  await inSteps(paint.prepare(), held);
  await inSteps(prepareLandmarks(streets), held);
  city.paint = paint;
  streets.mark(streetLink.places);
  city.streets = streets;
}
export function drawCapital(p: Painter, corner: Pt, traffic?: Traffic): void {
  const { paint, streets, walk } = city;
  const k = framing.k;
  const left = corner.x + place.x * 16,
    top = corner.y + place.y * 16;
  const w = p.canvas.width / p.scale,
    h = p.canvas.height / p.scale;
  const win = { left, top, w, h, k };
  const passing = traffic?.(win) ?? [];
  if (!paint || !streets) return paintRoad(p, win, passing);
  if (streets.order && !walk?.send) streets.filled(streets.order.filled, walk?.body);
  const car = streetLink.parked;
  if (
    !walk &&
    (!car || car.x + 44 < left || car.x - 44 > left + w / k || car.y + 44 < top || car.y - 44 > top + h / k) &&
    (left > streets.centre.x + streets.size.x * 8 + 32 ||
      top > streets.centre.y + streets.size.y * 8 + 32 ||
      left + w / k < streets.centre.x - streets.size.x * 8 - 32 ||
      top + h / k < streets.centre.y - streets.size.y * 8 - 220) &&
    (k < 0.25 ||
      !streets.actions.fixtures.some(
        ({ x, y, art }) => x + art.w >= left && x - art.w <= left + w / k && y >= top && y - art.h <= top + h / k,
      )) &&
    !streets.towns.some(({ square: q, district }) => {
      const margin = district ? 128 * 16 : 32;
      return (
        q.x * 16 < left + w / k + margin &&
        q.y * 16 < top + h / k + margin &&
        (q.x + q.w) * 16 > left - margin &&
        (q.y + q.h) * 16 > top - margin
      );
    })
  )
    return paintRoad(p, win, passing);
  paint.draw(p, win, performance.now() / 1000, walk, car, passing);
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
