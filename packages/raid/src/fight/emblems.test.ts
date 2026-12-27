import { describe, expect, test } from "bun:test";

import { catalogAt } from "../content/catalog.ts";
import { type FigureId, traitsOf } from "../content/figures.ts";
import { EMBLEM_IDS, type EmblemId, itemIn } from "../content/items.ts";
import { LAST_ERA } from "../content/releases.ts";
import { traitNumber } from "../content/traits.ts";
import { cellAt } from "../hex.ts";
import { onCell, only, partyOfFigures, steps, stepUntil, stillSide, unitOf, unitsOf } from "../testkit.ts";
import { HZ, secs } from "./core.ts";
import { openFight } from "./engine.ts";
import type { Fight, Unit } from "./types.ts";

const CAT = catalogAt(LAST_ERA);
const BESIDE = [cellAt(2, 4), cellAt(4, 4), cellAt(3, 5)] as const;

interface Checked {
  readonly f: Fight;
  readonly u: Unit;
  readonly off: Unit;
  readonly offFight: Fight;
  readonly v: (name: string) => number;
}
interface Row {
  readonly holder: FigureId;
  readonly kin: readonly FigureId[];
  readonly bare?: true;
  readonly check: (c: Checked) => void;
}

const leapt = (f: Fight, u: Unit): boolean => only(f.opening, "leap").some((e) => e.id === u.id && e.why === "sneak");

const ROWS: Readonly<Record<EmblemId, Row>> = {
  embercharm: {
    holder: "crab12",
    kin: ["cindernewt"],
    check: ({ f, u, off, v }) => {
      expect([u.ember, off.ember]).toEqual([v("burn"), 0]);
      const events = stepUntil(f, (e) => e.t === "status" && e.status === "burn" && e.by === u.id, 10 * HZ);
      expect(only(events, "status").some((e) => e.status === "burn" && e.on && e.by === u.id)).toBe(true);
    },
  },
  mosscharm: {
    holder: "crab12",
    kin: ["leafling"],
    check: ({ f, u, off, v }) => {
      expect(u.regrow).toBe(off.regrow + v("regrow"));
      u.hp = Math.round(u.maxHp / 2);
      expect(only(steps(f, HZ + 1), "heal").some((e) => e.id === u.id && e.source === "regrow")).toBe(true);
    },
  },
  mistcharm: {
    holder: "crab12",
    kin: ["glorp"],
    check: ({ u, off, v }) => expect([u.ward, u.slip]).toEqual([off.ward + v("ward"), off.slip + v("slip")]),
  },
  burrowcharm: {
    holder: "jay",
    kin: ["chickaree"],
    check: ({ u, off, v }) => expect([u.armour, u.digs, off.digs]).toEqual([off.armour + v("armour"), true, false]),
  },
  feathercharm: {
    holder: "crab12",
    kin: ["jay"],
    check: ({ u, off, v }) => expect([u.quicken, off.quicken]).toEqual([v("quicken"), 0]),
  },
  crabcharm: {
    holder: "glorp",
    kin: ["crab7"],
    check: ({ f, offFight, v }) =>
      expect([unitsOf(f, "uncounted", 0).length, unitsOf(offFight, "uncounted", 0).length]).toEqual([v("small"), 0]),
  },
  gnomecharm: {
    holder: "crab12",
    kin: ["lanterngnome"],
    check: ({ u, off, v }) => expect(u.maxHp).toBe(Math.round(off.maxHp * (1 + v("health") / 100))),
  },
  grootercharm: {
    holder: "crab7",
    kin: ["commodore"],
    check: ({ u, off, v }) => expect([u.crack, u.crackMost, off.crack]).toEqual([v("crack"), v("most"), 0]),
  },
  choruscharm: {
    holder: "crab7",
    kin: ["pomp"],
    check: ({ u, off, v }) => expect(u.manaRate).toBe(off.manaRate + v("own")),
  },
  graidcharm: {
    holder: "crab7",
    kin: ["worm"],
    check: ({ u, off }) => expect([u.rises, off.rises]).toEqual([true, false]),
  },
  sneakcharm: {
    holder: "crab12",
    kin: ["jet"],
    check: ({ f, u, offFight, off, v }) => {
      expect([u.leaps, u.sneakHits, u.sneakBy]).toEqual([true, v("hits"), v("extra")]);
      expect([leapt(f, u), leapt(offFight, off)]).toEqual([true, false]);
    },
  },
  huddlecharm: {
    holder: "crab12",
    kin: ["dibs"],
    check: ({ f, u, offFight, off }) =>
      expect([f.pools.some((p) => p.ids.includes(u.id)), offFight.pools.some((p) => p.ids.includes(off.id))]).toEqual([
        true,
        false,
      ]),
  },
  woodentooth: {
    holder: "crab12",
    kin: ["munch"],
    check: ({ u, off, v }) =>
      expect([u.attack, u.crit]).toEqual([Math.round(off.attack * (1 + v("attack") / 100)), off.crit + v("crit")]),
  },
  woodensling: {
    holder: "jay",
    kin: ["crab12"],
    check: ({ u, off, v }) => expect([u.range, u.focusBy]).toEqual([off.range + v("reach"), v("focus")]),
  },
  woodenspectacles: {
    holder: "crab12",
    kin: ["lanterngnome"],
    check: ({ u, off, v }) => expect([u.power, u.manaMore]).toEqual([off.power + v("power"), off.manaMore + v("mana")]),
  },
  woodenbuckler: {
    holder: "crab12",
    kin: ["dibs"],
    check: ({ u, off, v }) => expect(u.armour).toBe(off.armour + v("armour")),
  },
  woodenspoon: {
    holder: "crab12",
    kin: ["apothecary"],
    check: ({ u, off, v }) => expect(u.mending).toBe(off.mending + v("mending")),
  },
  canopycharm: {
    holder: "crab7",
    kin: ["flop", "bhlue"],
    check: ({ f, u, off, v }) => {
      expect([u.hiddenUntil, off.hiddenUntil]).toEqual([secs(v("up")), 0]);
      const mana = u.mana;
      const down = only(steps(f, secs(v("up"))), "shield").find((e) => e.id === u.id && e.by === -1);
      expect(down?.amount).toBe(Math.round((u.maxHp * v("shield")) / 100));
      expect(u.mana - mana).toBe(Math.min(v("mana"), u.manaFull));
    },
  },
  lhzcharm: {
    holder: "crab12",
    kin: [],
    bare: true,
    check: ({ u, off, v }) => expect(u.mana).toBe(off.mana + v("mana")),
  },
  nolercharm: {
    holder: "crab12",
    kin: ["paws"],
    check: ({ f, u, v }) => {
      const events = stepUntil(f, (e) => e.t === "hit" && e.by === u.id && e.kind === "magic", 20 * HZ);
      expect(only(events, "hit").some((e) => e.by === u.id && e.kind === "magic")).toBe(true);
      expect(v("damage")).toBeGreaterThan(0);
    },
  },
};

