/** A telescope paints the cliffs and buildings just once per choice. Only water, lights,
 * the skyfarer and a flight sit on the moving layer. Nothing is kept for another island. */
import { seedOf } from "@sequoia-leaf/country";
import type { SkyChoice } from "@sequoia-leaf/factory";
import { CREAM, GOLD } from "@sequoia-leaf/kit/palette.ts";
import { R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { glow } from "./glow.ts";
import { above, HEIGHT, star, WIDTH } from "./highlands.ts";
import { building } from "./island-buildings.ts";
import { paintLand } from "./island-land.ts";
import { type IslandShape, islandShape } from "./island-shape.ts";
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

function island(n: number, shape: IslandShape, parts: readonly SkyChoice[]) {
  const { c, g } = makeCanvas(WIDTH, HEIGHT);
  above(g, n);
  paintLand(g, shape);
  const [lookout, garden] = parts;
  if (lookout) building(g, lookout.id, shape.lookout.x, shape.lookout.y);
  if (garden) building(g, garden.id, shape.garden.x, shape.garden.y);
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
function lights(g: Ctx, shape: IslandShape, t: number): void {
  for (const [i, [x = 0, y = 0]] of points.entries()) {
    if (Math.sin(t * 1.7 + i * 2.7) > 0.6) star(g, x, y, CREAM);
  }
  for (let i = 0; i < 11; i++) {
    const x = Math.round(
      shape.garden.x + ((shape.lookout.x - shape.garden.x) * (i + 1)) / 12 + 4 * Math.sin(i * 3 + t),
    );
    const y =
      Math.round(shape.garden.y + ((shape.lookout.y - shape.garden.y) * (i + 1)) / 12 + 3 * Math.cos(i * 8 + t * 1.7)) -
      (i % 5) * 2;
    R(g, x, y, 1, 1, GOLD[2]);
  }
  for (const fall of shape.falls) {
    for (let i = 0; i < fall.width; i++) {
      const y = fall.y + Math.floor((t * 18 + i * 11) % (fall.length - 4));
      R(g, fall.x + i, y, 1, 2, "#cafbffaf");
    }
  }
}

function fly(g: Ctx, shape: IslandShape, step: number, t: number): void {
  const site = step === 1 ? shape.lookout : step === 2 ? shape.garden : shape.farer;
  const x = site.x;
  const y = step === 3 ? site.y : site.y - 25;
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
export function telescope(owner: string, n: number, parts: readonly SkyChoice[], arriving = false) {
  const shape = islandShape(seedOf(owner), n);
  const plate = island(n, shape, parts);
  let before = arriving ? island(n, shape, parts.slice(0, -1)) : null;
  const farer = parts[2];
  return (g: Ctx, t: number): void => {
    if (t >= 0.7) before = null;
    g.drawImage(before ?? plate, 0, 0);
    lights(g, shape, t);
    if (farer && !before)
      skyfarer(
        g,
        farer.id,
        shape.farer.x + Math.round(Math.min(6, shape.farer.x - 26) * Math.sin(t * 0.52)),
        shape.farer.y + Math.round(3 * Math.cos(t * 1.4)),
        t,
      );
    if (arriving && t < 1.6) fly(g, shape, parts.length, t);
  };
}
