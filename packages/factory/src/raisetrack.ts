/**
 * Raising a track of endless research (tier 10, `tracks.ts`), an entry of the command table
 * (`COMMANDS`, `commands.ts`) kept here: by the track's name and the level the page showed it at. It
 * needs endless research unlocked (`locked`, `{ tracks }`, refused `locked`), and is refused
 * `cannot_raise` where the track is at another level, at its top, or short of launches. Done, it
 * spends the next level's launches of the track's kind and raises its number at once; it moves no
 * Coins, logs nothing and keeps no Undo entry, as putting research in the line keeps none.
 */
import type { Spec } from "./commands.ts";
import { TRACK_IDS } from "./content/rockets.ts";
import { doneUnless } from "./did.ts";
import { whole } from "./fields.ts";
import { raise, raiseRefusal, type Track, trackNamed } from "./tracks.ts";
import { reopen } from "./yard.ts";

/** The most a level may be on the wire: as far as a kept one goes (`launches.ts`). */
const LEVEL_MOST = 1e9;

/** What it carries: the track, and the level the page showed it at. */
export interface TrackCarries {
  raiseTrack: { readonly track: Track; readonly from: number };
}

export const RAISE_TRACK: Spec<"raiseTrack"> = {
  refused: "cannot_raise",
  lock: () => ({ tracks: true }),
  read: (v) => {
    const track = trackNamed(v.track);
    return track !== null && whole(v.from, LEVEL_MOST) ? { do: "raiseTrack", track, from: v.from } : null;
  },
  write: (a) => ({ track: TRACK_IDS[a.track] ?? "", from: a.from }),
  act: (y, a, _coins, no) => doneUnless(raiseRefusal(y, a.track, a.from), no, () => raise(y, a.track, reopen)),
};
