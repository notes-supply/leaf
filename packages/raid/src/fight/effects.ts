import type { BoonId } from "../content/boons.ts";
import type { Catalog } from "../content/catalog.ts";
import { figureIn, isFigureId, specOf, type Stars, type UnitKind } from "../content/figures.ts";
import { formNumber, hasTrueForm } from "../content/graid.ts";
import { type ItemId, itemStats } from "../content/items.ts";
import { type TraitId, traitNumber } from "../content/traits.ts";
import { COLS, groupsTouching, HOME_ROWS, within } from "../hex.ts";
import { UP_THE_TREE_KINDS, upTheTree } from "./casts/up-the-tree.ts";
import {
  brace,
  emit,
  foesByDistance,
  foesWithin,
  freeNear,
  gainMana,
  getUp,
  giveMana,
  heal,
  hurt,
  later,
  mostHurt,
  poolUp,
  powered,
  secs,
  shieldUp,
  summon,
} from "./core.ts";
import type { Hooks, Rise, Switching, Tables } from "./hooks.ts";
import type { Fight, Form, Unit } from "./types.ts";

type On = NonNullable<Hooks["on"]>;
const each =
  (set: (u: Unit, v: Switching["v"]) => void): On =>
  (_f, { members, v }) => {
    for (const u of members) set(u, v);
    return members;
  };
const whole =
  (set: (u: Unit, v: Switching["v"]) => void): On =>
  (_f, { mine, v }) => {
    for (const u of mine) set(u, v);
    return mine;
  };

function rollCall(f: Fight, { side, mine, members, v }: Switching): void {
  const anchor = members[0] ?? mine[0];
  if (!anchor) return;
  const stars = members.reduce<Stars>((most, u) => (u.stars > most ? u.stars : most), 1);
  for (let n = v("big"); n > 0; n--) summon(f, "biguncounted", stars, side, freeNear(f, anchor.cell, 4), null);
  for (let n = v("small"); n > 0; n--) summon(f, "uncounted", stars, side, freeNear(f, anchor.cell, 4), null);
}

function standTrue(f: Fight, u: Unit): void {
  const own = formNumber(u.kind, "attack");
  if (own > 0) {
    let attack = 0;
    let speed = 0;
    for (const item of u.items) {
      attack += itemStats(f.cat, item).attack;
      speed += itemStats(f.cat, item).speed;
    }
    u.attack = own * u.grown * (1 + attack / 100);
    u.speed = formNumber(u.kind, "speed") * (1 + speed / 100);
  }
  const more = 1 + traitNumber(f.cat, "graid", "more", 1) / 100;
  u.attack = Math.round(u.attack * more);
  u.power *= more;
}
function graidUp(f: Fight, u: Unit, { v }: Switching): void {
  const form: Form = hasTrueForm(u.kind) ? "true" : u.form;
  if (!getUp(f, u, (u.maxHp * v("health")) / 100, "graid", form)) {
    f.standing[u.side]--;
    u.fellAt = f.tick;
    u.fallNo = ++f.falls;
    return;
  }
  if (form === "true") standTrue(f, u);
  u.mana = Math.max(u.mana, Math.round((u.manaFull * v("mana")) / 100));
}
function graidFalls(f: Fight, u: Unit, s: Switching): Rise | null {
  if (!u.rises) return null;
  u.rises = false;
  if (s.v("every") <= 0) for (const o of f.units) if (o.side === u.side) o.rises = false;
  const back = secs(s.v("wait"));
  later(f, back, () => graidUp(f, u, s));
  return back > 0 ? { up: "later", back } : null;
}

