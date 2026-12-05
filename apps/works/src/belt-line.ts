/**
 * The belt line on the page, for a carrier's Clear this line (`ui/clear-line.ts`): the line through a
 * tile as the rules work it out (`beltLine`), walked once for all its tiles and kept until the yard
 * changes; what rides on it now, for the card's print; the line lit on the yard while the button asks
 * to be pressed again, drawn as Select's marked area is (`marking`, in `pinned.ts`); and the press that
 * clears it, sent to Leaf as `{ do: "clearLine", x, y }`, a tile of the line and nothing else: Leaf
 * works the line out from its own yard.
 */
import { beltLine, type Load, loadOf, type Yard } from "@sequoia-leaf/factory";
import { shown } from "@sequoia-leaf/kit/card.ts";
import { asking } from "@sequoia-leaf/kit/dom.ts";

import { refused } from "./outcome.ts";
import { yardSfx } from "./sound.ts";
import { type Mark, S, toolHooks } from "./state.ts";
import { clearedSays, clearSpend } from "./ui/clear-line.ts";
import { feed } from "./ui/notes.ts";
import { doNow } from "./yard.ts";

/**
 * The lines worked out since the page's yard last changed (`rev`, or another yard taken in its place):
 * each once, however many of its tiles are looked at, with the number of its line for each tile in it
 * (`of`, -1 for a tile in none worked out); and the line lit, as a mark. Nothing grows with how many
 * belts are looked at: a tile is in one line at most, so the lines hold no more tiles than the yard has.
 */
const kept: {
  yard: Yard | null;
  rev: number;
  of: Int32Array;
  lines: number[][];
  lit: { readonly tile: number; readonly mark: Mark } | null;
} = { yard: null, rev: -1, of: new Int32Array(0), lines: [], lit: null };

/** Lets go of what was worked out, once the page's yard has changed. */
function forget(w: Yard): void {
  if (kept.yard === w && kept.rev === w.rev) return;
  if (kept.of.length !== w.kind.length) kept.of = new Int32Array(w.kind.length);
  kept.of.fill(-1);
  Object.assign(kept, { yard: w, rev: w.rev, lines: [], lit: null });
}

/** The line through a tile of the page's yard: walked the first time one of its tiles is asked about, then shared; none where no carrier stands. */
function lineOf(i: number): number[] {
  const w = S.world;
  forget(w);
  const known = kept.lines[kept.of[i] ?? -1];
  if (known) return known;
  const line = beltLine(w, i);
  for (const t of line) kept.of[t] = kept.lines.length;
  if (line.length > 0) kept.lines.push(line);
  return line;
}

/** The line through a tile of the page's yard (`lineOf`). */
export const lineAt = (i: number): readonly number[] => lineOf(i);

/** How many lines are kept for the page's yard as it is now: one for each line any of whose tiles was asked about. */
export function linesKept(): number {
  forget(S.world);
  return kept.lines.length;
}

/** What rides on the line through a tile now, for its card; nothing where no carrier stands, or in a visit, where nothing is cleared. */
export function clearsAt(i: number): Load | null {
  if (S.visiting) return null;
  const line = lineAt(i);
  return line.length === 0 ? null : loadOf(S.world, line);
}

/**
 * The line through the tile `i` as a mark (`Mark`), drawn as Select's area is (`scene.ts`): every
 * carrier of it lit (the kept line itself, not a copy), and its box, which the dashes go round, the
 * tile pressed on alone.
 */
function markOf(line: number[], i: number): Mark {
  const [x, y] = [i % S.world.land.w, Math.floor(i / S.world.land.w)];
  return { x0: x, y0: y, x1: x, y1: y, tiles: line, pieces: [], cost: 0 };
}

/** The line lit on the yard: that of the carrier whose card is pinned, while its Clear this line asks to be pressed again. */
export function lineLit(): Mark | null {
  const card = shown();
  const i = S.picked;
  if (i < 0 || !card?.pinned || !asking(clearSpend(card.ref))) return null;
  const line = lineOf(i);
  if (line.length === 0) return null;
  if (kept.lit?.tile !== i) kept.lit = { tile: i, mark: markOf(line, i) };
  return kept.lit.mark;
}

/** Clear this line pressed again: the line through the tile is cleared by the rules, and the feed says what went. */
export function clearLineAt(x: number, y: number): boolean {
  const did = doNow({ do: "clearLine", x, y });
  if (refused(did) || "refused" in did) return false;
  const cleared = did.notes.find((n) => n.kind === "cleared");
  if (cleared?.kind === "cleared") feed(clearedSays(cleared));
  yardSfx.take();
  toolHooks.changed();
  return true;
}
