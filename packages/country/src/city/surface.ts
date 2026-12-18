import { SIZE } from "@sequoia-leaf/world";
import { buildCity, type StreetPlan, surfaceStreets } from "@sequoia-leaf/world/city";

import { crossings } from "./crossings.ts";
import { stopsFor, wearAtStops } from "./stops.ts";

export function layStreets(ground: Uint8Array, sites: Uint8Array, streets: readonly StreetPlan[]) {
  const size = Math.round(Math.sqrt(ground.length));
  const bridges = size === SIZE ? crossings(ground, sites) : [];
  const city = buildCity(ground, sites);
  if (size === SIZE) wearAtStops(ground, sites, stopsFor(streets.map((s) => s.town)));
  surfaceStreets(streets, ground, sites, size);
  return { city, bridges };
}
