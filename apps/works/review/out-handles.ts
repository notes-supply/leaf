/**
 * Handles for a script driving you out of your gate on the tour page (`window.worksOut`), on a yard
 * on its site (`src/figure/out.ts`): where you are and how you go, the people the country's room says
 * you hear, walking or driving to a place as a tap does, calling the trap as its key does, and the
 * yard's tiles as the page's places and the country's.
 */
import { member } from "@sequoia-leaf/kit/live.ts";

import { callTrap, out } from "../src/figure/out.ts";
import { walkTo } from "../src/figure/you.ts";
import { fromCountry, toCountry } from "../src/origin.ts";

/** Where you are and how you go; null on a yard alone. */
function where(): Record<string, unknown> | null {
  const o = out();
  if (o === null) return null;
  const t = o.abroad.trap;
  return {
    phase: o.abroad.phase,
    place: o.place,
    inCountry: toCountry(o.place.x, o.place.y),
    inside: o.solids.inside(o.place),
    gate: o.solids.outside(),
    trap: t && { x: t.x, y: t.y, speed: t.speed },
    people: o.crowd.seen(),
    room: o.crowd.room?.you() ?? null,
    roomState: o.crowd.room?.state() ?? null,
    member: member()?.name ?? null,
  };
}

export const outHandles = {
  where,
  /** A tap at a place of the page (its pixels): walked to, or driven to in the trap. */
  go: (x: number, y: number): boolean => walkTo(x, y),
  /** The trap's key: called, got down from, or refused inside the fence. */
  call: (): unknown => {
    callTrap();
    return out()?.abroad.phase ?? null;
  },
  /** Why your feet may not stand at a place of the page (its pixels), for you and for the trap; nulls where clear. */
  why: (x: number, y: number) => {
    const o = out();
    return o && { you: o.solids.you.at(x, y), trap: o.solids.trap.at(x, y) };
  },
  /** A place of the country (its pixels) as the page's. */
  page: (x: number, y: number) => fromCountry(x, y),
};

declare global {
  interface Window {
    worksOut?: typeof outHandles;
  }
}

/** Puts the handles on the window. */
export function installOut(): void {
  window.worksOut = outHandles;
}
