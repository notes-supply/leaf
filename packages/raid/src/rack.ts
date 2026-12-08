import { pick } from "@sequoia-leaf/core";

import { type Catalog, catalogOf } from "./content/catalog.ts";
import { carries, drawnComponents, grantOf, type ItemId, sortOf } from "./content/items.ts";
import { combine } from "./content/recipes.ts";
import { meltValue, type RackItem, type ToolId } from "./content/tools.ts";
import { takeMade } from "./made.ts";
import { counted, countOn, withAll } from "./racks.ts";
import {
  type Done,
  notPlanning,
  type Piece,
  pieceAt,
  refusal,
  type Refused,
  type Run,
  type RunView,
  type Spot,
} from "./run.ts";

export function forgeItems(run: RunView, a: ItemId, b: ItemId, cat = catalogOf(run)): Done {
  const stop = notPlanning(run);
  if (stop) return refusal(stop);
  const there = a === b ? countOn(run.rack, a) >= 2 : countOn(run.rack, a) > 0 && countOn(run.rack, b) > 0;
  if (!there) return refusal("no_such_item");
  const made = combine(cat, a, b);
  if (!made) return refusal("two_components");
  const notes = takeMade(run, made);
  if (!notes) return refusal("boon_held");
  run.rack = counted(counted(run.rack, a, -1), b, -1);
  if (made.gives === "boon") return { ok: true, notes };
  run.rack = counted(run.rack, made.id, 1);
  return { ok: true, notes: [{ t: "made", item: made.id }] };
}

export function melt(run: RunView, item: RackItem): Done {
  const stop = notPlanning(run);
  if (stop) return refusal(stop);
  if (countOn(run.rack, item) === 0) return refusal("no_such_item");
  const acorns = meltValue(item);
  run.rack = counted(run.rack, item, -1);
  run.acorns += acorns;
  return { ok: true, notes: [{ t: "melted", item, acorns }] };
}

export function toolRefusal(run: RunView, tool: ToolId, to: Spot): Refused | null {
  const on = toolOn(run, tool, to);
  return "ok" in on ? on : null;
}

function toolOn(run: RunView, tool: ToolId, to: Spot): Piece | Refused {
  const stop = notPlanning(run);
  if (stop) return refusal(stop);
  if (countOn(run.rack, tool) === 0) return refusal("no_such_item");
  const piece = pieceAt(run, to);
  if (!piece) return refusal("nobody_there");
  if (piece.items.length === 0) return refusal("holds_nothing");
  if (tool === "whetstone" && piece.items.every((i) => sortOf(i) === "emblem")) return refusal("only_emblems");
  return piece;
}

export function useTongs(run: RunView, to: Spot): Done {
  const piece = toolOn(run, "tongs", to);
  if ("ok" in piece) return piece;
  const items = piece.items;
  run.rack = withAll(counted(run.rack, "tongs", -1), items);
  piece.items = [];
  return { ok: true, notes: [{ t: "tongs", piece: piece.id, items: items.slice() }] };
}

function whetted(cat: Catalog, kind: Piece["kind"], item: ItemId, rest: readonly ItemId[]): ItemId[] {
  const sort = sortOf(item);
  if (sort === "emblem") return [];
  const open = sort === "component" ? drawnComponents(cat) : cat.ids.finished;
  return open.filter((id) => {
    const grants = grantOf(cat, id);
    return id !== item && (grants === undefined || !carries(cat, kind, rest, grants));
  });
}

export function useWhetstone(run: Run, to: Spot): Done {
  const piece = toolOn(run, "whetstone", to);
  if ("ok" in piece) return piece;
  const cat = catalogOf(run);
  const was = piece.items.slice();
  const now = was.slice();
  now.forEach((item, i) => {
    const could = whetted(cat, piece.kind, item, now.toSpliced(i, 1));
    if (could.length > 0) now[i] = pick(run, could);
  });
  run.rack = counted(run.rack, "whetstone", -1);
  piece.items = now;
  return { ok: true, notes: [{ t: "whetted", piece: piece.id, was, now: now.slice() }] };
}
