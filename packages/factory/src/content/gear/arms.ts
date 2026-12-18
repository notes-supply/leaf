import { sound } from "@sequoia-leaf/core/craft.ts";

import { type Arm, fact, seconds, type Shot, supply, tiles } from "./kind.ts";
import { weapon } from "./slots/weapon.ts";

export function arm(rows: string[], weaponry: Arm) {
  const { shot, power, reach, wind, recover, cost, hue } = weaponry;
  const n = shot?.pattern.count ?? 1;
  return supply(
    weapon.id,
    { weapon: weaponry },
    {
      rows,
      hue,
      facts: [
        fact("Power", n > 1 ? n + " × " + power : power),
        fact("Reach", tiles(reach)),
        fact("Delay", seconds(wind + recover)),
        fact("Stamina", cost),
      ],
    },
  );
}
/** Wind and recovery belong to the hand. The rhythm within a volley belongs
 * to the projectile, as do the flight and what happens at contact. */
export const volley = (count = 1, spread = 0, interval = 0): Shot["pattern"] => ({ count, spread, interval });
export const straight = (speed: number, radius: number): Shot["flight"] => ({ speed, radius, lift: 0, turn: 0 });
export const lob = (speed: number, radius: number, lift: number): Shot["flight"] => ({
  ...straight(speed, radius),
  lift,
});
export const seek = (speed: number, radius: number, turn: number): Shot["flight"] => ({
  ...straight(speed, radius),
  turn,
});
export const hit = (hits = 1, extras: Partial<Pick<Shot["impact"], "burst" | "jump">> = {}): Shot["impact"] => ({
  hits,
  ...extras,
});

export function haft(head: Arm["paint"]): Arm["paint"] {
  return (g, rim) => {
    const { BARK, GOLD } = g;
    g.rect(-1, -6, 2, 13, BARK[3]);
    g.rect(0, -5, 1, 11, BARK[4]);
    g.rect(-1, 0, 2, 4, BARK[1]);
    g.rect(-1, 5, 2, 1, GOLD[0]);
    head(g, rim);
  };
}
/** Stocks, sights and barrels keep their shapes when carried or aimed. */
export function barrel(length: number, alloy: boolean, finish: Arm["paint"]): Arm["paint"] {
  return (g, rim) => {
    const short = length < 10;
    const { BARK } = g;
    const dark = alloy ? g.STEEL[0] : BARK[1],
      grain = alloy ? g.STEEL[1] : BARK[3];
    g.rect(-2, -3, 5, 8, g.IRON[1]);
    g.rect(-2, -4, 4, 7, grain);
    g.rect(-1, -length, 3, length - 2, g.IRON[3]);
    g.rect(-1, -length, 1, length - 2, g.STEEL[3]);
    g.rect(-1, -3, 3, 3, rim);
    g.rect(1, 1, 4, 2, dark);
    g.rect(3, 2, 3, 2, grain);
    g.rect(-2, 3, 3, short ? 2 : 6, dark);
    if (!short) {
      g.rect(-3, 6, 3, 3, grain);
      g.rect(-3, 8, 4, 1, g.IRON[2]);
      g.rect(-1, 4, 2, 1, rim);
    }
    finish(g, rim);
  };
}
export const stringRelease = (pitch: number, twang = false) =>
  sound("kit.steps", ({ brush, tap }) => {
    brush(1850, 0.12, 0.1, 0.38);
    tap(pitch, 0.115, 0.061, 0.009, 0.46);
    if (twang) tap(763, 0.08, 0.028, 0.021, 0.34);
  });
export const powder = (heavy = false, echo = false) =>
  sound("kit.knocks", ({ brush, tap }) => {
    brush(heavy ? 1340 : 3610, heavy ? 0.205 : 0.13, 0.165, 0.14);
    tap(heavy ? 145 : 230, 0.136, 0.105, 0, 0.24);
    if (echo) brush(2300, 0.168, 0.044, 0.46, 0.115);
    tap(972, 0.054, 0.03, 0.146, 0.72);
  });
export const electric = (heavy = false) =>
  sound("kit.sparkles", ({ tap, brush }) => {
    tap(heavy ? 1660 : 1110, heavy ? 0.275 : 0.158, 0.071, 0, 0.14);
    brush(heavy ? 4130 : 2350, 0.174, 0.098, 0.25);
    tap(650, 0.13, 0.033, 0.021, 1.69);
  });
export const ignition = (slope: number) =>
  sound("kit.knocks", ({ tap, brush }) => {
    tap(107, 0.245, 0.096, 0, 0.44);
    tap(320, 0.31, 0.05, 0, 0.26);
    brush(710, 0.24, 0.14, slope);
  });
export const resonance = (note: number) =>
  sound("kit.sparkles", ({ chime, tap, brush }) => {
    chime(note, 0.17, 0.045);
    tap(1480, 0.108, 0.042, 0, 0.42);
    brush(1790, 0.13, 0.074, 0.54);
  });
