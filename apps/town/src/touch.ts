import { GOLD } from "@sequoia-leaf/kit/palette.ts";
import type { Dir } from "@sequoia-leaf/kit/skin.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";
import { clamp, dist, must, type Pt, type Rect } from "@sequoia-leaf/kit/util.ts";
import type { Ground } from "@sequoia-leaf/town/map/grid.ts";

import { dirOf, feet, headOf, hop, pushOf, shove, stop, walkTo } from "./actors.ts";
import { ring } from "./fx.ts";
import { type Actor, G, type Prompted, show } from "./game.ts";
import { closeCard, closePanel } from "./hud.ts";
import { type Prop, propUnder } from "./props.ts";
import type { Hover, Steer } from "./stage.ts";

const propHover = (p: Prop, box: Rect): Hover => ({ id: `prop:${p.kind}:${p.x}:${p.y}`, box, tip: p.tip, ref: p.ref });

export interface Door extends Prompted {
  id: string;
  stand: Pt;
  face: Dir;
  reach: number;
  box?: Rect | undefined;
  at?: ((m: Actor) => boolean) | undefined;
  use: () => void;
  enter?: (() => void) | undefined;
}

export interface Here {
  ground: Ground;
  doors(): readonly Door[];
  people(): readonly Actor[];
  greet(who: Actor): void;
  own(x: number, y: number): boolean;
  ownAt(x: number, y: number): Hover | null;
  props(): readonly Prop[];
  touch?(p: Prop, x: number, y: number): void;
  sky(x: number, y: number): boolean;
  awake(): boolean;
  halt(): void;
}

// In seconds.
const PUSH = 0.32;
const PAD = 3;
const MOUSE = 7;
const FINGER = 10;

const inside = (r: Rect, x: number, y: number, pad = 0): boolean =>
  x >= r.x - pad && y >= r.y - pad && x < r.x + r.w + pad && y < r.y + r.h + pad;
const me = (): Actor => must(G.player, "the member");

export function makeTouch(here: Here) {
  let prompted: Door | null = null;
  let pushed = 0;

  const showing = (): Door | null => (show.promptT > 0.02 ? prompted : null);
  const onSign = (x: number, y: number): boolean =>
    showing() !== null && show.sign !== null && inside(show.sign, x, y, PAD);
  const boxAt = (x: number, y: number): Door | undefined =>
    here.doors().find((d) => d.box !== undefined && inside(d.box, x, y));

  function by(d: Door): boolean {
    const m = me();
    return dist(m.x, m.y, d.stand.x, d.stand.y) < d.reach || (d.box !== undefined && inside(d.box, m.x, m.y));
  }
  const at = (d: Door): boolean => by(d) || d.at?.(me()) === true;

  function use(d: Door): void {
    if (!me().seat) me().dir = d.face;
    d.use();
  }

  function head(to: Pt, then: () => void): void {
    here.halt();
    show.dest = to;
    const done = (): void => {
      show.dest = null;
      then();
    };
    walkTo(me(), to, done, here.ground);
  }

  function go(d: Door, then: () => void = () => use(d)): void {
    if (at(d)) then();
    else head(d.stand, then);
  }

  function walk(x: number, y: number): true {
    closePanel();
    const to = here.ground.nearestFree(x, y);
    ring(to.x, to.y, GOLD[2], 6);
    sfx.tap();
    head(to, () => undefined);
    return true;
  }

  function personAt(x: number, y: number): Actor | null {
    const across = show.touch ? FINGER : MOUSE;
    let best: Actor | null = null;
    let near = Infinity;
    for (const a of here.people()) {
      if (a.away || a.alpha < 0.5) continue;
      const foot = feet(a);
      const tall = headOf(a);
      if (Math.abs(x - foot.x) > across || y < foot.y - tall - 2 || y > foot.y + 3 - a.lift) continue;
      const far = Math.hypot(x - foot.x, y - (foot.y - (tall + a.lift) / 2));
      if (far < near) {
        near = far;
        best = a;
      }
    }
    return best;
  }

  function touched(p: Prop, x: number, y: number): false {
    if (here.touch) here.touch(p, x, y);
    else p.tap?.(p, x, y, true);
    const d = here.doors().find((o) => o.id === p.place);
    if (d) go(d);
    return false;
  }

  function under(x: number, y: number): (Hover & { who?: Actor }) | null {
    if (onSign(x, y) && show.sign) return { id: "sign", box: show.sign, tip: null };
    const who = personAt(x, y);
    if (who) {
      const [foot, tall] = [feet(who), headOf(who)];
      const box = { x: foot.x - 6, y: foot.y - tall, w: 12, h: tall + 1 - who.lift };
      return { id: `who:${who.id || who.who.name}`, box, tip: null, who };
    }
    const own = here.ownAt(x, y);
    if (own) return own;
    const prop = propUnder(here.props(), x, y);
    if (prop?.hit && prop.kind !== "trunk") return propHover(prop, prop.hit);
    const door = boxAt(x, y);
    return door?.box ? { id: `door:${door.id}`, box: door.box, tip: null } : null;
  }

  function tap(x: number, y: number, finger: boolean): boolean {
    show.touch = finger;
    if (!here.awake()) return false;
    closeCard();
    const d = showing();
    if (d && onSign(x, y)) {
      use(d);
      return false;
    }
    const who = personAt(x, y);
    if (who) {
      sfx.pop();
      here.greet(who);
      return false;
    }
    if (here.own(x, y)) return false;
    const prop = propUnder(here.props(), x, y);
    if (prop && prop.kind !== "trunk") return touched(prop, x, y);
    const door = boxAt(x, y);
    if (door) {
      go(door, door.enter);
      return false;
    }
    if (here.sky(x, y)) return false;
    return prop ? touched(prop, x, y) : walk(x, y);
  }

  function point(p: Pt | null): Hover | null {
    const h = p && here.awake() ? under(p.x, p.y) : null;
    show.hover = h ? h.box : null;
    show.pointed = h?.who ?? null;
    return h;
  }

  function act(): void {
    if (!here.awake()) return;
    const d = showing();
    const m = me();
    if (d) use(d);
    else if (m.seat) stop(m);
    else {
      hop(m);
      sfx.tap();
    }
  }

  function step(dt: number, steer: Steer | null): void {
    const m = me();
    const awake = here.awake();
    const doors = awake ? here.doors() : [];
    const push = awake && steer ? pushOf(m, steer) : null;
    if (push) {
      if (m.seat || m.path.length > 0) here.halt();
      shove(m, dt, push.dx, push.dy, here.ground);
    }
    const into = push && doors.find((d) => d.face === dirOf(push.dx, push.dy) && by(d));
    pushed = into ? pushed + dt : 0;
    if (into && pushed > PUSH) {
      pushed = 0;
      if (into.enter) into.enter();
      else use(into);
    }
    const near = doors.find(at) ?? null;
    G.near = near?.id ?? null;
    const on = near !== null && G.panel === null && m.path.length === 0;
    if (near && on) {
      prompted = near;
      show.prompt = near;
    }
    show.promptT = clamp(show.promptT + (on ? dt : -dt) * 5, 0, 1);
  }

  return { go, walk, tap, point, act, step };
}