const TRAITS: Readonly<Record<TraitId, Hooks>> = {
  ember: {
    on: (_f, { mine, members, v }) => {
      const touched = v("whole") > 0 ? mine : members;
      for (const u of touched) u.ember = v("burn");
      return touched;
    },
  },
  moss: {
    on: whole((u, v) => {
      u.regrow += v("regrow");
    }),
  },
  mist: {
    on: whole((u, v) => {
      u.ward += v("ward");
      u.slip += v("slip");
    }),
  },
  burrow: {
    on: each((u, v) => {
      u.armour += v("armour");
      u.digs = true;
      u.digHeal = v("heal");
      u.digLess = v("less");
      u.digFor = v("lasts");
    }),
    hurt: (f, u) => {
      if (!u.digs || u.hp * 2 >= u.maxHp) return;
      u.digs = false;
      heal(f, u, (u.maxHp * u.digHeal) / 100, "burrow", null);
      brace(f, u, u.digLess, 0, u.digFor);
    },
  },
  feather: {
    on: each((u, v) => {
      u.quicken = v("quicken");
      u.quickMost = v("stacks");
    }),
  },
  crab: { seated: rollCall },
  huddle: {
    seated: (f, { members, v }) => {
      const up = members.filter((u) => u.alive);
      for (const places of groupsTouching(up.map((u) => u.cell))) {
        const group = places.flatMap((i) => (up[i] ? [up[i]] : []));
        if (group.length < 2) continue;
        poolUp(f, group, (group.reduce((sum, u) => sum + u.maxHp, 0) * v("share")) / 100, v("back"), v("wait"));
      }
    },
  },
  canopy: { seated: upTheTree },
  lhz: {
    on: each((u, v) => gainMana(u, v("mana"))),
    casts: (f, u, { members, v }) => {
      const gift = v("gift");
      if (gift > 0) for (const to of members) if (to.id !== u.id && to.alive) giveMana(f, to, gift, u);
    },
  },
  noler: {
    casts: (f, u, { v }) => {
      const friend = mostHurt(f, u.side, true)[0];
      if (friend) heal(f, friend, v("heal"), "ability", u);
      const foe = foesByDistance(f, u.side, u.cell)[0];
      if (foe) hurt(f, foe, v("damage"), "magic", "ability", u);
    },
  },
  gnome: {
    on: each((u, v) => {
      u.maxHp = Math.round(u.maxHp * (1 + v("health") / 100));
      u.hp = u.maxHp;
    }),
  },
  graid: {
    on: each((u) => {
      u.rises = true;
    }),
    falls: graidFalls,
  },
  grooter: {
    on: each((u, v) => {
      u.crack = v("crack");
      u.crackMost = v("most");
    }),
  },
  bulwark: {
    on: (_f, { mine, members, v }) => {
      for (const u of mine) u.armour += members.includes(u) ? v("armour") : v("party");
      return v("party") > 0 ? mine : members;
    },
  },
  fang: {
    on: each((u, v) => {
      u.attack = Math.round(u.attack * (1 + v("attack") / 100));
      u.crit += v("crit");
    }),
  },
  slinger: {
    on: each((u, v) => {
      u.range += v("reach");
      u.focusBy = v("focus");
      u.focusMost = v("most");
    }),
  },
  sage: {
    on: each((u, v) => {
      u.power += v("power");
      u.manaMore += v("mana");
    }),
  },
  mender: {
    on: each((u, v) => {
      u.mending += v("mending");
      u.overheal = v("over");
      u.overhealFor = v("lasts");
    }),
  },
  sneak: {
    on: each((u, v) => {
      u.sneakHits = v("hits");
      u.sneakBy = v("extra");
      u.leaps = true;
    }),
  },
  chorus: {
    on: (_f, { mine, members, v }) => {
      for (const u of mine) u.manaRate += members.includes(u) ? v("own") : v("party");
      return mine;
    },
  },
  greg: { sits: (_f, p, { v }) => ({ health: Math.min(p.fed, v("most")) }) },
  rooted: {
    on: each((u, v) => {
      u.manaRate += v("mana");
    }),
  },
  crafter: {},
  stowaway: {},
};

