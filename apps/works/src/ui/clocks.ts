/**
 * The Clock section (`clock/section.ts`) on the clock's own card: one section at a time, for one
 * clock (`refs.ts`'s `clockRef`: a piece's, or the marked area's), made when its card is first drawn
 * (`clockNode`, a block of it: the card a piece's Clock button opens, or Select's) and let go once
 * neither that card nor its piece's is up (`feedClock`). Each frame the section is shown the yard as
 * it stands, made again of the yard when a command has changed it and once a second besides; the card
 * is not drawn again while the section is typed in or held (`clockBusy`), and is drawn again through
 * `keepClock`.
 *
 * What its pieces did in the last minute (for "Worked", and for Match) is counted by the page a tick
 * at a time (`clock/counted.ts`): this says which pieces, from when a piece's own card comes up,
 * before its Clock is pressed for, to when no card of the clock is up.
 */
import { type Clock, clockedOn, type Yard } from "@sequoia-leaf/factory";
import { deck } from "@sequoia-leaf/kit/card.ts";

import { countedOf, unwatch, watch } from "../clock/counted.ts";
import { type ClockSection, clockSection } from "../clock/section.ts";
import { type ClockHands, clockView, mayClock } from "../clock/view.ts";
import { yardSfx } from "../sound.ts";
import { S, toolHooks } from "../state.ts";
import { doNow } from "../yard.ts";
import { clockRef, tileRef } from "./refs.ts";

/** Ticks in a second of the yard's clock. */
const EVERY = 10;

/** What is up: the clock its cards are for, its section once its own card has been drawn, the yard and the moment it was last made of, and the yard as its pieces were last told to the count. */
interface Up {
  readonly ref: string;
  section: ClockSection | null;
  made: string;
  told: { readonly yard: Yard; readonly rev: number; readonly mark: object | null } | null;
}

const up: { now: Up | null } = { now: null };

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

/**
 * The clock the cards that are up are for: a clock's own card's; else that of the piece whose card is
 * up, where the yard may set it one. So a piece is counted from when its card comes up, and its
 * section is kept while its card leads to the clock's and back.
 */
function clockFor(stack: readonly string[]): string | null {
  const own = stack.find((ref) => clockOf(ref) !== null);
  if (own !== undefined) return own;
  const base = stack[0] ?? "";
  const y = S.world;
  if (!base.startsWith("tile:") || S.visiting !== null || !mayClock(y)) return null;
  const i = Number(base.slice(5));
  return base === tileRef(i) && clockedOn(y, [i]).length > 0 ? clockRef(i) : null;
}

/** `clockFor` of the cards pinned now, worked out again only when they, the yard or the visit have changed: a frame with a card up makes nothing. */
const seen: { stack: readonly string[] | null; yard: Yard | null; rev: number; visiting: unknown; ref: string | null } =
  { stack: null, yard: null, rev: -1, visiting: null, ref: null };
function clockUp(): string | null {
  const stack = deck.open?.pinned === true ? deck.open.stack : null;
  const y = S.world;
  if (stack !== seen.stack || y !== seen.yard || y.rev !== seen.rev || S.visiting !== seen.visiting)
    Object.assign(seen, { stack, yard: y, rev: y.rev, visiting: S.visiting, ref: stack ? clockFor(stack) : null });
  return seen.ref;
}

/** A refusal, said as the page says any: the sound of no, and the rules' why on the line over the dock. */
function refuse(why: string): void {
  yardSfx.no();
  toolHooks.said(`${why}.`);
}

/**
 * Setting a clock is a command like any other (`doNow`): done to the copy at once, sent to Leaf, and
 * undone by Undo. Pieces each set to a clock of its own are one command too, so one Undo: the clock
 * command for one piece, the clocks command for more, its tiles rising as the wire keeps them.
 */
const HANDS: ClockHands = {
  set(tiles, c: Clock) {
    const did = doNow({ do: "clock", tiles: [...tiles], n: c.n, d: c.d });
    if ("refused" in did) refuse(did.why);
  },
  setEach(sets) {
    const rising = sets.toSorted((a, b) => a[0] - b[0]);
    const [one] = rising;
    if (!one) return;
    const did =
      rising.length === 1
        ? doNow({ do: "clock", tiles: [one[0]], n: one[1].n, d: one[1].d })
        : doNow({ do: "clocks", tiles: rising.map(([i]) => i), each: rising.map(([, c]) => c) });
    if ("refused" in did) refuse(did.why);
  },
  refuse,
};

const viewOf = (now: Up): ReturnType<typeof clockView> =>
  clockView(S.world, tilesOf(now.ref), (i) => countedOf(S.world, i), S.visiting === null ? HANDS : null);

/** What is up for the clock `ref`, begun now where the cards up were for another, or none. */
function upFor(ref: string): Up {
  if (up.now?.ref === ref) return up.now;
  up.now?.section?.close();
  up.now = { ref, section: null, made: "", told: null };
  return up.now;
}

/** The Clock section's element for the clock `ref`, where it has clocks to show: made the first time its card is drawn, the same one after. */
export function clockNode(ref: string): Node | null {
  const now = upFor(ref);
  if (now.section) return now.section.node;
  const view = viewOf(now);
  if (!view) return null;
  now.section = clockSection(view);
  return now.section.node;
}

/**
 * Each frame: what is up is let go once no card of its clock is, and its pieces are counted no more; a
 * piece's card come up has its piece counted; and the section is shown the yard where that has changed.
 */
export function feedClock(): void {
  const ref = clockUp();
  if (ref === null) {
    if (up.now) unwatch();
    up.now?.section?.close();
    up.now = null;
    return;
  }
  const now = upFor(ref);
  const y = S.world;
  // The pieces counted are those of the clock as the yard stands: told again when it has changed, or is another.
  if (now.told?.yard !== y || now.told.rev !== y.rev || now.told.mark !== S.mark) {
    now.told = { yard: y, rev: y.rev, mark: S.mark };
    watch(y, clockedOn(y, tilesOf(ref)));
  }
  const made = `${y.rev}|${Math.floor(y.tick / EVERY)}|${S.visiting === null}`;
  if (made === now.made) return;
  now.made = made;
  const view = now.section ? viewOf(now) : null;
  if (view) now.section?.show(view);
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
export const clockBusy = (): boolean => up.now?.section?.busy() ?? false;

/** Draws the card again (`draw`), the section's slider keeping the keyboard where it had it. */
export function keepClock(draw: () => void): void {
  if (up.now?.section) up.now.section.kept(draw);
  else draw();
}
