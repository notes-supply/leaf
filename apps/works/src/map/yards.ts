/**
 * Neighbours' yards far out: from 2 pixels a tile in, a yard is its plan (`plan.ts`), its whole land
 * as your own is drawn (`far.ts`), where its site lies. Each yard in view has a plan of its own, painted
 * again only when its yard changed; a yard out of view is not drawn. When a frame makes a plan, those
 * not drawn lately go once they hold more than `SPARE_PIXELS` past what the frame draws, the least
 * lately drawn first: what is kept is bounded by the screen, not by how many homes there are, and a
 * frame that makes none looks at no other.
 */
import type { Land, Yard } from "@sequoia-leaf/factory";
import type { Painter } from "@sequoia-leaf/kit/painter.ts";

import { type Layout, layout } from "../layout.ts";
import { paintPlan, prepareScale, type SheetPlan, sheetPlan } from "../plan.ts";
import { onSheet, prepareSheet } from "./plan-sheet.ts";

/** A yard to draw far out: the yard, its layout, and where its land's corner lies on the picture, in its pixels. */
export interface FarYard {
  readonly yard: Yard;
  readonly layout: Layout;
  readonly x: number;
  readonly y: number;
}

/** One yard's plan in hand at a size: its picture as last put on the card, the sheet the painter keeps it on, and the frame it was last drawn in. */
interface InHand {
  readonly plan: SheetPlan;
  used: number;
}

/** Pixels of plans kept past those a frame draws, for the yards just out of view as it moves: four large screens. */
const SPARE_PIXELS = 4 * 2560 * 1440;

const pixelsOf = (hand: InHand): number => hand.plan.c.width * hand.plan.c.height;

export class FarYards {
  /** The plans in hand, by their pixels a tile, then by the yard's land. */
  readonly #hands = new Map<number, Map<Land, InHand>>();
  /** The painter the plans' sheets are on: every sheet in hand is its. */
  #painter: Painter | null = null;
  #frame = 0;

  /** A neighbour's still let go (its yard): its plans go, and their sheets off the card at once. */
  forget(yard: Yard): void {
    for (const hands of this.#hands.values()) {
      const hand = hands.get(yard.land);
      if (hand === undefined) continue;
      if (hand.plan.card) this.#painter?.drop(hand.plan.card.sheet);
      hands.delete(yard.land);
    }
  }

  /** Draws each yard's plan at `P` pixels a tile, its whole land, its corner where the yard says; none out of a `view` that big. */
  draw(g: Painter, yards: readonly FarYard[], P: number, view?: readonly [number, number]): void {
    this.#frame++;
    this.#painter = g;
    const hands = this.#hands.get(P) ?? new Map<Land, InHand>();
    this.#hands.set(P, hands);
    let made = false;
    for (const y of yards) {
      const { w, h } = y.yard.land;
      if (view !== undefined && (y.x >= view[0] || y.y >= view[1] || y.x + w * P <= 0 || y.y + h * P <= 0)) continue;
      let hand = hands.get(y.yard.land);
      if (hand === undefined) {
        hands.set(y.yard.land, (hand = { plan: sheetPlan(P, y.yard.land), used: 0 }));
        made = true;
      }
      hand.used = this.#frame;
      const pic = paintPlan(hand.plan, y.yard, y.layout);
      g.from(onSheet(g, hand.plan, y.x, y.y, view), 0, 0, pic.width, pic.height, y.x, y.y);
    }
    if (made) this.#trim(g);
  }

  /** Prepare one neighbouring plan in spare time. At street scale we have the yards themselves.
   * Further out, copy from the plans just drawn. Never evict a visible plan to make one ahead. */
  prepare(g: Painter, shown: number | readonly { yard: Yard }[], next: number, until: number): void {
    this.#painter = g;
    const plans = this.#hands.get(next) ?? new Map<Land, InHand>();
    this.#hands.set(next, plans);
    const prepare = (land: Land, source: SheetPlan | Yard): boolean => {
      let hand = plans.get(land);
      if (hand?.plan.card?.ready) return false;
      if (performance.now() >= until) return true;
      if (!hand) {
        let spare = SPARE_PIXELS;
        for (const hands of this.#hands.values())
          for (const held of hands.values()) if (held.used !== this.#frame) spare -= pixelsOf(held);
        if (land.w * land.h * next * next > spare) return true;
        hand = { plan: sheetPlan(next, land), used: this.#frame - 1 };
        plans.set(land, hand);
      }
      if (hand.plan.turn >= 0) prepareSheet(g, hand.plan);
      else if ("px" in source) prepareScale(hand.plan, source, until);
      else paintPlan(hand.plan, source, layout(source), undefined, until);
      return true;
    };
    if (typeof shown === "number") {
      for (const [land, source] of this.#hands.get(shown) ?? [])
        if (source.used === this.#frame && prepare(land, source.plan)) break;
    } else {
      for (const { yard } of shown) if (prepare(yard.land, yard)) break;
    }
  }

  /** After a plan was made: the plans not drawn this frame, least lately drawn first, let go while all held hold more than this frame's and `SPARE_PIXELS`. */
  #trim(g: Painter): void {
    const all: InHand[] = [];
    for (const hands of this.#hands.values()) all.push(...hands.values());
    const drawn = all.reduce((n, hand) => n + (hand.used === this.#frame ? pixelsOf(hand) : 0), 0);
    let held = all.reduce((n, hand) => n + pixelsOf(hand), 0);
    if (held <= drawn + SPARE_PIXELS) return;
    for (const hand of all.filter((x) => x.used !== this.#frame).toSorted((a, b) => a.used - b.used)) {
      if (held <= drawn + SPARE_PIXELS) break;
      held -= pixelsOf(hand);
      if (hand.plan.card) g.drop(hand.plan.card.sheet);
      for (const hands of this.#hands.values()) for (const [land, x] of hands) if (x === hand) hands.delete(land);
    }
  }
}
