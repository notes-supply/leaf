/**
 * The Clock section (`clock/section.ts`) on the card that is up: one section at a time, for one
 * clock (`refs.ts`'s `clockRef`: a piece's, or the marked area's), made when a card that holds it is
 * first drawn (`clockNode`, a block of it) and let go when none is up (`feedClock`). Where a card has
 * the room the section stands on the piece's own card, once the yard has asked for that card by a
 * press (`clockWanted`: a card glanced at in passing has none); on a phone's sheet, which has not, it
 * is the clock's own card, opened by the piece's Clock button. Each frame the section is shown the yard as
 * it stands, made again of the yard when a command has changed it and once a second besides; the card
 * is not drawn again while the section is typed in or held (`clockBusy`), and is drawn again through
 * `keepClock`.
 *
 * How much of the last minute each piece worked is counted here, from when its card came up: the
 * rules keep nothing for it. Each tick the yard has run since the frame before counts as worked
 * where the piece stands working (a burner, burning) for the share of ticks the yard's power lets it
 * work (`machineRate`), a second at a time, a minute of seconds kept.
 */
import {
  burningAt,
  BURNS,
  type Clock,
  clockedOn,
  condition,
  machineRate,
  NONE,
  STATES,
  TROUBLE,
  type Yard,
} from "@sequoia-leaf/factory";
import { deck } from "@sequoia-leaf/kit/card.ts";

import { type ClockSection, clockSection } from "../clock/section.ts";
import { type ClockHands, clockView, mayClock } from "../clock/view.ts";
import { yardSfx } from "../sound.ts";
import { S, toolHooks } from "../state.ts";
import { doNow } from "../yard.ts";
import { clockRef, tileRef } from "./refs.ts";

/** Ticks in a second of the yard's clock, and seconds counted over. */
const EVERY = 10;
const SECONDS = 60;

/** One piece's count: the ticks of each second it worked, of how many, the second last counted, and the tick counted to. */
interface Count {
  readonly worked: Float32Array;
  readonly ticks: Uint16Array;
  second: number;
  tick: number;
}

/** The section that is up: its card, the yard and the moment it was last made of, and each of its pieces' counts by its own tile. */
interface Up {
  readonly ref: string;
  readonly section: ClockSection;
  readonly counts: Map<number, Count>;
  made: string;
  tick: number;
}

const up: { now: Up | null; wanted: string | null } = { now: null, wanted: null };

/** The clock a reference names, by what it is of: a piece's own tile, or the area marked; null for any other reference. */
function clockOf(ref: string): number | "marked" | null {
  const id = ref.startsWith("clock:") ? ref.slice(6) : "";
  return id === "marked" ? id : /^\d+$/.test(id) ? Number(id) : null;
}

/** The tiles a clock is of: a piece's own, or the area marked. */
function tilesOf(ref: string): readonly number[] {
  const of = clockOf(ref);
  return of === null ? [] : of === "marked" ? (S.mark?.tiles ?? []) : [of];
}

/** The cards a clock's section stands on: its own, and for a piece's, the piece's. */
const cardsOf = (ref: string): string[] => {
  const of = clockOf(ref);
  return typeof of === "number" ? [ref, tileRef(of)] : [ref];
};

/** Whether the piece on a tile worked the tick just run, as a share of it: a burner burning; any other standing at work, the share power lets it. */
function workedNow(y: Yard, i: number): number {
  if (BURNS[y.kind[i] ?? NONE]) return burningAt(y, i) ? 1 : 0;
  const c = condition(y, i);
  return c >= 0 && STATES[c % TROUBLE] === "working" ? machineRate(y, i).share : 0;
}

/** Counts the ticks up to `tick` as worked for `share` of each: at most a minute of them. */
function note(c: Count, tick: number, share: number): void {
  for (let t = Math.max(c.tick, tick - SECONDS * EVERY) + 1; t <= tick; t++) {
    const second = Math.floor(t / EVERY);
    const at = second % SECONDS;
    if (second !== c.second) {
      c.second = second;
      c.worked[at] = 0;
      c.ticks[at] = 0;
    }
    c.worked[at] = (c.worked[at] ?? 0) + share;
    c.ticks[at] = (c.ticks[at] ?? 0) + 1;
  }
  c.tick = tick;
}

