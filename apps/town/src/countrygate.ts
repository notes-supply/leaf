import { countryOpen } from "@sequoia-leaf/kit/live.ts";
import { COUNTRY_GATE } from "@sequoia-leaf/town/map/areas/country.ts";
import { grow, hasArea } from "@sequoia-leaf/town/map/map.ts";

import { doorwayOf } from "./doorways.ts";

export function openGate(open = countryOpen()): void {
  if (open && !hasArea(COUNTRY_GATE)) grow(COUNTRY_GATE);
}

export const hasGate = (): boolean => hasArea(COUNTRY_GATE);

export const cameByGate = (): boolean => hasGate() && new URLSearchParams(location.search).get("by") === "gate";

export const backBy = (by?: "gate"): { kind: "back"; onto?: { game: "country"; door: { x: number; y: number } } } =>
  by === "gate" && hasGate()
    ? { kind: "back", onto: { game: "country", door: doorwayOf("country") } }
    : { kind: "back" };
