import type { Brush, Colours, Sound } from "../craft.ts";

export const shapes = ["lane", "ring", "pool", "shot"] as const;
export type Shape = (typeof shapes)[number];
interface Strike {
  shape: Shape;
  wind: number;
  travel: number;
  radius: number;
  inner: number;
  power: number;
}
/** Distances in art pixels, durations in milliseconds on the country clock. */
export function lane(wind: number, travel: number, radius: number, power: number): Strike {
  return { shape: "lane", wind, travel, radius, inner: 0, power };
}
export function pool(wind: number, radius: number, power: number): Strike {
  return { shape: "pool", wind, travel: 0, radius, inner: 0, power };
}
export function ring(wind: number, inner: number, radius: number, power: number): Strike {
  return { shape: "ring", wind, travel: 0, radius, inner, power };
}
export function shot(wind: number, travel: number, radius: number, power: number): Strike {
  return { shape: "shot", wind, travel, radius, inner: 0, power };
}
export const wave = (n: number) => Math.sin((Math.PI * n) / 4);

interface Species {
  order: number;
  name: string;
  sample: string;
  xp: number;
  hint: string;
  life: number;
  pace: number;
  reach: number;
  recover: number;
  attacks: readonly [Strike, ...Strike[]];
  hitRadius: number;
  height: number;
  shadow: number;
  idle: number;
  glow: number;
  actor(g: Brush, frame: number, run: boolean, charge: boolean): void;
  find(g: Brush): void;
  sign(g: Brush, light: string): void;
  warn: Sound;
  rush: Sound;
  habitat: {
    terrain: "reeds" | "shrubs" | "ruins" | "heather";
    litter: "stones" | "leaves" | "motes" | "twigs";
    tints: (p: Colours) => readonly [string, string, string];
    sizes: readonly number[];
    circuit: number;
  };
  grounds: readonly Ground[];
}
interface Ground {
  order: number;
  name: string;
  danger: boolean;
  dx: number;
  dy: number;
}
export function ground(order: number, name: string, dx: number, dy: number, danger = false): Ground {
  return { order, name, dx, dy, danger };
}
export function creature<const K extends string>(id: K, value: Species) {
  return { id, ...value };
}
