import { catalogAt, type FightSetup, LAST_ERA, openFight, stepFight } from "@sequoia-leaf/raid";
import { isUnitKind, specOf } from "@sequoia-leaf/raid/content/figures.ts";
import { isItemId } from "@sequoia-leaf/raid/content/items.ts";
import { COLS } from "@sequoia-leaf/raid/hex.ts";

import { startFight } from "../src/screen/fightview.ts";
import { S } from "../src/screen/state.ts";

interface Moment {
  readonly t: string;
  readonly kind: string;
  readonly id: number;
  readonly at: number;
  readonly back?: number;
  readonly why?: string;
}

const kept: { setup: FightSetup | null } = { setup: null };

function seated(named: readonly string[], stars: 1 | 2 | 3): FightSetup["sides"][0] {
  const used = new Map<number, number>();
  const figures = named.flatMap((name) => {
    const [kind, item] = name.split(":");
    if (!isUnitKind(kind)) return [];
    const range = specOf(catalogAt(LAST_ERA), kind).range;
    const row = range <= 1 ? 0 : range === 2 ? 1 : 3;
    const col = used.get(row) ?? 0;
    used.set(row, col + 1);
    const items = isItemId(item) ? [item] : [];
    return [{ kind, stars, seat: row * COLS + ([3, 2, 4, 1, 5, 0, 6][col % COLS] ?? 0), items, fed: 0 }];
  });
  return { who: "watched", title: "", figures, boons: [], might: 100 };
}

const graid = {
  watch(ours: string[], theirs: string[], stars: 1 | 2 | 3 = 1, seed = 1): string {
    if (S.screen.at !== "plan") return "not planning";
    const setup: FightSetup = { seed, era: LAST_ERA, sides: [seated(ours, stars), seated(theirs, stars)] };
    kept.setup = setup;
    startFight(setup, S.prefs.speed, S.looks.bases, () => undefined);
    document.body.dataset.mode = "fight";
    return "watching";
  },
  moments(): Moment[] {
    if (!kept.setup) return [];
    const f = openFight(kept.setup);
    const out: Moment[] = [];
    const back = new Set<number>();
    while (!f.over) {
      for (const ev of stepFight(f)) {
        const kind = "id" in ev ? (f.units[ev.id]?.kind ?? "") : "";
        if (ev.t === "fall" && ev.back) back.add(ev.id);
        if (ev.t === "fall" && back.has(ev.id))
          out.push({ t: "fall", kind, id: ev.id, at: f.tick, back: ev.back ?? 0 });
        else if (ev.t === "rise") out.push({ t: "rise", kind, id: ev.id, at: f.tick, why: ev.why });
        else if (ev.t === "cast" && ev.kind === "seqwawa") out.push({ t: "cast", kind, id: ev.id, at: f.tick });
      }
    }
    return out;
  },
};

declare global {
  interface Window {
    graid?: typeof graid;
  }
}

export function openGraid(): void {
  window.graid = graid;
}
