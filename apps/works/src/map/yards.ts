/**
 * Yards far out (`docs/COUNTRY.md` 11): from 2 pixels a tile in, a yard is its plan (`plan.ts`) on the
 * plots it owns, under the yard's dusk, over its site's own land: your own (`far.ts`), and each
 * neighbour the page holds still (`stills/`), drawn the same way where its site lies (`FarYards`), so
 * a driver sees the roofs, belts and depot of the yards along the road. A site with no still held is
 * its land with its holder's fence and sign (`draw.ts`). A neighbour's plan is painted only over the
 * box of its owned plots, and the plans are few and used again, one a still held.
 */
import { type Land, NONE, type Yard } from "@sequoia-leaf/factory";
import type { Painter, Sheet } from "@sequoia-leaf/kit/painter.ts";
import { type Ctx, makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { DUSK } from "../lamplight.ts";
import type { Layout } from "../layout.ts";
import { makePlan, paintPlan, type Plan, type Window } from "../plan.ts";

/** The yard's dusk (`lamplight.ts`, `DUSK`) as a canvas fills with it. */
const DUSK_CSS = `rgba(${Math.round(((DUSK[0] ?? 0) * 255) / (DUSK[3] ?? 1))}, ${Math.round(((DUSK[1] ?? 0) * 255) / (DUSK[3] ?? 1))}, ${Math.round(((DUSK[2] ?? 0) * 255) / (DUSK[3] ?? 1))}, ${DUSK[3] ?? 0})`;

/** A tile a pixel over a window of a land, opaque where the tile is on one of the plots the yard owns: the rest is drawn from its land as every site's (`sites.ts`). */
export function plotMask(land: Land, owned: readonly boolean[], win?: Window): HTMLCanvasElement {
  const w = win ?? { x0: 0, y0: 0, w: land.w, h: land.h };
  const { c, g } = makeCanvas(w.w, w.h);
  const img = g.createImageData(w.w, w.h);
  for (let j = 0; j < w.h; j++)
    for (let i = 0; i < w.w; i++)
      if (owned[land.plot[(w.y0 + j) * land.w + w.x0 + i] ?? NONE] === true) img.data[(j * w.w + i) * 4 + 3] = 255;
  g.putImageData(img, 0, 0);
  return c;
}

/** A plan's picture cut to a mask (a tile a pixel) under the yard's dusk, into `into` where it is the same size, else a new canvas. */
export function cutPlan(
  plan: HTMLCanvasElement,
  mask: HTMLCanvasElement,
  into: { c: HTMLCanvasElement; g: Ctx } | null,
): { c: HTMLCanvasElement; g: Ctx } {
  const same = into?.c.width === plan.width && into.c.height === plan.height;
  const out = same ? into : makeCanvas(plan.width, plan.height);
  const { g } = out;
  g.globalCompositeOperation = "copy";
  g.drawImage(plan, 0, 0);
  g.globalCompositeOperation = "destination-in";
  g.imageSmoothingEnabled = false;
  g.drawImage(mask, 0, 0, plan.width, plan.height);
  // Under the yard's own dusk, as the land round it is (`looks.ts`): on the plan's own pixels only.
  g.globalCompositeOperation = "source-atop";
  g.fillStyle = DUSK_CSS;
  g.fillRect(0, 0, plan.width, plan.height);
  g.globalCompositeOperation = "source-over";
  return out;
}

/** The box of the plots a yard owns on its land; none where it owns none. */
export function ownedBox(land: Land, owned: readonly boolean[]): Window | null {
  const mine = land.plots.filter((_p, n) => owned[n] === true);
  if (mine.length === 0) return null;
  const x0 = Math.min(...mine.map((p) => p.x));
  const y0 = Math.min(...mine.map((p) => p.y));
  return { x0, y0, w: Math.max(...mine.map((p) => p.x + p.w)) - x0, h: Math.max(...mine.map((p) => p.y + p.h)) - y0 };
}

/** A yard to draw far out: the yard, its layout, and where its land's corner lies on the picture, in its pixels. */
export interface FarYard {
  readonly yard: Yard;
  readonly layout: Layout;
  readonly x: number;
  readonly y: number;
}

/** One plan in hand: whose it is, its cut picture as last made, and the sheet the painter keeps it on. */
interface InHand {
  readonly plan: Plan;
  yard: Yard | null;
  cut: { c: HTMLCanvasElement; g: Ctx; painted: number; key: string } | null;
  /** How many times its cut picture was made, and which of them its sheet holds. */
  made: number;
  sheet: Sheet | null;
  put: number;
  used: number;
}

/** The most neighbours' plans kept at a size: one a still the page holds (`STILLS_HELD`). */
const PLANS_HELD = 12;

export class FarYards {
  /** The plans in hand, by their pixels a tile. */
  readonly #hands = new Map<number, InHand[]>();
  #frame = 0;

  /** Draws each yard's plan at `P` pixels a tile, cut to the plots it owns, its corner where the yard says. */
  draw(g: Painter, yards: readonly FarYard[], P: number): void {
    this.#frame++;
    for (const y of yards) {
      const owned = y.layout.owned;
      const win = ownedBox(y.yard.land, owned);
      if (win === null) continue;
      const hand = this.#handFor(g, P, y.yard);
      const pic = this.#cutOf(hand, y, win);
      if (hand.sheet?.w !== pic.width || hand.sheet.h !== pic.height) {
        if (hand.sheet !== null) g.drop(hand.sheet);
        hand.sheet = g.sheet(pic.width, pic.height);
        hand.put = -1;
      }
      if (hand.put !== hand.made) {
        hand.put = hand.made;
        hand.sheet.put(pic, 0, 0);
      }
      g.from(hand.sheet, 0, 0, pic.width, pic.height, y.x + win.x0 * P, y.y + win.y0 * P);
    }
  }

  /** The plan a yard is drawn with: its own as last time, else one free or the least lately used, taken over. */
  #handFor(g: Painter, P: number, yard: Yard): InHand {
    const hands = this.#hands.get(P) ?? [];
    this.#hands.set(P, hands);
    let hand = hands.find((h) => h.yard?.land === yard.land);
    if (hand === undefined) {
      if (hands.length < PLANS_HELD) {
        hand = { plan: makePlan(P), yard: null, cut: null, made: 0, sheet: null, put: -1, used: 0 };
        hands.push(hand);
      } else hand = hands.toSorted((a, b) => a.used - b.used)[0] ?? hands[0];
      if (hand === undefined) throw new Error("No plan in hand");
      if (hand.sheet !== null) g.drop(hand.sheet);
      Object.assign(hand, { cut: null, sheet: null, put: -1 });
    }
    hand.yard = yard;
    hand.used = this.#frame;
    return hand;
  }

  /** A yard's plan over the box of its owned plots, cut to them: made again only when it was painted again or its plots changed. */
  #cutOf(hand: InHand, y: FarYard, win: Window): HTMLCanvasElement {
    const plan = paintPlan(hand.plan, y.yard, y.layout, win);
    const key = `${win.x0},${win.y0},${win.w},${win.h}|${y.layout.owned.map((o) => (o ? 1 : 0)).join("")}`;
    if (hand.cut?.painted === hand.plan.painted && hand.cut.key === key) return hand.cut.c;
    const made = cutPlan(plan, plotMask(y.yard.land, y.layout.owned, win), hand.cut);
    hand.cut = { ...made, painted: hand.plan.painted, key };
    hand.made++;
    return made.c;
  }
}
