import { GOLD, STONE } from "@sequoia-leaf/kit/palette.ts";
import { clamp, type Ctx } from "@sequoia-leaf/kit/util.ts";
import type { Fight, FightEvent } from "@sequoia-leaf/raid";
import { hasTrueForm, TRUE_FORMS, type TrueFormId } from "@sequoia-leaf/raid/content/graid.ts";

import { clockNow, fightNow, FOOT, FV } from "./board.ts";
import { burst, ring, say } from "./fx.ts";
import type { Pt } from "./geometry.ts";
import type { Actor } from "./motion.ts";
import { drawRing, RING } from "./rings.ts";
import { beatOf, dimAt, fateOf, GOES_OUT, quartersAt, type Rising, risingAt } from "./risetime.ts";
import { snd } from "./sounds.ts";
import { dimRound } from "./spells.ts";
import { V } from "./stage.ts";
import { bump, weigh } from "./weight.ts";

interface Riser {
  readonly fight: Fight;
  readonly id: number;
  readonly kind: TrueFormId;
  readonly when: Rising;
  readonly spot: Pt;
  risen: boolean;
  leant: boolean;
  stood: number | null;
  out: number | null;
}
const risers: Riser[] = [];

const HORN = { n: -17, wave: "triangle", two: 7, hiss: 220, slide: 1.02, vol: 0.11 } as const;
const NEAR = 30;

const actor = (id: number): Actor | undefined => FV.actors[id];

export function fallsToRise(ev: Extract<FightEvent, { t: "fall" }>, at: number): void {
  const a = actor(ev.id);
  const fight = fightNow();
  for (let i = risers.length - 1; i >= 0; i--) if (risers[i]?.id === ev.id) risers.splice(i, 1);
  if (!a || !fight || !ev.back || !hasTrueForm(a.unit.kind)) return;
  const spot = { x: a.x, y: a.y };
  risers.push({
    fight,
    id: ev.id,
    kind: a.unit.kind,
    when: risingAt(at, ev.back),
    spot,
    risen: false,
    leant: false,
    stood: null,
    out: null,
  });
}

export function risesUp(ev: Extract<FightEvent, { t: "rise" }>, at: number): boolean {
  const r = risers.find((x) => x.id === ev.id && x.fight === fightNow() && x.stood === null);
  if (!r) return false;
  r.risen = true;
  stand(r, at);
  return true;
}

function stand(r: Riser, c: number): void {
  const a = actor(r.id);
  r.stood = c;
  if (!a) return;
  a.castUntil = c + 6;
  bump(2);
  weigh("big");
  const x = a.x;
  const y = a.y - FOOT;
  ring(x, y, RING.rx + 6, GOLD[2], 0.4);
  burst(x, y - 8, 16, [GOLD[2], GOLD[1], "#ffffff"], { speed: 40, ttl: 0.5, grav: 30 });
  say(x, y - 34, TRUE_FORMS[r.kind].name, GOLD[2], { small: true, ttl: 1.2, rise: 6 });
  snd.ability(HORN);
}

function leanAway(r: Riser, c: number): void {
  r.leant = true;
  const me = actor(r.id);
  for (const a of FV.actors) {
    if (!a || a === me || !a.unit.alive || a.unit.side !== me?.unit.side) continue;
    const dx = a.x - r.spot.x;
    if (Math.hypot(dx, a.y - r.spot.y) > NEAR) continue;
    a.shy = { from: c, until: r.when.up + 2, dir: dx < 0 ? -1 : 1 };
  }
}

function crumble(r: Riser, c: number): void {
  const a = actor(r.id);
  if (r.kind !== "rock" || !a || Math.floor(c) % 37 !== 0 || Math.floor(c) === Math.floor(c - 0.4)) return;
  burst(a.x + RING.rx - 2, a.y - FOOT + 2, 1, [STONE[2]], {
    speed: 8,
    grav: 90,
    ttl: 0.5,
    toward: Math.PI / 2,
    spread: 0.4,
  });
}

function staysDown(r: Riser, c: number): void {
  r.out = c;
  for (const o of FV.actors) if (o?.shy) o.shy = null;
}

export function stepRisings(c: number): void {
  const fight = fightNow();
  for (let i = risers.length - 1; i >= 0; i--) {
    const r = risers[i];
    if (!r) continue;
    if (r.fight !== fight || (r.out !== null && c >= r.out + GOES_OUT)) {
      risers.splice(i, 1);
      continue;
    }
    if (r.stood !== null) {
      crumble(r, c);
      continue;
    }
    if (r.out !== null || !fight) continue;
    const fate = fateOf(r.when, fight, r.risen);
    if (fate === "stays down") staysDown(r, c);
    else if (!r.leant && beatOf(r.when, c) === "draws") leanAway(r, c);
  }
}

export function drawRisings(g: Ctx): void {
  const c = clockNow();
  for (const r of risers) {
    if (r.fight !== fightNow()) continue;
    const a = actor(r.id);
    if (r.stood === null) {
      const x = Math.round(V.bx + r.spot.x);
      const y = Math.round(V.by + r.spot.y) - FOOT;
      if (r.out === null) dimRound(g, x, y, RING.rx + 5, RING.ry + 4, dimAt(r.when, c));
      const quarters = quartersAt(r.when, r.out ?? c);
      g.globalAlpha = r.out === null ? 1 : clamp(1 - (c - r.out) / GOES_OUT, 0, 1);
      if (quarters > 0) drawRing(g, r.kind, x, y, quarters, c);
      g.globalAlpha = 1;
      continue;
    }
    if (!a || a.gone || c >= a.fallAt) continue;
    const since = c - r.stood;
    g.globalAlpha = since < 3 ? 1 : 0.5;
    drawRing(g, r.kind, Math.round(V.bx + a.x), Math.round(V.by + a.y) - FOOT, 4, c, since < 2 ? 1.25 : 1);
    g.globalAlpha = 1;
  }
}
