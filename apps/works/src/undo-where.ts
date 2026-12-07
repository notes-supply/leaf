/**
 * Undo stays the player's and says where (the owner's call, 12-06). The history is the player's, kept
 * on the home (`outposts.ts`), so Undo undoes the newest entry wherever it was made, in the yard it
 * was made in (the rules' `play`). Before it is pressed, whenever that entry is in a yard of yours
 * other than the one you stand in, Undo's tip says what it will undo and where, and so does its button
 * where there is room: "Undo: a belt at home" (`undoSays`).
 *
 * What it will undo is the rules' to say, not the page's: the page plays the Undo on a copy of your
 * state and reads which pieces it would take away, or stand again, in that yard (`undoneBy`), once for
 * each entry, and only for an entry made in another yard than the one you stand in.
 */
import { decode, encode, KIND_INFO, NONE, OWN, play, type Yard, yardAt } from "@sequoia-leaf/factory";

import { lands } from "./lands.ts";
import { S } from "./state.ts";
import { plural } from "./ui/parts.ts";
import { whereWords } from "./yours.ts";

/** Each entry's words of what Undo does, by the entry's id: worked out once. */
const said = new Map<string, string>();
/** At most this many entries' words are kept: the history keeps no more (`UNDO_MOST`). */
const SAID_MOST = 24;

/** A kind of piece's name, small. */
const nameOf = (k: number): string => (KIND_INFO[k]?.name ?? "piece").toLowerCase();

/** Pieces of kinds, in words: "a belt", "3 belts", "a mill and 2 belts". */
export function piecesWords(kinds: readonly number[]): string {
  const counts = new Map<number, number>();
  for (const k of kinds) counts.set(k, (counts.get(k) ?? 0) + 1);
  const words = [...counts].map(([k, n]) =>
    n > 1 ? `${n} ${plural(nameOf(k))}` : `${/^[aeiou]/.test(nameOf(k)) ? "an" : "a"} ${nameOf(k)}`,
  );
  const last = words.pop() ?? "";
  return words.length > 0 ? `${words.join(", ")} and ${last}` : last;
}

/** Whether a tile is a piece's own: one of one tile (its part 0), or the anchor of a larger one (`OWN`, the rules' `sizes.ts`). */
const ownTile = (y: Yard, i: number): boolean => (y.part[i] ?? 0) === 0 || y.part[i] === OWN;

/** The kind on each piece's own tile of a yard where another yard differs, as `pick` says which of the two to read. */
function changed(was: Yard, now: Yard, pick: "was" | "now"): number[] {
  const y = pick === "was" ? was : now;
  const out: number[] = [];
  for (let i = 0; i < y.kind.length; i++) {
    const k = y.kind[i] ?? NONE;
    if (k !== NONE && k !== (pick === "was" ? now : was).kind[i] && ownTile(y, i)) out.push(k);
  }
  return out;
}

/**
 * What Undo would do to the yard the newest entry (`entry`, of the yard of site `site`) was made in, in
 * words, as the rules do it to a copy of the state `home`: the pieces it would take away ("a belt"),
 * or else those it would stand again ("a mill taken up"), or else a setting changed back ("a change");
 * null where the rules would not undo it.
 */
export function undoneBy(home: Yard, entry: string, site: number | null): string | null {
  const copy = decode(encode(home), lands);
  if (copy === null) return null;
  const done = play(copy, { do: "undo", entry, tick: copy.tick });
  const [was, now] = [yardAt(home, site), yardAt(copy, site)];
  if ("refused" in done || was === null || now === null) return null;
  const [gone, back] = [changed(was, now, "was"), changed(was, now, "now")];
  if (gone.length > 0) return piecesWords(gone);
  return back.length > 0 ? `${piecesWords(back)} taken up` : "a change";
}

/**
 * What Undo says before it is pressed, where its newest entry was made in another yard of yours than
 * the one you stand in: "Undo: a belt at home", "Undo: 3 belts at the outpost in Stonehill". None
 * where it is the yard you stand in, or there is nothing to undo.
 */
export function undoSays(): string | null {
  const e = S.home.history.at(-1);
  if (e === undefined || e.site === S.world.site) return null;
  const what = said.get(e.id) ?? undoneBy(S.home, e.id, e.site) ?? "the last change";
  if (said.size >= SAID_MOST) said.clear();
  said.set(e.id, what);
  return `Undo: ${what} ${whereWords(e.site)}`;
}
