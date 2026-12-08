import { catalogOf } from "./content/catalog.ts";
import { type FigureId, figureIn, type Stars } from "./content/figures.ts";
import type { ItemId } from "./content/items.ts";
import { worth } from "./content/rooms.ts";
import { traitNumber } from "./content/traits.ts";
import { withAll } from "./racks.ts";
import { type Done, notPlanning, pieceAt, refusal, type Refused, type RunView, type Spot } from "./run.ts";

export interface Fed {
  t: "fed";
  piece: number;
  fed: number;
  gained: number;
  ate: number;
  kind: FigureId;
  stars: Stars;
  from: Spot;
  items: ItemId[];
}

export function mealFor(run: RunView, from: Spot, to: Spot): { ok: true; gained: number } | Refused {
  const stop = notPlanning(run);
  if (stop) return refusal(stop);
  const meal = pieceAt(run, from);
  const greg = pieceAt(run, to);
  if (meal === undefined || greg === undefined) return refusal("no_such_place");
  if (from.on !== "bench") return refusal("not_from_bench");
  if (!meal || !greg) return refusal("nobody_there");
  if (greg.kind !== "greg") return refusal("not_greg");
  if (meal.kind === "greg") return refusal("greg_on_greg");
  const cat = catalogOf(run);
  const most = traitNumber(cat, "greg", "most", 1);
  if (greg.fed >= most) return refusal("greg_full");
  return {
    ok: true,
    gained: Math.min(
      most - greg.fed,
      worth(figureIn(cat, meal.kind).tier, meal.stars) * traitNumber(cat, "greg", "grows", 1),
    ),
  };
}

export function feed(run: RunView, from: Spot, to: Spot): Done {
  const meal = mealFor(run, from, to);
  if (!meal.ok) return meal;
  const eaten = pieceAt(run, from);
  const greg = pieceAt(run, to);
  if (!eaten || !greg) return refusal("nobody_there");
  greg.fed += meal.gained;
  run.rack = withAll(run.rack, eaten.items);
  run.bench[from.at] = null;
  const ate: Fed = {
    t: "fed",
    piece: greg.id,
    fed: greg.fed,
    gained: meal.gained,
    ate: eaten.id,
    kind: eaten.kind,
    stars: eaten.stars,
    from,
    items: eaten.items.slice(),
  };
  return { ok: true, notes: [ate] };
}
