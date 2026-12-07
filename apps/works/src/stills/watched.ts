/**
 * A neighbour's yard you walk into (`docs/COUNTRY.md` 11), followed live. Leaf's watch, one at a
 * time, moves from your own yard's room to their visit's room as you step inside their fence, and back
 * as you step out. Their running copy (`run.ts`) is then moved on by what Leaf tells of it as well as
 * by time, joined to its still by revision: what their owner builds appears as they build it.
 *
 * One watch is one small machine: its states, and what each event does in each, are one table
 * (`MOVES`); nothing else moves it.
 *
 * - Asked: the page asked Leaf to watch their room. Batches heard are nobody's yet.
 * - Watching: Leaf said it watches it. Their still is fetched fresh (`Cache-Control: no-cache`: the
 *   yard as Leaf keeps it now, never one made before), with its revision; batches heard are kept.
 * - Following: the still came and is their copy, put in the store as their yard (`Stills.put`): fresh,
 *   and from then on following. It has a clock of its own from the moment it came (the still's tick,
 *   and the page's time then), runs on by the rules with time as any running copy does, `hold` ticks
 *   behind, and does each batch above the still's revision at its tick, in order, held to Leaf's check
 *   at each answer. A batch only corrects it: its clock on to Leaf's, its yard to what the owner did.
 * - Stale: the copy is no longer Leaf's (a batch left out, told too late, a command it refuses, a
 *   check that differs, Leaf's yard moved on more than a minute past it, Leaf said it changed): the
 *   still is fetched fresh again, batches kept meanwhile, the copy running by the rules till it comes.
 *   A fetch that fails is asked again after backing off as the page does elsewhere (`STREAM_BACKOFF`).
 *
 * No word of Leaf's is let pass. Each time Leaf says their yard changed (a change with nothing to
 * replay: an outpost taken, a route joined), the watch keeps the revision it said as one its copy must
 * reach (`need`); a still that comes back under it, read before that change, is never followed as if
 * whole: it is let go and asked again (`old`). Leaf's word that it watches the room again (the stream
 * opened again, what was on its way perhaps lost) asks again too, after any fetch on its way.
 * - Failed: `TRIES` fetches in a row in vain. Their yard runs by the rules as any neighbour's, the
 *   minute's stills replacing it as theirs do; the bar says "Not live" under their name
 *   (`ui/abroad.ts`). Leaf's word again (a new welcome) asks once more, as does stepping out and in
 *   again (a newer watch).
 * - Let go: stepped out, or a newer watch began. Nothing that comes for it is taken: a still fetched
 *   for it is let go, its batches are nobody's.
 *
 * Each watch has a number (`id`), and only the newest one's answers are taken, wherever they land.
 * Their copy is ticked by the rules alone (`stepOn`): nothing of your own yard's (its counts, the
 * rockets they start) is touched by a neighbour's ticks.
 */
import { playerId, visitRoom } from "@sequoia-leaf/core";
import { TICK_MS, type Yard } from "@sequoia-leaf/factory";
import { backoff, STREAM_BACKOFF } from "@sequoia-leaf/kit/net.ts";

import { stepOn } from "../catch-up.ts";
import { type Follow, followTo, tell, type Told, unfollowed, VISIT_HOLD, VISIT_SLACK } from "../following.ts";
import type { Still } from "./held.ts";
import { byTheRules, type RunSource } from "./run.ts";

/** A watch's states. */
export type WatchState = "asked" | "watching" | "following" | "stale" | "failed" | "let go";
/**
 * What comes to a watch: Leaf's word that it watches the room; Leaf's word that their yard changed (to a
 * revision); a still fetched; a still that comes back under a revision Leaf said (`old`); a batch; a
 * fetch that failed; the copy no longer Leaf's yard (`unlike`, found by the watch); you step out; a
 * newer watch begins.
 */
