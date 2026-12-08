import { CALLED, wear } from "@sequoia-leaf/figures/sprites.ts";
import { bake } from "@sequoia-leaf/kit/skin.ts";
import { LAST_ERA } from "@sequoia-leaf/raid";
import { isUnitKind } from "@sequoia-leaf/raid/content/figures.ts";

import { fightEvents, fightUnits, startFight } from "../src/screen/fightview.ts";
import { S } from "../src/screen/state.ts";
import { COMMODORE, crewSheet, GROOTERS } from "./crew.ts";
import { mageSheet } from "./mage.ts";

type Seated = readonly [kind: string, seat: number];

const standin = {
  async wear(skin?: string): Promise<string> {
    const worn = skin === undefined ? mageSheet() : Object.assign(new Image(), { src: skin });
    if (worn instanceof HTMLImageElement) await worn.decode();
    wear("banner-1", "Hoodwick", bake(worn));
    return "Hoodwick";
  },
  crew(): string {
    wear("commodore", "Commodore", bake(crewSheet(COMMODORE)));
    GROOTERS.forEach(([name, inks], i) => {
      const id = CALLED[i];
      if (id) wear(id, name, bake(crewSheet(inks)));
    });
    return GROOTERS.map(([name]) => name).join(", ");
  },
  seat(ours: readonly Seated[], theirs: readonly Seated[], stars: 1 | 2 | 3 = 1, seed = 1): string {
    if (S.screen.at !== "plan") return "not planning";
    const party = (seated: readonly Seated[]) => ({
      who: "watched",
      title: "",
      figures: seated.flatMap(([kind, seat]) => (isUnitKind(kind) ? [{ kind, stars, seat, items: [], fed: 0 }] : [])),
      boons: [],
      might: 100,
    });
    startFight(
      { seed, era: LAST_ERA, sides: [party(ours), party(theirs)] },
      S.prefs.speed,
      S.looks.bases,
      () => undefined,
    );
    document.body.dataset.mode = "fight";
    return "watching";
  },
  caught(kind: string): string {
    const cast = fightEvents().findLast((ev) => ev.t === "cast" && ev.kind === kind);
    const unit = cast?.t === "cast" ? fightUnits()[cast.targets[0] ?? -1] : undefined;
    return unit ? `${unit.kind} at ${unit.cell}` : "nobody";
  },
};

declare global {
  interface Window {
    standin?: typeof standin;
  }
}

export function openStandIn(): void {
  window.standin = standin;
}
