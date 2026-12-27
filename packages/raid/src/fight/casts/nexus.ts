import type { UnitKind } from "../../content/figures.ts";
import { cone, distance, line } from "../../hex.ts";
import { around, type Cast, ids, say, spread } from "../cast.ts";
import {
  alliesOf,
  blocks,
  brace,
  crack,
  emit,
  flight,
  foesByDistance,
  foesOf,
  foesOn,
  foesWithin,
  giveMana,
  haste,
  heal,
  hide,
  hurt,
  knockBack,
  later,
  leap,
  mostHurt,
  powered,
  secs,
  shieldUp,
  slow,
  stun,
  targetable,
  taunt,
} from "../core.ts";
import { aim, crowd, weakest } from "../mind.ts";
import { busiestHex, channel, dash, dashTo, landingBy, over, send, slowNow, telegraph, zone } from "../moves.ts";
import type { Fight, Unit } from "../types.ts";

function thickest(f: Fight, u: Unit): Unit | undefined {
  const near = (o: Unit): number => foesWithin(f, u.side, o.cell, 1).length;
  return foesByDistance(f, u.side, u.cell).toSorted((a, b) => near(b) - near(a))[0];
}
const manaShare = (o: Unit): number => (o.manaFull > 0 ? o.mana / o.manaFull : 0);

