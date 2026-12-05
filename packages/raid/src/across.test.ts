/**
 * A run played across the moment Groot Night, Penguin Month and Up The Tree open together
 * (`ALL_OPEN`), as a page left open over it plays it: begun in the era before, it moves into the new
 * era with its next command, the fight it locked before is fought in the era it was locked in, and it
 * plays on to its end. A run begun after it draws from the new set, the headliners of every open
 * banner among it.
 */
import { describe, expect, test } from "bun:test";

import { type Ctx, isRefused } from "@sequoia-leaf/core";

import { SENSIBLE } from "./bot.ts";
import { available, catalogAt } from "./content/catalog.ts";
import { TIERS } from "./content/figures.ts";
import { ALL_OPEN, eraAt } from "./content/releases.ts";
import { planCommands, RAID, type Table } from "./game.ts";

const PLAYER = { id: "10000000-0000-0000-0000-00000000ca7e", guest: false };
const ctxAt = (now: number, seed: number): Ctx => ({ now, player: PLAYER, seed, room: 1e9, awards: [], postcards: {} });

/** A table, and the notes and fight setups' eras of what it was sent, played as a page would. */
interface Played {
  table: Table;
  readonly ended: string[];
  readonly fought: number[];
  sent: number;
}
/** Sends a command off the wire at a moment; false if Leaf refuses it. */
function send(p: Played, raw: object, now: number): boolean {
  const c = RAID.command(JSON.parse(JSON.stringify(raw)));
  if (!c) throw new Error(`no command ${JSON.stringify(raw)}`);
  const done = RAID.apply(p.table, c, ctxAt(now, ++p.sent));
  if (isRefused(done)) return false;
  p.table = done.state;
  for (const note of done.notes) if (note.t === "ended") p.ended.push(note.summary.ending ?? "over");
  const stage = p.table.held.main?.stage;
  if (stage?.phase === "fight") p.fought.push(stage.fight.setup.era);
  return true;
}
/** One room as the page's bot plays it: planned, fought and taken. */
function room(p: Played, now: number): boolean {
  for (let ask = 0; ask < 16; ask++) {
    const commands = planCommands(RAID.view(p.table, ctxAt(now, 0)), SENSIBLE, "main");
    if (commands.length === 0 || !commands.every((c) => send(p, c, now))) break;
  }
  return send(p, { do: "fight" }, now) && send(p, { do: "take" }, now);
}

describe("a run across the three banners' opening", () => {
  test("begun before, it moves into the new era with its next command and plays on to its end", () => {
    const before = ALL_OPEN - 10 * 60_000;
    const p: Played = { table: RAID.create(ctxAt(before, 1)), ended: [], fought: [], sent: 0 };
    expect(send(p, { do: "start", trail: 0 }, before)).toBe(true);
    // Three rooms before the moment, and a fight locked a moment before it.
    for (let i = 0; i < 3; i++) expect(room(p, before + i * 1000)).toBe(true);
    const old = eraAt(before);
    expect([p.table.era, p.table.held.main?.era]).toEqual([old, old]);
    expect(send(p, { do: "fight" }, ALL_OPEN - 1)).toBe(true);
    const lockedAt = p.fought.length - 1;
    const locked = p.fought[lockedAt];
    // Leaf's clock passes the moment: the fight locked before is taken as it was locked, and the run moves on.
    expect(send(p, { do: "take" }, ALL_OPEN + 1000)).toBe(true);
    const now = eraAt(ALL_OPEN);
    expect([locked, p.table.era, p.table.held.main?.era ?? now]).toEqual([old, now, now]);
    for (let i = 0; i < 40 && p.table.held.main; i++) room(p, ALL_OPEN + 2000 + i * 1000);
    // It ended as a run ends, and every fight after the moment was set up in the new era.
    expect(p.ended).toHaveLength(1);
    expect(p.table.held.main).toBeNull();
    const later = p.fought.slice(lockedAt + 1);
    expect(later.length).toBeGreaterThan(0);
    expect(later.every((era) => era === now)).toBe(true);
  });

  test("begun after, it draws from the new set: every stall it is offered is everyone's then", () => {
    const after = ALL_OPEN + 60_000;
    const p: Played = { table: RAID.create(ctxAt(after, 2)), ended: [], fought: [], sent: 0 };
    expect(send(p, { do: "start", trail: 0 }, after)).toBe(true);
    const cat = catalogAt(eraAt(after));
    const set = new Set<string>(TIERS.flatMap((tier) => available(cat, { for: "carousel", tier })));
    const offered = new Set<string>();
    for (let i = 0; i < 6 && p.table.held.main; i++) {
      for (const kind of p.table.held.main.stall) if (kind) offered.add(kind);
      room(p, after + i * 1000);
    }
    expect(p.table.era).toBe(eraAt(after));
    expect([...offered].filter((kind) => !set.has(kind))).toEqual([]);
    expect(offered.size).toBeGreaterThan(5);
    // The set has every open banner's headliner, and none of the fifteen the three retire.
    expect(["banner-1", "commodore", "yule", "leetanns"].every((id) => set.has(id))).toBe(true);
    expect(["peep", "munch", "clutch", "kettle", "whitefox", "emberkit", "heron"].some((id) => set.has(id))).toBe(
      false,
    );
  });
});
