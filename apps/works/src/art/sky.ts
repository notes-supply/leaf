/** A telescope paints the cliffs and buildings just once per choice. Only water, lights,
 * the skyfarer and a flight sit on the moving layer. Nothing is kept for another island. */
import type { SkyChoice } from "@sequoia-leaf/factory";
import { CREAM, GOLD } from "@sequoia-leaf/kit/palette.ts";
import { R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { glow } from "./glow.ts";
import { GARDEN, HEIGHT, highland, LAWN, LOOKOUT, star, WIDTH } from "./highlands.ts";
import { building } from "./island-buildings.ts";
import { launchRocket } from "./launchpad.ts";
import { skyfarer } from "./skyfarers.ts";

const NAMES = [
  "Lamplight",
  "Mallow",
  "Ember",
  "Starlit",
  "Wren",
  "Honey",
  "Orchid",
  "Bell",
  "Thistle",
  "Sorrel",
  "Birch",
  "Copper",
  "Lilac",
];
const LAND = ["Reach", "Rise", "Hill", "Bank", "Haven", "Crag", "Spire", "Rest", "Cove", "Drift", "Glen"];
export function islandName(n: number): string {
  const name = NAMES[(n - 1) % NAMES.length];
  const land = LAND[(Math.floor((n - 1) / NAMES.length) + n - 1) % LAND.length];
  return `${name} ${land}`;
}

export function cargoPic(c: SkyChoice): HTMLCanvasElement {
  const { c: canvas, g } = makeCanvas(54, 58);
  building(g, c.id, 26, 54);
  skyfarer(g, c.id, 28, 30, 0);
  return canvas;
}

function island(n: number, parts: readonly SkyChoice[]) {
  const { c, g } = makeCanvas(WIDTH, HEIGHT);
  highland(g, n);
  const [lookout, garden] = parts;
  if (lookout) building(g, lookout.id, LOOKOUT, LAWN - 1);
  if (garden) building(g, garden.id, GARDEN, LAWN);
  return c;
}

const points = [
  [29, 14],
  [102, 23],
  [156, 12],
  [185, 66],
  [21, 47],
  [47, 78],
  [130, 109],
];
function lights(g: Ctx, t: number): void {
  for (const [i, [x = 0, y = 0]] of points.entries()) {
    if (Math.sin(t * 1.7 + i * 2.7) > 0.6) star(g, x, y, CREAM);
  }
  for (let i = 0; i < 11; i++) {
    const x = 94 + Math.round(4 * Math.sin(i * 3 + t)) + i * 3;
    const y = 77 + Math.round(3 * Math.cos(i * 8 + t * 1.7)) - (i % 5) * 2;
    R(g, x, y, 1, 1, GOLD[2]);
  }
  for (let i = 0; i < 14; i++) {
    const x = i < 10 ? 95 + i : 150 + i - 10;
    const y = (i < 10 ? 86 : 84) + Math.floor((t * 18 + i * 11) % 24);
    R(g, x, y, 1, 2, "#cafbffaf");
  }
}

function fly(g: Ctx, step: number, t: number): void {
  const x = step === 1 ? LOOKOUT : step === 2 ? GARDEN : 42;
  const y = step === 3 ? 27 : 51;
  if (t < 0.7) {
    const foot = HEIGHT + 12 - Math.round((HEIGHT + 12 - y) * (t / 0.7) ** 2);
    const rocket = launchRocket(false);
    R(g, x - 2, foot, 4, HEIGHT - foot, GOLD[1]);
    R(g, x - 1, foot, 2, HEIGHT - foot, CREAM);
    g.drawImage(rocket, x - rocket.width / 2, foot - rocket.height + 6);
    glow(g, x, foot, 15, "#ffcf6dbc");
  } else if (t < 1.6) {
    const k = (t - 0.7) / 0.9;
    g.globalAlpha = 1 - k;
    glow(g, x, y, 36, "#fff4bf");
    for (let i = 0; i < 26; i++) {
      const radius = (20 + (i % 3) * 8) * Math.sqrt(k);
      const dx = Math.round(radius * Math.cos(i * 2.4));
      const dy = Math.round(radius * Math.sin(i * 2.4) + 14 * k * k);
      star(g, x + dx, y + dy, i % 2 ? GOLD[2] : "#86dfff");
    }
    g.globalAlpha = 1;
  }
}

/** From a still to the plate with the flight just arriving. Time in seconds, zero for the still. */
export function telescope(n: number, parts: readonly SkyChoice[], arriving = false) {
  const plate = island(n, parts);
  let before = arriving ? island(n, parts.slice(0, -1)) : null;
  const farer = parts[2];
  return (g: Ctx, t: number): void => {
    if (t >= 0.7) before = null;
    g.drawImage(before ?? plate, 0, 0);
    lights(g, t);
    if (farer && !before)
      skyfarer(g, farer.id, 37 + Math.round(6 * Math.sin(t * 0.52)), 24 + Math.round(3 * Math.cos(t * 1.4)), t);
    if (arriving && t < 1.6) fly(g, parts.length, t);
  };
}
