/**
 * Every emblem on a figure that carries none of its trait, in the last era: the holder itself gets
 * what the trait's sentence promises a figure that carries it, against the same holder on a board
 * where the trait is off. One test each, from a table keyed by every emblem there is, so a new emblem
 * needs a line here. What the effect then does in a fight is tested beside each trait; the holder's
 * own burn, regrowth, way up the tree and back up again are tested here as well.
 */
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
/** Touching the holder on its row, then behind. */
const BESIDE = [cellAt(2, 4), cellAt(4, 4), cellAt(3, 5)] as const;

/** What a check is handed: the fight with the trait on, its holder, and the same holder with the trait off. */
interface Checked {
  readonly f: Fight;
  readonly u: Unit;
  readonly off: Unit;
  readonly offFight: Fight;
  /** The trait's numbers at its first step. */
  readonly v: (name: string) => number;
}
interface Row {
  /** A figure that carries none of the emblem's trait, to hold it. */
  readonly holder: FigureId;
  /** Figures of the trait beside it, enough with the holder for the first step, sharing no trait with it. */
  readonly kin: readonly FigureId[];
  /** With the trait off the holder holds nothing (where the emblem alone switches it on); else it holds the emblem alone. */
  readonly bare?: true;
  readonly check: (c: Checked) => void;
}

/** Whether a figure leapt to the enemy's back row as the fight opened. */
const leapt = (f: Fight, u: Unit): boolean => only(f.opening, "leap").some((e) => e.id === u.id && e.why === "sneak");

const ROWS: Readonly<Record<EmblemId, Row>> = {
  embercharm: {
    holder: "crab12",
    kin: ["cindernewt"],
    check: ({ f, u, off, v }) => {
      expect([u.ember, off.ember]).toEqual([v("burn"), 0]);
      // Its own hits leave the burn.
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
    // Roll call: its holder answers as a crab, so a crab nobody counted turns up.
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
    // Getting back up is `party-finder.test.ts`'s.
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
    // One that fights up close, so that it does not attack, and gain mana, as it comes down.
    holder: "crab7",
    kin: ["flop", "bhlue"],
    // Up the tree where nothing reaches it, and down with the tree's shield and mana.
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
};

/** The holder at home with the figures of a row beside it (or none), against one plain target. */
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
      // The holder carries none of the trait, and shares no trait with the figures beside it.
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
