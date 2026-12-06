/**
 * Guild Town's gate out to the country (`docs/COUNTRY.md` 11): an area of the town's table it has
 * only while the country is open (`@sequoia-leaf/town`'s `areas/country.ts`). The front door grows
 * the town by it as it opens (`open.ts`), once Leaf has said the country is open and before the town
 * is loaded and drawn; with the country shut, the town is as it always was.
 */
import { countryOpen } from "@sequoia-leaf/kit/live.ts";
import { COUNTRY_GATE } from "@sequoia-leaf/town/map/areas/country.ts";
import { grow, hasArea } from "@sequoia-leaf/town/map/map.ts";

import { doorwayOf } from "./doorways.ts";

/** The town grows by the country's gate, while the country is open (`open`: Leaf's hello says so). */
export function openGate(open = countryOpen()): void {
  if (open && !hasArea(COUNTRY_GATE)) grow(COUNTRY_GATE);
}

/** Whether the town has the country's gate. */
export const hasGate = (): boolean => hasArea(COUNTRY_GATE);

/** Whether the page was opened from the country, in by the gate (`?by=gate`, the kit's `leaveByGate`), while the town has it. */
export const cameByGate = (): boolean => hasGate() && new URLSearchParams(location.search).get("by") === "gate";

/** Back out of a game: in by the town's gate from the country (`by` "gate") while the town has it, the view opening out there; else where it was gone into. */
export const backBy = (by?: "gate"): { kind: "back"; onto?: { game: "country"; door: { x: number; y: number } } } =>
  by === "gate" && hasGate()
    ? { kind: "back", onto: { game: "country", door: doorwayOf("country") } }
    : { kind: "back" };