/** How much of what was counted a piece worked, 0 to 1; null before any tick is. */
function workedOf(c: Count | undefined): number | null {
  if (!c) return null;
  const ticks = c.ticks.reduce((n, t) => n + t, 0);
  return ticks === 0 ? null : c.worked.reduce((n, w) => n + w, 0) / ticks;
}

/** A refusal, said as the page says any: the sound of no, and the rules' why on the line over the dock. */
function refuse(why: string): void {
  yardSfx.no();
  toolHooks.said(`${why}.`);
}

/** Setting a clock is a command like any other (`doNow`): done to the copy at once, sent to Leaf, and undone by Undo. */
const HANDS: ClockHands = {
  set(tiles, c: Clock) {
    const did = doNow({ do: "clock", tiles: [...tiles], n: c.n, d: c.d });
    if ("refused" in did) refuse(did.why);
  },
  refuse,
};

const viewOf = (ref: string, counts: Up["counts"]): ReturnType<typeof clockView> =>
  clockView(S.world, tilesOf(ref), (i) => workedOf(counts.get(i)), S.visiting === null ? HANDS : null);

/** The clock of the card the yard is asked for by a press (a tile's, or the marked area's; none for a press that asks for none): its section may stand on that card. */
export function clockWanted(of: number | "marked" | null): void {
  up.wanted = of === null ? null : clockRef(of);
}

/**
 * The Clock section's element for the clock `ref`, where it has clocks to show: made the first time,
 * the same one after. On a piece's own card only for the clock asked for by a press; on the clock's
 * own card (`own`) whenever a card is pinned, as it is pressed for from one.
 */
export function clockNode(ref: string, own: boolean): Node | null {
  if (ref !== up.wanted && !(own && deck.open?.pinned === true)) return null;
  if (up.now?.ref === ref) return up.now.section.node;
  const counts: Up["counts"] = new Map();
  const view = viewOf(ref, counts);
  if (!view) return null;
  up.now?.section.close();
  up.now = { ref, section: clockSection(view), counts, made: "", tick: S.world.tick };
  return up.now.section.node;
}

/** Each frame: the section is let go once its card is no longer up; else its pieces' last ticks are counted, and it is shown the yard where that has changed. */
export function feedClock(): void {
  const stack = deck.open?.pinned === true ? deck.open.stack : [];
  if (stack.length === 0) up.wanted = null;
  const now = up.now;
  if (!now) return;
  if (!cardsOf(now.ref).some((card) => stack.includes(card))) {
    now.section.close();
    up.now = null;
    return;
  }
  const y = S.world;
  // Another yard, or Leaf's read afresh at an earlier tick: counted on from where it stands.
  if (y.tick < now.tick) now.tick = y.tick;
  if (y.tick > now.tick) {
    for (const i of clockedOn(y, tilesOf(now.ref))) {
      const had = now.counts.get(i);
      const count = had ?? {
        worked: new Float32Array(SECONDS),
        ticks: new Uint16Array(SECONDS),
        second: -1,
        tick: now.tick,
      };
      if (!had) now.counts.set(i, count);
      note(count, y.tick, workedNow(y, i));
    }
    now.tick = y.tick;
  }
  const made = `${y.rev}|${Math.floor(y.tick / EVERY)}|${S.visiting === null}`;
  if (made === now.made) return;
  now.made = made;
  const view = viewOf(now.ref, now.counts);
  if (view) now.section.show(view);
}

/** Whether the area Select has marked has a piece with a clock to set, counted once for a mark as the yard stands. */
const marked: { mark: object | null; rev: number; has: boolean } = { mark: null, rev: -1, has: false };
export function markedClocks(): boolean {
  const [m, y] = [S.mark, S.world];
  if (!m || !mayClock(y) || S.visiting !== null) return false;
  if (marked.mark !== m || marked.rev !== y.rev)
    Object.assign(marked, { mark: m, rev: y.rev, has: clockedOn(y, m.tiles).length > 0 });
  return marked.has;
}

/** Whether the section is typed in or held: its card is not drawn again meanwhile. */
export const clockBusy = (): boolean => up.now?.section.busy() ?? false;

/** Draws the card again (`draw`), the section's slider keeping the keyboard where it had it. */
export function keepClock(draw: () => void): void {
  if (up.now) up.now.section.kept(draw);
  else draw();
}
