/**
 * Neighbours' yards far out: from 2 pixels a tile in, a yard is its plan (`plan.ts`), its whole land
 * as your own is drawn (`far.ts`), where its site lies. The plans are few and used again, one a still
 * held, each painted again only when its yard changed.
 */
import type { Yard } from "@sequoia-leaf/factory";
import type { Painter, Sheet } from "@sequoia-leaf/kit/painter.ts";

import type { Layout } from "../layout.ts";
import { makePlan, paintPlan, type Plan } from "../plan.ts";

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
  cut: { c: HTMLCanvasElement; painted: number } | null;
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
  /** The painter the plans' sheets are on: every sheet in hand is its. */
  #painter: Painter | null = null;
  #frame = 0;

  /** A neighbour's still let go (its yard): its plans in hand are free again, holding nothing of it, and their sheets go off the card at once. */
  forget(yard: Yard): void {
    for (const hands of this.#hands.values())
      for (const hand of hands) {
        if (hand.yard !== yard) continue;
        if (hand.sheet !== null) this.#painter?.drop(hand.sheet);
        Object.assign(hand, { yard: null, cut: null, sheet: null, put: -1, used: 0 });
        // Its plan holds nothing of the land it painted: painted again whole for whoever takes it next.
        Object.assign(hand.plan, { land: null, window: null, drawn: new Uint32Array(0), turn: -1 });
      }
  }

  /** Draws each yard's plan at `P` pixels a tile, its whole land, its corner where the yard says. */
  draw(g: Painter, yards: readonly FarYard[], P: number): void {
    this.#frame++;
    this.#painter = g;
    for (const y of yards) {
      const hand = this.#handFor(g, P, y.yard);
      const pic = this.#pictureOf(hand, y);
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
      g.from(hand.sheet, 0, 0, pic.width, pic.height, y.x, y.y);
    }
  }

  /** The plan a yard is drawn with: its own as last time, else one free or the least lately used, taken over. */
  #handFor(g: Painter, P: number, yard: Yard): InHand {
    const hands = this.#hands.get(P) ?? [];
    this.#hands.set(P, hands);
    let hand = hands.find((h) => h.yard?.land === yard.land);
    if (hand === undefined) {
      if (hands.length < PLANS_HELD) {
        hand = { plan: makePlan(P, true), yard: null, cut: null, made: 0, sheet: null, put: -1, used: 0 };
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

  /** A yard's plan, its whole land: a picture made again only when the plan was painted again. */
  #pictureOf(hand: InHand, y: FarYard): HTMLCanvasElement {
    const pic = paintPlan(hand.plan, y.yard, y.layout);
    if (hand.cut?.painted !== hand.plan.painted) {
      hand.cut = { c: pic, painted: hand.plan.painted };
      hand.made++;
    }
    return pic;
  }
}
