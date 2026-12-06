/**
 * A neighbour's yard you walk into (`docs/COUNTRY.md` 11), followed live. Leaf's watch, one at a
 * time, moves from your own yard's room to theirs as you step inside their fence, and back as you
 * step out. Their running copy (`run.ts`) is then moved on by what Leaf tells of it, each command at
 * its tick a little behind Leaf's clock, held to Leaf's check at each answer (`following.ts`, as a
 * visit is), instead of by the rules' ticks alone: what their owner builds appears as they build it.
 *
 * A picture and a stream joined by revision, never by guesswork:
 * - The watch is of their visit's room (`visitRoom`): every batch of the player's, at every one of
 *   their yards, in revision order with none left out, as the copy is the player's whole state (a
 *   still's body) and Leaf's check covers all of it, their outposts too.
 * - The page asks to watch the room and waits for Leaf's word that it does (`begun`); only then does
 *   it fetch their still, fresh (`Cache-Control: no-cache`: the yard as Leaf keeps it now, never one
 *   made before), with its revision, and put it in the store as their yard (`fetch`).
 * - It does exactly the batches above the still's revision, in order. One missing (a batch past the
 *   last by more than one), a copy that is no longer Leaf's (told too late, a command it refuses, a
 *   check that differs) or a change Leaf told: their still is fetched fresh again, and the batches it
 *   already holds are let go by revision.
 * - Each batch is given to the room it names (`figure/out.ts`'s `watchEars`): a batch for a room no
 *   longer watched is nobody's.
 *
 * Until its fresh copy has come, and while one is being fetched again, their yard runs by the rules'
 * ticks as before: nothing on screen changes as it hands over. Your own yard's room is not heard while
 * you are inside theirs: as you step out, the watch goes back to it and your own yard is read again.
 */
import { playerId, visitRoom } from "@sequoia-leaf/core";
import { TICK_MS, type Yard } from "@sequoia-leaf/factory";

import { runOn } from "../catch-up.ts";
import { type Follow, followTo, tell, unfollowed, VISIT_HOLD, VISIT_SLACK } from "../following.ts";
import { byTheRules, type RunSource } from "./run.ts";

/** Their still, fetched fresh and put in the store as their yard: the yard, and the revision it is at; null where none came. */
export type FetchFresh = () => Promise<{ readonly yard: Yard; readonly rev: number } | null>;

/** A neighbour's yard followed live: its site and room, its copy and the revision it stands at, and Leaf's clock as its batches tell it. */
export class Watched {
  readonly site: number;
  readonly room: string;
  /** Whether Leaf has said it watches this room: from then, the batches it names this room are this yard's. */
  heard = false;
  readonly #fetch: FetchFresh;
  #follow: Follow = unfollowed();
  /** Leaf's clock as a batch last told it, and when that came on the page's clock (ms); null before any. */
  #clock: { readonly tick: number; readonly at: number } | null = null;
  /** The copy fetched fresh since the watch began, which the batches move on; null till it comes. */
  #copy: Yard | null = null;
  /** The newest revision told, or the copy's: a batch past it by more than one is one missing. */
  #last = 0;
  /** Whether the copy waits for its still fetched again (a batch missing, or the copy not Leaf's). */
  #stale = true;
  /** A fetch on its way, and whether another is wanted once it comes. */
  readonly #fetching = { now: false, again: false };

  constructor(site: number, room: string, fetch: FetchFresh) {
    this.site = site;
    this.room = room;
    this.#fetch = fetch;
  }

  /** Leaf says it watches this room: their still is fetched fresh, and batches heard from now are theirs. */
  begun(): void {
    this.heard = true;
    this.lost();
  }

  /** The copy is no longer Leaf's yard, a batch is missing, or Leaf said it changed: their still is fetched fresh. */
  lost(): void {
    this.#stale = true;
    if (this.#fetching.now) {
      this.#fetching.again = true;
      return;
    }
    void this.#fetchNow();
  }

