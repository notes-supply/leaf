/**
 * A yard on its site, opened at home, is drawn before the country round it (`docs/COUNTRY.md` 11): as
 * a yard alone is drawn, the country plain round it (`siteYard`), the camera on its near steps, you the
 * yard's own figure, the page in the yard's own room; building goes on as ever. The country opens
 * meanwhile (`openCountryside`: its waters and base, then the land round the view). Once the land
 * outside is in (`Countryside.nearIn`), and the view stands at a near step (the steps both ladders
 * share), you come out into it, where you stand (`come-out.ts`). Till then the gate stays shut: at it,
 * it says so (`COMING`).
 *
 * Where the country cannot be had (Leaf has no waters or base, or they do not read), or you have not
 * come out in a minute (`WAIT_MOST`: Leaf not reached, or the land outside not had), the page is a
 * yard alone, as with the country shut, and says so once (`Ways.fell`); the country is asked for again,
 * further apart each time (`RETRY_MS`): opened again, or, opened, the land Leaf had none of asked for
 * again. One asking at a time, and one wait for the next. You come out as above if it comes, at a step
 * the country's ladder stands at as it is (`Ways.keeps`), so the view keeps its scale; where the land
 * is in and only the step holds you back (zoomed out further than the country's near steps go), the
 * feed says so once (`Ways.held`) and the gate says so as you come to it (`ZOOM_IN`).
 */
import type { Place } from "@sequoia-leaf/factory";

import type { Countryside, Sited } from "./countryside.ts";
import { gateOf } from "./figure/gate.ts";
import { youAt } from "./figure/you.ts";
import { S, toolHooks } from "./state.ts";

/** What the gate says while the country is coming. */
export const COMING = "The country is coming.";
/** What the feed (once) and the gate say where the country has come and only the view's step holds you back. */
export const ZOOM_IN = "The country has come. Zoom in to go out.";
/** How near the gate your feet are at it, in pixels: across, and above its line (the fence's row). */
const AT_GATE = { across: 16, above: 24 } as const;
/** Milliseconds before a country that could not be had is asked for again: the first time, and the most it grows to, doubling. */
export const RETRY_MS = { first: 10_000, most: 160_000 } as const;
/**
 * Milliseconds a page waits to come out into its country before it is a yard alone meanwhile (Leaf not
 * reached, or the land outside not had: its asking goes on, and you come out if it comes): a minute,
 * eight times what the waters take on a phone's slow line.
 */
export const WAIT_MOST = 60_000;

/** What coming out reads of the country: whether its land outside is in, its step, its ground, its being the page's, and its region's asking again. */
export type CountryIn = Pick<Countryside, "nearIn" | "step" | "ground" | "arrive"> & {
  readonly region: Pick<Countryside["region"], "askAgain">;
};

/**
 * How the country is opened round a yard drawn on its site, what coming out into it does, what a
 * country that could not be had does, a wait, and whether the view stands at a step the country's
 * ladder stands at as it is (`come-out.ts`; a test's stand-ins).
 */
export interface Ways {
  readonly open: () => Promise<CountryIn | null>;
  readonly out: (c: CountryIn) => void;
  readonly fell: () => void;
  readonly after: (ms: number, fn: () => void) => void;
  readonly keeps: () => boolean;
  readonly held: () => void;
}

/**
 * The yard waiting for its country: the yard on its site, the ways, the country once it has opened,
 * whether it is still coming (`waiting`) or could not be had and is being asked again (`failed`), how
 * many times it was asked again, whether an opening is under way (never two), whether a wait for the
 * next asking is set (never two), whether the feed has said only the step holds you back, and whether
 * you are at the gate (it speaks once each time you come).
 */
const coming: {
  sited: Sited | null;
  ways: Ways | null;
  country: CountryIn | null;
  phase: "waiting" | "failed";
  again: number;
  asking: boolean;
  waits: boolean;
  held: boolean;
  atGate: boolean;
} = {
  sited: null,
  ways: null,
  country: null,
  phase: "waiting",
  again: 0,
  asking: false,
  waits: false,
  held: false,
  atGate: false,
};

/**
 * Whether a page draws its yard before the country: opened at home (or in a visit). Opened anywhere
 * else (by Guild Town's gate, left out in the country last time, with no yard here) its first view is
 * the country's own, so it waits for the country, saying so: no handover then moves the view.
 */