export type WatchEvent = "word" | "changed" | "still" | "old" | "batch" | "failure" | "unlike" | "out" | "newer";
/**
 * What is done as an event comes: nothing; their still fetched fresh now, or again once the one on
 * its way comes; the revision Leaf said kept as one the fetch on its way must reach (`reach`); fetched
 * again after backing off (the `TRIES`-th in a row in vain: failed instead); what came let go and asked
 * again (`again`: at once the first time, then backing off); the still taken as their copy; the batch
 * kept; what came let go.
 */
type Act = "none" | "fetch" | "reach" | "retry" | "again" | "take" | "keep" | "drop";

/** Each state's moves: by event, the state it goes to and what is done. */
type Moves = Readonly<Record<WatchEvent, readonly [WatchState, Act]>>;

/** A watch's states, and what each event does in each. */
export const MOVES: Readonly<Record<WatchState, Moves>> = {
  asked: {
    word: ["watching", "fetch"],
    // Before Leaf's word, a change it tells is of a watch before: the still fetched after the word holds it.
    changed: ["asked", "reach"],
    still: ["asked", "drop"],
    old: ["asked", "drop"],
    batch: ["asked", "drop"],
    failure: ["asked", "none"],
    unlike: ["asked", "none"],
    out: ["let go", "none"],
    newer: ["let go", "none"],
  },
  watching: {
    // Leaf's word again: the stream opened again; what was on its way may be lost, so the still is asked again.
    word: ["watching", "fetch"],
    changed: ["watching", "reach"],
    still: ["following", "take"],
    old: ["watching", "again"],
    batch: ["watching", "keep"],
    failure: ["stale", "retry"],
    unlike: ["stale", "fetch"],
    out: ["let go", "none"],
    newer: ["let go", "none"],
  },
  following: {
    word: ["stale", "fetch"],
    changed: ["stale", "fetch"],
    still: ["following", "take"],
    // Under the copy's own revision: the copy is the newer.
    old: ["following", "drop"],
    batch: ["following", "keep"],
    // A fetch asked again while one was on its way, after the one before it was taken.
    failure: ["following", "none"],
    unlike: ["stale", "fetch"],
    out: ["let go", "none"],
    newer: ["let go", "none"],
  },
  stale: {
    word: ["stale", "fetch"],
    changed: ["stale", "reach"],
    still: ["following", "take"],
    old: ["stale", "again"],
    batch: ["stale", "keep"],
    failure: ["stale", "retry"],
    // Found by the watch while a still is already on its way or due.
    unlike: ["stale", "none"],
    out: ["let go", "none"],
    newer: ["let go", "none"],
  },
  failed: {
    word: ["stale", "fetch"],
    changed: ["stale", "fetch"],
    still: ["following", "take"],
    old: ["failed", "drop"],
    batch: ["failed", "keep"],
    failure: ["failed", "none"],
    unlike: ["failed", "none"],
    out: ["let go", "none"],
    newer: ["let go", "none"],
  },
  "let go": {
    word: ["let go", "none"],
    changed: ["let go", "none"],
    still: ["let go", "drop"],
    old: ["let go", "drop"],
    batch: ["let go", "drop"],
    failure: ["let go", "none"],
    unlike: ["let go", "none"],
    out: ["let go", "none"],
    newer: ["let go", "none"],
  },
};

/** How many times a still is fetched in vain before the watch gives up. */
export const TRIES = 5;
/** How far Leaf's yard may have moved on past the copy (ticks: a minute) before the still is fetched afresh rather than caught up with. */
export const FAR = 600;
/** How often a copy held back further than its hold, taken from a still Leaf's lead short of its clock, makes up a tick of it (ms): at a frame of 100 ms, twice the pace. */
const EASE_MS = 100;

/** Their still fetched fresh: what the store keeps of it, and the revision it is at. */
export interface Fetched {
  readonly still: Omit<Still, "site">;
  readonly rev: number;
  /** How far Leaf's clock is ahead of the still's tick as it comes, in ticks: a still brought on to now stands Leaf's lead short of it (`now.ts`). */
  readonly lead?: number;
}

