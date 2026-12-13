/**
 * What a player does to the yard that stands no piece: buying a plot, with the undergrowth coming
 * down before their eyes, and taking a project or the commission in hand.
 */
import { type Act, type Goal, type Land, type Plot, plotName } from "@sequoia-leaf/factory";
import { GOLD, GREEN } from "@sequoia-leaf/kit/palette.ts";
import type { Pt } from "@sequoia-leaf/kit/util.ts";

import { TILE } from "./art/belts.ts";
import { float, flutter } from "./fx.ts";
import { layout } from "./layout.ts";
import { CLEARS } from "./made-ground.ts";
import { innerPoints, shapes } from "./shapes.ts";
import { yardSfx } from "./sound.ts";
import { S, toolHooks } from "./state.ts";
import { doNow } from "./yard.ts";

/** Does a command, and gives back the rules' reason it was not done, or null. */
function does(act: Act): string | null {
  const did = doNow(act);
  return "refused" in did ? did.why : null;
}

/** How far from (`x`, `y`) the undergrowth of plot `n` comes down: past the furthest corner of its tiles, and never less than `CLEARS.reach`. */
function reachOf(land: Land, n: number, x: number, y: number): number {
  let far: number = CLEARS.reach;
  for (const r of shapes(land)[n]?.rects ?? [])
    for (const [cx, cy] of [
      [r.x, r.y],
      [r.x + r.w, r.y],
      [r.x, r.y + r.h],
      [r.x + r.w, r.y + r.h],
    ] as const)
      far = Math.max(far, Math.hypot(cx * TILE - x, cy * TILE - y));
  return far;
}

/** Where plot `n`'s undergrowth comes down from, and how far it goes: from its signpost (`sign`), or for a plot with none, from its point furthest in. */
export function clearingFrom(land: Land, n: Plot, sign: Pt | null): { x: number; y: number; reach: number } {
  const inner = innerPoints(land)[n] ?? { x: 0, y: 0 };
  const from = sign ?? { x: inner.x * TILE, y: inner.y * TILE };
  return { x: from.x, y: from.y, reach: reachOf(land, n, from.x, from.y) };
}

/**
 * Buys a plot at the price the member was shown: the undergrowth comes down from its signpost
 * outwards (from the point furthest in, for a plot with none), before their eyes, until it has reached
 * every tile of the plot. If the price has changed since (another tab bought a plot), nothing is
 * bought and the rules say what it costs now.
 */
export function buyLand(id: Plot, price: number): boolean {
  const w = S.world;
  const plot = w.land.plots.find((p) => p.plot === id);
  const sign = layout(w).signs.find((s) => s.plot.plot === id);
  const no = plot ? does({ do: "buyPlot", plot: plot.id, price }) : "There is no such plot";
  if (!plot || no !== null) {
    yardSfx.no();
    toolHooks.said(`${no}.`);
    return false;
  }
  const from = clearingFrom(w.land, plot.plot, sign ?? null);
  S.clearing.set(id, { at: S.t, ...from });
  yardSfx.clear();
  float(from.x, from.y - 20, plot.name, GOLD[2], 2.4);
  return true;
}

/** Takes on a plot's clearing: its goods go to it as the depot (an outpost's house, by cart from home) takes them in, after the project in hand. */
export function clearLand(id: Plot): boolean {
  const plot = S.world.land.plots.find((p) => p.plot === id);
  const no = plot ? does({ do: "clearPlot", plot: plot.id }) : "There is no such plot";
  if (!plot || no !== null) {
    yardSfx.no();
    toolHooks.said(`${no}.`);
    return false;
  }
  yardSfx.plan();
  const by = S.world.site === null ? "the depot takes them in" : "the house takes them in, by cart from home";
  toolHooks.said(`Clearing ${plot.name}: its goods go to it as ${by}.`);
  return true;
}

/** Hands the clearing the card showed over, once it has all it wants: its plot is cleared, and its card offers Buy. */
export function handClearing(plot: Plot, start: string): boolean {
  const name = S.world.land.plots.find((p) => p.plot === plot)?.name ?? "";
  const no = does({ do: "handClearing", plot: plotName(S.world.land, plot), start });
  if (no !== null) {
    yardSfx.no();
    toolHooks.said(`${no}.`);
    return false;
  }
  yardSfx.handOver();
  toolHooks.said(`${name} is cleared. Buy it from its card.`);
  return true;
}

/** Stops the clearing the card showed: what was delivered to it is not given back. */
export function stopClearing(plot: Plot, start: string): boolean {
  const no = does({ do: "stopClearing", plot: plotName(S.world.land, plot), start });
  if (no !== null) {
    yardSfx.no();
    toolHooks.said(`${no}.`);
    return false;
  }
  yardSfx.plan();
  return true;
}

/** Lines plots up to clear after the one being cleared, the whole list in its order (`clearQueue`); none empties the line. */
export function lineUpLand(plots: readonly Plot[]): boolean {
  const { land } = S.world;
  const no = does({ do: "clearQueue", plots: plots.map((p) => plotName(land, p)) });
  if (no !== null) {
    yardSfx.no();
    toolHooks.said(`${no}.`);
    return false;
  }
  yardSfx.plan();
  return true;
}

/** Each frame: leaves fly where the undergrowth is coming down, on the plot's own tiles, and a cleared plot is done with. */
export function stepClearing(): void {
  const { land } = S.world;
  for (const [id, c] of S.clearing) {
    const plot = land.plots.find((p) => p.plot === id);
    const r = (S.t - c.at) * CLEARS.speed;
    if (!plot || r > c.reach) {
      S.clearing.delete(id);
      continue;
    }
    for (let k = 0; k < 3; k++) {
      const a = Math.random() * Math.PI * 2;
      const x = c.x + Math.cos(a) * r;
      const y = c.y + Math.sin(a) * r;
      const [tx, ty] = [Math.floor(x / TILE), Math.floor(y / TILE)];
      if (tx < 0 || ty < 0 || tx >= land.w || ty >= land.h || land.plot[ty * land.w + tx] !== plot.plot) continue;
      flutter(x, y, 2, [GREEN[2], GREEN[3], GREEN[1]], 6, 26);
    }
  }
}

/** Takes a project, or the commission, in hand: what reaches the depot goes to it first. Says why not, or nothing. */
export function takeInHand(g: Goal): string | null {
  const no = does({ do: "take", node: g });
  if (no !== null) {
    yardSfx.no();
    toolHooks.said(`${no}.`);
    return no;
  }
  yardSfx.plan();
  toolHooks.changed();
  return null;
}
