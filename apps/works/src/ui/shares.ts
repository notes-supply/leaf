/**
 * The Shares section (`shares/section.ts`) on a splitter's shares' own card: one section at a time,
 * for one splitter (`refs.ts`'s `sharesRef`), made when its card is first drawn (`sharesNode`, a block
 * of it: the card a splitter's Shares button opens) and let go once that card is up no more
 * (`feedShares`). Each frame the section is shown the yard where a command has changed it; the card is
 * not drawn again while a share is typed in (`sharesBusy`).
 */
import type { Yard } from "@sequoia-leaf/factory";
import { deck } from "@sequoia-leaf/kit/card.ts";

import { type SharesSection, sharesSection } from "../shares/section.ts";
import { type SharesHands, sharesView } from "../shares/shares.ts";
import { yardSfx } from "../sound.ts";
import { S, toolHooks } from "../state.ts";
import { doNow } from "../yard.ts";

/** What is up: the splitter whose shares' card it is, its section, and the yard it was last made of. */
interface Up {
  readonly ref: string;
  readonly section: SharesSection;
  yard: Yard;
  made: string;
}

const up: { now: Up | null } = { now: null };

/** The splitter's own tile a shares reference names, or -1 for any other reference. */
const tileOf = (ref: string): number => (/^shares:\d+$/.test(ref) ? Number(ref.slice(7)) : -1);

/**
 * Setting shares is a command like any other (`doNow`): done to the copy at once and sent to Leaf.
 * Undo does not stand shares back (the rules forget Undo's entries, as for a recipe).
 */
const HANDS: SharesHands = {
  ask(i, each, spill) {
    const w = S.world;
    const did = doNow({ do: "shares", x: i % w.land.w, y: Math.floor(i / w.land.w), each, spill });
    if ("refused" in did) return this.refuse(did.why);
    yardSfx.turn();
    // The section is shown what it has just set at once, not a frame on: a second press steps from it.
    feedShares();
  },
  refuse(why) {
    yardSfx.no();
    toolHooks.said(`${why}.`);
  },
};

const viewOf = (ref: string): ReturnType<typeof sharesView> =>
  sharesView(S.world, tileOf(ref), S.visiting === null ? HANDS : null);

const madeOf = (y: Yard): string => `${y.rev}|${S.visiting === null}`;

/** The Shares section's element for the shares `ref`, where a splitter stands there: made the first time its card is drawn, the same one after. */
export function sharesNode(ref: string): Node | null {
  if (up.now?.ref === ref) return up.now.section.node;
  const view = viewOf(ref);
  if (!view) return null;
  up.now?.section.close();
  up.now = { ref, section: sharesSection(view), yard: S.world, made: madeOf(S.world) };
  return up.now.section.node;
}

/** Each frame: what is up is let go once its card is up no more, and shown the yard where that has changed. */
export function feedShares(): void {
  const now = up.now;
  if (!now) return;
  const view = deck.open?.pinned === true && deck.open.stack.includes(now.ref) ? viewOf(now.ref) : null;
  if (!view) {
    now.section.close();
    up.now = null;
    return;
  }
  const y = S.world;
  if (now.yard === y && now.made === madeOf(y)) return;
  Object.assign(now, { yard: y, made: madeOf(y) });
  now.section.show(view);
}

/** Whether a share is typed in: its card is not drawn again meanwhile. */
export const sharesBusy = (): boolean => up.now?.section.busy() ?? false;
