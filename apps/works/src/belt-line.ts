/**
 * The belt line on the page, for a carrier's Clear this line (`ui/clear-line.ts`): the line through a
 * tile as the rules work it out (`beltLine`), kept by the yard object and its count of changes; what
 * rides on it now, for the card's print; the line lit on the yard while the button asks to be pressed
 * again, drawn as Select's marked area is (`marking`, in `pinned.ts`); and the press that clears it, sent
 * to Leaf as `{ do: "clearLine", x, y }`, a tile of the line and nothing else: Leaf works the line out
 * from its own yard.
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

/** The lines worked out, by a tile of each, and each as a mark to light: of which yard, at which count of its changes. */
const kept: { yard: Yard | null; rev: number; lines: Map<number, readonly number[]>; marks: Map<number, Mark> } = {
  yard: null,
  rev: -1,
  lines: new Map(),
  marks: new Map(),
};

/** The line through a tile of the page's yard, worked out again only once the yard has changed: none where no carrier stands. */
export function lineAt(i: number): readonly number[] {
  const w = S.world;
  if (kept.yard !== w || kept.rev !== w.rev) {
    Object.assign(kept, { yard: w, rev: w.rev });
    kept.lines.clear();
    kept.marks.clear();
  }
  const known = kept.lines.get(i);
  if (known) return known;
  const line = beltLine(w, i);
  kept.lines.set(i, line);
  return line;
}

/** What rides on the line through a tile now, for its card; nothing where no carrier stands, or in a visit, where nothing is cleared. */
export function clearsAt(i: number): Load | null {
  if (S.visiting) return null;
  const line = lineAt(i);
  return line.length === 0 ? null : loadOf(S.world, line);
}

/**
 * The line through the tile `i` as a mark (`Mark`), drawn as Select's area is (`scene.ts`): every
 * carrier of it lit, and its box, which the dashes go round, the tile pressed on alone.
 */
function markOf(line: readonly number[], i: number): Mark {
  const [x, y] = [i % S.world.land.w, Math.floor(i / S.world.land.w)];
  return { x0: x, y0: y, x1: x, y1: y, tiles: [...line], pieces: [], cost: 0 };
}

/** The line lit on the yard: that of the carrier whose card is pinned, while its Clear this line asks to be pressed again. */
export function lineLit(): Mark | null {
  const card = shown();
  const i = S.picked;
  if (i < 0 || !card?.pinned || !asking(clearSpend(card.ref))) return null;
  const line = lineAt(i);
  if (line.length === 0) return null;
  const mark = kept.marks.get(i) ?? markOf(line, i);
  kept.marks.set(i, mark);
  return mark;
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
