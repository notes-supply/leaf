/**
 * What Undo will undo, said short on its button (the lead's call, 13-12): the piece and nothing else in the yard you stand
 * in ("Gatherer", "3 belts"); and where the newest entry was made in another yard of yours, that place too ("Gatherer at
 * Birchley", "Belt at home"). No sentence. The history is the player's, kept on the home, so Undo undoes the newest entry
 * wherever it was made (the rules' `play`).
 *
 * What it will undo is the rules' to say, not the page's: `undoneOf` reads the entry against the yard it was made in, as it
 * stands, without doing it: the pieces it would take away, else those it would stand again, else a change of settings.
 */
import { KIND_INFO, undoneOf, yardAt } from "@sequoia-leaf/factory";
import { whole } from "@sequoia-leaf/kit/say.ts";

import { S } from "./state.ts";
import { plural } from "./ui/parts.ts";
import { siteKnown, worldKnown } from "./world-known.ts";

/** Each entry's words, by the entry's id: read once (an entry names the same pieces till the next command makes another). */
const said = new Map<string, string>();
/** At most this many entries' words are kept: the history keeps no more (`UNDO_MOST`). */
const SAID_MOST = 24;

/** A kind of piece's name, small. */
const nameOf = (k: number): string => (KIND_INFO[k]?.name ?? "piece").toLowerCase();

/** The most kinds Undo names; past them it says how many pieces in all, as a list of fourteen counts says nothing at a glance. */
const KINDS_NAMED = 2;

/** Pieces of kinds, short: "gatherer", "3 belts", "mill and 2 belts"; of more kinds, how many in all: "2,935 pieces". */
export function piecesWords(kinds: readonly number[]): string {
  const counts = new Map<number, number>();
  for (const k of kinds) counts.set(k, (counts.get(k) ?? 0) + 1);
  if (counts.size > KINDS_NAMED) return `${whole(kinds.length)} pieces`;
  const words = [...counts].map(([k, n]) => (n > 1 ? `${whole(n)} ${plural(nameOf(k))}` : nameOf(k)));
  const last = words.pop() ?? "";
  return words.length > 0 ? `${words.join(" and ")} and ${last}` : last;
}

/** A yard of yours by its place, short: "home", or an outpost by its town ("Birchley"). */
function placeWords(site: number | null): string {
  if (site === null) return "home";
  const town = siteKnown(site)?.town;
  return (town === undefined ? undefined : worldKnown.now?.towns[town]?.name) ?? "your outpost";
}

/** Words begun with a capital. */
const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * What Undo's button says beside its icon: the pieces its newest entry would take away or stand again ("Gatherer"), or
 * "Change" for settings alone; with the place, where that entry was made in another yard of yours than the one you stand
 * in ("Gatherer at Birchley"). None with nothing to undo.
 */
export function undoSays(): string | null {
  const e = S.home.history.at(-1);
  if (e === undefined) return null;
  let what = said.get(e.id);
  if (what === undefined) {
    const y = yardAt(S.home, e.site);
    const undone = y === null ? null : undoneOf(y);
    const pieces = undone === null ? [] : undone.gone.length > 0 ? undone.gone : undone.back;
    what = capital(pieces.length > 0 ? piecesWords(pieces) : "change");
    if (said.size >= SAID_MOST) said.clear();
    said.set(e.id, what);
  }
  return e.site === S.world.site ? what : `${what} at ${placeWords(e.site)}`;
}