/** What a watch asks of the page: their still fetched fresh (null where none came), put in the store as their yard (false: not wanted, let go), or let go. */
export interface WatchNet {
  /**
   * Their still fetched fresh; `mine` says, as it comes, whether the watch that asked is still the one
   * in hand: an answer for one that is not is handed on to nothing (no bringing on to now), only back.
   */
  fetch(mine: () => boolean): Promise<Fetched | null>;
  put(still: Omit<Still, "site">): boolean;
  drop(still: Omit<Still, "site">): void;
  /** The watch is let go: whatever of its fetches is still being worked on (brought on to now) is dropped, the worker freed at once. */
  letGo(): void;
}

/** The numbers of the watches begun so far. */
const begun = { n: 0 };

/** A neighbour's yard followed live. */
export class Watched {
  /** Its number: only the newest watch's answers are taken. */
  readonly id = ++begun.n;
  readonly site: number;
  readonly room: string;
  #state: WatchState = "asked";
  readonly #net: WatchNet;
  #follow: Follow = unfollowed();
  /** The copy's clock: the tick it stood at, and the page's time then (ms); null before any copy. */
  #clock: { readonly tick: number; readonly at: number } | null = null;
  /** Their copy, as the last still taken; null till one comes. */
  #copy: Yard | null = null;
  /** The newest revision told, or the copy's: a batch past it by more than one is one left out. */
  #last = 0;
  /** The revision a still must reach to be taken: the newest Leaf said their yard changed to, or the copy's own. */
  #need = 0;
  /** Ticks the copy is held back beyond its hold, taken from a still short of Leaf's clock, made up a tick each `EASE_MS`; and when it last made one up. */
  readonly #behind = { ticks: 0, at: 0 };
  /** A fetch on its way and whether another is wanted once it comes; fetches in vain; when the next is due. */
  readonly #fetching = { now: false, again: false, tries: 0, due: Number.POSITIVE_INFINITY };

  constructor(site: number, room: string, net: WatchNet) {
    this.site = site;
    this.room = room;
    this.#net = net;
  }

  get state(): WatchState {
    return this.#state;
  }
  /** Their copy, and the revision it stands at (the still's, or the newest batch begun); null till one came. */
  get copy(): { readonly yard: Yard; readonly rev: number } | null {
    return this.#copy && { yard: this.#copy, rev: this.#follow.upTo };
  }
  /** Whether the watch is their yard's truth on the page: Leaf watches their room for it, and it has not given up. */
  get heard(): boolean {
    return this.#state === "watching" || this.#state === "following" || this.#state === "stale";
  }

  /** An event comes at `now` (the page's clock, ms): the state it moves to, and what it does (`MOVES`). */
  #go(e: WatchEvent, now: number): Act {
    const [next, act] = MOVES[this.#state][e];
    this.#state = next;
    if (act === "fetch") this.#ask(now, now);
    else if (act === "retry") this.#retry(now);
    // Let go and asked again: at once, unless it is already to be asked again once this one has come.
    else if (act === "again" && !this.#fetching.again) this.#retry(now, true);
    return act;
  }

  /** Leaf says it watches their room. */
  word(now: number): void {
    this.#go("word", now);
  }

  /** You stepped out (`newer`: a newer watch began): nothing that comes for this one is taken. */
  out(now: number, newer = false): void {
    this.#go(newer ? "newer" : "out", now);
    // Letting a watch go ends its work: a still of its being brought on to now is dropped.
    this.#net.letGo();
  }

  /** Leaf says their yard changed, to revision `rev`: a still under it is never taken. */
  changed(rev: number, now: number): void {
    this.#need = Math.max(this.#need, rev);
    this.#go("changed", now);
  }

  /** The copy is no longer Leaf's yard, as the watch finds it. */
  unlike(now: number): void {
    this.#go("unlike", now);
  }

  /** A frame at `now`: a fetch due (backing off after one in vain) is made. */
  step(now: number): void {
    if (this.#fetching.due <= now) this.#ask(now, now);
  }

  /** A fetch wanted from `at`: made now if it is due and none is on its way, else once the one on its way comes. */
  #ask(at: number, now: number): void {
    this.#fetching.due = at;
    if (at > now) return;
    if (this.#fetching.now) {
      this.#fetching.again = true;
      return;
    }
    this.#fetching.due = Number.POSITIVE_INFINITY;
    void this.#fetchNow(now);
  }

  /** A fetch that came to nothing, or under the revision Leaf said: tried again after backing off (`soon`: the first at once), or, past `TRIES` in a row, given up. */
  #retry(now: number, soon = false): void {
    this.#fetching.tries++;
    if (this.#fetching.tries >= TRIES) {
      this.#state = "failed";
      this.#fetching.due = Number.POSITIVE_INFINITY;
      return;
    }
    const wait = soon && this.#fetching.tries === 1 ? 0 : backoff(STREAM_BACKOFF, this.#fetching.tries);
    this.#ask(now + wait, now);
  }

