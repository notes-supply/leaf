import { pick, type Stream, weighted } from "@sequoia-leaf/core";

import { available, type Catalog } from "./content/catalog.ts";
import { type FigureId, figureIn, specOf, type Stars, starScale, traitsOf } from "./content/figures.ts";
import type { ComponentId, ItemId } from "./content/items.ts";
import { favourites } from "./content/reach.ts";
import { holdItem } from "./content/recipes.ts";
import { HANDLES, ROOMS, type SparStrength, STALL_ODDS, TRAILS } from "./content/rooms.ts";
import { type CallingId, isCalling, isKin, type KinId, stepFor, traitIn } from "./content/traits.ts";
import { arrange } from "./formation.ts";
import { type Carrier, countTraits, type Party, type Placed } from "./party.ts";

const LIKES_KIN = 5;
const LIKES_CALLING = 3;
const STAR_ODDS = { second: 12, third: 30 } as const;

const starPrice = (cat: Catalog, c: { kind: FigureId; stars: Stars }): number =>
  figureIn(cat, c.kind).tier * (c.stars === 1 ? 2 : 6);

function suits(cat: Catalog, kind: FigureId): readonly ComponentId[] {
  const calling: CallingId = figureIn(cat, kind).calling;
  switch (calling) {
    case "bulwark":
      return ["bark", "chestnut", "bark", "chestnut", "thorn"];
    case "fang":
    case "sneak":
      return ["thorn", "plume", "thorn", "chestnut"];
    case "slinger":
      return ["thorn", "plume", "plume", "glowcap"];
    case "sage":
      return ["glowcap", "glowcap", "plume", "chestnut"];
    case "mender":
      return ["glowcap", "chestnut", "bark"];
    case "chorus":
      return ["glowcap", "chestnut", "glowcap", "chestnut"];
  }
}

const plural = (name: string): string => (name.endsWith("s") ? `${name} figures` : `${name}s`);

const bare = (c: { readonly kind: FigureId }): Carrier => ({ kind: c.kind, items: [] });
const sparOf = (roomIndex: number): SparStrength => ROOMS[roomIndex]?.spar ?? { level: 3, spent: 6, components: 0 };

export function sparParty(
  cat: Catalog,
  seed: number,
  roomIndex: number,
  trailIndex: number,
  strength: SparStrength = sparOf(roomIndex),
  closed?: ReadonlySet<number>,
): Party {
  const s: Stream = { rng: seed >>> 0 };
  const trail = TRAILS[trailIndex] ?? TRAILS[0];
  const who = pick(s, HANDLES);
  const kin: KinId = pick(s, favourites(cat, cat.ids.traits).filter(isKin));
  const calling: CallingId = pick(s, favourites(cat, cat.ids.traits).filter(isCalling));
  const likes = (id: FigureId): number =>
    (traitsOf(cat, id).includes(kin) ? LIKES_KIN : 1) * (traitsOf(cat, id).includes(calling) ? LIKES_CALLING : 1);
  const levelOdds = STALL_ODDS[Math.min(STALL_ODDS.length, Math.max(1, strength.level)) - 1] ?? STALL_ODDS[0];
  const odds = (id: FigureId): number => levelOdds?.[figureIn(cat, id).tier - 1] ?? 0;
  let budget = Math.round((strength.spent * (trail?.spent ?? 100)) / 100);

  const chosen: { kind: FigureId; stars: Stars }[] = [];
  const regulars = available(cat, { for: "regular" });
  for (let n = 0; n < strength.level; n++) {
    const left = strength.level - n - 1;
    const pool = regulars.filter(
      (id) => odds(id) > 0 && figureIn(cat, id).tier <= budget - left && !chosen.some((c) => c.kind === id),
    );
    const at = weighted(
      s,
      pool.map((id) => odds(id) * likes(id)),
    );
    const kind = pool[at];
    if (kind === undefined) break;
    chosen.push({ kind, stars: 1 });
    budget -= figureIn(cat, kind).tier;
  }
  for (;;) {
    const able = chosen.filter(
      (c) =>
        c.stars < 3 &&
        starPrice(cat, c) <= budget &&
        (strength.anyStars === true || odds(c.kind) >= (c.stars === 1 ? STAR_ODDS.second : STAR_ODDS.third)),
    );
    const at = weighted(
      s,
      able.map((c) => likes(c.kind) / starPrice(cat, c)),
    );
    const c = able[at];
    if (c === undefined) break;
    budget -= starPrice(cat, c);
    c.stars = c.stars === 1 ? 2 : 3;
  }

  const held = chosen.map((): ItemId[] => []);
  const best = chosen
    .map((c, i) => ({ i, worth: figureIn(cat, c.kind).tier * (c.stars === 1 ? 1 : c.stars === 2 ? 3 : 9) }))
    .toSorted((a, b) => b.worth - a.worth || a.i - b.i);
  let components = strength.components + (trail?.components ?? 0);
  for (let round = 0; components > 0 && best.length > 0 && round < 12; round++) {
    const holder = best[round % best.length];
    const c = holder ? chosen[holder.i] : undefined;
    if (!holder || !c) break;
    for (let n = 0; n < 2 && components > 0; n++) {
      const got = holdItem(cat, { kind: c.kind, items: held[holder.i] ?? [] }, pick(s, suits(cat, c.kind)));
      if ("refused" in got) break;
      held[holder.i] = got.held;
      components--;
    }
  }

  const counts = countTraits(cat, chosen.map(bare));
  const seats = arrange(
    cat,
    chosen.map((c) => ({ kind: c.kind, health: specOf(cat, c.kind).hp * starScale(c.stars) })),
    stepFor(cat, "sneak", counts.sneak ?? 0) > 0,
    closed,
  );
  const figures: Placed[] = chosen.map((c, i) => ({
    kind: c.kind,
    stars: c.stars,
    seat: seats[i] ?? i,
    items: held[i] ?? [],
    fed: 0,
  }));
  return {
    who,
    title: `brought ${traitIn(cat, kin).name} ${plural(traitIn(cat, calling).name)}`,
    figures,
    boons: [],
    might: 100,
  };
}
