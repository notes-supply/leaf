import type { Streets, Walk } from "@sequoia-leaf/country/city/walk.ts";

import type { controls } from "./controls.ts";
import type { CityPaint } from "./street.ts";

interface Capital {
  streets: Streets | null;
  paint: CityPaint | null;
  walk: Walk | null;
  start: (gate?: number) => void;
  controls: ReturnType<typeof controls> | null;
  home: () => void;
  homeZoom: number;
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
  controls: null,
  home: idle,
  homeZoom: 0,
  enterGate: idle,
  end: idle,
  dismiss: null,
  tick: idle,
  waiting: false,
};