  /** Fetches their still fresh, takes it, and fetches again if it was wanted again meanwhile. */
  async #fetchNow(): Promise<void> {
    this.#fetching.now = true;
    const got = await this.#fetch();
    this.#fetching.now = false;
    if (got) this.#took(got.yard, got.rev);
    if (!this.#fetching.again) return;
    this.#fetching.again = false;
    this.lost();
  }

  /** Leaf's clock now, as its batches tell it. */
  #clockAt(now: number): number | null {
    return this.#clock && this.#clock.tick + Math.floor((now - this.#clock.at) / TICK_MS);
  }

  /** A batch Leaf told of the yard at revision `rev`, at `now` (the page's clock, ms). */
  did(rev: number, did: readonly unknown[], answer: unknown, now: number): void {
    const kept = tell(this.#follow, rev, did, answer);
    if (kept === "old") return;
    if (kept === "unread" || kept.full) {
      this.lost();
      return;
    }
    // One left out between the last and this one: the copy cannot do it, and is fetched again.
    if (this.#copy !== null && !this.#stale && rev !== this.#last + 1) this.lost();
    this.#last = Math.max(this.#last, rev);
    const { acts, after } = kept.told;
    const f = this.#follow;
    const at = after.clock - f.hold;
    const was = this.#clockAt(now);
    if (was === null || Math.abs(after.clock - was) > VISIT_SLACK) this.#clock = { tick: after.clock, at: now };
    // Heard well before the copy reaches it, the copy may run nearer Leaf's clock, down to where it began.
    if (f.hold > VISIT_HOLD.first && (acts[0]?.tick ?? after.tick) - at > VISIT_SLACK + 1) f.hold--;
  }

  /** Moves the copy on as Leaf told it was done, `hold` behind Leaf's clock; any other yard, or one waiting to be fetched again, by the rules. */
  readonly source: RunSource = (y, tick, until) => {
    if (y !== this.#copy || this.#stale) {
      byTheRules(y, tick, until);
      return;
    }
    const f = this.#follow;
    const to = (this.#clockAt(performance.now()) ?? tick) - f.hold;
    const followed = followTo(f, y, to, until);
    if (followed === false) this.lost();
    else if (followed === true) runOn(y, to, until);
  };

  /** Their still fetched fresh, at revision `rev`: the batches it holds are let go, and those above it must follow on from it with none missing. */
  #took(y: Yard, rev: number): void {
    const f = this.#follow;
    this.#follow = { ...unfollowed(), hold: f.hold, upTo: rev, told: f.told.filter((b) => b.rev > rev) };
    this.#copy = y;
    this.#last = Math.max(rev, this.#follow.told.at(-1)?.rev ?? rev);
    this.#stale = !this.#follow.told.every((b, k) => b.rev === rev + 1 + k);
    if (this.#stale) this.lost();
  }
}

/** The neighbour's yard you are inside and followed live, if any (`neighbours.ts` moves it; `figure/out.ts`'s ears feed it). */
export const walkedIn: { now: Watched | null } = { now: null };

/**
 * Moves Leaf's watch (`room`, the country's room) to the neighbour's yard you are inside (`to`: its
 * site and owner; null for none), their visit's room, or back to your own (`me`, your player id). The
 * handover drains first: while anything of your own yard sent is not yet answered (`waiting`), it
 * waits, so nothing of it is lost or done twice. `fetch` fetches a site's still fresh.
 */
export function moveWatch(
  to: { readonly site: number; readonly owner: string } | null,
  room: { watch(room: string | null): void },
  me: string,
  waiting: () => boolean,
  fetch: (site: number) => FetchFresh,
): void {
  if ((walkedIn.now?.site ?? null) === (to?.site ?? null) || waiting()) return;
  if (to === null) {
    walkedIn.now = null;
    room.watch(visitRoom("works", playerId(me)));
    return;
  }
  const w = new Watched(to.site, visitRoom("works", playerId(to.owner)), fetch(to.site));
  walkedIn.now = w;
  room.watch(w.room);
}
