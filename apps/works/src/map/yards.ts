/**
 * Yards far out (`docs/COUNTRY.md` 11): from 2 pixels a tile in, a yard is its plan (`plan.ts`) on the
 * plots it owns, under the yard's dusk, over its site's own land: your own (`far.ts`), and each
 * neighbour the page holds still (`stills/`), drawn the same way where its site lies (`FarYards`), so
 * a driver sees the roofs, belts and depot of the yards along the road. A site with no still held is
 * its land with its holder's fence and sign (`draw.ts`). A neighbour's plan is painted only over the
 * box of its owned plots, and the plans are few and used again, one a still held.
 */
import type { Yard } from "@sequoia-leaf/factory";
import type { Painter, Sheet } from "@sequoia-leaf/kit/painter.ts";
import type { Ctx } from "@sequoia-leaf/kit/util.ts";

import type { Layout } from "../layout.ts";
import { makePlan, paintPlan, type Plan } from "../plan.ts";
import { cutPlan, ownedBox, plotMask, type Window } from "./plots.ts";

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
  /** Sheets of plans let go, taken off the card at the next frame (where the painter is to hand). */
  readonly #dropping: Sheet[] = [];
  #frame = 0;

  /** A neighbour's still let go (its yard): its plans in hand are free again, holding nothing of it, and their sheets go. */
  forget(yard: Yard): void {
    for (const hands of this.#hands.values())
      for (const hand of hands) {
        if (hand.yard !== yard) continue;
        if (hand.sheet !== null) this.#dropping.push(hand.sheet);
        Object.assign(hand, { yard: null, cut: null, sheet: null, put: -1, used: 0 });
        // Its plan holds nothing of the land it painted: painted again whole for whoever takes it next.
        Object.assign(hand.plan, { land: null, window: null, drawn: new Uint32Array(0), turn: -1 });
      }
  }

  /** Draws each yard's plan at `P` pixels a tile, cut to the plots it owns, its corner where the yard says. */
  draw(g: Painter, yards: readonly FarYard[], P: number): void {
    this.#frame++;
    for (const sheet of this.#dropping.splice(0)) g.drop(sheet);
    for (const y of yards) {
      const owned = y.layout.owned;
      const win = ownedBox(y.yard.land, owned);
      if (win === null) continue;
      const hand = this.#handFor(g, P, y.yard);
      const pic = this.#cutOf(hand, y, win);
      if (hand.sheet?.w !== pic.width || hand.sheet.h !== pic.height) {
        if (hand.sheet !== null) g.drop(hand.sheet);
        // The card may take back what the sheet holds: then the plan is put on it again at the next frame.
        hand.sheet = g.sheet(pic.width, pic.height, () => {
          hand.put = -1;
        });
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
    const key = `${win.x0},${win.y0},${win.w},${win.h}|${y.layout.owned.map((o) => (o ? 1 : 0)).join("")}|${y.yard.rev}`;
    if (hand.cut?.painted === hand.plan.painted && hand.cut.key === key) return hand.cut.c;
    const made = cutPlan(plan, plotMask(y.yard, y.layout.owned, win), hand.cut);
    hand.cut = { ...made, painted: hand.plan.painted, key };
    hand.made++;
    return made.c;
  }
}
