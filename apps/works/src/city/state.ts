import type { StreetInput } from "@sequoia-leaf/core";
import type { Streets, Walk } from "@sequoia-leaf/country/city/walk.ts";
import type { Beast, Bench } from "@sequoia-leaf/factory/field.ts";

import type { controls } from "./controls.ts";
import type { CityPaint } from "./street.ts";
import type { Targets } from "./words.ts";

export type PackPage = "equipment" | "rides" | "places" | "trails" | Beast | Bench;
interface Capital {
  see: (site: number) => void;
  route: (input: StreetInput) => void;
  pack: (page: PackPage) => void;
  streets: Streets | null;
  paint: CityPaint | null;
  walk: Walk | null;
  start: (gate?: number) => void;
  targets: Targets | null;
  controls: ReturnType<typeof controls> | null;
  homeZoom: number;
  enterGate: (site: number) => void;
  end: () => void;
  dismiss: (() => void) | null;
  tick: (dt: number) => void;
  waiting: boolean;
}
const idle = () => {};
export const city: Capital = {
  see: idle,
  route: idle,
  pack: idle,
  streets: null,
  paint: null,
  walk: null,
  start: idle,
  targets: null,
  controls: null,
  homeZoom: 0,
  enterGate: idle,
  end: idle,
  dismiss: null,
  tick: idle,
  waiting: false,
};