function board(row: Row, emblem: EmblemId | null, kin: readonly FigureId[]): { f: Fight; u: Unit } {
  const ours = [
    onCell(row.holder, 0, cellAt(3, 4), 1, emblem ? [emblem] : []),
    ...kin.map((kind, i) => onCell(kind, 0, BESIDE[i] ?? cellAt(i, 6))),
  ];
  const f = openFight({
    seed: 7,
    era: LAST_ERA,
    sides: [partyOfFigures(ours), partyOfFigures([onCell("mud", 1, cellAt(3, 0))])],
  });
  stillSide(f, 1);
  return { f, u: unitOf(f, row.holder) };
}

describe("an emblem's holder, of none of its trait, gets what the trait promises", () => {
  test("every emblem has a line here, and is open in the last era", () => {
    expect(Object.keys(ROWS).toSorted()).toEqual([...EMBLEM_IDS].toSorted());
    expect([...CAT.ids.emblems].toSorted()).toEqual([...EMBLEM_IDS].toSorted());
  });
  for (const id of EMBLEM_IDS) {
    const row = ROWS[id];
    test(`${itemIn(CAT, id).name} (${id})`, () => {
      const trait = itemIn(CAT, id).grants;
      if (!trait) throw new Error(`${id} grants nothing`);
      const { f, u } = board(row, id, row.kin);
      const { f: offFight, u: off } = board(row, row.bare ? null : id, row.bare ? row.kin : []);
      const own = traitsOf(CAT, row.holder);
      expect([own.includes(trait), row.kin.some((k) => traitsOf(CAT, k).some((t) => own.includes(t)))]).toEqual([
        false,
        false,
      ]);
      expect([f.traits[0][trait], offFight.traits[0][trait]]).toEqual([1, undefined]);
      const v = (name: string): number => traitNumber(CAT, trait, name, 1);
      row.check({ f, u, off, offFight, v });
    });
  }
});