export const drawsYardFirst = (page: {
  readonly visiting: boolean;
  readonly yardless: boolean;
  readonly square: boolean;
  readonly leftOut: boolean;
}): boolean => page.visiting || (!page.yardless && !page.square && !page.leftOut);

/** Whether a yard on its site is drawn and its country still coming: the camera on its near steps, the gate saying so. */
export const waiting = (): boolean => coming.sited !== null && coming.phase === "waiting";

/**
 * A yard on its site drawn (`sited`), the country asked for now (`ways.open`): you come out into it
 * (`ways.out`) once its land outside is in (`stepComing`); not out in a minute, the yard alone meanwhile.
 */
export function awaitCountry(sited: Sited, ways: Ways): void {
  Object.assign(coming, {
    sited,
    ways,
    country: null,
    phase: "waiting",
    again: 0,
    asking: false,
    waits: false,
    held: false,
    atGate: false,
  });
  ask(sited, ways);
  ways.after(WAIT_MOST, () => {
    if (coming.sited === sited && coming.phase === "waiting") fell(sited, ways);
  });
}

/**
 * The country opened, unless an opening is under way already (its end goes on as this one's would):
 * kept once it opens (and, the page a yard alone meanwhile, its land asked for again in turn); one
 * that cannot be had (none, or the asking threw) is `fell`.
 */
function ask(sited: Sited, ways: Ways): void {
  if (coming.asking) return;
  coming.asking = true;
  const opened = (c: CountryIn | null): void => {
    if (coming.sited !== sited) return;
    coming.asking = false;
    if (c === null) return fell(sited, ways);
    coming.country = c;
    if (coming.phase === "failed") later(sited, ways);
  };
  void ways.open().then(opened, () => opened(null));
}

/** You are not out: the page a yard alone, said once; the country asked for again, further apart each time. */
function fell(sited: Sited, ways: Ways): void {
  if (coming.sited !== sited) return;
  if (coming.phase === "waiting") {
    coming.phase = "failed";
    coming.atGate = false;
    ways.fell();
  }
  later(sited, ways);
}

/**
 * After the next wait (`RETRY_MS`, doubling), unless one is set already (its end does as this one's
 * would): the country opened again; or, opened and its land outside not in, what Leaf had none of asked
 * for again.
 */
function later(sited: Sited, ways: Ways): void {
  if (coming.waits) return;
  coming.waits = true;
  const ms = Math.min(RETRY_MS.most, RETRY_MS.first * 2 ** coming.again);
  coming.again++;
  ways.after(ms, () => {
    if (coming.sited !== sited) return;
    coming.waits = false;
    if (coming.country === null) return ask(sited, ways);
    coming.country.region.askAgain();
    later(sited, ways);
  });
}

/** Whether your feet are at the yard's gate, on its inner side. */
function atGate(you: Place): boolean {
  const y = S.world;
  const gate = gateOf(
    y.land,
    y.land.plots.map((p) => y.plots.includes(p.plot)),
  );
  return Math.abs(you.x - gate.x) <= AT_GATE.across && you.y <= gate.y && gate.y - you.y <= AT_GATE.above;
}

/** The gate's words as you come to it: the country coming, or come with only the step holding you back; once each time you come. */
function atTheGate(held: boolean): void {
  const words = coming.phase === "waiting" ? COMING : held ? ZOOM_IN : null;
  const you = youAt(false);
  const at = words !== null && you !== null && atGate(you);
  if (at && !coming.atGate) toolHooks.said(words);
  coming.atGate = at;
}

/**
 * A frame while the country is coming: the land round the view asked for (the country is the page's
 * only once you come out, so nothing else asks it), the gate's word when you come to it, and, once the
 * land outside is in and the view stands at a step the country's ladder stands at as it is
 * (`Ways.keeps`), you out into it; the land in and only the step holding you back, the feed says so,
 * once. Nothing once you are out, or for a page that opened in the country.
 */
export function stepComing(): void {
  const { sited, ways, country: c } = coming;
  if (sited === null || ways === null) return;
  if (c !== null) c.step({ x: S.cam.x, y: S.cam.y, w: S.view.w, h: S.view.h });
  const keeps = ways.keeps();
  const held = c !== null && c.nearIn && !keeps;
  if (held && !coming.held) ways.held();
  coming.held ||= held;
  atTheGate(held);
  if (c === null || !c.nearIn || !keeps) return;
  Object.assign(coming, { sited: null, ways: null, country: null });
  ways.out(c);
}
