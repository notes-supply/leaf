import type { Ctx } from "@sequoia-leaf/kit/util.ts";
import type { Fight, FightEvent, UnitKind } from "@sequoia-leaf/raid";

import { clockNow, face, fightNow, FOOT, FV } from "./board.ts";
import { calling } from "./call.ts";
import type { Pt } from "./geometry.ts";
import { fateOf, hangs, type Hung, stillCaught } from "./hung.ts";
import { leave } from "./litter.ts";
import { LOOKS } from "./looks.ts";
import type { Actor } from "./motion.ts";
import { snd } from "./sounds.ts";
import { dimRound, goldCorners, hushing } from "./spells.ts";
import { V } from "./stage.ts";

interface Shell {
  readonly fight: Fight;
  readonly by: number;
  readonly to: number;
  readonly hung: Hung;
  rocked: boolean;
  readonly land: () => void;
}
const shells: Shell[] = [];

export const inShell = (kind: UnitKind): boolean => LOOKS[kind]?.lands === "shell";

export function hangShell(ev: Extract<FightEvent, { t: "cast" }>, at: number, land: () => void): void {
  const fight = fightNow();
  const a = FV.actors[ev.id];
  const to = ev.targets[0] ?? -1;
  const caught = FV.actors[to];
  if (!fight || !a || !caught) return land();
  const hung = hangs(at, ev.ticks);
  a.castUntil = hung.lands;
  caught.dread = { from: at + 1, until: hung.lands };
  shells.push({ fight, by: ev.id, to, hung, rocked: false, land });
}

export function cutTo(a: Actor, from: Pt, to: Pt, at: number): void {
  leave("print", from);
  face(a, FV.actors[a.unit.target]);
  a.x = to.x;
  a.y = to.y;
  a.move = null;
  a.castUntil = Math.min(a.castUntil, at);
  a.landAt = at;
  snd.leap();
}

export function stepShells(c: number): void {
  for (const s of shells.splice(0)) {
    const fate = s.fight === fightNow() ? fateOf(s.hung, c, s.fight) : "never";
    const caught = FV.actors[s.to];
    if (fate !== "hangs") {
      if (caught) caught.dread = null;
      if (fate === "lands") s.land();
      continue;
    }
    shells.push(s);
    const a = FV.actors[s.by];
    if (a && !s.rocked && c >= (s.hung.at + s.hung.lands) / 2) {
      s.rocked = true;
      a.shy = { from: c, until: c + 4, dir: a.left ? -1 : 1 };
    }
  }
}

function marked(s: Shell, c: number): { x: number; y: number } | null {
  const a = FV.actors[s.to];
  if (!a || !stillCaught(s.hung, a.fallAt, c)) return null;
  return { x: Math.round(V.bx + a.x), y: Math.round(V.by + a.y) };
}

export function drawShellsUnder(g: Ctx): void {
  const c = clockNow();
  const s = hushing() || calling() ? undefined : shells.find((x) => x.fight === fightNow());
  const at = s ? marked(s, c) : null;
  if (s && at) dimRound(g, at.x, at.y - FOOT, 14, 10, (c - s.hung.at) / 3);
}

export function drawShells(g: Ctx): void {
  const c = clockNow();
  for (const s of shells) {
    const at = s.fight === fightNow() ? marked(s, c) : null;
    if (at) goldCorners(g, at.x, at.y, c - s.hung.at);
  }
}
