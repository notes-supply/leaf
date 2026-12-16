/** A history preview is read once per edit, from the same entry the rules will apply. */
import {
  CARTDOCK,
  type HistoryDirection,
  KIND_INFO,
  LOADING,
  undoneOf,
  type Yard,
  yardAt,
} from "@sequoia-leaf/factory";
import { whole } from "@sequoia-leaf/kit/say.ts";

import { S } from "./state.ts";
import type { HistoryStep } from "./ui/history.ts";
import { plural } from "./ui/parts.ts";
import { worldKnown } from "./world-known.ts";
import { nameWords } from "./yours.ts";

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

type Entry = Yard["history"][number];
const previews = new WeakMap<Entry, { site: number | null; world: typeof worldKnown.now; step: HistoryStep }>();
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const dock = (kind: number) => kind === LOADING || kind === CARTDOCK;

/** What the next press will do, in either direction. A replacement names both sides. */
function describe(change: NonNullable<ReturnType<typeof undoneOf>>): string {
  const { gone, back, changed, setting } = change;
  if (gone.length && back.length) return `Replace ${piecesWords(gone)} with ${piecesWords(back)}`;
  if (gone.length) return `Remove ${piecesWords(gone)}`;
  if (back.length) return `Put back ${piecesWords(back)}`;
  const what = piecesWords(changed);
  switch (setting) {
    case "move":
      return `Move ${what}`;
    case "turn":
      return `Turn ${what}`;
    case "paint":
      return `Repaint ${what}`;
    case "grade":
      return `Change grade of ${what}`;
    case "clock":
      return `Change speed of ${what}`;
    default:
      return `Change settings on ${what}`;
  }
}

function where(y: Yard, tile: number, move: { x: number; y: number } | null): string {
  const [x, z] = y.land.depot;
  const dx = (move?.x ?? tile % y.land.w) - x;
  const dy = (move?.y ?? Math.floor(tile / y.land.w)) - z;
  const offset = [
    dx && `${Math.abs(dx)} ${dx < 0 ? "west" : "east"}`,
    dy && `${Math.abs(dy)} ${dy < 0 ? "north" : "south"}`,
  ]
    .filter(Boolean)
    .join(", ");
  if (y.inside)
    return nameWords(y.site) + (offset ? " · " + offset + (y.inside.walls ? " of the centre" : " of the socket") : "");
  return nameWords(y.site) + (offset ? ` · ${offset} of the depot` : "");
}

export function yardStep(way: HistoryDirection): HistoryStep | null {
  const stage = S.hand.is === "select" ? S.hand.stage : null;
  if (stage?.is === "saving" || stage?.is === "savingYard") return null;
  const entry = (way === "undo" ? S.home.history : S.home.redo).at(-1);
  if (!entry) return null;
  const known = previews.get(entry);
  if (known && known.site === S.site && known.world === worldKnown.now) return known.step;
  const y = yardAt(S.home, entry.site);
  if (!y) return null;
  const change = undoneOf(y, way);
  if (!change) return null;
  const { gone, back, changed, tiles, coins, move, tooBig } = change;
  const kinds = gone.length ? gone : back.length ? back : changed;
  const what = capital(piecesWords(kinds));
  const step = {
    name: entry.site === S.site ? what : `${what} at ${nameWords(entry.site)}`,
    action: tooBig ? `Too much to ${way} at once` : describe(change),
    where: tiles[0] === undefined ? nameWords(entry.site) : where(y, tiles[0], move),
    price: coins ? `${coins < 0 ? "Costs" : "Returns"} ${whole(Math.abs(coins))} Coins` : "",
    warning: gone.some(dock) || back.some(dock) ? "A dock comes back without its routes, carts or loads." : "",
    tiles: entry.site === S.site ? tiles : [],
  };
  previews.set(entry, { site: S.site, world: worldKnown.now, step });
  return step;
}
