/** The streets the country shows at every scale. The Works page owns the walk and the camera. */
import type { Painter } from "@sequoia-leaf/kit/painter.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";
import type { Pt } from "@sequoia-leaf/kit/util.ts";
import { unpackCity } from "@sequoia-leaf/world/city";

import type { Country } from "../country/regions.ts";
import { inSteps } from "../steps.ts";
import { framing, place } from "../view/camera.ts";
import { CityPaint } from "./street.ts";
import { Streets, type Walk } from "./walk.ts";

interface Capital {
  streets: Streets | null;
  paint: CityPaint | null;
  walk: Walk | null;
  start: () => void;
  tick: (dt: number) => void;
  waiting: boolean;
}
const idle = () => {};
export const city: Capital = { streets: null, paint: null, walk: null, start: idle, tick: idle, waiting: false };
export async function makeCapital(country: Country, held: Scope): Promise<void> {
  const bytes = country.picturesOn([0, 0])?.pictures.city;
  if (!bytes?.length) return;
  const streets = new Streets(unpackCity(bytes), {
    ground: (x, y) => country.groundAt(x, y),
    site: (x, y) => country.siteAt(x, y),
    stands: country.world.stands,
  });
  const paint = new CityPaint(streets);
  await inSteps(paint.prepare(), held);
  city.paint = paint;
  city.streets = streets;
}
export function drawCapital(p: Painter, corner: Pt, filled: number): void {
  const { paint, streets, walk } = city;
  if (!paint || !streets) return;
  streets.filled(filled, walk?.body);
  const k = framing.k;
  const left = corner.x + place.x * 16,
    top = corner.y + place.y * 16;
  const w = p.canvas.width,
    h = p.canvas.height;
  if (!walk && (left > 2400 * 16 || top > 2380 * 16 || left + w / k < 1380 * 16 || top + h / k < 1340 * 16)) return;
  paint.draw(p, { left, top, w, h, k }, performance.now() / 1000, walk);
}