export const NEXUS_CASTS: Partial<Record<UnitKind, Cast>> = {
  firstlight: (f, u, n) => {
    const tallest = (): Unit | undefined => foesOf(f, u.side).toSorted((a, b) => b.hp - a.hp || a.id - b.id)[0];
    const first = tallest();
    if (!first) return false;
    const beams = over(n("lasts"), n("beams"));
    let damage = powered(u, n("damage"));
    const more = damage * (n("more") / 100);
    say(f, u, around(first.cell), [first.id], 0, beams);
    channel(f, u, beams, () => {
      const t = tallest();
      if (!t) return;
      const beside = foesWithin(f, u.side, t.cell, 1).filter((o) => o.id !== t.id);
      hurt(f, t, damage, "magic", "ability", u);
      for (const o of beside) hurt(f, o, damage / 2, "magic", "ability", u);
      damage += more;
    });
    return true;
  },

  caller: (f, u, n) => {
    const friends = alliesOf(f, u.side);
    const lit = foesByDistance(f, u.side, u.cell).slice(0, n("count"));
    if (lit.length === 0) return false;
    const damage = powered(u, n("damage"));
    say(
      f,
      u,
      [...friends, ...lit].map((o) => o.cell),
      ids([...friends, ...lit]),
      secs(1),
    );
    for (const o of friends) {
      shieldUp(f, o, powered(u, n("shield")), n("lasts"), u);
      if (o.id !== u.id) giveMana(f, o, n("mana"), u);
    }
    later(f, secs(1), () => {
      for (const o of lit) if (targetable(f, o)) hurt(f, o, damage, "magic", "ability", u);
    });
    return true;
  },

  lunamoth: (f, u, n) => {
    const friends = alliesOf(f, u.side);
    const beats = over(n("lasts"), n("beats"));
    say(
      f,
      u,
      friends.map((o) => o.cell),
      ids(friends),
      0,
      beats,
    );
    channel(f, u, beats, () => {
      for (const o of alliesOf(f, u.side)) {
        if (o.hp < o.maxHp) heal(f, o, powered(u, n("heal")), "ability", u);
        else shieldUp(f, o, powered(u, n("shield")), n("holds"), u);
      }
    });
    return true;
  },

  fallenangel: (f, u, n) => {
    const first = weakest(f, foesOf(f, u.side));
    if (!first) return false;
    const to = landingBy(f, u, first);
    const bites = over(1, n("bites"));
    const damage = powered(u, n("damage"));
    say(f, u, [to], [first.id], 0, bites);
    if (to !== u.cell) leap(f, u, to, "ability");
    u.target = first.id;
    channel(f, u, bites, () => {
      const t = aim(f, u);
      if (t) heal(f, u, (hurt(f, t, damage, "physical", "ability", u) * n("leech")) / 100, "ability", u);
    });
    return true;
  },

  nightcoat: (f, u, n) => {
    const fullest = (): Unit | undefined =>
      foesOf(f, u.side).toSorted((a, b) => manaShare(b) - manaShare(a) || a.id - b.id)[0];
    const first = fullest();
    if (!first) return false;
    const hides = secs(n("hides"));
    const damage = powered(u, n("damage"));
    say(f, u, [first.cell], [first.id], hides);
    hide(f, u, hides);
    later(f, hides, () => {
      const t = u.alive ? fullest() : undefined;
      if (!t) return;
      const to = landingBy(f, u, t);
      if (to !== u.cell) leap(f, u, to, "ability");
      u.target = t.id;
      if (hurt(f, t, damage, "physical", "ability", u) <= 0 || !t.alive) return;
      const taken = Math.floor(t.mana);
      t.mana = 0;
      if (taken > 0) emit(f, { t: "drain", id: t.id, by: u.id, amount: taken });
    });
    return true;
  },

  longshot: (f, u, n) => {
    const first = weakest(f, foesOf(f, u.side));
    if (!first) return false;
    const damage = powered(u, n("damage"));
    let again = n("again");
    say(f, u, [first.cell], [first.id], flight(u.cell, first.cell));
    const shoot = (left: number): void => {
      const t = left > 0 && u.alive ? weakest(f, foesOf(f, u.side)) : undefined;
      if (!t) return;
      const land = (): void => {
        const stood = t.alive;
        hurt(f, t, damage, "physical", "ability", u);
        const more = stood && !t.alive && again > 0 ? 1 : 0;
        again -= more;
        shoot(left - 1 + more);
      };
      send(f, u, u.cell, t, land, 0, [damage, "physical"]);
    };
    shoot(n("shots"));
    return true;
  },

  banker: (f, u, n) => {
    const beside = alliesOf(f, u.side).filter((o) => o.id !== u.id && distance(o.cell, u.cell) === 1);
    const saved = Math.min((u.taken * n("share")) / 100, (u.maxHp * n("most")) / 100);
    const shield = powered(u, n("shield")) + saved;
    say(f, u, [u.cell, ...beside.map((o) => o.cell)], ids([u, ...beside]), 0);
    shieldUp(f, u, shield, n("lasts"), u);
    for (const o of beside) shieldUp(f, o, shield / 2, n("lasts"), u);
    return true;
  },

  suit: (f, u, n) => {
    const foes = foesWithin(f, u.side, u.cell, 2);
    if (foes.length === 0) return false;
    say(f, u, spread(u.cell, 2), ids(foes), 0);
    brace(f, u, n("less"), 0, n("lasts"));
    for (const o of foes) {
      if (blocks(f, o, u)) continue;
      taunt(f, o, n("taunt"), u);
      crack(f, o, n("crack"), u);
    }
    return true;
  },

  flowers: (f, u, n) => {
    const t = thickest(f, u);
    if (!t) return false;
    const cells = spread(t.cell, 1);
    const hit = foesOn(f, u.side, cells);
    say(f, u, cells, ids(hit), 0);
    for (const o of hit) hurt(f, o, powered(u, n("damage")), "magic", "ability", u);
    zone(f, u, cells, "dust", n("lasts"), { damage: powered(u, n("void")), slow: n("slow") });
    return true;
  },

  suspenders: (f, u, n) => {
    const t = aim(f, u);
    if (!t) return false;
    const cells = line(u.cell, t.cell, n("length"));
    const hit = foesOn(f, u.side, cells);
    if (!crowd(f, u, hit.length)) return false;
    const damage = powered(u, n("damage"));
    say(f, u, cells, ids(hit), 0);
    for (const o of hit) hurt(f, o, damage, "magic", "ability", u);
    later(f, secs(1), () => {
      if (!u.alive) return;
      for (const o of foesOn(f, u.side, cells)) hurt(f, o, damage * (1 + n("more") / 100), "magic", "ability", u);
    });
    return true;
  },

  lastlight: (f, u, n) => {
    const t = aim(f, u);
    if (!t) return false;
    const fallen = f.units.filter((o) => o.side === u.side && !o.alive && !o.summoned).length;
    say(f, u, [t.cell], [t.id], 0);
    hurt(f, t, powered(u, n("damage")) * (1 + (fallen * n("more")) / 100), "physical", "ability", u);
    if (fallen > 0) heal(f, u, (u.maxHp * n("heal")) / 100, "ability", u);
    return true;
  },

  paws: (f, u, n) => {
    const t = aim(f, u);
    if (!t) return false;
    const damage = powered(u, n("damage"));
    const swipes = over(1, n("swipes"));
    let toward = t.cell;
    say(f, u, cone(u.cell, toward, 2), ids(foesOn(f, u.side, cone(u.cell, toward, 2))), 0, swipes);
    channel(f, u, swipes, () => {
      toward = aim(f, u)?.cell ?? toward;
      for (const o of foesOn(f, u.side, cone(u.cell, toward, 2)))
        if (hurt(f, o, damage, "physical", "ability", u) > 0) crack(f, o, n("crack"), u);
    });
    return true;
  },

  oracle: (f, u, n) => {
    const foes = foesOf(f, u.side);
    const facing = (o: Unit): number => foes.filter((e) => e.target === o.id).length;
    const t = alliesOf(f, u.side).toSorted((a, b) => facing(b) - facing(a) || a.hp - b.hp || a.id - b.id)[0];
    if (!t || facing(t) === 0) return false;
    say(f, u, [t.cell], [t.id], 0);
    brace(f, t, n("less"), 0, n("lasts"));
    shieldUp(f, t, powered(u, n("shield")), n("lasts"), u);
    return true;
  },

  fieldkit: (f, u, n) => {
    const t = mostHurt(f, u.side, true)[0];
    if (!t) return false;
    const amount = powered(u, n("heal"));
    say(f, u, [t.cell], [t.id], flight(u.cell, t.cell));
    send(f, u, u.cell, t, () => {
      heal(f, t, amount, "ability", u);
      if (t.alive && t.hp * 2 < t.maxHp) heal(f, t, amount / 2, "ability", u);
    });
    return true;
  },

  sergeant: (f, u, n) => {
    const near = foesWithin(f, u.side, u.cell, 1);
    if (!crowd(f, u, near.length) || near.length === 0) return false;
    const damage = powered(u, n("damage"));
    const cells = around(u.cell);
    const fuse = secs(n("fuse"));
    say(f, u, cells, ids(near), fuse);
    telegraph(f, u, cells, fuse, () => {
      if (!u.alive) return;
      for (const o of foesOn(f, u.side, cells)) {
        hurt(f, o, damage, "magic", "ability", u);
        if (o.alive) knockBack(f, o, u, n("push"));
      }
    });
    return true;
  },

  violet: (f, u, n) => {
    const t = weakest(f, foesWithin(f, u.side, u.cell, n("reach")));
    if (!t) return false;
    const low = t.hp * 2 < t.maxHp;
    say(f, u, [t.cell], [t.id], 0);
    dash(f, u, dashTo(f, u, t));
    u.target = t.id;
    hurt(f, t, powered(u, n("damage")) * (low ? 1 + n("more") / 100 : 1), "physical", "ability", u);
    return true;
  },

  redcoat: (f, u, n) => {
    const t = foesWithin(f, u.side, u.cell, u.range).toSorted((a, b) => b.hp - a.hp || a.id - b.id)[0];
    if (!t) return false;
    const damage = powered(u, n("damage")) * (slowNow(f, t) > 0 ? 1 + n("more") / 100 : 1);
    say(f, u, [t.cell], [t.id], flight(u.cell, t.cell));
    const land = (): void => {
      hurt(f, t, damage, "physical", "ability", u);
      slow(f, t, n("slow"), n("lasts"), u);
    };
    send(f, u, u.cell, t, land, 0, [damage, "physical"]);
    return true;
  },

  stripes: (f, u, n) => {
    const friends = alliesOf(f, u.side)
      .filter((o) => o.id !== u.id)
      .toSorted((a, b) => distance(u.cell, a.cell) - distance(u.cell, b.cell) || a.id - b.id)
      .slice(0, n("count"));
    const led = friends.length > 0 ? friends : [u];
    say(
      f,
      u,
      led.map((o) => o.cell),
      ids(led),
      0,
    );
    for (const o of led) {
      haste(f, o, powered(u, n("haste")), n("lasts"), u);
      giveMana(f, o, n("mana"), u);
    }
    return true;
  },

  sketch: (f, u, n) => {
    const near = foesWithin(f, u.side, u.cell, 2);
    if (near.length === 0 || !crowd(f, u, near.length)) return false;
    const damage = powered(u, n("damage")) * (1 + (near.length * n("more")) / 100);
    say(f, u, spread(u.cell, 2), ids(near), 0);
    for (const o of near) hurt(f, o, damage, "magic", "ability", u);
    return true;
  },

  ribbon: (f, u, n) => {
    const friends = alliesOf(f, u.side);
    const best = friends.filter((o) => o.id !== u.id).toSorted((a, b) => b.dealt - a.dealt || a.id - b.id)[0] ?? u;
    say(
      f,
      u,
      friends.map((o) => o.cell),
      ids(friends),
      0,
    );
    haste(f, best, n("haste"), n("lasts"), u);
    shieldUp(f, best, powered(u, n("shield")), n("lasts"), u);
    for (const o of friends) heal(f, o, powered(u, n("heal")), "ability", u);
    return true;
  },

  knight: (f, u, n) => {
    const t = aim(f, u);
    if (!t) return false;
    const cells = line(u.cell, t.cell, n("length"));
    const hit = foesOn(f, u.side, cells);
    say(f, u, cells, ids(hit), 0);
    for (const o of hit) {
      if (hurt(f, o, powered(u, n("damage")), "physical", "ability", u) <= 0) continue;
      crack(f, o, n("crack"), u);
      stun(f, o, n("stun"), u);
    }
    return true;
  },

  ranger: (f, u, n) => {
    const first = foesByDistance(f, u.side, u.cell)[0];
    if (!first) return false;
    const hides = secs(n("hides"));
    const damage = powered(u, n("damage"));
    say(f, u, [first.cell], [first.id], hides);
    hide(f, u, hides);
    later(f, hides, () => {
      const foes = u.alive ? foesByDistance(f, u.side, u.cell) : [];
      for (let i = 0; i < n("arrows"); i++) {
        const t = foes[i % Math.max(1, foes.length)];
        if (t) send(f, u, u.cell, t, () => hurt(f, t, damage, "physical", "ability", u), i * 2, [damage, "physical"]);
      }
    });
    return true;
  },

  hamster: (f, u, n) => {
    const friend = mostHurt(f, u.side, true)[0];
    if (friend && friend.hp * 100 < friend.maxHp * n("under")) {
      say(f, u, [friend.cell], [friend.id], 0);
      heal(f, friend, powered(u, n("heal")), "ability", u);
      return true;
    }
    const near = foesWithin(f, u.side, u.cell, 2);
    if (near.length >= 3) {
      say(f, u, spread(u.cell, 2), ids(near), 0);
      for (const o of near) hurt(f, o, powered(u, n("each")), "physical", "ability", u);
      return true;
    }
    const t = aim(f, u);
    if (!t) return false;
    say(f, u, [t.cell], [t.id], 0);
    hurt(f, t, powered(u, n("damage")), "physical", "ability", u);
    return true;
  },

  cape: (f, u, n) => {
    const to = busiestHex(f, u, n("jump"));
    const near = foesWithin(f, u.side, to, 1);
    if (near.length === 0) return false;
    say(f, u, around(to), ids(near), 0);
    if (to !== u.cell) leap(f, u, to, "ability");
    for (const o of near) {
      hurt(f, o, powered(u, n("damage")), "physical", "ability", u);
      if (!o.alive) continue;
      stun(f, o, n("stun"), u);
      knockBack(f, o, u, n("push"));
    }
    heal(f, u, (u.maxHp * n("snack")) / 100, "ability", u);
    return true;
  },

  star: (f, u, n) => {
    const t = thickest(f, u);
    if (!t) return false;
    const cells = around(t.cell);
    const mark = secs(n("mark"));
    const damage = powered(u, n("damage"));
    say(f, u, cells, ids(foesOn(f, u.side, cells)), mark);
    telegraph(f, u, cells, mark, () => {
      for (const o of foesOn(f, u.side, cells))
        if (hurt(f, o, damage, "magic", "ability", u) > 0) crack(f, o, n("crack"), u);
    });
    return true;
  },
};