  async #fetchNow(now: number): Promise<void> {
    this.#fetching.now = true;
    const got = await this.#net.fetch(() => this.#state !== "let go").catch(() => null);
    this.#fetching.now = false;
    const at = Math.max(now, performance.now());
    // A still taken is put in the store as their yard first; one the store does not want (a site no longer held) failed.
    // One under the revision Leaf said, read before that change, is let go whatever the state.
    if (got === null) this.#go("failure", at);
    else if (got.rev < this.#need) {
      this.#net.drop(got.still);
      this.#go("old", at);
    } else if (MOVES[this.#state].still[1] !== "take") this.#net.drop(got.still);
    else if (!this.#net.put(got.still)) this.#go("failure", at);
    else if (this.#go("still", at) === "take") this.#take(got, at);
    if (!this.#fetching.again || this.#state === "let go") return;
    this.#fetching.again = false;
    this.#ask(at, at);
  }

  /** Their still taken as the copy: the batches it holds let go by revision, its own clock from now; those above it must follow on with none left out. */
  #take(got: Fetched, now: number): void {
    const { yard } = got.still;
    const f = this.#follow;
    // Its clock is Leaf's (the still's tick and Leaf's lead over it). Held back that lead at first, so
    // nothing jumps as it is taken, it makes the lead up a tick at a time down to its hold; so Leaf's
    // word of its owner's next command, or a still fetched afresh, moves it no more than its hold.
    const lead = Math.min(VISIT_HOLD.most, Math.max(0, got.lead ?? 0));
    this.#follow = { ...unfollowed(), hold: f.hold, upTo: got.rev, told: f.told.filter((b) => b.rev > got.rev) };
    Object.assign(this.#behind, { ticks: Math.max(0, lead - f.hold), at: now });
    this.#copy = yard;
    this.#need = Math.max(this.#need, got.rev);
    this.#clock = { tick: yard.tick + lead, at: now };
    this.#fetching.tries = 0;
    this.#last = Math.max(got.rev, this.#follow.told.at(-1)?.rev ?? got.rev);
    if (!this.#follow.told.every((b, k) => b.rev === got.rev + 1 + k)) this.unlike(now);
  }

  /** The ticks the copy is still held back beyond its hold at `now`, a tick made up each `EASE_MS`. */
  #easeTo(now: number): number {
    const b = this.#behind;
    const made = Math.min(b.ticks, Math.floor((now - b.at) / EASE_MS));
    if (made > 0) Object.assign(b, { ticks: b.ticks - made, at: b.at + made * EASE_MS });
    return b.ticks;
  }

  /** The copy's clock at `now`, as it was taken or a batch corrected it. */
  #clockAt(now: number): number {
    return this.#clock === null ? 0 : this.#clock.tick + Math.floor((now - this.#clock.at) / TICK_MS);
  }

  /** A batch Leaf told of their yard at revision `rev`, at `now` (the page's clock, ms). */
  did(rev: number, did: readonly unknown[], answer: unknown, now: number): void {
    if (this.#go("batch", now) !== "keep") return;
    const kept = tell(this.#follow, rev, did, answer);
    if (kept === "old") return;
    if (kept === "unread" || kept.full) return this.unlike(now);
    const following = this.#state === "following";
    // One left out between the last and this one: the copy cannot do it.
    if (following && rev !== this.#last + 1) this.unlike(now);
    this.#last = Math.max(this.#last, rev);
    if (following && this.#state === "following") this.#correct(kept.told, now);
  }

  /** A batch kept while following corrects the copy: its clock on to Leaf's, and how far it holds back. */
  #correct({ acts, after }: Told, now: number): void {
    const f = this.#follow;
    // Leaf's yard moved on far past the copy (an owner back after long away): fetched afresh, not caught up with.
    if ((acts[0]?.tick ?? after.tick) - (this.#copy?.tick ?? 0) > FAR) return this.unlike(now);
    // Leaf's clock as told moves the copy's on, never back: the copy's is never ahead of Leaf's (it began at
    // the still's tick), and a batch that came late tells a clock already passed.
    if (after.clock - this.#clockAt(now) > VISIT_SLACK) this.#clock = { tick: after.clock, at: now };
    // Heard well before the copy reaches it, the copy may run nearer Leaf's clock, down to where it began.
    if (f.hold > VISIT_HOLD.first && (acts[0]?.tick ?? after.tick) - (after.clock - f.hold) > VISIT_SLACK + 1) f.hold--;
  }

  /**
   * Moves their copy on (`RunSource`): by its own clock, `hold` behind it, doing each batch kept at its
   * tick; any other yard, and the copy while it waits for its still, by the rules as any neighbour's.
   */
  readonly source: RunSource = (y, tick, until, now, clock) => {
    if (this.#state !== "following" || y !== this.#copy) return byTheRules(y, tick, until, now, clock);
    const f = this.#follow;
    // Fallen further behind its clock than Leaf may be ahead (a page put away a minute or more), it goes
    // on from where it stands, as any running copy does; Leaf's next batch, if far on, fetches it afresh.
    if (this.#clockAt(now) - f.hold - y.tick > FAR) this.#clock = { tick: y.tick + f.hold, at: now };
    const to = this.#clockAt(now) - f.hold - this.#easeTo(now);
    const followed = followTo(f, y, to, until, () => {}, stepOn);
    if (followed === false) {
      this.unlike(now);
      return undefined;
    }
    if (followed === true) stepOn(y, to, until);
    const at = this.#clock?.at ?? now;
    const into = (now - at) / TICK_MS - (y.tick + f.hold + this.#behind.ticks - (this.#clock?.tick ?? y.tick));
    return { lead: y.tick >= to ? Math.min(1, Math.max(0, into)) : 0 };
  };
}

/** The neighbour's yard you are inside and followed live, if any (`neighbours.ts` moves it; `figure/out.ts`'s ears feed it). */
export const walkedIn: { now: Watched | null } = { now: null };

/**
 * Moves Leaf's watch (`room`, the country's room) to the neighbour's yard you are inside (`to`: its
 * site and owner; null for none), their visit's room, or back to your own (`me`, your player id). The
 * handover drains first: while anything of your own yard sent is not yet answered (`waiting`), it
 * waits, so nothing of it is lost or done twice. The watch it replaces is let go (`out`). `net` is
 * what a watch of a site asks of the page.
 */
export function moveWatch(
  to: { readonly site: number; readonly owner: string } | null,
  room: { watch(room: string | null): void },
  me: string,
  waiting: () => boolean,
  net: (site: number) => WatchNet,
  now: number,
): void {
  if ((walkedIn.now?.site ?? null) === (to?.site ?? null) || waiting()) return;
  walkedIn.now?.out(now, to !== null);
  if (to === null) {
    walkedIn.now = null;
    room.watch(visitRoom("works", playerId(me)));
    return;
  }
  const w = new Watched(to.site, visitRoom("works", playerId(to.owner)), net(to.site));
  walkedIn.now = w;
  room.watch(w.room);
}