const ITEMS: Readonly<Partial<Record<ItemId, Hooks>>> = {
  blackthorn: {
    on: each((u, v) => {
      u.pierce = v("pierce");
    }),
  },
  wasptail: {
    on: each((u, v) => {
      u.twice = v("every");
    }),
    attacks: (f, u) => {
      if (u.twice <= 0 || u.attacks % u.twice !== 0) return 0;
      emit(f, { t: "item", id: u.id, item: "wasptail" });
      return 1;
    },
  },
  glowthorn: {
    on: each((u, v) => {
      u.manaMore += v("mana");
    }),
  },
  hedgehog: {
    on: each((u, v) => {
      u.prickle += v("prickle");
    }),
  },
  conker: {
    on: each((u, v) => {
      u.clip += v("clip");
    }),
  },
  hummingbird: {
    on: each((u, v) => {
      u.range += v("reach");
    }),
  },
  mothlantern: {
    on: each((u, v) => {
      if (u.manaFull > 0) u.mana = Math.max(u.mana, Math.round((u.manaFull * v("head")) / 100));
    }),
  },
  quilt: {
    on: each((u, v) => {
      u.slip += v("slip");
    }),
  },
  honeycake: {
    on: each((u, v) => {
      u.leech += v("leech");
    }),
  },
  fairyring: {
    on: each((u, v) => {
      u.powerGrow += v("grow");
    }),
    casts: (f, u) => {
      if (u.powerGrow <= 0) return;
      u.power += u.powerGrow;
      emit(f, { t: "item", id: u.id, item: "fairyring" });
    },
  },
  lichen: {
    on: each((u, v) => {
      u.castShield += v("shield");
      u.castShieldFor = v("lasts");
    }),
    casts: (f, u) => {
      if (u.castShield <= 0 || !u.alive) return;
      emit(f, { t: "item", id: u.id, item: "lichen" });
      shieldUp(f, u, (u.maxHp * u.castShield) / 100, u.castShieldFor, null);
    },
  },
  stewpot: {
    on: each((u, v) => {
      u.serveEvery = secs(v("every"));
      u.serveHeal = v("heal");
    }),
    second: (f, u) => {
      if (u.serveEvery <= 0 || f.tick % u.serveEvery !== 0) return;
      const hungry = mostHurt(f, u.side, true)[0];
      if (!hungry) return;
      emit(f, { t: "item", id: u.id, item: "stewpot" });
      heal(f, hungry, (hungry.maxHp * u.serveHeal) / 100, "item", u);
    },
  },
  stump: {
    on: each((u, v) => {
      u.noHard = true;
      u.stunCut = v("steady");
    }),
  },
  hollowlog: {
    on: each((u, v) => {
      u.logUnder = v("under");
      u.logShield = v("shield");
      u.logFor = v("lasts");
    }),
    hurt: (f, u) => {
      if (u.logUnder <= 0 || u.hp * 100 >= u.maxHp * u.logUnder) return;
      const worth = (u.maxHp * u.logShield) / 100;
      u.logUnder = 0;
      emit(f, { t: "item", id: u.id, item: "hollowlog" });
      shieldUp(f, u, worth, u.logFor, null);
    },
  },
  hoard: {
    on: each((u, v) => {
      u.regrow += v("regrow");
    }),
  },
};

const BOONS: Readonly<Partial<Record<BoonId, Hooks>>> = {
  secondwind: {
    on: (f, { side, mine }) => {
      f.wind[side] = true;
      return mine;
    },
    falls: (f, u, { v }) => {
      if (!f.wind[u.side]) return null;
      f.wind[u.side] = false;
      getUp(f, u, (u.maxHp * v("health")) / 100, "wind");
      return { up: "now" };
    },
  },
  headstart: { on: whole((u, v) => gainMana(u, v("mana"))) },
  smallfry: {
    sits: (f, p, { v }) =>
      isFigureId(p.kind) && figureIn(f.cat, p.kind).tier <= 2 ? { health: v("boost"), attack: v("boost") } : null,
  },
  formation: {
    on: whole((u, v) => {
      const row = Math.floor(u.seat / COLS);
      if (row === 0) u.armour += v("armour");
      if (row === HOME_ROWS - 1) u.speed *= 1 + v("speed") / 100;
    }),
  },
};

const shell: Hooks["seated"] = (f, { members, v }) => {
  for (const u of members) shieldUp(f, u, powered(u, v("shell")), 0, null);
};

const KINDS: Readonly<Partial<Record<UnitKind, Hooks>>> = {
  ...UP_THE_TREE_KINDS,
  crab: { seated: shell },
  bigcrab: {
    seated: shell,
    hurt: (f, u, { v }) => {
      if (u.called || u.hp * 2 >= u.maxHp) return;
      u.called = true;
      const crabs = v("crabs");
      for (let i = 0; i < crabs; i++) summon(f, "uncounted", 2, u.side, freeNear(f, u.cell), u);
    },
  },
  magpie: {
    on: each((u) => {
      u.leaps = true;
    }),
  },
  toadstool: {
    fell: (f, u, { v }) => {
      const spores = powered(u, v("damage"));
      const caught = foesWithin(f, u.side, u.cell, 2);
      emit(f, {
        t: "cast",
        id: u.id,
        kind: u.kind,
        name: specOf(f.cat, u.kind).ability?.name ?? "",
        shape: "ring",
        cells: [u.cell, ...within(u.cell, 2)],
        targets: caught.map((o) => o.id),
        ticks: 0,
      });
      for (const o of caught) hurt(f, o, spores, "magic", "ability", u);
    },
  },
};

export const HOOKS: Tables = { traits: TRAITS, items: ITEMS, boons: BOONS, kinds: KINDS };

export const burnOf = (cat: Catalog): Fight["burning"] => ({
  lasts: secs(traitNumber(cat, "ember", "lasts", 1)),
  damp: traitNumber(cat, "ember", "damp", 1),
});
