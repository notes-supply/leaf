/**
 * A neighbour's yard you walk into (`docs/COUNTRY.md` 11), followed live. Leaf's watch, one at a
 * time, moves from your own yard's room to theirs as you step inside their fence, and back as you
 * step out. Their running copy (`run.ts`) is then moved on by what Leaf tells of it, each command at
 * its tick a little behind Leaf's clock, held to Leaf's check at each answer (`following.ts`, as a
 * visit is), instead of by the rules' ticks alone: their belts carry what they carry on Leaf, and
 * what their owner builds appears as they build it.
 *
 * - The copy is the same yard, drawn and let go as every still is; only the source of its ticks
 *   changes (`RunSource`), and back to the rules' as you step out.
 * - As the watch begins, and whenever the copy is no longer Leaf's yard (told too late, a command it
 *   refuses, a check that differs, too many batches kept), their yard is asked for afresh
 *   (`lost`); batches its copy already holds (answered at or before its tick) are let go.
 * - Your own yard's room is not heard while you are inside theirs: as you step out, the watch goes
 *   back to it and your own yard is read again from Leaf (`figure/out.ts`'s `watchEars`).
 */
import { playerId, visitRoom, yardRoom } from "@sequoia-leaf/core";
import { TICK_MS, type Yard } from "@sequoia-leaf/factory";

import { runOn } from "../catch-up.ts";
import { type Follow, followTo, tell, unfollowed, VISIT_HOLD, VISIT_SLACK } from "../following.ts";
import type { RunSource } from "./run.ts";

/** A neighbour's yard followed live: its site and room, how its copy follows, and Leaf's clock as its batches tell it. */
export class Watched {
  readonly site: number;
  readonly room: string;
  /** Asks for the yard afresh: the watch has begun, or the copy is no longer Leaf's yard. */
  readonly lost: () => void;
  /** Whether Leaf has said it watches this yard's room: batches heard from then are this yard's. */
  heard = false;
  #follow: Follow = unfollowed();
  /** Leaf's clock as a batch last told it, and when that came on the page's clock (ms); null before any. */
  #clock: { readonly tick: number; readonly at: number } | null = null;
  /** The copy last followed: a new one (the yard read afresh) lets go of the batches it already holds. */
  #copy: Yard | null = null;

  constructor(site: number, room: string, lost: () => void) {
    this.site = site;
    this.room = room;
    this.lost = lost;
  }

  /** Leaf's clock now, as its batches tell it. */
  #clockAt(now: number): number | null {
    return this.#clock && this.#clock.tick + Math.floor((now - this.#clock.at) / TICK_MS);
  }

  /** A batch Leaf told of the yard, at `now` (the page's clock, ms). */
  did(rev: number, did: readonly unknown[], answer: unknown, now: number): void {
    const kept = tell(this.#follow, rev, did, answer);
    if (kept === "old") return;
    if (kept === "unread" || kept.full) {
      this.lost();
      return;
    }
    const { acts, after } = kept.told;
    const f = this.#follow;
    const at = after.clock - f.hold;
    const was = this.#clockAt(now);
    if (was === null || Math.abs(after.clock - was) > VISIT_SLACK) this.#clock = { tick: after.clock, at: now };
    // Heard well before the copy reaches it, the copy may run nearer Leaf's clock, down to where it began.
    if (f.hold > VISIT_HOLD.first && (acts[0]?.tick ?? after.tick) - at > VISIT_SLACK + 1) f.hold--;
  }

  /** Moves the copy on as Leaf told it was done, `hold` behind Leaf's clock (else the runner's, before any word). */
  readonly source: RunSource = (y, tick, until) => {
    if (y !== this.#copy) this.#took(y);
    const f = this.#follow;
    const to = (this.#clockAt(performance.now()) ?? tick) - f.hold;
    const followed = followTo(f, y, to, until);
    if (followed === false) {
      this.#follow = { ...unfollowed(), hold: f.hold };
      this.lost();
      return;
    }
    if (followed === true) runOn(y, to, until);
  };

  /** A new copy, the yard read afresh: the batches it already holds are let go. */
  #took(y: Yard): void {
    this.#copy = y;
    this.#follow.told = this.#follow.told.filter((b) => b.after.tick > y.tick);
  }
}

/** The neighbour's yard you are inside and followed live, if any (`neighbours.ts` moves it; `figure/out.ts`'s ears feed it). */
export const walkedIn: { now: Watched | null } = { now: null };

/**
 * Moves Leaf's watch (`room`, the country's room) to the neighbour's yard you are inside (`to`: its
 * site and owner; null for none), or back to your own (`me`, your player id). The handover drains
 * first: while anything of your own yard sent is not yet answered (`waiting`), it waits, so nothing of
 * it is lost or done twice. `again` asks for a site's yard afresh.
 */
export function moveWatch(
  to: { readonly site: number; readonly owner: string } | null,
  room: { watch(room: string | null): void },
  me: string,
  waiting: () => boolean,
  again: (site: number) => void,
): void {
  if ((walkedIn.now?.site ?? null) === (to?.site ?? null) || waiting()) return;
  if (to === null) {
    walkedIn.now = null;
    room.watch(visitRoom("works", playerId(me)));
    return;
  }
  // Their home's own room (`yardRoom`): it hears only that yard's commands.
  const w = new Watched(to.site, yardRoom("works", playerId(to.owner), null), () => again(to.site));
  walkedIn.now = w;
  room.watch(w.room);
}
