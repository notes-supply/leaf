import { GROOTER_IDS, type GrooterId, isGrooterId, type UnitKind } from "../../content/figures.ts";
import { distance, within } from "../../hex.ts";
import { type Cast, ids, say } from "../cast.ts";
import {
  alliesOf,
  crack,
  emit,
  flight,
  foesOf,
  foesWithin,
  freeNear,
  giveMana,
  heal,
  hide,
  hurt,
  later,
  leap,
  order,
  powered,
  secs,
  shieldUp,
  summon,
} from "../core.ts";
import { aim, weakest } from "../mind.ts";
import { channel, landingBy, over, send } from "../moves.ts";
import type { Fight } from "../types.ts";

function freeAround(f: Fight, cell: number, steps: number, count: number): number[] {
  return within(cell, steps)
    .filter((c) => f.taken[c] === -1)
    .toSorted((a, b) => distance(cell, a) - distance(cell, b))
    .slice(0, count);
}
function nextGrooter(last: number, up: ReadonlySet<UnitKind>): GrooterId | null {
  for (let k = 1; k <= GROOTER_IDS.length; k++) {
    const kind = GROOTER_IDS[(last + k) % GROOTER_IDS.length];
    if (kind !== undefined && !up.has(kind)) return kind;
  }
  return null;
}

export const GROOT_NIGHT_CASTS: Partial<Record<UnitKind, Cast>> = {
  peep: (f, u, n) => {
    const t = foesWithin(f, u.side, u.cell, u.range).toSorted(
      (a, b) =>
        b.armour - a.armour ||
        distance(u.cell, a.cell) - distance(u.cell, b.cell) ||
        order(u.side, a.cell) - order(u.side, b.cell),
    )[0];
    if (!t) return false;
    const damage = powered(u, n("damage"));
    say(f, u, [t.cell], [t.id], flight(u.cell, t.cell));
    const land = (): void => {
      if (hurt(f, t, damage, "physical", "ability", u) > 0) crack(f, t, n("crack"), u);
    };
    send(f, u, u.cell, t, land, 0, [damage, "physical"]);
    return true;
  },

  crab31: (f, u, n) => {
    const friends = alliesOf(f, u.side)
      .filter((o) => o.id !== u.id && o.manaFull > 0)
      .toSorted((a, b) => distance(u.cell, a.cell) - distance(u.cell, b.cell) || a.id - b.id)
      .slice(0, n("count"));
    say(f, u, [u.cell, ...friends.map((o) => o.cell)], ids(friends), 0);
    for (const o of friends) giveMana(f, o, n("mana"), u);
    shieldUp(f, u, powered(u, n("shield")), n("lasts"), u);
    return true;
  },

  munch: (f, u, n) => {
    const t = aim(f, u);
    if (!t) return false;
    const damage = powered(u, n("damage"));
    const bites = over(n("lasts"), n("bites"));
    say(f, u, [t.cell], [t.id], 0, bites);
    channel(f, u, bites, () => {
      const at = aim(f, u);
      if (!at) return;
      if (hurt(f, at, damage, "physical", "ability", u) > 0) crack(f, at, n("crack"), u);
    });
    return true;
  },

  clutch: (f, u, n) => {
    let up = 0;
    for (const o of f.units) if (o.alive && o.kind === "hatchling" && o.owner === u.id) up++;
    const cell = up < n("most") ? freeNear(f, u.cell, 1) : -1;
    if (cell < 0) return false;
    say(f, u, [cell], [], 0);
    summon(f, "hatchling", u.stars, u.side, cell, u, {
      hp: powered(u, n("health")),
      attack: powered(u, n("attack")),
    });
    return true;
  },

  crab8: (f, u, n) => {
    const first = weakest(f, foesOf(f, u.side));
    if (!first) return false;
    const hides = secs(n("hides"));
    const damage = powered(u, n("damage"));
    say(f, u, [first.cell], [first.id], hides);
    hide(f, u, hides);
    later(f, hides, () => {
      for (let again = n("again"); u.alive; again--) {
        const t = weakest(f, foesOf(f, u.side));
        if (!t) return;
        const to = landingBy(f, u, t);
        if (to === u.cell) emit(f, { t: "leap", id: u.id, from: to, to, why: "ability" });
        else leap(f, u, to, "ability");
        u.target = t.id;
        hurt(f, t, damage, "physical", "ability", u);
        if (t.alive || again <= 0) return;
      }
    });
    return true;
  },

  commodore: (f, u, n) => {
    const up = f.units.filter((o) => o.alive && o.owner === u.id && isGrooterId(o.kind));
    const hurting = up.filter((o) => o.hp < o.maxHp);
    const cells = freeAround(f, u.cell, 2, Math.max(0, n("most") - up.length));
    if (cells.length === 0 && hurting.length === 0) return false;
    const wait = secs(n("wait"));
    const [health, attack] = [powered(u, n("health")), powered(u, n("attack"))];
    say(f, u, cells, ids(hurting), wait);
    u.busyUntil = Math.max(u.busyUntil, f.tick + wait);
    const life = u.downs;
    later(f, wait, () => {
      if (!u.alive || u.downs !== life) return;
      const mine = f.units.filter((o) => o.alive && o.owner === u.id && isGrooterId(o.kind));
      for (const o of mine) if (o.hp < o.maxHp) heal(f, o, o.maxHp - o.hp, "ability", u);
      const standing = new Set<UnitKind>(mine.map((o) => o.kind));
      for (const marked of cells) {
        const cell = f.taken[marked] === -1 ? marked : (freeAround(f, u.cell, 2, 1)[0] ?? -1);
        const kind = standing.size < n("most") ? nextGrooter(u.calledLast, standing) : null;
        if (cell < 0 || kind === null) break;
        summon(f, kind, u.stars, u.side, cell, u, { hp: health, attack });
        standing.add(kind);
        u.calledLast = GROOTER_IDS.indexOf(kind);
      }
    });
    return true;
  },
};
