import { describe, expect, test } from "bun:test";

import { catalogAt } from "../content/catalog.ts";
import { abilityNumber, type UnitKind } from "../content/figures.ts";
import { PEOPLE_IDS } from "../content/members.ts";
import { eraOf } from "../content/releases.ts";
import { cellAt } from "../hex.ts";
import { onCell, only, partyOfFigures, ready, steps, stepUntil, still, unitOf } from "../testkit.ts";
import { HZ } from "./core.ts";
import { openFight } from "./engine.ts";
import type { Fight, FightEvent, Unit } from "./types.ts";

const ERA = eraOf("nexus");
const n = (kind: UnitKind, name: string): number => abilityNumber(catalogAt(ERA), kind, name, 1);
const castBy = (u: Unit) => (e: FightEvent) => e.t === "cast" && e.id === u.id;

function against(caster: UnitKind, foe: UnitKind, walled: boolean): { f: Fight; u: Unit; t: Unit } {
  const theirs = [onCell(foe, 1, cellAt(3, 3)), ...(walled ? [onCell("bhlue", 1, cellAt(4, 3))] : [])];
  const f = openFight({
    seed: 7,
    era: ERA,
    sides: [partyOfFigures([onCell(caster, 0, cellAt(3, 4))]), partyOfFigures(theirs)],
  });
  const u = unitOf(f, caster);
  const t = unitOf(f, foe, 1);
  const bar = t.manaFull;
  still(t);
  t.manaFull = bar;
  for (const o of f.units) {
    o.attack = 0;
    o.maxHp = 1_000_000;
    o.hp = 1_000_000;
  }
  if (walled) {
    const wall = unitOf(f, "bhlue", 1);
    ready(wall);
    stepUntil(f, castBy(wall));
    expect(t.walledUntil).toBeGreaterThan(f.tick);
  }
  ready(u);
  return { f, u, t };
}

describe("a Firewall against the people's abilities", () => {
  test.each(["suit", "knight"] as const)("%s cracks who it reaches, and nobody it was blocked on", (kind) => {
    const open = against(kind, "mud", false);
    stepUntil(open.f, castBy(open.u));
    expect(open.t.cracked).toBeGreaterThanOrEqual(n(kind, "crack"));
    const shut = against(kind, "mud", true);
    const had = [shut.t.armour, shut.t.ward];
    stepUntil(shut.f, castBy(shut.u));
    expect([shut.t.armour, shut.t.ward]).toEqual(had);
    expect([shut.t.cracked, shut.t.tauntUntil, shut.t.stunUntil]).toEqual([0, 0, 0]);
  });
  test("nightcoat leaves the one it hits with no mana at all, and takes none through a block", () => {
    const land = (walled: boolean) => {
      const { f, u, t } = against("nightcoat", "moth", walled);
      stepUntil(f, castBy(u));
      t.mana = t.manaFull - 1;
      const events: FightEvent[] = [];
      for (let i = 0; i < 2 * HZ && !events.some((e) => (e.t === "hit" || e.t === "block") && e.by === u.id); i++)
        events.push(...steps(f, 1));
      return { mana: t.mana, full: t.manaFull, drained: only(events, "drain").length };
    };
    expect(land(false)).toMatchObject({ mana: 0, drained: 1 });
    const blocked = land(true);
    expect([blocked.mana >= blocked.full - 1, blocked.drained]).toEqual([true, 0]);
  });
});

test("every person's ability goes off in a fight, and the same fight comes out the same twice", () => {
  for (const kind of PEOPLE_IDS) {
    const played = (): readonly [boolean, number, number[]] => {
      const f = openFight({
        seed: 11,
        era: ERA,
        sides: [
          partyOfFigures([
            onCell(kind, 0, cellAt(3, 4)),
            onCell("rock", 0, cellAt(2, 4)),
            onCell("moth", 0, cellAt(3, 6)),
          ]),
          partyOfFigures([
            onCell("rock", 1, cellAt(3, 3)),
            onCell("mud", 1, cellAt(4, 3)),
            onCell("moth", 1, cellAt(3, 1)),
          ]),
        ],
      });
      const u = unitOf(f, kind);
      const friend = unitOf(f, "rock");
      friend.hp = Math.round(friend.maxHp / 3);
      const events: FightEvent[] = [];
      for (let i = 0; i < 25 * HZ && !f.over; i++) events.push(...steps(f, 1));
      return [events.some(castBy(u)), events.length, f.units.map((o) => o.hp)];
    };
    const [went, ...rest] = played();
    expect([kind, went]).toEqual([kind, true]);
    expect(played()).toEqual([went, ...rest]);
  }
});
